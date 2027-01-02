//! Zero-regex, allocation-minimal parser for CSS Grid & NativeScript Grid track and placement specs.
//!
//! Supported CSS Grid syntax:
//! - `grid-template-columns` / `grid-template-rows`:
//!   `px` (or unitless dip), `%`, `fr`, `auto`, `min-content`, `max-content`,
//!   `fit-content(<len|pct>)`, `minmax(<min>, <max>)`, `repeat(<N|auto-fill|auto-fit>, <tracks>)`
//! - NativeScript Grid syntax seamlessly accepted in the same parser:
//!   `*`, `2*`, `0.5*`, `auto`, `100`, `100px`, comma- or space-separated (e.g. `"auto, *, 2*"`)
//! - `grid-auto-columns` / `grid-auto-rows`: non-repeated track list
//! - `grid-column` / `grid-row`: `auto`, `<int>`, `span <u16>`, `<start> / <end>`, e.g. `"1 / 3"`, `"2 / span 2"`, `"-1"`
//! - `grid-auto-flow`: `row`, `column`, `row dense`, `column dense`, `dense`

use taffy::geometry::Line;
use taffy::style::{
    GridAutoFlow, GridPlacement, GridTrackRepetition, LengthPercentage, MaxTrackSizingFunction,
    MinTrackSizingFunction, NonRepeatedTrackSizingFunction, TrackSizingFunction,
};
use taffy::style_helpers::{FromFlex, FromLength, FromPercent, TaffyAuto, TaffyGridLine, TaffyGridSpan};

use crate::css::calc::{parse_css_length, CssBasis, CssLengthValue};
use crate::types::MobileGridTrack;

/// Named grid area rectangle in 1-based inclusive start / exclusive end CSS grid lines.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct GridAreaRect {
    pub row_start: i16,
    pub row_end: i16,
    pub col_start: i16,
    pub col_end: i16,
}

/// Parsed CSS `grid-area` value: either a named template area or explicit row/col line shorthand.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum GridAreaSpec {
    Named(String),
    Lines {
        row: Line<GridPlacement>,
        col: Line<GridPlacement>,
    },
}

/// Parse CSS `grid-template-areas` (e.g. `'"header header" "nav main" "footer footer"'`).
///
/// Validates rectangularity per CSS Grid Level 1; returns `(name, GridAreaRect)` pairs
/// with 1-based start lines and exclusive end lines.
pub fn parse_grid_template_areas(input: &str) -> Vec<(String, GridAreaRect)> {
    let trimmed = input.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("none") {
        return Vec::new();
    }

    // Extract quoted row strings (`"..."` or `'...'`)
    let mut rows: Vec<Vec<&str>> = Vec::new();
    let bytes = trimmed.as_bytes();
    let mut i = 0;
    let n = bytes.len();
    while i < n {
        let q = bytes[i];
        if q == b'"' || q == b'\'' {
            let start = i + 1;
            i += 1;
            while i < n && bytes[i] != q {
                i += 1;
            }
            if i <= n {
                let row_str = &trimmed[start..i.min(n)];
                let cells: Vec<&str> = row_str.split_whitespace().collect();
                if !cells.is_empty() {
                    rows.push(cells);
                }
            }
            if i < n {
                i += 1;
            }
        } else {
            i += 1;
        }
    }

    if rows.is_empty() {
        return Vec::new();
    }

    // Track bounding box & cell count per area name to verify rectangularity
    struct Acc {
        name: String,
        min_r: usize,
        max_r: usize,
        min_c: usize,
        max_c: usize,
        cells: usize,
    }
    let mut areas: Vec<Acc> = Vec::new();

    for (r_idx, row) in rows.iter().enumerate() {
        for (c_idx, &tok) in row.iter().enumerate() {
            // Dot-only tokens (`.`, `...`) denote unnamed empty cells
            if tok.bytes().all(|b| b == b'.') {
                continue;
            }
            if let Some(acc) = areas.iter_mut().find(|a| a.name == tok) {
                acc.min_r = acc.min_r.min(r_idx);
                acc.max_r = acc.max_r.max(r_idx);
                acc.min_c = acc.min_c.min(c_idx);
                acc.max_c = acc.max_c.max(c_idx);
                acc.cells += 1;
            } else {
                areas.push(Acc {
                    name: tok.to_string(),
                    min_r: r_idx,
                    max_r: r_idx,
                    min_c: c_idx,
                    max_c: c_idx,
                    cells: 1,
                });
            }
        }
    }

    let mut out = Vec::with_capacity(areas.len());
    for acc in areas {
        let expected_cells = (acc.max_r - acc.min_r + 1) * (acc.max_c - acc.min_c + 1);
        if acc.cells != expected_cells {
            // Non-rectangular area — skip per CSS Grid spec
            continue;
        }
        out.push((
            acc.name,
            GridAreaRect {
                row_start: (acc.min_r + 1) as i16,
                row_end: (acc.max_r + 2) as i16,
                col_start: (acc.min_c + 1) as i16,
                col_end: (acc.max_c + 2) as i16,
            },
        ));
    }
    out
}

/// Parse CSS `grid-area`: either a single named area (`"header"`) or slash-separated
/// `row-start [/ col-start [/ row-end [/ col-end]]]`.
pub fn parse_grid_area(input: &str) -> GridAreaSpec {
    let s = input.trim();
    if s.is_empty() || s.eq_ignore_ascii_case("auto") {
        return GridAreaSpec::Lines {
            row: Line {
                start: GridPlacement::Auto,
                end: GridPlacement::Auto,
            },
            col: Line {
                start: GridPlacement::Auto,
                end: GridPlacement::Auto,
            },
        };
    }

    if !s.contains('/') {
        // Check if it is a numeric line or `span N`
        if s.parse::<i16>().is_ok()
            || (s.len() >= 4 && s[..4].eq_ignore_ascii_case("span"))
        {
            return GridAreaSpec::Lines {
                row: Line {
                    start: parse_grid_placement(s),
                    end: GridPlacement::Auto,
                },
                col: Line {
                    start: GridPlacement::Auto,
                    end: GridPlacement::Auto,
                },
            };
        }
        return GridAreaSpec::Named(s.to_string());
    }

    let parts: Vec<&str> = s.split('/').map(|p| p.trim()).collect();
    let row_start = parts
        .first()
        .map(|p| parse_grid_placement(p))
        .unwrap_or(GridPlacement::Auto);
    let col_start = parts
        .get(1)
        .map(|p| parse_grid_placement(p))
        .unwrap_or(GridPlacement::Auto);
    let row_end = parts
        .get(2)
        .map(|p| parse_grid_placement(p))
        .unwrap_or(GridPlacement::Auto);
    let col_end = parts
        .get(3)
        .map(|p| parse_grid_placement(p))
        .unwrap_or(GridPlacement::Auto);

    GridAreaSpec::Lines {
        row: Line {
            start: row_start,
            end: row_end,
        },
        col: Line {
            start: col_start,
            end: col_end,
        },
    }
}

/// Parse CSS `grid-template-columns` / `grid-template-rows` (also accepting NativeScript `*` / comma specs).
pub fn parse_template_tracks(input: &str) -> Vec<TrackSizingFunction> {
    parse_template_tracks_with_basis(input, &CssBasis::default())
}

/// Parse CSS `grid-template-columns` / `grid-template-rows` with an active `CssBasis` for `rem`/`em`/`vw`/`vh`.
pub fn parse_template_tracks_with_basis(input: &str, basis: &CssBasis) -> Vec<TrackSizingFunction> {
    let trimmed = input.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("none") {
        return Vec::new();
    }

    let mut out = Vec::new();
    let tokens = split_top_level_tracks(trimmed);
    for tok in tokens {
        if let Some(rep) = parse_repeat_expr(tok, basis) {
            out.push(rep);
        } else if let Some(nr) = parse_non_repeated_track(tok, basis) {
            out.push(TrackSizingFunction::Single(nr));
        }
    }
    out
}

/// Parse CSS `grid-auto-columns` / `grid-auto-rows`.
pub fn parse_auto_tracks(input: &str) -> Vec<NonRepeatedTrackSizingFunction> {
    parse_auto_tracks_with_basis(input, &CssBasis::default())
}

/// Parse CSS `grid-auto-columns` / `grid-auto-rows` with an active `CssBasis`.
pub fn parse_auto_tracks_with_basis(
    input: &str,
    basis: &CssBasis,
) -> Vec<NonRepeatedTrackSizingFunction> {
    let trimmed = input.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("none") {
        return Vec::new();
    }
    let mut out = Vec::new();
    for tok in split_top_level_tracks(trimmed) {
        if let Some(nr) = parse_non_repeated_track(tok, basis) {
            out.push(nr);
        }
    }
    out
}

/// Parse NativeScript `GridLayout` rows/columns spec (`"auto, *, 2*, 120"` or `"1fr 2fr 80px"`).
pub fn parse_mobile_grid_tracks(input: &str) -> Vec<MobileGridTrack> {
    let trimmed = input.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("none") {
        return Vec::new();
    }
    let mut out = Vec::new();
    for tok in split_top_level_tracks(trimmed) {
        if let Some(nr) = parse_repeat_mobile_tracks(tok, &mut out) {
            let _ = nr;
            continue;
        }
        if let Some(mt) = parse_single_mobile_track(tok) {
            out.push(mt);
        }
    }
    out
}

fn parse_repeat_mobile_tracks(tok: &str, out: &mut Vec<MobileGridTrack>) -> Option<()> {
    let inner = strip_func_ci(tok, "repeat")?;
    let (count_str, rest) = split_first_comma_top_level(inner)?;
    let count: usize = count_str.trim().parse().ok()?;
    let mut inner_tracks = Vec::new();
    for sub in split_top_level_tracks(rest) {
        if let Some(mt) = parse_single_mobile_track(sub) {
            inner_tracks.push(mt);
        }
    }
    if inner_tracks.is_empty() {
        return None;
    }
    let capped = count.min(256);
    for _ in 0..capped {
        out.extend_from_slice(&inner_tracks);
    }
    Some(())
}

fn parse_single_mobile_track(tok: &str) -> Option<MobileGridTrack> {
    let s = tok.trim();
    if s.is_empty() {
        return None;
    }
    if s.eq_ignore_ascii_case("auto")
        || s.eq_ignore_ascii_case("min-content")
        || s.eq_ignore_ascii_case("max-content")
    {
        return Some(MobileGridTrack::Auto);
    }
    if let Some(num) = s.strip_suffix('*') {
        let n = num.trim();
        let w = if n.is_empty() {
            1.0
        } else {
            n.parse::<f32>().ok()?.max(0.0)
        };
        return Some(MobileGridTrack::Star(if w > 0.0 { w } else { 1.0 }));
    }
    if let Some(num) = strip_suffix_ci(s, "fr") {
        let w = num.trim().parse::<f32>().ok()?.max(0.0);
        return Some(MobileGridTrack::Star(if w > 0.0 { w } else { 1.0 }));
    }
    let px_str = strip_suffix_ci(s, "px")
        .or_else(|| strip_suffix_ci(s, "dip"))
        .or_else(|| strip_suffix_ci(s, "dp"))
        .unwrap_or(s);
    if let Ok(v) = px_str.trim().parse::<f32>() {
        if v.is_finite() {
            return Some(MobileGridTrack::Pixel(v.max(0.0)));
        }
    }
    None
}

/// Parse a single CSS `GridPlacement` (`"auto"`, `"2"`, `"-1"`, `"span 2"`).
pub fn parse_grid_placement(input: &str) -> GridPlacement {
    let s = input.trim();
    if s.is_empty() || s.eq_ignore_ascii_case("auto") {
        return GridPlacement::Auto;
    }
    if let Some(rest) = strip_prefix_ci(s, "span") {
        let rest_trim = rest.trim();
        if let Ok(n) = rest_trim.parse::<u16>() {
            return GridPlacement::from_span(n.max(1));
        }
        return GridPlacement::from_span(1);
    }
    if let Ok(line) = s.parse::<i16>() {
        if line != 0 {
            return GridPlacement::from_line_index(line);
        }
    }
    GridPlacement::Auto
}

/// Parse CSS `grid-column` / `grid-row` shorthand (`"1 / 3"`, `"2 / span 2"`, `"span 3"`, `"2"`).
pub fn parse_grid_line(input: &str) -> Line<GridPlacement> {
    let s = input.trim();
    if let Some(slash) = s.find('/') {
        let start = parse_grid_placement(&s[..slash]);
        let end = parse_grid_placement(&s[slash + 1..]);
        Line { start, end }
    } else {
        Line {
            start: parse_grid_placement(s),
            end: GridPlacement::Auto,
        }
    }
}

/// Parse CSS `grid-auto-flow` string (`"row"`, `"column"`, `"row dense"`, `"column dense"`, `"dense"`).
pub fn parse_grid_auto_flow(input: &str) -> Option<GridAutoFlow> {
    let mut is_col = false;
    let mut is_dense = false;
    let mut saw_any = false;
    for part in input.split_whitespace() {
        saw_any = true;
        if part.eq_ignore_ascii_case("column") || part.eq_ignore_ascii_case("col") {
            is_col = true;
        } else if part.eq_ignore_ascii_case("row") {
            is_col = false;
        } else if part.eq_ignore_ascii_case("dense") {
            is_dense = true;
        } else {
            return None;
        }
    }
    if !saw_any {
        return None;
    }
    Some(match (is_col, is_dense) {
        (false, false) => GridAutoFlow::Row,
        (true, false) => GridAutoFlow::Column,
        (false, true) => GridAutoFlow::RowDense,
        (true, true) => GridAutoFlow::ColumnDense,
    })
}

fn parse_repeat_expr(tok: &str, basis: &CssBasis) -> Option<TrackSizingFunction> {
    let inner = strip_func_ci(tok, "repeat")?;
    let (rep_str, tracks_str) = split_first_comma_top_level(inner)?;
    let rep_trim = rep_str.trim();
    let repetition = if rep_trim.eq_ignore_ascii_case("auto-fill") {
        GridTrackRepetition::AutoFill
    } else if rep_trim.eq_ignore_ascii_case("auto-fit") {
        GridTrackRepetition::AutoFit
    } else if let Ok(n) = rep_trim.parse::<u16>() {
        if n == 0 {
            return None;
        }
        GridTrackRepetition::Count(n)
    } else {
        return None;
    };

    let mut tracks = Vec::new();
    for sub in split_top_level_tracks(tracks_str) {
        if let Some(nr) = parse_non_repeated_track(sub, basis) {
            tracks.push(nr);
        }
    }
    if tracks.is_empty() {
        return None;
    }
    Some(TrackSizingFunction::Repeat(repetition, tracks))
}

fn parse_non_repeated_track(tok: &str, basis: &CssBasis) -> Option<NonRepeatedTrackSizingFunction> {
    let s = tok.trim();
    if s.is_empty() {
        return None;
    }

    if let Some(inner) = strip_func_ci(s, "minmax") {
        let (min_s, max_s) = split_first_comma_top_level(inner)?;
        let min_fn = parse_min_track(min_s, basis)?;
        let max_fn = parse_max_track(max_s, basis)?;
        return Some(NonRepeatedTrackSizingFunction {
            min: min_fn,
            max: max_fn,
        });
    }

    if let Some(inner) = strip_func_ci(s, "fit-content") {
        let lp = parse_length_percentage(inner.trim(), basis)?;
        return Some(NonRepeatedTrackSizingFunction {
            min: MinTrackSizingFunction::AUTO,
            max: MaxTrackSizingFunction::FitContent(lp),
        });
    }

    if s.eq_ignore_ascii_case("auto") {
        return Some(NonRepeatedTrackSizingFunction::AUTO);
    }
    if s.eq_ignore_ascii_case("min-content") {
        return Some(NonRepeatedTrackSizingFunction {
            min: MinTrackSizingFunction::MinContent,
            max: MaxTrackSizingFunction::MinContent,
        });
    }
    if s.eq_ignore_ascii_case("max-content") {
        return Some(NonRepeatedTrackSizingFunction {
            min: MinTrackSizingFunction::MaxContent,
            max: MaxTrackSizingFunction::MaxContent,
        });
    }

    // NativeScript `*` or `2*` shorthand -> CSS `1fr` / `2fr`
    if let Some(num) = s.strip_suffix('*') {
        let n = num.trim();
        let val = if n.is_empty() {
            1.0
        } else {
            n.parse::<f32>().ok()?.max(0.0)
        };
        return Some(NonRepeatedTrackSizingFunction::from_flex(val));
    }

    // CSS `<number>fr`
    if let Some(num) = strip_suffix_ci(s, "fr") {
        let val = num.trim().parse::<f32>().ok()?.max(0.0);
        return Some(NonRepeatedTrackSizingFunction::from_flex(val));
    }

    // Fixed length or percentage (supports px, dp, rem, em, vw, vh, calc, %)
    if let Some(lp) = parse_length_percentage(s, basis) {
        return Some(match lp {
            LengthPercentage::Length(v) => NonRepeatedTrackSizingFunction::from_length(v),
            LengthPercentage::Percent(p) => NonRepeatedTrackSizingFunction::from_percent(p),
        });
    }

    None
}

fn parse_min_track(tok: &str, basis: &CssBasis) -> Option<MinTrackSizingFunction> {
    let s = tok.trim();
    if s.eq_ignore_ascii_case("auto") {
        return Some(MinTrackSizingFunction::Auto);
    }
    if s.eq_ignore_ascii_case("min-content") {
        return Some(MinTrackSizingFunction::MinContent);
    }
    if s.eq_ignore_ascii_case("max-content") {
        return Some(MinTrackSizingFunction::MaxContent);
    }
    parse_length_percentage(s, basis).map(MinTrackSizingFunction::Fixed)
}

fn parse_max_track(tok: &str, basis: &CssBasis) -> Option<MaxTrackSizingFunction> {
    let s = tok.trim();
    if s.eq_ignore_ascii_case("auto") {
        return Some(MaxTrackSizingFunction::Auto);
    }
    if s.eq_ignore_ascii_case("min-content") {
        return Some(MaxTrackSizingFunction::MinContent);
    }
    if s.eq_ignore_ascii_case("max-content") {
        return Some(MaxTrackSizingFunction::MaxContent);
    }
    if let Some(inner) = strip_func_ci(s, "fit-content") {
        return parse_length_percentage(inner.trim(), basis).map(MaxTrackSizingFunction::FitContent);
    }
    if let Some(num) = s.strip_suffix('*') {
        let n = num.trim();
        let val = if n.is_empty() {
            1.0
        } else {
            n.parse::<f32>().ok()?.max(0.0)
        };
        return Some(MaxTrackSizingFunction::Fraction(val));
    }
    if let Some(num) = strip_suffix_ci(s, "fr") {
        let val = num.trim().parse::<f32>().ok()?.max(0.0);
        return Some(MaxTrackSizingFunction::Fraction(val));
    }
    parse_length_percentage(s, basis).map(MaxTrackSizingFunction::Fixed)
}

fn parse_length_percentage(tok: &str, basis: &CssBasis) -> Option<LengthPercentage> {
    let s = tok.trim();
    if let Some(lv) = parse_css_length(s, basis) {
        return match lv {
            CssLengthValue::Px(v) => Some(LengthPercentage::Length(v.max(0.0))),
            CssLengthValue::Percent(p) => Some(LengthPercentage::Percent(p.max(0.0))),
            CssLengthValue::Calc { px, pct } => {
                if pct.abs() < 1e-6 {
                    Some(LengthPercentage::Length(px.max(0.0)))
                } else if px.abs() < 1e-6 {
                    Some(LengthPercentage::Percent(pct.max(0.0)))
                } else if basis.vw > 0.0 {
                    Some(LengthPercentage::Length((basis.vw * pct + px).max(0.0)))
                } else {
                    Some(LengthPercentage::Percent(pct.max(0.0)))
                }
            }
            _ => None,
        };
    }
    None
}

/// Splits track tokens by top-level whitespace or commas (respecting parentheses nesting).
/// Also skips CSS `[line-name]` bracketed line names cleanly.
fn split_top_level_tracks(input: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let bytes = input.as_bytes();
    let mut i = 0;
    let n = bytes.len();

    while i < n {
        // Skip whitespace and top-level commas
        while i < n && (bytes[i].is_ascii_whitespace() || bytes[i] == b',') {
            i += 1;
        }
        if i >= n {
            break;
        }
        // Skip optional CSS bracketed line names like `[header-start]`
        if bytes[i] == b'[' {
            while i < n && bytes[i] != b']' {
                i += 1;
            }
            if i < n {
                i += 1;
            }
            continue;
        }

        let start = i;
        let mut depth: u32 = 0;
        while i < n {
            let b = bytes[i];
            if b == b'(' {
                depth += 1;
            } else if b == b')' {
                depth = depth.saturating_sub(1);
            } else if depth == 0 && (b.is_ascii_whitespace() || b == b',' || b == b'[') {
                break;
            }
            i += 1;
        }
        if i > start {
            out.push(&input[start..i]);
        }
    }
    out
}

fn split_first_comma_top_level(input: &str) -> Option<(&str, &str)> {
    let bytes = input.as_bytes();
    let mut depth: u32 = 0;
    for (i, &b) in bytes.iter().enumerate() {
        match b {
            b'(' => depth += 1,
            b')' => depth = depth.saturating_sub(1),
            b',' if depth == 0 => return Some((&input[..i], &input[i + 1..])),
            _ => {}
        }
    }
    None
}

fn strip_func_ci<'a>(input: &'a str, name: &str) -> Option<&'a str> {
    let s = input.trim();
    let rest = strip_prefix_ci(s, name)?.trim_start();
    let rest = rest.strip_prefix('(')?;
    let inner = rest.strip_suffix(')')?;
    Some(inner)
}

fn strip_prefix_ci<'a>(s: &'a str, prefix: &str) -> Option<&'a str> {
    if s.len() >= prefix.len() && s[..prefix.len()].eq_ignore_ascii_case(prefix) {
        Some(&s[prefix.len()..])
    } else {
        None
    }
}

fn strip_suffix_ci<'a>(s: &'a str, suffix: &str) -> Option<&'a str> {
    if s.len() >= suffix.len() && s[s.len() - suffix.len()..].eq_ignore_ascii_case(suffix) {
        Some(&s[..s.len() - suffix.len()])
    } else {
        None
    }
}

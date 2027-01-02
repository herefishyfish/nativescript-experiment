use crate::engine::MasonEngine;
use crate::types::*;

use super::assert_approx;

#[test]
fn test_css_color_level4_all_formats() {
    use crate::css::color::{parse_css_color, resolve_color, ParsedColor};

    assert_eq!(parse_css_color("transparent"), Some(ParsedColor::Rgba(0x0000_0000)));
    assert_eq!(parse_css_color("currentColor"), Some(ParsedColor::CurrentColor));
    assert_eq!(resolve_color(ParsedColor::CurrentColor, 0x1122_33FF), 0x1122_33FF);

    // Named CSS colors (via csscolorparser)
    assert_eq!(parse_css_color("rebeccapurple"), Some(ParsedColor::Rgba(0x6633_99FF)));
    assert_eq!(parse_css_color("cornflowerblue"), Some(ParsedColor::Rgba(0x6495_EDFF)));
    assert_eq!(parse_css_color("papayawhip"), Some(ParsedColor::Rgba(0xFFEF_D5FF)));

    // Hex (#rgb, #rgba, #rrggbb, #rrggbbaa)
    assert_eq!(parse_css_color("#f0a"), Some(ParsedColor::Rgba(0xFF00_AAFF)));
    assert_eq!(parse_css_color("#11223380"), Some(ParsedColor::Rgba(0x1122_3380)));

    // Legacy & modern rgb/rgba/hsl/hwb
    assert_eq!(parse_css_color("rgb(255, 128, 0)"), Some(ParsedColor::Rgba(0xFF80_00FF)));
    assert_eq!(parse_css_color("rgb(255 0 128 / 50%)"), Some(ParsedColor::Rgba(0xFF00_8080)));
    assert_eq!(parse_css_color("hsl(120deg 100% 50%)"), Some(ParsedColor::Rgba(0x00FF_00FF)));
    assert_eq!(parse_css_color("hwb(0 0% 0%)"), Some(ParsedColor::Rgba(0xFF00_00FF)));

    // CSS Color 4 perceptual spaces: lab(), lch(), oklab(), oklch()
    assert!(matches!(parse_css_color("lab(50% 40 59.5)"), Some(ParsedColor::Rgba(_))));
    assert!(matches!(parse_css_color("lch(52.2% 72.2 50)"), Some(ParsedColor::Rgba(_))));
    assert!(matches!(parse_css_color("oklab(59% 0.1 0.1)"), Some(ParsedColor::Rgba(_))));
    assert!(matches!(parse_css_color("oklch(60% 0.15 50)"), Some(ParsedColor::Rgba(_))));
}

#[test]
fn test_css_visual_gradients_shadows_filters_clip_transform_borders_typography() {
    use crate::css::visual::*;

    let mut eng = MasonEngine::new(16);
    eng.set_viewport_basis(1280.0, 720.0, 16.0, 1.0);
    eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);

    // Order-independent currentColor + comments + !important
    let css = r#"
        /* hero card */
        background-color: #102030ff !important;
        background-image: linear-gradient(to top right, #ff0000 0%, #00ff00, #0000ff 100%),
                          radial-gradient(circle at 25% 75%, white, black);
        background-clip: padding-box;
        background-size: cover;
        border-top: 2px solid currentColor;
        border-right: 4px dashed #00ff00;
        border-bottom: 3px dotted rebeccapurple;
        border-left: 1px double #ffffff;
        border-radius: 10px 20px / 5px 15px;
        box-shadow: 2px 4px 8px 1px rgba(0, 0, 0, 0.5), inset 0 1px 2px currentColor;
        filter: blur(4px) brightness(120%) hue-rotate(90deg) drop-shadow(2px 3px 5px #000);
        backdrop-filter: blur(12px) saturate(1.5);
        clip-path: inset(10px 20px round 8px);
        transform: translate(10px, 20px) scale(2, 3);
        transform-origin: 25% 75%;
        opacity: 0.85;
        mix-blend-mode: multiply;
        pointer-events: none;
        cursor: pointer;
        object-fit: cover;
        object-position: left bottom;
        list-style: square inside;
        color: #ff8800;
        font-size: 1.5rem;
        font-weight: bold;
        font-style: italic;
        font-stretch: condensed;
        line-height: 1.4;
        letter-spacing: 0.5px;
        word-spacing: 2px;
        text-align: center;
        text-decoration: underline line-through wavy #00aaff 2px;
        text-transform: uppercase;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-wrap: balance;
        text-indent: 16px;
        -webkit-line-clamp: 3;
        vertical-align: middle;
        caret-color: currentColor;
        font-variant-numeric: tabular-nums slashed-zero;
        text-shadow: 1px 2px 3px #00000080, 0 0 4px currentColor;
    "#;

    assert_eq!(eng.apply_css_block(1, css), NS_MASON_OK);
    let v = eng.get_visual_style(1).unwrap();

    assert_eq!(v.background_color, 0x1020_30FF);
    assert_eq!(v.background_clip, BG_CLIP_PADDING_BOX);
    assert_eq!(v.background_size_mode, BG_SIZE_COVER);

    // Gradients (2 layers, linear angle = 45deg, interpolated middle stop = 0.5, radial circle at 0.25, 0.75)
    assert_eq!(v.gradient_count, 2);
    assert_eq!(v.gradients[0].kind, GRADIENT_LINEAR);
    assert_approx(v.gradients[0].angle_deg, 45.0, "to top right");
    assert_eq!(v.gradients[0].stop_count, 3);
    assert_approx(v.gradients[0].stops[1].position, 0.5, "interpolated stop");
    assert_eq!(v.gradients[1].kind, GRADIENT_RADIAL);
    assert_eq!(v.gradients[1].shape, 1); // circle
    assert_approx(v.gradients[1].center_x, 0.25, "radial cx");
    assert_approx(v.gradients[1].center_y, 0.75, "radial cy");

    // Per-side borders & elliptical radius
    assert_eq!(v.border.width, [2.0, 4.0, 3.0, 1.0]);
    assert_eq!(v.border.style, [BORDER_STYLE_SOLID, BORDER_STYLE_DASHED, BORDER_STYLE_DOTTED, BORDER_STYLE_DOUBLE]);
    assert_eq!(v.border.color[0], 0xFF88_00FF); // resolved currentColor!
    assert_eq!(v.border.color[2], 0x6633_99FF); // rebeccapurple
    assert_eq!(v.border.radius_x, [10.0, 20.0, 10.0, 20.0]);
    assert_eq!(v.border.radius_y, [5.0, 15.0, 5.0, 15.0]);

    // Box shadows (including inset + currentColor)
    assert_eq!(v.box_shadow_count, 2);
    assert_eq!(v.box_shadows[0].inset, 0);
    assert_approx(v.box_shadows[0].blur, 8.0, "shadow0 blur");
    assert_approx(v.box_shadows[0].spread, 1.0, "shadow0 spread");
    assert_eq!(v.box_shadows[1].inset, 1);
    assert_eq!(v.box_shadows[1].color_rgba, 0xFF88_00FF);

    // Filters & backdrop-filters
    assert_eq!(v.filter_count, 4);
    assert_eq!(v.filters[0].kind, FILTER_BLUR);
    assert_approx(v.filters[0].value, 4.0, "blur");
    assert_eq!(v.filters[1].kind, FILTER_BRIGHTNESS);
    assert_approx(v.filters[1].value, 1.2, "brightness");
    assert_eq!(v.filters[2].kind, FILTER_HUE_ROTATE);
    assert_approx(v.filters[2].value, 90.0, "hue-rotate");
    assert_eq!(v.filters[3].kind, FILTER_DROP_SHADOW);
    assert_approx(v.filters[3].aux_blur, 5.0, "drop-shadow blur");
    assert_eq!(v.backdrop_filter_count, 2);
    assert_eq!(v.backdrop_filters[0].kind, FILTER_BLUR);
    assert_approx(v.backdrop_filters[0].value, 12.0, "backdrop blur");
    assert_eq!(v.backdrop_filters[1].kind, FILTER_SATURATE);
    assert_approx(v.backdrop_filters[1].value, 1.5, "backdrop saturate");

    // Clip-path inset
    assert_eq!(v.clip_path.kind, CLIP_PATH_INSET);
    assert_eq!(&v.clip_path.params[..4], &[10.0, 20.0, 10.0, 20.0]);
    assert_approx(v.clip_path.round_radius, 8.0, "inset round");

    // Transform matrix: translate(10, 20) * scale(2, 3) => [2, 0, 0, 3, 10, 20]
    assert_eq!(v.transform.has_transform, 1);
    assert_approx(v.transform.matrix[0], 2.0, "mat a");
    assert_approx(v.transform.matrix[3], 3.0, "mat d");
    assert_approx(v.transform.matrix[4], 10.0, "mat tx");
    assert_approx(v.transform.matrix[5], 20.0, "mat ty");
    assert_approx(v.transform.origin_x, 0.25, "origin x");
    assert_approx(v.transform.origin_y, 0.75, "origin y");

    // Misc visual & Typography
    assert!((v.opacity - 0.85).abs() < 1e-4);
    assert_eq!(v.mix_blend_mode, 1); // multiply
    assert_eq!(v.pointer_events, 1); // none
    assert_eq!(v.cursor, 2); // pointer
    assert_eq!(v.object_fit, 2); // cover
    assert_approx(v.object_pos_x, 0.0, "obj pos left");
    assert_approx(v.object_pos_y, 1.0, "obj pos bottom");
    assert_eq!(v.list_style_type, 2); // square
    assert_eq!(v.list_style_position, 1); // inside

    assert_eq!(v.text.color, 0xFF88_00FF);
    assert_approx(v.text.font_size, 24.0, "1.5rem");
    assert_eq!(v.text.font_weight, 700);
    assert_eq!(v.text.font_style, 1);
    assert_eq!(v.text.font_stretch, 75);
    assert_approx(v.text.line_height, 1.4, "line-height");
    assert_eq!(v.text.line_height_is_px, 0);
    assert_eq!(v.text.decoration_line, TEXT_DECO_UNDERLINE | TEXT_DECO_LINE_THROUGH);
    assert_eq!(v.text.decoration_style, 4); // wavy
    assert_eq!(v.text.decoration_color, 0x00AA_FFFF);
    assert_approx(v.text.decoration_thickness, 2.0, "deco thickness");
    assert_eq!(v.text.text_transform, 2); // uppercase
    assert_eq!(v.text.text_overflow, 1); // ellipsis
    assert_eq!(v.text.white_space, 1); // nowrap
    assert_eq!(v.text.text_wrap, 2); // balance
    assert_approx(v.text.text_indent, 16.0, "text-indent");
    assert_eq!(v.text.line_clamp, 3);
    assert_eq!(v.text.vertical_align, 2); // middle
    assert_eq!(v.text.caret_color, 0xFF88_00FF);
    assert_eq!(v.text.font_variant_numeric, (1 << 0) | (1 << 3));
    assert_eq!(v.text.text_shadow_count, 2);
    assert_eq!(v.text.text_shadows[1].color_rgba, 0xFF88_00FF);

    // Conic gradient & polygon clip-path
    eng.apply_css_block(
        1,
        "background-image: repeating-conic-gradient(from 45deg at 50% 50%, red 0deg, blue 180deg); clip-path: polygon(50% 0%, 100% 100%, 0% 100%);",
    );
    let v2 = eng.get_visual_style(1).unwrap();
    assert_eq!(v2.gradients[0].kind, GRADIENT_CONIC);
    assert_eq!(v2.gradients[0].repeating, 1);
    assert_approx(v2.gradients[0].angle_deg, 45.0, "conic from 45deg");
    assert_eq!(v2.clip_path.kind, CLIP_PATH_POLYGON);
    assert_eq!(v2.clip_path.point_count, 3);
    assert_eq!(v2.clip_path.points_is_pct, 1);
}

#[test]
fn test_css_color_mix_spaces_normalization_premul_nested_and_currentcolor() {
    use crate::css::color::{parse_and_resolve_color, parse_css_color, ParsedColor};

    // Verify modern CSS Color 4 formats (hex3/4/6/8, rgb/hsl/hwb/oklab/oklch with `/ a`)
    assert_eq!(parse_css_color("#f0a"), Some(ParsedColor::Rgba(0xFF00_AAFF)));
    assert_eq!(parse_css_color("#f0a8"), Some(ParsedColor::Rgba(0xFF00_AA88)));
    assert_eq!(parse_css_color("#ff00aa"), Some(ParsedColor::Rgba(0xFF00_AAFF)));
    assert_eq!(parse_css_color("#ff00aa80"), Some(ParsedColor::Rgba(0xFF00_AA80)));
    assert_eq!(
        parse_css_color("hsl(120 100% 50% / 50%)"),
        Some(ParsedColor::Rgba(0x00FF_0080))
    );
    assert!(matches!(
        parse_css_color("oklch(0.6 0.15 50 / 0.5)"),
        Some(ParsedColor::Rgba(c)) if (c & 0xFF) == 0x80
    ));
    assert!(matches!(
        parse_css_color("oklab(0.59 0.1 0.1 / 50%)"),
        Some(ParsedColor::Rgba(c)) if (c & 0xFF) == 0x80
    ));
    assert!(matches!(
        parse_css_color("hwb(120deg 0% 0% / 0.5)"),
        Some(ParsedColor::Rgba(c)) if (c & 0xFF) == 0x80
    ));

    // srgb equal mix (both percentages omitted -> 50% / 50%)
    assert_eq!(
        parse_css_color("color-mix(in srgb, #ff0000, #0000ff)"),
        Some(ParsedColor::Rgba(0x8000_80FF))
    );
    // srgb one percentage omitted (25% / 75%) & reversed `<p>% <color>` order
    assert_eq!(
        parse_css_color("color-mix(in srgb, red 25%, blue)"),
        Some(ParsedColor::Rgba(0x4000_BFFF))
    );
    assert_eq!(
        parse_css_color("color-mix(in srgb, 25% red, blue)"),
        Some(ParsedColor::Rgba(0x4000_BFFF))
    );
    assert_eq!(
        parse_css_color("color-mix(in srgb, red, 75% blue)"),
        Some(ParsedColor::Rgba(0x4000_BFFF))
    );

    // Percentage sum < 100%: alpha multiplier = sum (0.2 + 0.2 = 0.4 -> 0x66)
    assert_eq!(
        parse_css_color("color-mix(in srgb, red 20%, blue 20%)"),
        Some(ParsedColor::Rgba(0x8000_8066))
    );
    // Percentage sum > 100%: normalized weights (60/120 = 50%), alpha = 1.0
    assert_eq!(
        parse_css_color("color-mix(in srgb, red 60%, blue 60%)"),
        Some(ParsedColor::Rgba(0x8000_80FF))
    );
    // Both 0% -> invalid per CSS Color 5
    assert_eq!(parse_css_color("color-mix(in srgb, red 0%, blue 0%)"), None);

    // Premultiplied alpha: mixing pure red 40% with transparent stays pure red at 40% alpha!
    assert_eq!(
        parse_css_color("color-mix(in srgb, #ff0000 40%, transparent)"),
        Some(ParsedColor::Rgba(0xFF00_0066))
    );

    // srgb-linear: linear 0.5 -> sRGB ~0.7354 -> 0xBC (brighter than sRGB 0x80)
    assert_eq!(
        parse_css_color("color-mix(in srgb-linear, #ffffff, #000000)"),
        Some(ParsedColor::Rgba(0xBCBC_BCFF))
    );

    // hsl shorter vs longer hue interpolation (red=0deg, lime=120deg)
    assert_eq!(
        parse_css_color("color-mix(in hsl, #ff0000, #00ff00)"),
        Some(ParsedColor::Rgba(0xFFFF_00FF)) // 60deg yellow
    );
    assert_eq!(
        parse_css_color("color-mix(in hsl longer hue, #ff0000, #00ff00)"),
        Some(ParsedColor::Rgba(0x0000_FFFF)) // 240deg blue
    );

    // oklch & oklab interpolation + achromatic powerless hue carry-forward
    let oklch_rb = parse_and_resolve_color("color-mix(in oklch, red, blue)", 0x0000_00FF).unwrap();
    let oklch_rb_long =
        parse_and_resolve_color("color-mix(in oklch longer hue, red, blue)", 0x0000_00FF).unwrap();
    // Shorter hue between red (~29deg) & blue (~264deg) goes through magenta (high R & B, low G)
    let r_short = (oklch_rb >> 24) & 0xFF;
    let g_short = (oklch_rb >> 16) & 0xFF;
    let b_short = (oklch_rb >> 8) & 0xFF;
    assert!(r_short > g_short && b_short > g_short, "oklch shorter red+blue should be magenta/purple, got #{oklch_rb:08x}");
    // Longer hue goes through green (higher G)
    let g_long = (oklch_rb_long >> 16) & 0xFF;
    assert!(g_long > g_short, "oklch longer hue red+blue should pass through green, got #{oklch_rb_long:08x}");

    let oklab_mix = parse_and_resolve_color("color-mix(in oklab, #ff0000, #0000ff)", 0x0000_00FF).unwrap();
    assert_eq!(oklab_mix & 0xFF, 0xFF);

    // Achromatic carry-forward: mixing blue with white in oklch stays bluish (B > R and B > G)
    let oklch_bw = parse_and_resolve_color("color-mix(in oklch, #0000ff 50%, #ffffff)", 0x0000_00FF).unwrap();
    let r_bw = (oklch_bw >> 24) & 0xFF;
    let b_bw = (oklch_bw >> 8) & 0xFF;
    assert!(b_bw > r_bw, "oklch blue+white must carry forward blue hue, got #{oklch_bw:08x}");

    // Nested color-mix()
    let nested = parse_and_resolve_color(
        "color-mix(in srgb, color-mix(in srgb, #ff0000, #00ff00), #0000ff)",
        0x0000_00FF,
    )
    .unwrap();
    // (128, 128, 0) mixed 50% with (0, 0, 255) -> (64, 64, 128) = 0x4040_80FF
    assert_eq!(nested, 0x4040_80FF);

    // currentColor resolution inside color-mix() & inside CSS declaration block (order-independent!)
    assert_eq!(
        parse_and_resolve_color("color-mix(in srgb, currentColor 50%, #0000ff)", 0xFF00_00FF),
        Some(0x8000_80FF)
    );
    let mut eng = MasonEngine::new(8);
    eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
    eng.apply_css_block(
        1,
        "background-color: color-mix(in srgb, currentColor 50%, #0000ff); \
         background-image: radial-gradient(color-mix(in srgb, currentColor 50%, white), color-mix(in oklch, red 30%, blue)), \
                           linear-gradient(90deg, color-mix(in srgb, #ff0000 50%, #0000ff) 0%, transparent 100%); \
         color: #ff0000;",
    );
    let v = eng.get_visual_style(1).unwrap();
    assert_eq!(v.background_color, 0x8000_80FF);
    assert_eq!(v.gradient_count, 2);
    assert_eq!(v.gradients[0].kind, crate::css::visual::GRADIENT_RADIAL);
    assert_eq!(v.gradients[0].stop_count, 2);
    assert_eq!(v.gradients[0].stops[0].color_rgba, 0xFF80_80FF);
    assert_eq!(v.gradients[1].kind, crate::css::visual::GRADIENT_LINEAR);
    assert_eq!(v.gradients[1].stops[0].color_rgba, 0x8000_80FF);
    assert_eq!(v.gradients[1].stops[1].color_rgba, 0x0000_0000);
}

#[test]
fn test_css_calc_everywhere_outline_bg_repeat_position_user_select_and_abi_offsets() {
    use crate::css::visual::*;

    // Pin ABI size & every struct field offset to match ns_mason.h / NsMasonV2WinUI.cs / ns_mason_v2_jni.c
    assert_eq!(core::mem::size_of::<NsVisualStyle>(), 952);
    assert_eq!(core::mem::offset_of!(NsVisualStyle, border), 44);
    assert_eq!(core::mem::offset_of!(NsVisualStyle, gradients), 116);
    assert_eq!(core::mem::offset_of!(NsVisualStyle, box_shadows), 348);
    assert_eq!(core::mem::offset_of!(NsVisualStyle, filters), 444);
    assert_eq!(core::mem::offset_of!(NsVisualStyle, backdrop_filters), 588);
    assert_eq!(core::mem::offset_of!(NsVisualStyle, clip_path), 636);
    assert_eq!(core::mem::offset_of!(NsVisualStyle, transform), 804);
    assert_eq!(core::mem::offset_of!(NsVisualStyle, text), 848);

    let mut eng = MasonEngine::new(16);
    eng.set_viewport_basis(1000.0, 500.0, 16.0, 1.0);
    eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
    eng.apply_css_block(
        1,
        "display: flex; width: 400px; height: 200px; \
         gap: calc(1rem - 6px) clamp(12px, 2vw, 30px); \
         padding: min(20px, 1rem) max(8px, 1rem);",
    );

    // Child with calc/min/max/clamp in width, height, margin, inset, font-size (including 1.5em no-double-scale!)
    // plus outline (must NOT change layout width!), background-position, background-repeat, user-select
    eng.create_node(2, LayoutMode::CssBlock, NS_MASON_NODE_HAS_PAINT);
    eng.apply_css_block(
        2,
        "width: calc(50% - 20px); height: clamp(30px, 10vh, 60px); \
         margin: calc(4px + 6px); font-size: 1.5em; \
         outline: 3px dashed #3b82f6; outline-offset: 2px; \
         background-image: radial-gradient(circle, #ff0000, #0000ff); \
         background-position: 25% 75%; background-repeat: no-repeat; \
         user-select: none;",
    );
    eng.append_child(1, 2);

    eng.compute_layout(1, 1000.0, 500.0);
    let r2 = eng.get_rect(2).unwrap();
    // Parent width=400 -> calc(50% - 20px) = 180px (outline does NOT add to box width!)
    assert_approx(r2.width, 180.0, "calc(50% - 20px) without outline affecting layout");
    // 10vh of 500 = 50 -> clamp(30, 50, 60) = 50px
    assert_approx(r2.height, 50.0, "clamp(30px, 10vh, 60px)");
    // Padding left = max(8, 16) = 16, margin left = 10 -> x = 26
    assert_approx(r2.x, 26.0, "padding max() + margin calc()");

    let v2 = eng.get_visual_style(2).unwrap();
    // 1.5em from default 16px = 24px (must NOT double-multiply to 36px!)
    assert_approx(v2.text.font_size, 24.0, "font-size: 1.5em single-scaled");
    assert_eq!(v2.outline_style, BORDER_STYLE_DASHED);
    assert_ne!(v2.visual_flags & NS_MASON_VISUAL_HAS_OUTLINE, 0);
    assert_eq!(v2.background_repeat, BG_REPEAT_NO_REPEAT);
    assert_eq!(v2.user_select, USER_SELECT_NONE);
    assert_approx(v2.gradients[0].center_x, 0.25, "background-position x");
    assert_approx(v2.gradients[0].center_y, 0.75, "background-position y");

    // Clearing outline: none clears HAS_OUTLINE flag
    eng.apply_css_block(2, "outline: none; background-repeat: repeat no-repeat; -webkit-user-select: text;");
    let v2b = eng.get_visual_style(2).unwrap();
    assert_eq!(v2b.outline_style, BORDER_STYLE_NONE);
    assert_eq!(v2b.visual_flags & NS_MASON_VISUAL_HAS_OUTLINE, 0);
    assert_eq!(v2b.background_repeat, BG_REPEAT_REPEAT_X);
    assert_eq!(v2b.user_select, USER_SELECT_TEXT);
}

#include "NsDesktopEngine.h"

#include <algorithm>
#include <cctype>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <limits>

namespace ns::desktop {

bool NsDesktopEngine::isNodeCollapsed(const NsDesktopNode& node) const {
  return node.visibility == 2 || node.display == 2;
}

float NsDesktopEngine::resolveDim(const DimValue& dim, float parentAvail, bool& isExplicit) {
  if (dim.unit == UNIT_POINTS && std::isfinite(dim.value) && dim.value >= 0.0f) {
    isExplicit = true;
    return dim.value;
  }
  if (dim.unit == UNIT_PERCENT && std::isfinite(dim.value) && dim.value >= 0.0f) {
    if (std::isfinite(parentAvail) && parentAvail >= 0.0f) {
      isExplicit = true;
      // Accept both 0..1 fraction (compat) and 0..100 percent (kernel)
      float factor = (dim.value > 1.0f) ? (dim.value / 100.0f) : dim.value;
      return std::max(0.0f, parentAvail * factor);
    }
  }
  isExplicit = false;
  return 0.0f;
}

float NsDesktopEngine::clampMinMax(const NsDesktopNode& node, float val, bool isWidth, float parentAvail) {
  bool hasMin = false;
  float minV = resolveDim(isWidth ? node.styleMinWidth : node.styleMinHeight, parentAvail, hasMin);
  bool hasMax = false;
  float maxV = resolveDim(isWidth ? node.styleMaxWidth : node.styleMaxHeight, parentAvail, hasMax);
  float r = std::max(0.0f, val);
  if (hasMin && r < minV) r = minV;
  if (hasMax && r > maxV) r = maxV;
  return r;
}

std::vector<GridTrackSpec> NsDesktopEngine::parseGridTrackSpecs(const std::string& spec) {
  std::vector<GridTrackSpec> out;
  std::string token;
  auto flushToken = [&]() {
    size_t s = 0;
    while (s < token.size() && std::isspace(static_cast<unsigned char>(token[s]))) s++;
    size_t e = token.size();
    while (e > s && std::isspace(static_cast<unsigned char>(token[e - 1]))) e--;
    if (e <= s) {
      token.clear();
      return;
    }
    std::string t = token.substr(s, e - s);
    for (char& ch : t) ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));

    GridTrackSpec g;
    if (t == "auto") {
      g.unit = GridTrackUnit::Auto;
      g.value = 1.0f;
    } else if (t.find('*') != std::string::npos) {
      g.unit = GridTrackUnit::Star;
      std::string num;
      for (char c : t) {
        if (c != '*') num.push_back(c);
      }
      g.value = num.empty() ? 1.0f : std::max(0.0f, std::strtof(num.c_str(), nullptr));
      if (g.value <= 0.0f) g.value = 1.0f;
    } else {
      g.unit = GridTrackUnit::Pixel;
      g.value = std::max(0.0f, std::strtof(t.c_str(), nullptr));
    }
    out.push_back(g);
    token.clear();
  };

  for (char c : spec) {
    if (c == ',' || c == ' ' || c == '\t') {
      flushToken();
    } else {
      token.push_back(c);
    }
  }
  flushToken();
  return out;
}

NsTextMetrics NsDesktopEngine::measureNodeTextIntrinsic(const NsDesktopNode& node, float maxWidth) {
  NsTextMetrics m{0.0f, 0.0f};
  if (!backend_) {
    float fs = node.fontSize > 0.0f ? node.fontSize : 14.0f;
    m.width = std::max(1.0f, static_cast<float>(utf8::countCodepoints(node.text))) * fs * 0.56f;
    m.height = fs * 1.35f;
    if (node.text.empty() && node.kind == NodeKind::Text) m.width = 0.0f;
    return m;
  }

  std::string display;
  if (!node.text.empty()) {
    if (node.kind == NodeKind::Input && node.secure) {
      size_t count = utf8::countCodepoints(node.text);
      display.reserve(count * 3);
      for (size_t i = 0; i < count; ++i) display.append("\xe2\x80\xa2");
    } else {
      display = node.text;
    }
  } else if (!node.hint.empty()) {
    display = node.hint;
  } else {
    display = " ";
  }

  bool wrap = node.textWrap && std::isfinite(maxWidth) && maxWidth > 0.0f;
  NsTextStyle style = makeTextStyle(node);
  style.textWrap = wrap;
  style.verticalAlign = 0;

  m = backend_->textMeasurer().measureText(display, style, wrap ? maxWidth : -1.0f);
  if (node.text.empty() && node.kind == NodeKind::Text) {
    m.width = 0.0f;
  }
  return m;
}

void NsDesktopEngine::zeroSubtree(uint32_t nodeId) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  auto& n = it->second;
  n.measuredWidth = 0.0f;
  n.measuredHeight = 0.0f;
  n.x = 0.0f;
  n.y = 0.0f;
  n.width = 0.0f;
  n.height = 0.0f;
  auto childrenCopy = n.children;
  for (uint32_t cid : childrenCopy) {
    zeroSubtree(cid);
  }
}

void NsDesktopEngine::ensureLayoutUpToDate() {
  if (!layoutDirty_ || rootId_ == 0) return;
  runLayoutPass(clientWidthDip_, clientHeightDip_);
}

void NsDesktopEngine::runLayoutPass(float viewportW, float viewportH) {
  if (rootId_ == 0 || nodes_.find(rootId_) == nodes_.end()) {
    layoutDirty_ = false;
    return;
  }

  auto t0 = std::chrono::steady_clock::now();

  float vpW = std::max(0.0f, viewportW);
  float vpH = std::max(0.0f, viewportH);

  measureNode(rootId_, vpW, MeasureMode::Exactly, vpH, MeasureMode::Exactly);
  layoutNode(rootId_, 0.0f, 0.0f, vpW, vpH);

  auto t1 = std::chrono::steady_clock::now();
  lastLayoutMs_ = std::chrono::duration<double, std::milli>(t1 - t0).count();
  layoutDirty_ = false;
  dirty_ = true;
}

static float resolveMeasureSize(float desired, float avail, MeasureMode mode) {
  if (mode == MeasureMode::Exactly) return std::max(0.0f, avail);
  if (mode == MeasureMode::AtMost) return std::max(0.0f, std::min(desired, avail));
  return std::max(0.0f, desired);
}

void NsDesktopEngine::measureNode(
  uint32_t nodeId,
  float availW,
  MeasureMode wMode,
  float availH,
  MeasureMode hMode
) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;

  if (isNodeCollapsed(it->second)) {
    it->second.measuredWidth = 0.0f;
    it->second.measuredHeight = 0.0f;
    return;
  }

  if (it->second.manualFrame) {
    it->second.measuredWidth = std::max(0.0f, it->second.width);
    it->second.measuredHeight = std::max(0.0f, it->second.height);
    return;
  }

  // Resolve explicit style width/height relative to parent available space
  bool hasExpW = false, hasExpH = false;
  float expW = resolveDim(it->second.styleWidth, (wMode == MeasureMode::Unspecified) ? -1.0f : availW, hasExpW);
  float expH = resolveDim(it->second.styleHeight, (hMode == MeasureMode::Unspecified) ? -1.0f : availH, hasExpH);

  float effAvailW = availW;
  MeasureMode effWMode = wMode;
  if (hasExpW) {
    effAvailW = clampMinMax(it->second, expW, true, availW);
    effWMode = MeasureMode::Exactly;
  }
  float effAvailH = availH;
  MeasureMode effHMode = hMode;
  if (hasExpH) {
    effAvailH = clampMinMax(it->second, expH, false, availH);
    effHMode = MeasureMode::Exactly;
  }

  float border2 = it->second.borderWidth * 2.0f;
  float padX = it->second.padLeft + it->second.padRight + border2;
  float padY = it->second.padTop + it->second.padBottom + border2;
  float innerW = (effWMode == MeasureMode::Unspecified) ? 100000.0f : std::max(0.0f, effAvailW - padX);
  float innerH = (effHMode == MeasureMode::Unspecified) ? 100000.0f : std::max(0.0f, effAvailH - padY);

  LayoutKind lk = it->second.layoutKind;
  NodeKind nk = it->second.kind;
  auto children = it->second.children;

  float desiredW = padX;
  float desiredH = padY;

  if (lk == LayoutKind::Leaf || children.empty()) {
    switch (nk) {
      case NodeKind::Text: {
        float maxW = (effWMode == MeasureMode::Unspecified) ? -1.0f : innerW;
        NsTextMetrics tm = measureNodeTextIntrinsic(it->second, maxW);
        desiredW = tm.width + padX;
        desiredH = tm.height + padY;
        break;
      }
      case NodeKind::Button: {
        float bPadX = (it->second.padLeft + it->second.padRight) > 0.0f ? padX : (24.0f + border2);
        float bPadY = (it->second.padTop + it->second.padBottom) > 0.0f ? padY : (14.0f + border2);
        float maxW = (effWMode == MeasureMode::Unspecified) ? -1.0f : std::max(0.0f, effAvailW - bPadX);
        NsTextMetrics tm = measureNodeTextIntrinsic(it->second, maxW);
        desiredW = std::max(44.0f, tm.width + bPadX);
        desiredH = std::max(32.0f, tm.height + bPadY);
        break;
      }
      case NodeKind::Input: {
        float iPadX = (it->second.padLeft + it->second.padRight) > 0.0f ? padX : (20.0f + border2);
        float iPadY = (it->second.padTop + it->second.padBottom) > 0.0f ? padY : (14.0f + border2);
        NsTextMetrics tm = measureNodeTextIntrinsic(it->second, -1.0f);
        desiredW = std::max(140.0f, tm.width + iPadX);
        desiredH = std::max(36.0f, tm.height + iPadY);
        break;
      }
      case NodeKind::Switch:
        desiredW = 46.0f + padX;
        desiredH = 24.0f + padY;
        break;
      case NodeKind::Slider:
        desiredW = 160.0f + padX;
        desiredH = 28.0f + padY;
        break;
      case NodeKind::Progress:
        desiredW = 160.0f + padX;
        desiredH = 8.0f + padY;
        break;
      case NodeKind::ActivityIndicator:
        desiredW = 28.0f + padX;
        desiredH = 28.0f + padY;
        break;
      case NodeKind::Image: {
        if (it->second.imageDirty) {
          it->second.imageDirty = false;
          it->second.imageNaturalW = 0.0f;
          it->second.imageNaturalH = 0.0f;
          if (backend_ && !it->second.imageSrc.empty()) {
            backend_->measureImage(
              it->second.imageSrc, it->second.imageNaturalW, it->second.imageNaturalH);
          }
        }
        float nw = it->second.imageNaturalW > 0.0f ? it->second.imageNaturalW : 48.0f;
        float nh = it->second.imageNaturalH > 0.0f ? it->second.imageNaturalH : 48.0f;
        desiredW = nw + padX;
        desiredH = nh + padY;
        break;
      }
      default:
        desiredW = padX;
        desiredH = padY;
        break;
    }
  } else if (lk == LayoutKind::Content || lk == LayoutKind::Scroll) {
    bool isScroll = (lk == LayoutKind::Scroll);
    bool horizScroll = isScroll && (it->second.scrollOrientation == 1);
    float maxCW = 0.0f, maxCH = 0.0f;
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      float mH = cit->second.marginLeft + cit->second.marginRight;
      float mV = cit->second.marginTop + cit->second.marginBottom;
      MeasureMode cwMode = (isScroll && horizScroll) ? MeasureMode::Unspecified : effWMode;
      MeasureMode chMode = (isScroll && !horizScroll) ? MeasureMode::Unspecified : effHMode;
      if (cwMode == MeasureMode::Exactly && cit->second.hAlign != 0) cwMode = MeasureMode::AtMost;
      if (chMode == MeasureMode::Exactly && cit->second.vAlign != 0) chMode = MeasureMode::AtMost;
      float cwAvail = (cwMode == MeasureMode::Unspecified) ? 100000.0f : std::max(0.0f, innerW - mH);
      float chAvail = (chMode == MeasureMode::Unspecified) ? 100000.0f : std::max(0.0f, innerH - mV);
      measureNode(cid, cwAvail, cwMode, chAvail, chMode);
      auto& c = nodes_[cid];
      maxCW = std::max(maxCW, c.measuredWidth + mH);
      maxCH = std::max(maxCH, c.measuredHeight + mV);
    }
    if (isScroll) {
      nodes_[nodeId].contentWidth = maxCW;
      nodes_[nodeId].contentHeight = maxCH;
    }
    desiredW = maxCW + padX;
    desiredH = maxCH + padY;
  } else if (lk == LayoutKind::Stack) {
    bool horiz = (it->second.orientation == 1);
    float gap = horiz ? (it->second.columnGap > 0.0f ? it->second.columnGap : it->second.gap)
                      : (it->second.rowGap > 0.0f ? it->second.rowGap : it->second.gap);
    float mainTotal = 0.0f, crossMax = 0.0f;
    int visCount = 0;
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      float mH = cit->second.marginLeft + cit->second.marginRight;
      float mV = cit->second.marginTop + cit->second.marginBottom;
      MeasureMode cwMode = horiz ? MeasureMode::Unspecified
                                 : (effWMode == MeasureMode::Unspecified ? MeasureMode::Unspecified
                                    : (cit->second.hAlign == 0 ? effWMode : MeasureMode::AtMost));
      MeasureMode chMode = horiz ? (effHMode == MeasureMode::Unspecified ? MeasureMode::Unspecified
                                    : (cit->second.vAlign == 0 ? effHMode : MeasureMode::AtMost))
                                 : MeasureMode::Unspecified;
      float cwAvail = (cwMode == MeasureMode::Unspecified) ? 100000.0f : std::max(0.0f, innerW - mH);
      float chAvail = (chMode == MeasureMode::Unspecified) ? 100000.0f : std::max(0.0f, innerH - mV);
      measureNode(cid, cwAvail, cwMode, chAvail, chMode);
      auto& c = nodes_[cid];
      if (horiz) {
        mainTotal += c.measuredWidth + mH;
        crossMax = std::max(crossMax, c.measuredHeight + mV);
      } else {
        mainTotal += c.measuredHeight + mV;
        crossMax = std::max(crossMax, c.measuredWidth + mH);
      }
      visCount++;
    }
    if (visCount > 1) mainTotal += gap * static_cast<float>(visCount - 1);
    desiredW = (horiz ? mainTotal : crossMax) + padX;
    desiredH = (horiz ? crossMax : mainTotal) + padY;
  } else if (lk == LayoutKind::Grid) {
    auto rows = it->second.gridRows;
    auto cols = it->second.gridCols;
    if (rows.empty()) rows.push_back({GridTrackUnit::Star, 1.0f});
    if (cols.empty()) cols.push_back({GridTrackUnit::Star, 1.0f});
    float rGap = it->second.rowGap > 0.0f ? it->second.rowGap : it->second.gap;
    float cGap = it->second.columnGap > 0.0f ? it->second.columnGap : it->second.gap;
    int nR = static_cast<int>(rows.size());
    int nC = static_cast<int>(cols.size());
    std::vector<float> colW(static_cast<size_t>(nC), 0.0f);
    std::vector<float> rowH(static_cast<size_t>(nR), 0.0f);

    float starSumW = 0.0f, starSumH = 0.0f;
    for (int c = 0; c < nC; ++c) {
      if (cols[static_cast<size_t>(c)].unit == GridTrackUnit::Pixel) {
        colW[static_cast<size_t>(c)] = cols[static_cast<size_t>(c)].value;
      } else if (cols[static_cast<size_t>(c)].unit == GridTrackUnit::Star) {
        starSumW += cols[static_cast<size_t>(c)].value;
      }
    }
    for (int r = 0; r < nR; ++r) {
      if (rows[static_cast<size_t>(r)].unit == GridTrackUnit::Pixel) {
        rowH[static_cast<size_t>(r)] = rows[static_cast<size_t>(r)].value;
      } else if (rows[static_cast<size_t>(r)].unit == GridTrackUnit::Star) {
        starSumH += rows[static_cast<size_t>(r)].value;
      }
    }

    // Pass 1: measure children in auto columns/rows
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      int r = std::clamp(cit->second.gridRow, 0, nR - 1);
      int c = std::clamp(cit->second.gridCol, 0, nC - 1);
      int rs = std::clamp(cit->second.gridRowSpan, 1, nR - r);
      int cs = std::clamp(cit->second.gridColSpan, 1, nC - c);
      bool autoC = (cs == 1 && cols[static_cast<size_t>(c)].unit == GridTrackUnit::Auto);
      bool autoR = (rs == 1 && rows[static_cast<size_t>(r)].unit == GridTrackUnit::Auto);
      if (!autoC && !autoR) continue;
      float mH = cit->second.marginLeft + cit->second.marginRight;
      float mV = cit->second.marginTop + cit->second.marginBottom;
      float cwAvail = (cs == 1 && cols[static_cast<size_t>(c)].unit == GridTrackUnit::Pixel)
                        ? std::max(0.0f, colW[static_cast<size_t>(c)] - mH)
                        : (effWMode == MeasureMode::Unspecified ? 100000.0f : std::max(0.0f, innerW - mH));
      float chAvail = (rs == 1 && rows[static_cast<size_t>(r)].unit == GridTrackUnit::Pixel)
                        ? std::max(0.0f, rowH[static_cast<size_t>(r)] - mV)
                        : (effHMode == MeasureMode::Unspecified ? 100000.0f : std::max(0.0f, innerH - mV));
      MeasureMode cwM = (cs == 1 && cols[static_cast<size_t>(c)].unit == GridTrackUnit::Pixel)
                          ? MeasureMode::Exactly
                          : MeasureMode::AtMost;
      MeasureMode chM = (rs == 1 && rows[static_cast<size_t>(r)].unit == GridTrackUnit::Pixel)
                          ? MeasureMode::Exactly
                          : (autoR ? MeasureMode::Unspecified : MeasureMode::AtMost);
      measureNode(cid, cwAvail, cwM, chAvail, chM);
      auto& ch = nodes_[cid];
      if (autoC) colW[static_cast<size_t>(c)] = std::max(colW[static_cast<size_t>(c)], ch.measuredWidth + mH);
      if (autoR) rowH[static_cast<size_t>(r)] = std::max(rowH[static_cast<size_t>(r)], ch.measuredHeight + mV);
    }

    float usedW = cGap * static_cast<float>(std::max(0, nC - 1));
    float usedH = rGap * static_cast<float>(std::max(0, nR - 1));
    for (int c = 0; c < nC; ++c) {
      if (cols[static_cast<size_t>(c)].unit != GridTrackUnit::Star) usedW += colW[static_cast<size_t>(c)];
    }
    for (int r = 0; r < nR; ++r) {
      if (rows[static_cast<size_t>(r)].unit != GridTrackUnit::Star) usedH += rowH[static_cast<size_t>(r)];
    }

    if (starSumW > 0.0f && effWMode != MeasureMode::Unspecified) {
      float rem = std::max(0.0f, innerW - usedW);
      for (int c = 0; c < nC; ++c) {
        if (cols[static_cast<size_t>(c)].unit == GridTrackUnit::Star) {
          colW[static_cast<size_t>(c)] = rem * (cols[static_cast<size_t>(c)].value / starSumW);
        }
      }
    }
    if (starSumH > 0.0f && effHMode != MeasureMode::Unspecified) {
      float rem = std::max(0.0f, innerH - usedH);
      for (int r = 0; r < nR; ++r) {
        if (rows[static_cast<size_t>(r)].unit == GridTrackUnit::Star) {
          rowH[static_cast<size_t>(r)] = rem * (rows[static_cast<size_t>(r)].value / starSumH);
        }
      }
    }

    // Pass 2: measure all children in resolved columns to compute auto row heights accurately
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      int r = std::clamp(cit->second.gridRow, 0, nR - 1);
      int c = std::clamp(cit->second.gridCol, 0, nC - 1);
      int rs = std::clamp(cit->second.gridRowSpan, 1, nR - r);
      int cs = std::clamp(cit->second.gridColSpan, 1, nC - c);
      float cellW = cGap * static_cast<float>(std::max(0, cs - 1));
      for (int k = 0; k < cs; ++k) cellW += colW[static_cast<size_t>(c + k)];
      float cellH = rGap * static_cast<float>(std::max(0, rs - 1));
      for (int k = 0; k < rs; ++k) cellH += rowH[static_cast<size_t>(r + k)];
      float mH = cit->second.marginLeft + cit->second.marginRight;
      float mV = cit->second.marginTop + cit->second.marginBottom;
      bool rowIsAuto = (rs == 1 && rows[static_cast<size_t>(r)].unit == GridTrackUnit::Auto);
      bool colIsStarUnbound = (cols[static_cast<size_t>(c)].unit == GridTrackUnit::Star && effWMode == MeasureMode::Unspecified);
      bool rowIsStarUnbound = (rows[static_cast<size_t>(r)].unit == GridTrackUnit::Star && effHMode == MeasureMode::Unspecified);
      MeasureMode cwM = colIsStarUnbound ? MeasureMode::Unspecified
                        : (cit->second.hAlign == 0 ? MeasureMode::Exactly : MeasureMode::AtMost);
      MeasureMode chM = (rowIsAuto || rowIsStarUnbound) ? MeasureMode::Unspecified
                        : (cit->second.vAlign == 0 ? MeasureMode::Exactly : MeasureMode::AtMost);
      measureNode(cid, std::max(0.0f, cellW - mH), cwM, std::max(0.0f, cellH - mV), chM);
      auto& ch = nodes_[cid];
      if (rowIsAuto) rowH[static_cast<size_t>(r)] = std::max(rowH[static_cast<size_t>(r)], ch.measuredHeight + mV);
      if (colIsStarUnbound) colW[static_cast<size_t>(c)] = std::max(colW[static_cast<size_t>(c)], ch.measuredWidth + mH);
      if (rowIsStarUnbound) rowH[static_cast<size_t>(r)] = std::max(rowH[static_cast<size_t>(r)], ch.measuredHeight + mV);
    }

    float totalW = cGap * static_cast<float>(std::max(0, nC - 1));
    float totalH = rGap * static_cast<float>(std::max(0, nR - 1));
    for (float v : colW) totalW += v;
    for (float v : rowH) totalH += v;
    desiredW = totalW + padX;
    desiredH = totalH + padY;
  } else if (lk == LayoutKind::Flex) {
    int dir = it->second.flexDirection;
    bool isRow = (dir == 0 || dir == 2);
    bool wrap = (it->second.flexWrap != 0);
    float mainGap = isRow ? (it->second.columnGap > 0.0f ? it->second.columnGap : it->second.gap)
                          : (it->second.rowGap > 0.0f ? it->second.rowGap : it->second.gap);
    float crossGap = isRow ? (it->second.rowGap > 0.0f ? it->second.rowGap : it->second.gap)
                           : (it->second.columnGap > 0.0f ? it->second.columnGap : it->second.gap);
    float mainAvail = isRow ? innerW : innerH;
    MeasureMode mainMode = isRow ? effWMode : effHMode;
    MeasureMode crossMode = isRow ? effHMode : effWMode;

    float lineMain = 0.0f, lineCross = 0.0f;
    float maxMain = 0.0f, totalCross = 0.0f;
    int lineItems = 0, lineCount = 0;

    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      float mMain = isRow ? (cit->second.marginLeft + cit->second.marginRight)
                          : (cit->second.marginTop + cit->second.marginBottom);
      float mCross = isRow ? (cit->second.marginTop + cit->second.marginBottom)
                           : (cit->second.marginLeft + cit->second.marginRight);
      float cwAvail = isRow ? (mainMode == MeasureMode::Unspecified ? 100000.0f : std::max(0.0f, innerW - mMain))
                            : (crossMode == MeasureMode::Unspecified ? 100000.0f : std::max(0.0f, innerW - mCross));
      float chAvail = isRow ? (crossMode == MeasureMode::Unspecified ? 100000.0f : std::max(0.0f, innerH - mCross))
                            : (mainMode == MeasureMode::Unspecified ? 100000.0f : std::max(0.0f, innerH - mMain));
      MeasureMode cwM = isRow ? (mainMode == MeasureMode::Unspecified ? MeasureMode::Unspecified : MeasureMode::AtMost)
                              : (crossMode == MeasureMode::Unspecified ? MeasureMode::Unspecified : MeasureMode::AtMost);
      MeasureMode chM = isRow ? (crossMode == MeasureMode::Unspecified ? MeasureMode::Unspecified : MeasureMode::AtMost)
                              : (mainMode == MeasureMode::Unspecified ? MeasureMode::Unspecified : MeasureMode::AtMost);
      measureNode(cid, cwAvail, cwM, chAvail, chM);
      auto& ch = nodes_[cid];
      float cMain = (isRow ? ch.measuredWidth : ch.measuredHeight) + mMain;
      float cCross = (isRow ? ch.measuredHeight : ch.measuredWidth) + mCross;

      float nextMain = lineItems > 0 ? (lineMain + mainGap + cMain) : cMain;
      if (wrap && lineItems > 0 && mainMode != MeasureMode::Unspecified && nextMain > mainAvail + 0.5f) {
        maxMain = std::max(maxMain, lineMain);
        totalCross += (lineCount > 0 ? crossGap : 0.0f) + lineCross;
        lineCount++;
        lineMain = cMain;
        lineCross = cCross;
        lineItems = 1;
      } else {
        lineMain = nextMain;
        lineCross = std::max(lineCross, cCross);
        lineItems++;
      }
    }
    if (lineItems > 0) {
      maxMain = std::max(maxMain, lineMain);
      totalCross += (lineCount > 0 ? crossGap : 0.0f) + lineCross;
    }
    desiredW = (isRow ? maxMain : totalCross) + padX;
    desiredH = (isRow ? totalCross : maxMain) + padY;
  } else if (lk == LayoutKind::Dock) {
    float remW = innerW, remH = innerH;
    float accW = 0.0f, accH = 0.0f;
    float maxW = 0.0f, maxH = 0.0f;
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      float mH = cit->second.marginLeft + cit->second.marginRight;
      float mV = cit->second.marginTop + cit->second.marginBottom;
      MeasureMode cwM = (effWMode == MeasureMode::Unspecified) ? MeasureMode::Unspecified : MeasureMode::AtMost;
      MeasureMode chM = (effHMode == MeasureMode::Unspecified) ? MeasureMode::Unspecified : MeasureMode::AtMost;
      measureNode(cid, std::max(0.0f, remW - mH), cwM, std::max(0.0f, remH - mV), chM);
      auto& ch = nodes_[cid];
      float cw = ch.measuredWidth + mH;
      float chh = ch.measuredHeight + mV;
      int dk = ch.dock;
      if (dk == 0 || dk == 2) {
        accW += cw;
        remW = std::max(0.0f, remW - cw);
        maxH = std::max(maxH, accH + chh);
      } else {
        accH += chh;
        remH = std::max(0.0f, remH - chh);
        maxW = std::max(maxW, accW + cw);
      }
    }
    desiredW = std::max(maxW, accW) + padX;
    desiredH = std::max(maxH, accH) + padY;
  } else if (lk == LayoutKind::Wrap) {
    bool horiz = (it->second.orientation != 0);
    float itemW = it->second.wrapItemWidth;
    float itemH = it->second.wrapItemHeight;
    float gapH = it->second.columnGap > 0.0f ? it->second.columnGap : it->second.gap;
    float gapV = it->second.rowGap > 0.0f ? it->second.rowGap : it->second.gap;
    float lineMain = 0.0f, lineCross = 0.0f;
    float maxMain = 0.0f, totalCross = 0.0f;
    int inLine = 0, lines = 0;
    float limit = horiz ? innerW : innerH;
    MeasureMode limMode = horiz ? effWMode : effHMode;

    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      float mH = cit->second.marginLeft + cit->second.marginRight;
      float mV = cit->second.marginTop + cit->second.marginBottom;
      MeasureMode cwM = (itemW > 0.0f) ? MeasureMode::Exactly : MeasureMode::AtMost;
      MeasureMode chM = (itemH > 0.0f) ? MeasureMode::Exactly : MeasureMode::AtMost;
      measureNode(cid, (itemW > 0.0f) ? std::max(0.0f, itemW - mH) : innerW, cwM,
                  (itemH > 0.0f) ? std::max(0.0f, itemH - mV) : innerH, chM);
      auto& ch = nodes_[cid];
      float cw = (itemW > 0.0f) ? itemW : (ch.measuredWidth + mH);
      float chh = (itemH > 0.0f) ? itemH : (ch.measuredHeight + mV);
      float cMain = horiz ? cw : chh;
      float cCross = horiz ? chh : cw;
      float mGap = horiz ? gapH : gapV;
      float cGap = horiz ? gapV : gapH;
      float nextMain = inLine > 0 ? (lineMain + mGap + cMain) : cMain;
      if (inLine > 0 && limMode != MeasureMode::Unspecified && nextMain > limit + 0.5f) {
        maxMain = std::max(maxMain, lineMain);
        totalCross += (lines > 0 ? cGap : 0.0f) + lineCross;
        lines++;
        lineMain = cMain;
        lineCross = cCross;
        inLine = 1;
      } else {
        lineMain = nextMain;
        lineCross = std::max(lineCross, cCross);
        inLine++;
      }
    }
    if (inLine > 0) {
      maxMain = std::max(maxMain, lineMain);
      totalCross += (lines > 0 ? (horiz ? gapV : gapH) : 0.0f) + lineCross;
    }
    desiredW = (horiz ? maxMain : totalCross) + padX;
    desiredH = (horiz ? totalCross : maxMain) + padY;
  } else if (lk == LayoutKind::Absolute) {
    float maxR = 0.0f, maxB = 0.0f;
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      measureNode(cid, 100000.0f, MeasureMode::Unspecified, 100000.0f, MeasureMode::Unspecified);
      auto& ch = nodes_[cid];
      maxR = std::max(maxR, ch.absLeft + ch.measuredWidth + ch.marginLeft + ch.marginRight);
      maxB = std::max(maxB, ch.absTop + ch.measuredHeight + ch.marginTop + ch.marginBottom);
    }
    desiredW = maxR + padX;
    desiredH = maxB + padY;
  }

  auto& self = nodes_[nodeId];
  desiredW = clampMinMax(self, desiredW, true, availW);
  desiredH = clampMinMax(self, desiredH, false, availH);
  self.measuredWidth = resolveMeasureSize(desiredW, effAvailW, effWMode);
  self.measuredHeight = resolveMeasureSize(desiredH, effAvailH, effHMode);
}

void NsDesktopEngine::layoutChildAligned(
  uint32_t childId, float left, float top, float right, float bottom
) {
  auto it = nodes_.find(childId);
  if (it == nodes_.end()) return;
  auto& c = it->second;
  if (isNodeCollapsed(c)) {
    zeroSubtree(childId);
    return;
  }
  if (c.manualFrame) return;

  float slotW = std::max(0.0f, right - left);
  float slotH = std::max(0.0f, bottom - top);
  bool hasExpW = false, hasExpH = false;
  resolveDim(c.styleWidth, slotW, hasExpW);
  resolveDim(c.styleHeight, slotH, hasExpH);

  float cw = c.measuredWidth;
  float ch = c.measuredHeight;
  int hA = c.hAlign;
  int vA = c.vAlign;
  if (hasExpW && hA == 0) hA = 2; // center if explicit width + default stretch (matches NS compat)
  if (hasExpH && vA == 0) vA = 2;

  float cx = left + c.marginLeft;
  switch (hA) {
    case 1: // left
      cx = left + c.marginLeft;
      break;
    case 2: // center
      cx = left + (slotW - cw + c.marginLeft - c.marginRight) * 0.5f;
      break;
    case 3: // right
      cx = right - cw - c.marginRight;
      break;
    default: // stretch
      cx = left + c.marginLeft;
      cw = std::max(0.0f, slotW - c.marginLeft - c.marginRight);
      cw = clampMinMax(c, cw, true, slotW);
      break;
  }

  float cy = top + c.marginTop;
  switch (vA) {
    case 1: // top
      cy = top + c.marginTop;
      break;
    case 2: // center/middle
      cy = top + (slotH - ch + c.marginTop - c.marginBottom) * 0.5f;
      break;
    case 3: // bottom
      cy = bottom - ch - c.marginBottom;
      break;
    default: // stretch
      cy = top + c.marginTop;
      ch = std::max(0.0f, slotH - c.marginTop - c.marginBottom);
      ch = clampMinMax(c, ch, false, slotH);
      break;
  }

  layoutNode(childId, std::round(cx), std::round(cy), std::round(cx + cw), std::round(cy + ch));
}

void NsDesktopEngine::layoutNode(
  uint32_t nodeId, float left, float top, float right, float bottom
) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  auto& n = it->second;
  if (isNodeCollapsed(n)) {
    zeroSubtree(nodeId);
    return;
  }
  if (!n.manualFrame) {
    n.x = left;
    n.y = top;
    n.width = std::max(0.0f, right - left);
    n.height = std::max(0.0f, bottom - top);
  }

  auto children = n.children;
  if (children.empty()) return;

  float bw = n.borderWidth;
  float padL = n.padLeft + bw;
  float padT = n.padTop + bw;
  float padR = n.padRight + bw;
  float padB = n.padBottom + bw;
  float innerW = std::max(0.0f, n.width - padL - padR);
  float innerH = std::max(0.0f, n.height - padT - padB);
  LayoutKind lk = n.layoutKind;

  if (lk == LayoutKind::Content || lk == LayoutKind::Leaf) {
    for (uint32_t cid : children) {
      layoutChildAligned(cid, padL, padT, padL + innerW, padT + innerH);
    }
  } else if (lk == LayoutKind::Scroll) {
    bool horiz = (n.scrollOrientation == 1);
    float contentW = 0.0f, contentH = 0.0f;
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      float mH = cit->second.marginLeft + cit->second.marginRight;
      float mV = cit->second.marginTop + cit->second.marginBottom;
      measureNode(
        cid,
        horiz ? 100000.0f : std::max(0.0f, innerW - mH),
        horiz ? MeasureMode::Unspecified : (cit->second.hAlign == 0 ? MeasureMode::Exactly : MeasureMode::AtMost),
        horiz ? std::max(0.0f, innerH - mV) : 100000.0f,
        horiz ? (cit->second.vAlign == 0 ? MeasureMode::Exactly : MeasureMode::AtMost) : MeasureMode::Unspecified
      );
      auto& c = nodes_[cid];
      float cw = c.measuredWidth + mH;
      float ch = c.measuredHeight + mV;
      contentW = std::max(contentW, cw);
      contentH = std::max(contentH, ch);
      float slotR = padL + (horiz ? std::max(innerW, cw) : innerW);
      float slotB = padT + (horiz ? innerH : std::max(innerH, ch));
      layoutChildAligned(cid, padL, padT, slotR, slotB);
    }
    auto& self = nodes_[nodeId];
    self.contentWidth = contentW + padL + padR;
    self.contentHeight = contentH + padT + padB;
    clampScrollOffsets(self);
  } else if (lk == LayoutKind::Stack) {
    bool horiz = (n.orientation == 1);
    float gap = horiz ? (n.columnGap > 0.0f ? n.columnGap : n.gap)
                      : (n.rowGap > 0.0f ? n.rowGap : n.gap);
    float cursor = horiz ? padL : padT;
    int vis = 0;
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end()) continue;
      if (isNodeCollapsed(cit->second)) { zeroSubtree(cid); continue; }
      float mH = cit->second.marginLeft + cit->second.marginRight;
      float mV = cit->second.marginTop + cit->second.marginBottom;
      measureNode(
        cid,
        horiz ? 100000.0f : std::max(0.0f, innerW - mH),
        horiz ? MeasureMode::Unspecified : (cit->second.hAlign == 0 ? MeasureMode::Exactly : MeasureMode::AtMost),
        horiz ? std::max(0.0f, innerH - mV) : 100000.0f,
        horiz ? (cit->second.vAlign == 0 ? MeasureMode::Exactly : MeasureMode::AtMost) : MeasureMode::Unspecified
      );
      auto& c = nodes_[cid];
      if (vis > 0) cursor += gap;
      if (horiz) {
        float w = c.measuredWidth + mH;
        layoutChildAligned(cid, cursor, padT, cursor + w, padT + innerH);
        cursor += w;
      } else {
        float h = c.measuredHeight + mV;
        layoutChildAligned(cid, padL, cursor, padL + innerW, cursor + h);
        cursor += h;
      }
      vis++;
    }
  } else if (lk == LayoutKind::Grid) {
    auto rows = n.gridRows;
    auto cols = n.gridCols;
    if (rows.empty()) rows.push_back({GridTrackUnit::Star, 1.0f});
    if (cols.empty()) cols.push_back({GridTrackUnit::Star, 1.0f});
    float rGap = n.rowGap > 0.0f ? n.rowGap : n.gap;
    float cGap = n.columnGap > 0.0f ? n.columnGap : n.gap;
    int nR = static_cast<int>(rows.size());
    int nC = static_cast<int>(cols.size());
    std::vector<float> colW(static_cast<size_t>(nC), 0.0f);
    std::vector<float> rowH(static_cast<size_t>(nR), 0.0f);

    float starSumW = 0.0f, starSumH = 0.0f;
    for (int c = 0; c < nC; ++c) {
      if (cols[static_cast<size_t>(c)].unit == GridTrackUnit::Pixel) {
        colW[static_cast<size_t>(c)] = cols[static_cast<size_t>(c)].value;
      } else if (cols[static_cast<size_t>(c)].unit == GridTrackUnit::Star) {
        starSumW += cols[static_cast<size_t>(c)].value;
      }
    }
    for (int r = 0; r < nR; ++r) {
      if (rows[static_cast<size_t>(r)].unit == GridTrackUnit::Pixel) {
        rowH[static_cast<size_t>(r)] = rows[static_cast<size_t>(r)].value;
      } else if (rows[static_cast<size_t>(r)].unit == GridTrackUnit::Star) {
        starSumH += rows[static_cast<size_t>(r)].value;
      }
    }

    // Measure auto cols first
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      int c = std::clamp(cit->second.gridCol, 0, nC - 1);
      int cs = std::clamp(cit->second.gridColSpan, 1, nC - c);
      if (cs == 1 && cols[static_cast<size_t>(c)].unit == GridTrackUnit::Auto) {
        float mH = cit->second.marginLeft + cit->second.marginRight;
        float mV = cit->second.marginTop + cit->second.marginBottom;
        measureNode(cid, std::max(0.0f, innerW - mH), MeasureMode::AtMost,
                    std::max(0.0f, innerH - mV), MeasureMode::AtMost);
        colW[static_cast<size_t>(c)] = std::max(colW[static_cast<size_t>(c)], nodes_[cid].measuredWidth + mH);
      }
    }

    float usedW = cGap * static_cast<float>(std::max(0, nC - 1));
    for (int c = 0; c < nC; ++c) {
      if (cols[static_cast<size_t>(c)].unit != GridTrackUnit::Star) usedW += colW[static_cast<size_t>(c)];
    }
    if (starSumW > 0.0f) {
      float rem = std::max(0.0f, innerW - usedW);
      for (int c = 0; c < nC; ++c) {
        if (cols[static_cast<size_t>(c)].unit == GridTrackUnit::Star) {
          colW[static_cast<size_t>(c)] = rem * (cols[static_cast<size_t>(c)].value / starSumW);
        }
      }
    }

    // Measure auto rows using final column widths
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      int r = std::clamp(cit->second.gridRow, 0, nR - 1);
      int c = std::clamp(cit->second.gridCol, 0, nC - 1);
      int rs = std::clamp(cit->second.gridRowSpan, 1, nR - r);
      int cs = std::clamp(cit->second.gridColSpan, 1, nC - c);
      if (rs == 1 && rows[static_cast<size_t>(r)].unit == GridTrackUnit::Auto) {
        float cellW = cGap * static_cast<float>(std::max(0, cs - 1));
        for (int k = 0; k < cs; ++k) cellW += colW[static_cast<size_t>(c + k)];
        float mH = cit->second.marginLeft + cit->second.marginRight;
        float mV = cit->second.marginTop + cit->second.marginBottom;
        measureNode(cid, std::max(0.0f, cellW - mH),
                    cit->second.hAlign == 0 ? MeasureMode::Exactly : MeasureMode::AtMost,
                    100000.0f, MeasureMode::Unspecified);
        rowH[static_cast<size_t>(r)] = std::max(rowH[static_cast<size_t>(r)], nodes_[cid].measuredHeight + mV);
      }
    }

    float usedH = rGap * static_cast<float>(std::max(0, nR - 1));
    for (int r = 0; r < nR; ++r) {
      if (rows[static_cast<size_t>(r)].unit != GridTrackUnit::Star) usedH += rowH[static_cast<size_t>(r)];
    }
    if (starSumH > 0.0f) {
      float rem = std::max(0.0f, innerH - usedH);
      for (int r = 0; r < nR; ++r) {
        if (rows[static_cast<size_t>(r)].unit == GridTrackUnit::Star) {
          rowH[static_cast<size_t>(r)] = rem * (rows[static_cast<size_t>(r)].value / starSumH);
        }
      }
    }

    std::vector<float> colX(static_cast<size_t>(nC), padL);
    std::vector<float> rowY(static_cast<size_t>(nR), padT);
    for (int c = 1; c < nC; ++c) {
      colX[static_cast<size_t>(c)] = colX[static_cast<size_t>(c - 1)] + colW[static_cast<size_t>(c - 1)] + cGap;
    }
    for (int r = 1; r < nR; ++r) {
      rowY[static_cast<size_t>(r)] = rowY[static_cast<size_t>(r - 1)] + rowH[static_cast<size_t>(r - 1)] + rGap;
    }

    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end()) continue;
      if (isNodeCollapsed(cit->second)) { zeroSubtree(cid); continue; }
      int r = std::clamp(cit->second.gridRow, 0, nR - 1);
      int c = std::clamp(cit->second.gridCol, 0, nC - 1);
      int rs = std::clamp(cit->second.gridRowSpan, 1, nR - r);
      int cs = std::clamp(cit->second.gridColSpan, 1, nC - c);
      float cellX = colX[static_cast<size_t>(c)];
      float cellY = rowY[static_cast<size_t>(r)];
      float cellW = cGap * static_cast<float>(std::max(0, cs - 1));
      for (int k = 0; k < cs; ++k) cellW += colW[static_cast<size_t>(c + k)];
      float cellH = rGap * static_cast<float>(std::max(0, rs - 1));
      for (int k = 0; k < rs; ++k) cellH += rowH[static_cast<size_t>(r + k)];
      float mH = cit->second.marginLeft + cit->second.marginRight;
      float mV = cit->second.marginTop + cit->second.marginBottom;
      measureNode(cid, std::max(0.0f, cellW - mH),
                  cit->second.hAlign == 0 ? MeasureMode::Exactly : MeasureMode::AtMost,
                  std::max(0.0f, cellH - mV),
                  cit->second.vAlign == 0 ? MeasureMode::Exactly : MeasureMode::AtMost);
      layoutChildAligned(cid, cellX, cellY, cellX + cellW, cellY + cellH);
    }
  } else if (lk == LayoutKind::Flex) {
    int dir = n.flexDirection;
    bool isRow = (dir == 0 || dir == 2);
    bool reverse = (dir == 2 || dir == 3);
    bool wrap = (n.flexWrap != 0);
    int justify = n.justifyContent;
    int alignIt = n.alignItems;
    float mainGap = isRow ? (n.columnGap > 0.0f ? n.columnGap : n.gap)
                          : (n.rowGap > 0.0f ? n.rowGap : n.gap);
    float crossGap = isRow ? (n.rowGap > 0.0f ? n.rowGap : n.gap)
                           : (n.columnGap > 0.0f ? n.columnGap : n.gap);
    float mainAvail = isRow ? innerW : innerH;
    float crossAvail = isRow ? innerH : innerW;

    struct FlexItem {
      uint32_t id;
      int order;
      size_t origIdx;
      float baseMain;
      float resolvedMain;
      float crossSize;
      float mMainStart, mMainEnd, mCrossStart, mCrossEnd;
      float grow, shrink;
    };

    std::vector<FlexItem> items;
    items.reserve(children.size());
    for (size_t i = 0; i < children.size(); ++i) {
      uint32_t cid = children[i];
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end()) continue;
      if (isNodeCollapsed(cit->second)) { zeroSubtree(cid); continue; }
      auto& c = cit->second;
      float mH = c.marginLeft + c.marginRight;
      float mV = c.marginTop + c.marginBottom;

      bool hasBasis = false;
      float basis = resolveDim(c.flexBasis, mainAvail, hasBasis);
      bool hasExpMain = false;
      float expMain = resolveDim(isRow ? c.styleWidth : c.styleHeight, mainAvail, hasExpMain);

      measureNode(cid,
                  isRow ? (hasBasis ? basis : std::max(0.0f, innerW - mH)) : std::max(0.0f, innerW - mH),
                  isRow ? (hasBasis ? MeasureMode::Exactly : MeasureMode::AtMost) : MeasureMode::AtMost,
                  isRow ? std::max(0.0f, innerH - mV) : (hasBasis ? basis : std::max(0.0f, innerH - mV)),
                  isRow ? MeasureMode::AtMost : (hasBasis ? MeasureMode::Exactly : MeasureMode::AtMost));

      auto& ch = nodes_[cid];
      float baseM = hasBasis ? basis : (hasExpMain ? expMain : (isRow ? ch.measuredWidth : ch.measuredHeight));
      FlexItem fi{};
      fi.id = cid;
      fi.order = ch.flexOrder;
      fi.origIdx = i;
      fi.baseMain = baseM;
      fi.resolvedMain = baseM;
      fi.crossSize = isRow ? ch.measuredHeight : ch.measuredWidth;
      fi.mMainStart = isRow ? ch.marginLeft : ch.marginTop;
      fi.mMainEnd = isRow ? ch.marginRight : ch.marginBottom;
      fi.mCrossStart = isRow ? ch.marginTop : ch.marginLeft;
      fi.mCrossEnd = isRow ? ch.marginBottom : ch.marginRight;
      fi.grow = std::max(0.0f, ch.flexGrow);
      fi.shrink = std::max(0.0f, ch.flexShrink);
      items.push_back(fi);
    }

    std::stable_sort(items.begin(), items.end(), [](const FlexItem& a, const FlexItem& b) {
      return a.order < b.order;
    });
    if (reverse) std::reverse(items.begin(), items.end());

    struct Line { size_t start, end; float crossSize; };
    std::vector<Line> lines;
    size_t idx = 0;
    while (idx < items.size()) {
      size_t start = idx;
      float acc = 0.0f;
      while (idx < items.size()) {
        float itemOuter = items[idx].baseMain + items[idx].mMainStart + items[idx].mMainEnd;
        float next = (idx > start) ? (acc + mainGap + itemOuter) : itemOuter;
        if (wrap && idx > start && next > mainAvail + 0.5f) break;
        acc = next;
        idx++;
      }
      lines.push_back({start, idx, 0.0f});
    }

    for (auto& ln : lines) {
      size_t count = ln.end - ln.start;
      float used = mainGap * static_cast<float>(count > 0 ? count - 1 : 0);
      float totalGrow = 0.0f, totalShrinkW = 0.0f;
      for (size_t k = ln.start; k < ln.end; ++k) {
        used += items[k].baseMain + items[k].mMainStart + items[k].mMainEnd;
        totalGrow += items[k].grow;
        totalShrinkW += items[k].shrink * std::max(1.0f, items[k].baseMain);
      }
      float freeSpace = mainAvail - used;
      if (freeSpace > 0.0f && totalGrow > 0.0f) {
        for (size_t k = ln.start; k < ln.end; ++k) {
          if (items[k].grow > 0.0f) {
            items[k].resolvedMain = items[k].baseMain + freeSpace * (items[k].grow / totalGrow);
          }
        }
      } else if (freeSpace < 0.0f && totalShrinkW > 0.0f) {
        float deficit = -freeSpace;
        for (size_t k = ln.start; k < ln.end; ++k) {
          float w = items[k].shrink * std::max(1.0f, items[k].baseMain);
          if (w > 0.0f) {
            items[k].resolvedMain = std::max(0.0f, items[k].baseMain - deficit * (w / totalShrinkW));
          }
        }
      }

      float maxCross = 0.0f;
      for (size_t k = ln.start; k < ln.end; ++k) {
        auto& fi = items[k];
        auto& ch = nodes_[fi.id];
        int effAlign = (ch.alignSelf != 0) ? (ch.alignSelf - 1) : alignIt;
        bool singleLineStretch = (lines.size() == 1 && effAlign == 0);
        float cTarget = std::max(0.0f, crossAvail - fi.mCrossStart - fi.mCrossEnd);
        if (isRow) {
          measureNode(fi.id, fi.resolvedMain, MeasureMode::Exactly,
                      cTarget, singleLineStretch ? MeasureMode::Exactly : MeasureMode::AtMost);
          fi.crossSize = nodes_[fi.id].measuredHeight;
        } else {
          measureNode(fi.id, cTarget, singleLineStretch ? MeasureMode::Exactly : MeasureMode::AtMost,
                      fi.resolvedMain, MeasureMode::Exactly);
          fi.crossSize = nodes_[fi.id].measuredWidth;
        }
        maxCross = std::max(maxCross, fi.crossSize + fi.mCrossStart + fi.mCrossEnd);
      }
      ln.crossSize = (lines.size() == 1 && crossAvail > maxCross) ? crossAvail : maxCross;
    }

    float crossCursor = isRow ? padT : padL;
    for (auto& ln : lines) {
      size_t count = ln.end - ln.start;
      float used = mainGap * static_cast<float>(count > 0 ? count - 1 : 0);
      for (size_t k = ln.start; k < ln.end; ++k) {
        used += items[k].resolvedMain + items[k].mMainStart + items[k].mMainEnd;
      }
      float extra = std::max(0.0f, mainAvail - used);
      float lead = 0.0f, between = mainGap;
      switch (justify) {
        case 1: lead = extra; break;
        case 2: lead = extra * 0.5f; break;
        case 3: if (count > 1) between = mainGap + extra / static_cast<float>(count - 1); break;
        case 4: if (count > 0) { float step = extra / static_cast<float>(count); lead = step * 0.5f; between = mainGap + step; } break;
        case 5: if (count > 0) { float step = extra / static_cast<float>(count + 1); lead = step; between = mainGap + step; } break;
        default: break;
      }

      float mainCursor = (isRow ? padL : padT) + lead;
      for (size_t k = ln.start; k < ln.end; ++k) {
        auto& fi = items[k];
        auto& ch = nodes_[fi.id];
        int effAlign = (ch.alignSelf != 0) ? (ch.alignSelf - 1) : alignIt;
        float crossPos = crossCursor + fi.mCrossStart;
        float crossLen = fi.crossSize;
        if (effAlign == 0) {
          bool hasExpCross = false;
          resolveDim(isRow ? ch.styleHeight : ch.styleWidth, ln.crossSize, hasExpCross);
          if (!hasExpCross) {
            crossLen = std::max(0.0f, ln.crossSize - fi.mCrossStart - fi.mCrossEnd);
          }
        } else if (effAlign == 2) {
          crossPos = crossCursor + ln.crossSize - fi.mCrossEnd - crossLen;
        } else if (effAlign == 3) {
          crossPos = crossCursor + (ln.crossSize - crossLen + fi.mCrossStart - fi.mCrossEnd) * 0.5f;
        }

        float mPos = mainCursor + fi.mMainStart;
        if (isRow) {
          layoutNode(fi.id, std::round(mPos), std::round(crossPos),
                     std::round(mPos + fi.resolvedMain), std::round(crossPos + crossLen));
        } else {
          layoutNode(fi.id, std::round(crossPos), std::round(mPos),
                     std::round(crossPos + crossLen), std::round(mPos + fi.resolvedMain));
        }
        mainCursor += fi.mMainStart + fi.resolvedMain + fi.mMainEnd + between;
      }
      crossCursor += ln.crossSize + crossGap;
    }
  } else if (lk == LayoutKind::Dock) {
    float remL = padL, remT = padT, remR = padL + innerW, remB = padT + innerH;
    std::vector<uint32_t> visChildren;
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end()) continue;
      if (isNodeCollapsed(cit->second)) { zeroSubtree(cid); continue; }
      visChildren.push_back(cid);
    }
    for (size_t i = 0; i < visChildren.size(); ++i) {
      uint32_t cid = visChildren[i];
      auto& c = nodes_[cid];
      bool isLastStretch = n.stretchLastChild && (i + 1 == visChildren.size());
      float remW = std::max(0.0f, remR - remL);
      float remH = std::max(0.0f, remB - remT);
      float mH = c.marginLeft + c.marginRight;
      float mV = c.marginTop + c.marginBottom;
      if (isLastStretch) {
        measureNode(cid, std::max(0.0f, remW - mH), MeasureMode::Exactly,
                    std::max(0.0f, remH - mV), MeasureMode::Exactly);
        layoutChildAligned(cid, remL, remT, remR, remB);
        break;
      }
      measureNode(cid, std::max(0.0f, remW - mH), MeasureMode::AtMost,
                  std::max(0.0f, remH - mV), MeasureMode::AtMost);
      auto& ch = nodes_[cid];
      float cw = ch.measuredWidth + mH;
      float chh = ch.measuredHeight + mV;
      switch (ch.dock) {
        case 1:
          layoutChildAligned(cid, remL, remT, remR, std::min(remB, remT + chh));
          remT = std::min(remB, remT + chh);
          break;
        case 2:
          layoutChildAligned(cid, std::max(remL, remR - cw), remT, remR, remB);
          remR = std::max(remL, remR - cw);
          break;
        case 3:
          layoutChildAligned(cid, remL, std::max(remT, remB - chh), remR, remB);
          remB = std::max(remT, remB - chh);
          break;
        default:
          layoutChildAligned(cid, remL, remT, std::min(remR, remL + cw), remB);
          remL = std::min(remR, remL + cw);
          break;
      }
    }
  } else if (lk == LayoutKind::Wrap) {
    bool horiz = (n.orientation != 0);
    float itemW = n.wrapItemWidth;
    float itemH = n.wrapItemHeight;
    float gapH = n.columnGap > 0.0f ? n.columnGap : n.gap;
    float gapV = n.rowGap > 0.0f ? n.rowGap : n.gap;
    float cursorMain = horiz ? padL : padT;
    float cursorCross = horiz ? padT : padL;
    float lineCross = 0.0f;
    int inLine = 0;
    float limit = horiz ? (padL + innerW) : (padT + innerH);

    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end()) continue;
      if (isNodeCollapsed(cit->second)) { zeroSubtree(cid); continue; }
      auto& c = cit->second;
      float mH = c.marginLeft + c.marginRight;
      float mV = c.marginTop + c.marginBottom;
      float cw = (itemW > 0.0f) ? itemW : (c.measuredWidth + mH);
      float chh = (itemH > 0.0f) ? itemH : (c.measuredHeight + mV);
      float cMain = horiz ? cw : chh;
      float cCross = horiz ? chh : cw;
      float mGap = horiz ? gapH : gapV;
      float cGap = horiz ? gapV : gapH;

      if (inLine > 0 && cursorMain + mGap + cMain > limit + 0.5f) {
        cursorMain = horiz ? padL : padT;
        cursorCross += lineCross + cGap;
        lineCross = 0.0f;
        inLine = 0;
      }
      if (inLine > 0) cursorMain += mGap;

      if (horiz) {
        layoutChildAligned(cid, cursorMain, cursorCross, cursorMain + cw, cursorCross + chh);
      } else {
        layoutChildAligned(cid, cursorCross, cursorMain, cursorCross + cw, cursorMain + chh);
      }
      cursorMain += cMain;
      lineCross = std::max(lineCross, cCross);
      inLine++;
    }
  } else if (lk == LayoutKind::Absolute) {
    for (uint32_t cid : children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end()) continue;
      if (isNodeCollapsed(cit->second)) { zeroSubtree(cid); continue; }
      auto& c = cit->second;
      float l = padL + c.absLeft + c.marginLeft;
      float t = padT + c.absTop + c.marginTop;
      layoutNode(cid, std::round(l), std::round(t),
                 std::round(l + c.measuredWidth), std::round(t + c.measuredHeight));
    }
  }
}

bool NsDesktopEngine::getNodeRect(uint32_t nodeId, float& x, float& y, float& w, float& h) {
  ensureLayoutUpToDate();
  NsRect rc{};
  if (!computeNodeWorldRect(nodeId, rc)) return false;
  x = rc.x;
  y = rc.y;
  w = rc.width;
  h = rc.height;
  return true;
}

} // namespace ns::desktop

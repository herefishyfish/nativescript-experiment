#pragma once

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace ns::desktop {

// Canonical @ns-experiment/kernel SAB CommandRingBuffer ABI
static constexpr uint32_t kRingMagic = 0x4e534b31u; // "NSK1"
static constexpr uint32_t kRingVersion = 1u;
static constexpr uint32_t kRingHeaderWords = 16u;
static constexpr uint32_t kRingHeaderBytes = 64u;
static constexpr uint32_t kRingSlotWords = 4u;
static constexpr uint32_t kRingSlotBytes = 16u;

enum RingHeaderWord : uint32_t {
  RING_MAGIC = 0,
  RING_VERSION = 1,
  RING_CAPACITY = 2,
  RING_SLOT_BYTES = 3,
  RING_WRITE_IDX = 4,
  RING_READ_IDX = 8,
  RING_DROPPED_COUNT = 9,
  RING_FLAGS = 10,
  RING_SLAB_OFFSET = 12,
  RING_SLAB_CAPACITY = 13,
  RING_SLAB_WRITE_POS = 14,
  RING_SLAB_RESET_EPOCH = 15,
};

static constexpr uint8_t kCmdFlagSlabPayload = 0x01u;

enum KernelOpcode : uint8_t {
  OP_NOOP = 0x00,
  OP_CREATE_NODE = 0x01,
  OP_DESTROY_NODE = 0x02,
  OP_APPEND_CHILD = 0x03,
  OP_INSERT_BEFORE = 0x04,
  OP_REMOVE_CHILD = 0x05,
  OP_SET_ROOT = 0x06,
  OP_MARK_DIRTY = 0x07,
  OP_COMPUTE_LAYOUT = 0x08,

  OP_LAYOUT_SET_F32 = 0x20,
  OP_LAYOUT_SET_I32 = 0x21,
  OP_LAYOUT_SET_EDGES_F32 = 0x22,
  OP_LAYOUT_RESET_STYLE = 0x23,

  OP_HOST_SET_BG_COLOR = 0x60,
  OP_HOST_SET_OPACITY = 0x61,
  OP_HOST_SET_VISIBILITY = 0x62,
  OP_HOST_SET_CLIP = 0x63,
  OP_HOST_SET_TRANSFORM = 0x67,
};

enum StylePropId : uint16_t {
  // Canonical @ns-experiment/kernel StyleProp
  SP_DISPLAY = 1,
  SP_FLEX_DIRECTION = 2,
  SP_FLEX_WRAP = 3,
  SP_JUSTIFY_CONTENT = 4,
  SP_ALIGN_ITEMS = 5,
  SP_ALIGN_SELF = 6,
  SP_POSITION_TYPE = 7,

  SP_WIDTH = 10,
  SP_HEIGHT = 11,
  SP_MIN_WIDTH = 12,
  SP_MIN_HEIGHT = 13,
  SP_MAX_WIDTH = 14,
  SP_MAX_HEIGHT = 15,
  SP_FLEX_GROW = 16,
  SP_FLEX_SHRINK = 17,
  SP_FLEX_BASIS = 18,
  SP_GAP = 19,
  SP_ROW_GAP = 20,
  SP_COLUMN_GAP = 21,
  SP_ASPECT_RATIO = 22,

  SP_MARGIN = 30,
  SP_PADDING = 31,
  SP_BORDER = 32,
  SP_INSET = 33,

  // Extended Desktop/Compat F32 layout props
  SP_ABS_LEFT = 40,
  SP_ABS_TOP = 41,
  SP_WRAP_ITEM_WIDTH = 42,
  SP_WRAP_ITEM_HEIGHT = 43,

  // Extended Desktop/Compat I32 layout props
  SP_HORIZONTAL_ALIGNMENT = 50,
  SP_VERTICAL_ALIGNMENT = 51,
  SP_ORIENTATION = 52,
  SP_GRID_ROW = 53,
  SP_GRID_COL = 54,
  SP_GRID_ROW_SPAN = 55,
  SP_GRID_COL_SPAN = 56,
  SP_DOCK = 57,
  SP_STRETCH_LAST_CHILD = 58,
  SP_FLEX_ORDER = 59,
};

enum StyleUnitId : uint32_t {
  UNIT_AUTO = 0,
  UNIT_POINTS = 1,
  UNIT_PERCENT = 2,
};

enum EdgeMaskBits : uint32_t {
  EDGE_TOP = 1u << 0,
  EDGE_RIGHT = 1u << 1,
  EDGE_BOTTOM = 1u << 2,
  EDGE_LEFT = 1u << 3,
};

enum TransformPropId : uint16_t {
  TF_TRANSLATE_X = 1,
  TF_TRANSLATE_Y = 2,
  TF_SCALE_X = 3,
  TF_SCALE_Y = 4,
  TF_ROTATE = 5,
  TF_ORIGIN_X = 8,
  TF_ORIGIN_Y = 9,
  TF_RESET = 10,
};

enum WidgetOp : uint8_t {
  WOP_VIEW = 0xa0,
  WOP_TEXT = 0xa1,
  WOP_IMAGE = 0xa2,
  WOP_SCROLL = 0xa3,
  WOP_INPUT = 0xa4,
  WOP_BUTTON = 0xaa,
  WOP_SWITCH = 0xab,
  WOP_SLIDER = 0xac,
  WOP_PROGRESS = 0xad,
  WOP_ACTIVITY_INDICATOR = 0xae,

  // StandardSabOpcode container & widget opcodes (0xB0..0xC2)
  WOP_STD_CONTENT = 0xb0,
  WOP_STD_STACK = 0xb1,
  WOP_STD_GRID = 0xb2,
  WOP_STD_FLEX = 0xb3,
  WOP_STD_DOCK = 0xb4,
  WOP_STD_WRAP = 0xb5,
  WOP_STD_ABSOLUTE = 0xb6,
  WOP_STD_SCROLL = 0xb7,
  WOP_STD_LABEL = 0xb8,
  WOP_STD_BUTTON = 0xb9,
  WOP_STD_IMAGE = 0xba,
  WOP_STD_VIEW_HOST = 0xbb,
  WOP_STD_TEXT_FIELD = 0xbc,
  WOP_STD_TEXT_VIEW = 0xbd,
  WOP_STD_SWITCH = 0xbe,
  WOP_STD_SLIDER = 0xbf,
  WOP_STD_PROGRESS = 0xc0,
  WOP_STD_ACTIVITY = 0xc1,
  WOP_STD_SEARCH_BAR = 0xc2,
};

enum DesktopViewPropId : uint16_t {
  VP_CORNER_RADIUS = 1,
  VP_BORDER_WIDTH = 2,
  VP_BORDER_COLOR = 3,
  VP_FRAME_POS = 4,
  VP_FRAME_SIZE = 5,
  VP_TAP_ENABLED = 8,
  VP_GRID_ROWS_SPEC = 9,
  VP_GRID_COLS_SPEC = 10,
};

enum DesktopTextPropId : uint16_t {
  TP_TEXT = 1,
  TP_FONT_SIZE = 2,
  TP_COLOR = 3,
  TP_TEXT_ALIGN = 4,
  TP_MAX_LINES = 5,
  TP_FONT_WEIGHT = 6,
  TP_FONT_ITALIC = 7,
  TP_TEXT_WRAP = 8,
  TP_FONT_FAMILY = 9,
  TP_VERTICAL_ALIGN = 10,
};

enum DesktopInputPropId : uint16_t {
  IP_HINT = 20,
  IP_PLACEHOLDER_COLOR = 21,
  IP_EDITABLE = 22,
  IP_SECURE = 23,
  IP_MAX_LENGTH = 24,
};

enum DesktopSwitchPropId : uint16_t {
  SWP_CHECKED = 1,
  SWP_ACCENT_COLOR = 2,
  SWP_OFF_BG_COLOR = 3,
};

enum DesktopSliderPropId : uint16_t {
  SLP_VALUE = 1,
  SLP_MIN_VALUE = 2,
  SLP_MAX_VALUE = 3,
  SLP_ACCENT_COLOR = 4,
};

enum DesktopProgressPropId : uint16_t {
  PRP_VALUE = 1,
  PRP_MAX_VALUE = 2,
  PRP_ACCENT_COLOR = 3,
  PRP_TRACK_COLOR = 4,
};

enum DesktopActivityPropId : uint16_t {
  ACP_BUSY = 1,
  ACP_ACCENT_COLOR = 2,
};

enum DesktopScrollPropId : uint16_t {
  SCP_ORIENTATION = 1,
  SCP_SCROLL_X = 2,
  SCP_SCROLL_Y = 3,
  SCP_SCROLL_TO = 4,
  SCP_SHOW_INDICATOR = 5,
  SCP_CONTENT_SIZE = 6,
};

enum DesktopImagePropId : uint16_t {
  IMP_SRC = 1,
  IMP_STRETCH = 2,
  IMP_TINT_COLOR = 3,
};

enum class NodeKind : uint8_t {
  Container = 0,
  Text,
  Button,
  Input,
  Switch,
  Slider,
  Progress,
  ActivityIndicator,
  Scroll,
  Image,
};

enum class LayoutKind : uint8_t {
  Flex = 0,     // Default for WOP_VIEW / WOP_STD_FLEX
  Content,      // WOP_STD_CONTENT
  Stack,        // WOP_STD_STACK
  Grid,         // WOP_STD_GRID
  Dock,         // WOP_STD_DOCK
  Wrap,         // WOP_STD_WRAP
  Absolute,     // WOP_STD_ABSOLUTE
  Scroll,       // WOP_SCROLL / WOP_STD_SCROLL
  Leaf,         // Non-container leaf widget
};

enum class GridTrackUnit : uint8_t {
  Pixel = 0,
  Auto,
  Star,
};

struct GridTrackSpec {
  GridTrackUnit unit = GridTrackUnit::Star;
  float value = 1.0f;
};

struct DimValue {
  uint32_t unit = UNIT_AUTO; // UNIT_AUTO, UNIT_POINTS, UNIT_PERCENT
  float value = 0.0f;
};

enum class MeasureMode : uint8_t {
  Unspecified = 0,
  AtMost,
  Exactly,
};

enum class NsThemeStyle : uint8_t {
  Fluent = 0,   // Windows 11 Fluent Design palette & control styling
  Adwaita = 1,  // Linux GNOME Adwaita palette & control styling
};

enum class NsCursorKind : uint8_t {
  Default = 0,
  Pointer = 1,
  Text = 2,
};

enum class NsDesktopEventType : uint8_t {
  Tap = 0,
  Hover,
  TextChange,
  CheckedChange,
  ValueChange,
  Scroll,
  Resize,
  Focus,
  Blur,
  Close,
};

struct NsColorRgba {
  uint32_t value = 0u; // Canonical 0xRRGGBBAA

  constexpr NsColorRgba() = default;
  constexpr explicit NsColorRgba(uint32_t rgba) : value(rgba) {}

  static constexpr NsColorRgba fromRgba(uint32_t rgba) { return NsColorRgba(rgba); }
  static constexpr NsColorRgba fromChannels(uint8_t r, uint8_t g, uint8_t b, uint8_t a = 255u) {
    return NsColorRgba(
      (static_cast<uint32_t>(r) << 24) |
      (static_cast<uint32_t>(g) << 16) |
      (static_cast<uint32_t>(b) << 8) |
      static_cast<uint32_t>(a)
    );
  }

  constexpr uint8_t r() const { return static_cast<uint8_t>((value >> 24) & 0xffu); }
  constexpr uint8_t g() const { return static_cast<uint8_t>((value >> 16) & 0xffu); }
  constexpr uint8_t b() const { return static_cast<uint8_t>((value >> 8) & 0xffu); }
  constexpr uint8_t a() const { return static_cast<uint8_t>(value & 0xffu); }

  constexpr float rf() const { return static_cast<float>(r()) / 255.0f; }
  constexpr float gf() const { return static_cast<float>(g()) / 255.0f; }
  constexpr float bf() const { return static_cast<float>(b()) / 255.0f; }
  constexpr float af() const { return static_cast<float>(a()) / 255.0f; }

  constexpr bool isTransparent() const { return a() == 0u; }

  NsColorRgba withAlphaMul(float mul) const {
    float c = mul < 0.0f ? 0.0f : (mul > 1.0f ? 1.0f : mul);
    uint8_t nextA = static_cast<uint8_t>(std::round(static_cast<float>(a()) * c));
    return NsColorRgba((value & 0xffffff00u) | static_cast<uint32_t>(nextA));
  }
};

struct NsPoint {
  float x = 0.0f;
  float y = 0.0f;
};

struct NsRect {
  float x = 0.0f;
  float y = 0.0f;
  float width = 0.0f;
  float height = 0.0f;

  constexpr float left() const { return x; }
  constexpr float top() const { return y; }
  constexpr float right() const { return x + width; }
  constexpr float bottom() const { return y + height; }
};

struct NsTextStyle {
  std::string fontFamily; // Empty = backend native UI font
  float fontSize = 14.0f;
  int fontWeight = 400;
  bool italic = false;
  int textAlign = 0;      // 0=left, 1=center, 2=right
  int verticalAlign = 1;  // 0=top, 1=center, 2=bottom
  bool textWrap = false;
  int maxLines = 0;
};

struct NsTextMetrics {
  float width = 0.0f;
  float height = 0.0f;
};

struct NsDesktopEvent {
  NsDesktopEventType type = NsDesktopEventType::Tap;
  uint32_t nodeId = 0;
  float x = 0.0f;
  float y = 0.0f;
  float width = 0.0f;
  float height = 0.0f;
  std::string text;
  bool checked = false;
  float value = 0.0f;
  float scrollX = 0.0f;
  float scrollY = 0.0f;
};

struct NsWindowCreateOptions {
  std::string title = "NativeScript Desktop";
  int width = 1200;
  int height = 800;
  int minWidth = 480;
  int minHeight = 360;
  bool darkMode = true;
  uint32_t backgroundColor = 0x1e1e1effu;
  bool hidden = false;
};

struct NsDesktopStats {
  bool open = false;
  uint32_t nodeCount = 0;
  uint64_t frameCount = 0;
  float width = 0.0f;
  float height = 0.0f;
  float dpiScale = 1.0f;
  double lastLayoutMs = 0.0;
  std::string displayBackend = "offscreen";
};

/**
 * Pure ISO C++17 2D affine matrix:
 *   x' = xx * x + xy * y + x0
 *   y' = yx * x + yy * y + y0
 * Shared by hit-testing, world-rect computation, and optional platform backends.
 */
struct NsMat2D {
  double xx = 1.0;
  double yx = 0.0;
  double xy = 0.0;
  double yy = 1.0;
  double x0 = 0.0;
  double y0 = 0.0;

  static constexpr NsMat2D identity() { return {}; }

  static constexpr NsMat2D translation(double tx, double ty) {
    return {1.0, 0.0, 0.0, 1.0, tx, ty};
  }

  static constexpr NsMat2D scale(double sx, double sy) {
    return {sx, 0.0, 0.0, sy, 0.0, 0.0};
  }

  static NsMat2D rotationDeg(double deg) {
    constexpr double kPi = 3.14159265358979323846;
    double rad = deg * kPi / 180.0;
    double c = std::cos(rad);
    double s = std::sin(rad);
    return {c, s, -s, c, 0.0, 0.0};
  }

  /** Compose outer(inner(p)): applies inner first, then outer. */
  static constexpr NsMat2D compose(const NsMat2D& outer, const NsMat2D& inner) {
    return {
      outer.xx * inner.xx + outer.xy * inner.yx,
      outer.yx * inner.xx + outer.yy * inner.yx,
      outer.xx * inner.xy + outer.xy * inner.yy,
      outer.yx * inner.xy + outer.yy * inner.yy,
      outer.xx * inner.x0 + outer.xy * inner.y0 + outer.x0,
      outer.yx * inner.x0 + outer.yy * inner.y0 + outer.y0,
    };
  }

  /** Build local transform: T(tx + ox, ty + oy) * R(rotDeg) * S(sx, sy) * T(-ox, -oy). */
  static NsMat2D fromTransform(
    double tx, double ty, double sx, double sy, double rotDeg, double ox, double oy
  ) {
    if (sx == 1.0 && sy == 1.0 && rotDeg == 0.0) {
      return translation(tx, ty);
    }
    NsMat2D m = translation(-ox, -oy);
    m = compose(scale(sx, sy), m);
    m = compose(rotationDeg(rotDeg), m);
    m = compose(translation(tx + ox, ty + oy), m);
    return m;
  }

  NsPoint transformPoint(double x, double y) const {
    return {
      static_cast<float>(xx * x + xy * y + x0),
      static_cast<float>(yx * x + yy * y + y0),
    };
  }

  bool invert(NsMat2D& out) const {
    double det = xx * yy - xy * yx;
    if (std::fabs(det) < 1e-12) return false;
    double invDet = 1.0 / det;
    out.xx = yy * invDet;
    out.yx = -yx * invDet;
    out.xy = -xy * invDet;
    out.yy = xx * invDet;
    out.x0 = -(out.xx * x0 + out.xy * y0);
    out.y0 = -(out.yx * x0 + out.yy * y0);
    return true;
  }
};

struct NsDesktopNode {
  uint32_t id = 0;
  uint32_t parentId = 0;
  std::vector<uint32_t> children;
  uint8_t widgetOpcode = WOP_VIEW;
  uint32_t flags = 0;
  NodeKind kind = NodeKind::Container;
  LayoutKind layoutKind = LayoutKind::Flex;

  // Layout style inputs (driven via SAB OP_LAYOUT_SET_*)
  DimValue styleWidth;
  DimValue styleHeight;
  DimValue styleMinWidth;
  DimValue styleMinHeight;
  DimValue styleMaxWidth;
  DimValue styleMaxHeight;
  float marginTop = 0.0f, marginRight = 0.0f, marginBottom = 0.0f, marginLeft = 0.0f;
  float padTop = 0.0f, padRight = 0.0f, padBottom = 0.0f, padLeft = 0.0f;
  int hAlign = 0; // 0=stretch, 1=left, 2=center, 3=right
  int vAlign = 0; // 0=stretch, 1=top, 2=center/middle, 3=bottom
  int display = 0; // 0=flex, 1=block, 2=none, 3=grid

  // Stack / Wrap / Scroll orientation (0=vertical, 1=horizontal)
  int orientation = 0;

  // Flexbox
  int flexDirection = 0;  // 0=row, 1=column, 2=row-reverse, 3=column-reverse
  int flexWrap = 0;       // 0=nowrap, 1=wrap, 2=wrap-reverse
  int justifyContent = 0; // 0=start, 1=end, 2=center, 3=space-between, 4=space-around, 5=space-evenly
  int alignItems = 0;     // 0=stretch, 1=start, 2=end, 3=center
  int alignSelf = 0;      // 0=auto, 1=stretch, 2=start, 3=end, 4=center
  float flexGrow = 0.0f;
  float flexShrink = 1.0f;
  DimValue flexBasis;
  float gap = 0.0f;
  float rowGap = 0.0f;
  float columnGap = 0.0f;
  int flexOrder = 0;

  // GridLayout
  std::vector<GridTrackSpec> gridRows;
  std::vector<GridTrackSpec> gridCols;
  int gridRow = 0;
  int gridCol = 0;
  int gridRowSpan = 1;
  int gridColSpan = 1;

  // DockLayout
  int dock = 0; // 0=left, 1=top, 2=right, 3=bottom
  bool stretchLastChild = true;

  // WrapLayout
  float wrapItemWidth = -1.0f;
  float wrapItemHeight = -1.0f;

  // AbsoluteLayout
  float absLeft = 0.0f;
  float absTop = 0.0f;

  // Computed layout output (DIPs, relative to parent)
  bool manualFrame = false;
  float measuredWidth = 0.0f;
  float measuredHeight = 0.0f;
  float x = 0.0f;
  float y = 0.0f;
  float width = 0.0f;
  float height = 0.0f;

  // Box visuals (0xRRGGBBAA)
  uint32_t bgColor = 0x00000000u;
  uint32_t borderColor = 0x00000000u;
  float borderWidth = 0.0f;
  float cornerRadius = 0.0f;
  float opacity = 1.0f;
  uint8_t visibility = 0; // 0=visible, 1=hidden, 2=collapsed
  bool clipToBounds = false;

  // 2D transforms
  float translateX = 0.0f;
  float translateY = 0.0f;
  float scaleX = 1.0f;
  float scaleY = 1.0f;
  float rotateDeg = 0.0f;
  float originX = 0.5f;
  float originY = 0.5f;

  // Text / Button / Input (UTF-8)
  std::string text;
  std::string fontFamily; // Empty => backend default UI font
  float fontSize = 14.0f;
  uint32_t textColor = 0xffffffffu;
  int fontWeight = 400;
  bool fontItalic = false;
  int textAlign = 0;      // 0=left, 1=center, 2=right
  int verticalAlign = 1;  // 0=top, 1=center, 2=bottom
  bool textWrap = false;
  int maxLines = 0;

  // Input / TextField
  std::string hint;
  uint32_t placeholderColor = 0x9ca3afccu;
  bool editable = true;
  bool secure = false;
  int maxLength = 0;
  size_t caretBytePos = 0;

  // Switch
  bool checked = false;
  uint32_t accentColor = 0x00000000u; // 0 => theme default accent
  uint32_t offBgColor = 0x00000000u;
  float thumbAnim = 0.0f;

  // Slider / Progress
  float value = 0.0f;
  float minValue = 0.0f;
  float maxValue = 100.0f;
  uint32_t trackColor = 0x00000000u;

  // ActivityIndicator
  bool busy = false;

  // ScrollView
  int scrollOrientation = 0; // 0=vertical, 1=horizontal
  float scrollX = 0.0f;
  float scrollY = 0.0f;
  float contentWidth = 0.0f;
  float contentHeight = 0.0f;
  bool showScrollbar = true;

  // Image (opaque to shared engine; decoded/cached by platform backend by `imageSrc`)
  std::string imageSrc;
  int imageStretch = 1; // 0=none, 1=aspectFit, 2=aspectFill, 3=fill
  uint32_t tintColor = 0x00000000u;
  bool imageDirty = false;
  float imageNaturalW = 0.0f;
  float imageNaturalH = 0.0f;

  // Interaction & render state
  bool tapEnabled = false;
  bool everRendered = false;
};

namespace utf8 {

inline size_t prevBoundary(const std::string& s, size_t pos) {
  if (pos == 0 || s.empty()) return 0;
  size_t i = std::min(pos, s.size()) - 1;
  while (i > 0 && (static_cast<unsigned char>(s[i]) & 0xc0u) == 0x80u) {
    --i;
  }
  return i;
}

inline size_t nextBoundary(const std::string& s, size_t pos) {
  if (pos >= s.size()) return s.size();
  size_t i = pos + 1;
  while (i < s.size() && (static_cast<unsigned char>(s[i]) & 0xc0u) == 0x80u) {
    ++i;
  }
  return i;
}

inline size_t countCodepoints(const std::string& s, size_t maxBytes = std::string::npos) {
  size_t limit = std::min(maxBytes, s.size());
  size_t count = 0;
  for (size_t i = 0; i < limit; ++i) {
    if ((static_cast<unsigned char>(s[i]) & 0xc0u) != 0x80u) ++count;
  }
  return count;
}

inline void appendCodepoint(std::string& out, uint32_t cp) {
  if (cp <= 0x7fu) {
    out.push_back(static_cast<char>(cp));
  } else if (cp <= 0x7ffu) {
    out.push_back(static_cast<char>(0xc0u | (cp >> 6)));
    out.push_back(static_cast<char>(0x80u | (cp & 0x3fu)));
  } else if (cp <= 0xffffu) {
    out.push_back(static_cast<char>(0xe0u | (cp >> 12)));
    out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3fu)));
    out.push_back(static_cast<char>(0x80u | (cp & 0x3fu)));
  } else if (cp <= 0x10ffffu) {
    out.push_back(static_cast<char>(0xf0u | (cp >> 18)));
    out.push_back(static_cast<char>(0x80u | ((cp >> 12) & 0x3fu)));
    out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3fu)));
    out.push_back(static_cast<char>(0x80u | (cp & 0x3fu)));
  }
}

/** Decode one UTF-8 codepoint starting at `pos` and advance `pos`. */
inline uint32_t decodeNext(const std::string& s, size_t& pos) {
  if (pos >= s.size()) return 0u;
  unsigned char b0 = static_cast<unsigned char>(s[pos]);
  if (b0 < 0x80u) {
    pos += 1;
    return b0;
  }
  if ((b0 & 0xe0u) == 0xc0u && pos + 1 < s.size()) {
    unsigned char b1 = static_cast<unsigned char>(s[pos + 1]);
    if ((b1 & 0xc0u) == 0x80u) {
      pos += 2;
      return ((static_cast<uint32_t>(b0 & 0x1fu) << 6) | static_cast<uint32_t>(b1 & 0x3fu));
    }
  }
  if ((b0 & 0xf0u) == 0xe0u && pos + 2 < s.size()) {
    unsigned char b1 = static_cast<unsigned char>(s[pos + 1]);
    unsigned char b2 = static_cast<unsigned char>(s[pos + 2]);
    if ((b1 & 0xc0u) == 0x80u && (b2 & 0xc0u) == 0x80u) {
      pos += 3;
      return ((static_cast<uint32_t>(b0 & 0x0fu) << 12) |
              (static_cast<uint32_t>(b1 & 0x3fu) << 6) |
              static_cast<uint32_t>(b2 & 0x3fu));
    }
  }
  if ((b0 & 0xf8u) == 0xf0u && pos + 3 < s.size()) {
    unsigned char b1 = static_cast<unsigned char>(s[pos + 1]);
    unsigned char b2 = static_cast<unsigned char>(s[pos + 2]);
    unsigned char b3 = static_cast<unsigned char>(s[pos + 3]);
    if ((b1 & 0xc0u) == 0x80u && (b2 & 0xc0u) == 0x80u && (b3 & 0xc0u) == 0x80u) {
      pos += 4;
      return ((static_cast<uint32_t>(b0 & 0x07u) << 18) |
              (static_cast<uint32_t>(b1 & 0x3fu) << 12) |
              (static_cast<uint32_t>(b2 & 0x3fu) << 6) |
              static_cast<uint32_t>(b3 & 0x3fu));
    }
  }
  pos += 1;
  return 0xfffdu;
}

} // namespace utf8

} // namespace ns::desktop

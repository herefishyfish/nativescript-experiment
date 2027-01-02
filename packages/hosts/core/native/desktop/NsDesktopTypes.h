#pragma once

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <memory>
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

// Canonical opcodes locked 1-to-1 with native/kernel/include/ns_kernel.h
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
  OP_CREATE_DYNAMIC = 0x09,

  OP_LAYOUT_SET_F32 = 0x20,
  OP_LAYOUT_SET_I32 = 0x21,
  OP_LAYOUT_SET_EDGES_F32 = 0x22,
  OP_LAYOUT_RESET_STYLE = 0x23,
  OP_LAYOUT_SET_STR = 0x24,
  OP_APPLY_CSS_BLOCK = 0x25,

  OP_HOST_SET_BG_COLOR = 0x60,
  OP_HOST_SET_OPACITY = 0x61,
  OP_HOST_SET_VISIBILITY = 0x62,
  OP_HOST_SET_CLIP = 0x63,
  OP_HOST_SET_A11Y_I32 = 0x64,
  OP_HOST_SET_A11Y_STR = 0x65,
  OP_HOST_ADOPT_VIEW = 0x66,
  OP_HOST_SET_TRANSFORM = 0x67,
  OP_HOST_ANIM_SUBMIT = 0x68,
  OP_HOST_ANIM_CONTROL = 0x69,
};

enum StylePropId : uint16_t {
  // Canonical @ns-experiment/kernel StyleProp (1..33)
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

  // Extended Desktop/Compat F32 layout props (40..43)
  SP_ABS_LEFT = 40,
  SP_ABS_TOP = 41,
  SP_WRAP_ITEM_WIDTH = 42,
  SP_WRAP_ITEM_HEIGHT = 43,

  // Extended Desktop/Compat I32 layout props (50..59)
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

  // Extended CSS Grid & Web Layout props (aligned with ns_mason.h 60..81)
  SP_GRID_TEMPLATE_COLS = 60,
  SP_GRID_TEMPLATE_ROWS = 61,
  SP_GRID_AUTO_FLOW = 62,
  SP_GRID_AUTO_COLS = 63,
  SP_GRID_AUTO_ROWS = 64,
  SP_GRID_COL_START = 65,
  SP_GRID_COL_END = 66,
  SP_GRID_ROW_START = 67,
  SP_GRID_ROW_END = 68,
  SP_GRID_COLUMN = 69,
  SP_GRID_ROW_SHORTHAND = 70,
  SP_ALIGN_CONTENT = 71,
  SP_JUSTIFY_ITEMS = 72,
  SP_JUSTIFY_SELF = 73,
  SP_OVERFLOW_X = 74,
  SP_OVERFLOW_Y = 75,
  SP_LAYOUT_MODE = 76,
  SP_IS_LAYOUT_ONLY = 77,
  SP_BOX_SIZING = 78,
  SP_SCROLLBAR_WIDTH = 79,
  SP_GRID_COL_SPAN_EXACT = 80,
  SP_GRID_ROW_SPAN_EXACT = 81,

  // Extended CSS v2.1.0 layout props (82..88)
  SP_GRID_TEMPLATE_AREAS = 82,
  SP_GRID_AREA = 83,
  SP_DIRECTION = 84,
  SP_WRITING_MODE = 85,
  SP_Z_INDEX = 86,
  SP_FLOAT = 87,
  SP_CLEAR = 88,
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

enum A11yPropId : uint16_t {
  A11Y_ENABLED = 1,
  A11Y_HIDDEN = 2,
  A11Y_ROLE = 3,
  A11Y_STATE = 4,
  A11Y_LIVE_REGION = 5,
  A11Y_HEADING = 6,

  A11Y_LABEL = 10,
  A11Y_HINT = 11,
  A11Y_VALUE = 12,
  A11Y_IDENTIFIER = 13,
};

enum A11yRoleId : int32_t {
  A11Y_ROLE_NONE = 0,
  A11Y_ROLE_BUTTON = 1,
  A11Y_ROLE_LINK = 2,
  A11Y_ROLE_HEADER = 3,
  A11Y_ROLE_IMAGE = 4,
  A11Y_ROLE_IMAGE_BUTTON = 5,
  A11Y_ROLE_SEARCH = 6,
  A11Y_ROLE_SUMMARY = 7,
  A11Y_ROLE_STATIC_TEXT = 8,
  A11Y_ROLE_ADJUSTABLE = 9,
  A11Y_ROLE_CHECKBOX = 10,
  A11Y_ROLE_SWITCH = 11,
  A11Y_ROLE_RADIO_BUTTON = 12,
  A11Y_ROLE_TAB = 13,
  A11Y_ROLE_PROGRESS_BAR = 14,
  A11Y_ROLE_SPIN_BUTTON = 15,
  A11Y_ROLE_PLAYS_SOUND = 16,
  A11Y_ROLE_KEYBOARD_KEY = 17,
};

enum A11yStateId : int32_t {
  A11Y_STATE_NORMAL = 0,
  A11Y_STATE_SELECTED = 1,
  A11Y_STATE_CHECKED = 2,
  A11Y_STATE_UNCHECKED = 3,
  A11Y_STATE_DISABLED = 4,
};

enum A11yLiveRegionId : int32_t {
  A11Y_LIVE_NONE = 0,
  A11Y_LIVE_POLITE = 1,
  A11Y_LIVE_ASSERTIVE = 2,
};

/**
 * Lazy accessibility metadata allocated ONLY for nodes that receive `0x64`/`0x65`.
 * Zero overhead on unannotated nodes.
 */
struct NsNodeA11y {
  bool enabled = true;
  bool hidden = false;
  int32_t role = A11Y_ROLE_NONE;
  int32_t state = A11Y_STATE_NORMAL;
  int32_t liveRegion = A11Y_LIVE_NONE;
  bool heading = false;
  std::string label;
  std::string hint;
  std::string value;
  std::string identifier;
};

struct NsDialogOptions {
  std::string kind = "alert"; // "alert" | "confirm"
  std::string title;
  std::string message;
  std::string okButtonText = "OK";
  std::string cancelButtonText = "Cancel";
};

struct NsDialogResult {
  bool confirmed = true;
  bool nativeShown = false;
  std::string backend;
};

enum TransformPropId : uint16_t {
  TF_TRANSLATE_X = 1,
  TF_TRANSLATE_Y = 2,
  TF_SCALE_X = 3,
  TF_SCALE_Y = 4,
  TF_ROTATE = 5,
  TF_ROTATE_X = 6,
  TF_ROTATE_Y = 7,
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
  WOP_GESTURES = 0xa8,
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

  // Dynamic wire widget dispatch (16-bit propId = 1..65535)
  WOP_DYNAMIC = 0xff,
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

  // Canonical Mason view string props (aligned with packages/hosts/core/src/protocol.ts 100..115)
  VP_MASON_GRID_TEMPLATE_COLS = 100,
  VP_MASON_GRID_TEMPLATE_ROWS = 101,
  VP_MASON_GRID_COLUMN = 102,
  VP_MASON_GRID_ROW = 103,
  VP_MASON_BOX_SHADOW = 104,
  VP_MASON_BACKGROUND = 105,
  VP_MASON_BORDER_RADIUS_STR = 106,
  VP_MASON_BORDER_STR = 107,
  VP_MASON_OVERFLOW_X = 108,
  VP_MASON_OVERFLOW_Y = 109,
  VP_MASON_GRID_AUTO_FLOW = 110,
  VP_MASON_GRID_AUTO_ROWS = 111,
  VP_MASON_GRID_AUTO_COLS = 112,
  VP_MASON_CSS_BLOCK = 113,
  VP_MASON_GRID_TEMPLATE_AREAS = 114,
  VP_MASON_GRID_AREA = 115,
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
  IP_FOCUS = 25,
};

enum DesktopSwitchPropId : uint16_t {
  SWP_CHECKED = 1,
  SWP_ACCENT_COLOR = 2,
  SWP_OFF_BG_COLOR = 3,
  SWP_ENABLED = 4,
};

enum DesktopSliderPropId : uint16_t {
  SLP_VALUE = 1,
  SLP_MIN_VALUE = 2,
  SLP_MAX_VALUE = 3,
  SLP_ACCENT_COLOR = 4,
  SLP_STEP = 5,
  SLP_ENABLED = 6,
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

enum DesktopGesturePropId : uint16_t {
  GP_ENABLE_RECOGNIZER = 1,
  GP_DISABLE_RECOGNIZER = 2,
};

enum DesktopGestureTypeId : uint32_t {
  GESTURE_TAP = 1,
  GESTURE_DOUBLE_TAP = 2,
  GESTURE_LONG_PRESS = 3,
  GESTURE_PAN = 4,
  GESTURE_PINCH = 5,
  GESTURE_SWIPE = 6,
  GESTURE_ROTATION = 7,
};

enum DesktopGestureMaskBits : uint32_t {
  GESTURE_MASK_NONE = 0u,
  GESTURE_MASK_TAP = 1u << 1,
  GESTURE_MASK_DOUBLE_TAP = 1u << 2,
  GESTURE_MASK_LONG_PRESS = 1u << 3,
  GESTURE_MASK_PAN = 1u << 4,
  GESTURE_MASK_PINCH = 1u << 5,
  GESTURE_MASK_SWIPE = 1u << 6,
  GESTURE_MASK_ROTATION = 1u << 7,
};

enum DesktopGestureStateId : int32_t {
  GESTURE_STATE_BEGAN = 0,
  GESTURE_STATE_CHANGED = 1,
  GESTURE_STATE_ENDED = 2,
  GESTURE_STATE_CANCELLED = 3,
};

enum DesktopSwipeDirBits : uint32_t {
  SWIPE_DIR_RIGHT = 1u << 0,
  SWIPE_DIR_LEFT = 1u << 1,
  SWIPE_DIR_UP = 1u << 2,
  SWIPE_DIR_DOWN = 1u << 3,
  SWIPE_DIR_ALL = 0x0fu,
};

enum class NsPointerPhase : uint8_t {
  Down = 0,
  Move = 1,
  Up = 2,
  Cancel = 3,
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
  Dynamic,
};

struct DimValue {
  uint32_t unit = UNIT_AUTO; // UNIT_AUTO, UNIT_POINTS, UNIT_PERCENT
  float value = 0.0f;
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
  NodeValue,
  AnimStart,
  AnimFinish,
  AnimCancel,
  Gesture,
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
  std::string fontFamily; // Empty = OS default UI font
  float fontSize = 14.0f;
  int fontWeight = 400;
  bool italic = false;
  int textAlign = 0;      // 0=left, 1=center, 2=right, 3=justify
  int verticalAlign = 1;  // 0=top, 1=center, 2=bottom
  bool textWrap = false;
  int maxLines = 0;
  float lineHeight = 0.0f;
  bool lineHeightIsPx = false;
  float letterSpacing = 0.0f;
  uint8_t textTransform = 0u;
  uint8_t textOverflow = 0u;
  bool rtl = false;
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
  std::string eventName;
  uint32_t animId = 0;
  bool checked = false;
  float value = 0.0f;
  float scrollX = 0.0f;
  float scrollY = 0.0f;
  uint32_t gestureType = 0;
  int32_t gestureState = GESTURE_STATE_ENDED;
  float deltaX = 0.0f;
  float deltaY = 0.0f;
  float scale = 1.0f;
  float rotation = 0.0f;
  uint32_t direction = 0;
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
  uint32_t nativeViewCount = 0;
  uint64_t frameCount = 0;
  float width = 0.0f;
  float height = 0.0f;
  float dpiScale = 1.0f;
  double lastLayoutMs = 0.0;
  double lastFlushMs = 0.0;
  double lastRenderMs = 0.0;
  double p50FrameMs = 0.0;
  double p95FrameMs = 0.0;
  double p99FrameMs = 0.0;
  double maxFrameMs = 0.0;
  uint64_t droppedFrames = 0;
  uint64_t cssRebuildCount = 0;
  double cssRebuildMs = 0.0;
  uint64_t totalFlushes = 0;
  std::string displayBackend = "platform";
  uint64_t measureCalls = 0;
  uint64_t measureCacheHits = 0;
  uint32_t flattenedNodes = 0;
  std::string layoutEngine = "mason";
};

/**
 * Lightweight metadata for a node in the Mason layout + platform-view tree.
 * All rendering, hit-testing, caret editing, and scrollbars are owned by real OS platform views.
 */
struct NsDesktopNode {
  uint32_t id = 0;
  uint32_t parentId = 0;
  std::vector<uint32_t> children;
  uint8_t widgetOpcode = WOP_VIEW;
  uint16_t dynamicWidgetTypeId = 0;
  uint32_t flags = 0;
  NodeKind kind = NodeKind::Container;

  // Platform view lifecycle & flattening state
  bool hasNativeView = false;
  bool isAdoptedView = false;
  uint32_t attachedNativeParentId = UINT32_MAX; // UINT32_MAX = detached; 0 = top-level window root

  // Layout inputs tracked for root viewport restoration & scroll bounds
  DimValue styleWidth;
  DimValue styleHeight;
  float marginTop = 0.0f, marginRight = 0.0f, marginBottom = 0.0f, marginLeft = 0.0f;
  float padTop = 0.0f, padRight = 0.0f, padBottom = 0.0f, padLeft = 0.0f;
  int display = 0; // 0=flex, 1=block, 2=none, 3=grid

  // Computed layout output (DIPs)
  bool manualFrame = false;
  float x = 0.0f;
  float y = 0.0f;
  float width = 0.0f;
  float height = 0.0f;
  float flatX = 0.0f;
  float flatY = 0.0f;
  uint32_t flatParentId = 0;
  uint32_t rectFlags = 0;

  // Host state tracked for view-flattening eligibility & lazy materialization replay
  uint32_t bgColor = 0x00000000u;
  uint32_t borderColor = 0x00000000u;
  float borderWidth = 0.0f;
  float cornerRadius = 0.0f;
  float opacity = 1.0f;
  uint8_t visibility = 0; // 0=visible, 1=hidden, 2=collapsed
  bool clipToBounds = false;
  bool tapEnabled = false;
  bool hasTransform = false;
  float translateX = 0.0f;
  float translateY = 0.0f;
  float scaleX = 1.0f;
  float scaleY = 1.0f;
  float rotate = 0.0f;
  float rotateX = 0.0f;
  float rotateY = 0.0f;
  float originX = 0.5f;
  float originY = 0.5f;

  // Lazy accessibility state (nullptr when unannotated — zero heap allocation!)
  std::unique_ptr<NsNodeA11y> a11y;

  // Scroll state mirrored for world-rect calculation and content sizing
  int scrollOrientation = 0; // 0=vertical, 1=horizontal
  float scrollX = 0.0f;
  float scrollY = 0.0f;
  float contentWidth = 0.0f;
  float contentHeight = 0.0f;

  // Mason.1 CSS visual & pointer state
  bool hasCssVisual = false;
  bool pointerEventsNone = false;
  int32_t zIndex = 0;

  // 0xA8 gesture mask & cached text for cross-platform dumpTreeJson()
  uint32_t gestureMask = 0u;
  uint32_t swipeDirectionMask = SWIPE_DIR_ALL;
  std::string text;
};

namespace utf8 {

inline size_t countCodepoints(const std::string& s, size_t maxBytes = std::string::npos) {
  size_t limit = std::min(maxBytes, s.size());
  size_t count = 0;
  for (size_t i = 0; i < limit; ++i) {
    if ((static_cast<unsigned char>(s[i]) & 0xc0u) != 0x80u) ++count;
  }
  return count;
}

} // namespace utf8

} // namespace ns::desktop

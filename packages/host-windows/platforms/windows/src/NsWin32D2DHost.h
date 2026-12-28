#pragma once

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <d2d1.h>
#include <dwrite.h>
#include <wincodec.h>
#include <dwmapi.h>
#include <wrl/client.h>

#include <cstdint>
#include <string>
#include <unordered_map>
#include <vector>

namespace ns::win32 {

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

  // Extended Windows/Compat F32 layout props
  SP_ABS_LEFT = 40,
  SP_ABS_TOP = 41,
  SP_WRAP_ITEM_WIDTH = 42,
  SP_WRAP_ITEM_HEIGHT = 43,

  // Extended Windows/Compat I32 layout props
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

enum WinViewPropId : uint16_t {
  VP_CORNER_RADIUS = 1,
  VP_BORDER_WIDTH = 2,
  VP_BORDER_COLOR = 3,
  VP_FRAME_POS = 4,
  VP_FRAME_SIZE = 5,
  VP_TAP_ENABLED = 8,
  VP_GRID_ROWS_SPEC = 9,
  VP_GRID_COLS_SPEC = 10,
};

enum WinTextPropId : uint16_t {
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

enum WinInputPropId : uint16_t {
  IP_HINT = 20,
  IP_PLACEHOLDER_COLOR = 21,
  IP_EDITABLE = 22,
  IP_SECURE = 23,
  IP_MAX_LENGTH = 24,
};

enum WinSwitchPropId : uint16_t {
  SWP_CHECKED = 1,
  SWP_ACCENT_COLOR = 2,
  SWP_OFF_BG_COLOR = 3,
};

enum WinSliderPropId : uint16_t {
  SLP_VALUE = 1,
  SLP_MIN_VALUE = 2,
  SLP_MAX_VALUE = 3,
  SLP_ACCENT_COLOR = 4,
};

enum WinProgressPropId : uint16_t {
  PRP_VALUE = 1,
  PRP_MAX_VALUE = 2,
  PRP_ACCENT_COLOR = 3,
  PRP_TRACK_COLOR = 4,
};

enum WinActivityPropId : uint16_t {
  ACP_BUSY = 1,
  ACP_ACCENT_COLOR = 2,
};

enum WinScrollPropId : uint16_t {
  SCP_ORIENTATION = 1,
  SCP_SCROLL_X = 2,
  SCP_SCROLL_Y = 3,
  SCP_SCROLL_TO = 4,
  SCP_SHOW_INDICATOR = 5,
  SCP_CONTENT_SIZE = 6,
};

enum WinImagePropId : uint16_t {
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

enum class HostEventType : uint8_t {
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

struct WinHostEvent {
  HostEventType type = HostEventType::Tap;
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

struct WinWindowCreateOptions {
  std::string title = "NativeScript Windows";
  int width = 1200;
  int height = 800;
  int minWidth = 480;
  int minHeight = 360;
  bool darkMode = true;
  uint32_t backgroundColor = 0x1e1e1effu;
  bool hidden = false;
};

struct WinHostStats {
  bool open = false;
  uint32_t nodeCount = 0;
  uint64_t frameCount = 0;
  float width = 0.0f;
  float height = 0.0f;
  float dpiScale = 1.0f;
  double lastLayoutMs = 0.0;
};

struct WinTextMetrics {
  float width = 0.0f;
  float height = 0.0f;
};

struct WinD2DNode {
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
  int flexDirection = 0; // 0=row, 1=column, 2=row-reverse, 3=column-reverse
  int flexWrap = 0;      // 0=nowrap, 1=wrap, 2=wrap-reverse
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

  // Text / Button / Input
  std::wstring text;
  std::wstring fontFamily = L"Segoe UI Variable Text";
  float fontSize = 14.0f;
  uint32_t textColor = 0xffffffffu;
  int fontWeight = 400;
  bool fontItalic = false;
  int textAlign = 0;      // 0=left, 1=center, 2=right
  int verticalAlign = 1;  // 0=top, 1=center, 2=bottom
  bool textWrap = false;
  int maxLines = 0;

  // Input / TextField
  std::wstring hint;
  uint32_t placeholderColor = 0x9ca3afccu;
  bool editable = true;
  bool secure = false;
  int maxLength = 0;
  size_t caretPos = 0;

  // Switch
  bool checked = false;
  uint32_t accentColor = 0x0078d4ffu;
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

  // Image
  std::wstring imageSrc;
  int imageStretch = 1; // 0=none, 1=aspectFit, 2=aspectFill, 3=fill
  uint32_t tintColor = 0x00000000u;
  bool imageDirty = false;
  float imageNaturalW = 0.0f;
  float imageNaturalH = 0.0f;
  Microsoft::WRL::ComPtr<IWICBitmapSource> wicBitmap;
  Microsoft::WRL::ComPtr<ID2D1Bitmap> d2dBitmap;

  // Interaction & render state
  bool tapEnabled = false;
  bool everRendered = false;
};

class NsWin32D2DHost {
public:
  NsWin32D2DHost();
  ~NsWin32D2DHost();

  NsWin32D2DHost(const NsWin32D2DHost&) = delete;
  NsWin32D2DHost& operator=(const NsWin32D2DHost&) = delete;

  bool Create(const WinWindowCreateOptions& options, std::string& errOut);
  void Destroy();

  uint32_t FlushRing(void* data, size_t byteLen, std::string& errOut);
  bool PumpMessages(std::vector<WinHostEvent>& outEvents);
  void Render();

  void SetTitle(const std::string& utf8Title);
  void SetDarkMode(bool dark);
  void Resize(int dipWidth, int dipHeight);

  WinHostStats GetStats() const;
  bool GetNodeRect(uint32_t nodeId, float& x, float& y, float& w, float& h) const;
  WinTextMetrics MeasureText(
    const std::string& utf8Text,
    float fontSize,
    const std::string& fontFamily,
    int fontWeight,
    bool italic,
    float maxWidth
  );

  bool CaptureScreenshot(const std::string& utf8PngPath, std::string& errOut);

  void SimulateClick(float x, float y);
  void SimulateMove(float x, float y);
  void SimulateScroll(float x, float y, float deltaY, float deltaX);
  void SimulateText(const std::string& utf8Text);
  void SimulateKey(uint32_t vkCode);

private:
  static LRESULT CALLBACK StaticWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam);
  LRESULT HandleMessage(UINT msg, WPARAM wParam, LPARAM lParam);

  bool EnsureFactories(std::string& errOut);
  bool EnsureRenderTarget();
  void DiscardRenderTarget();
  void ApplyDwmDarkMode();

  // SAB command dispatch
  void DispatchCommand(
    uint8_t opcode,
    uint8_t flags,
    uint16_t propId,
    uint32_t nodeId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  );
  void DestroyNodeRecursive(uint32_t nodeId);
  void DetachFromParent(uint32_t nodeId);

  // Native C++17 Layout Engine (NsWin32Layout.cpp)
  void RunLayoutPass(float viewportW, float viewportH);
  void EnsureLayoutUpToDate();
  void MeasureNode(uint32_t nodeId, float availW, MeasureMode wMode, float availH, MeasureMode hMode);
  void LayoutNode(uint32_t nodeId, float left, float top, float right, float bottom);
  void LayoutChildAligned(uint32_t childId, float left, float top, float right, float bottom);
  void ZeroSubtree(uint32_t nodeId);
  bool IsNodeCollapsed(const WinD2DNode& node) const;
  WinTextMetrics MeasureNodeTextIntrinsic(const WinD2DNode& node, float maxWidth);
  static std::vector<GridTrackSpec> ParseGridTrackSpecs(const std::string& spec);
  static float ResolveDim(const DimValue& dim, float parentAvail, bool& isExplicit);
  static float ClampMinMax(const WinD2DNode& node, float val, bool isWidth, float parentAvail);

  // Rendering
  void RenderToTarget(ID2D1RenderTarget* rt, float vpW, float vpH, bool isOffscreen);
  void RenderNode(
    ID2D1RenderTarget* rt,
    ID2D1SolidColorBrush* brush,
    uint32_t nodeId,
    const D2D1::Matrix3x2F& parentTransform,
    float inheritedOpacity,
    bool isOffscreen
  );
  void RenderTextContent(
    ID2D1RenderTarget* rt,
    ID2D1SolidColorBrush* brush,
    const WinD2DNode& node,
    const std::wstring& displayText,
    uint32_t colorRgba,
    float effectiveOpacity,
    bool drawCaret
  );
  void RenderSwitch(ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, const WinD2DNode& node, float opacity);
  void RenderSlider(ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, const WinD2DNode& node, float opacity);
  void RenderProgress(ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, const WinD2DNode& node, float opacity);
  void RenderActivityIndicator(ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, const WinD2DNode& node, float opacity);
  void RenderImage(ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, WinD2DNode& node, float opacity, bool isOffscreen);
  void RenderScrollbars(ID2D1RenderTarget* rt, ID2D1SolidColorBrush* brush, const WinD2DNode& node, float opacity);

  Microsoft::WRL::ComPtr<IDWriteTextFormat> CreateTextFormat(
    const std::wstring& family,
    float fontSize,
    int fontWeight,
    bool italic,
    int textAlign,
    int verticalAlign,
    bool textWrap
  );
  void LoadNodeImage(WinD2DNode& node);

  // Hit-testing & input
  uint32_t HitTest(float x, float y) const;
  uint32_t HitTestNode(uint32_t nodeId, float x, float y, const D2D1::Matrix3x2F& parentTransform) const;
  uint32_t FindAncestorOfKind(uint32_t startId, NodeKind kind) const;
  uint32_t FindInteractiveTarget(uint32_t hitId) const;
  bool ComputeNodeWorldRect(uint32_t nodeId, D2D1_RECT_F& outRect) const;
  void UpdateSliderFromPoint(uint32_t nodeId, float x);
  void ClampScrollOffsets(WinD2DNode& node);
  void HandlePointerMove(float x, float y);
  void HandlePointerDown(float x, float y);
  void HandlePointerUp(float x, float y);
  void HandleWheel(float x, float y, float deltaY, float deltaX);
  void HandleCharInput(wchar_t ch);
  void HandleKeyDown(uint32_t vkCode);
  void UpdateCursorForNode(uint32_t nodeId);
  void StepAnimations();
  bool HasActiveAnimations() const;
  void PushEvent(const WinHostEvent& ev);

  // Helpers
  static std::wstring Utf8ToWide(const char* data, size_t len);
  static std::string WideToUtf8(const std::wstring& w);
  static D2D1_COLOR_F RgbaToD2D(uint32_t rgba, float opacityMul = 1.0f);
  static float BitsToFloat(uint32_t bits);
  static NodeKind KindForOpcode(uint8_t opcode);
  static LayoutKind LayoutKindForOpcode(uint8_t opcode);

  HWND hwnd_ = nullptr;
  bool comInitialized_ = false;
  bool open_ = false;
  bool darkMode_ = true;
  bool dirty_ = true;
  bool layoutDirty_ = true;
  bool trackingMouseLeave_ = false;

  int minWidth_ = 480;
  int minHeight_ = 360;
  float clientWidthDip_ = 1200.0f;
  float clientHeightDip_ = 800.0f;
  float dpiScale_ = 1.0f;
  uint32_t windowBgColor_ = 0x1e1e1effu;

  uint32_t rootId_ = 0;
  std::unordered_map<uint32_t, WinD2DNode> nodes_;

  uint32_t hoveredNodeId_ = 0;
  uint32_t pressedNodeId_ = 0;
  uint32_t focusedNodeId_ = 0;
  uint32_t activeSliderId_ = 0;

  uint64_t frameCount_ = 0;
  double lastLayoutMs_ = 0.0;
  ULONGLONG lastAnimTickMs_ = 0;
  ULONGLONG caretResetMs_ = 0;
  float spinnerAngleDeg_ = 0.0f;

  std::vector<WinHostEvent> pendingEvents_;

  Microsoft::WRL::ComPtr<ID2D1Factory> d2dFactory_;
  Microsoft::WRL::ComPtr<IDWriteFactory> dwriteFactory_;
  Microsoft::WRL::ComPtr<IWICImagingFactory> wicFactory_;
  Microsoft::WRL::ComPtr<ID2D1HwndRenderTarget> renderTarget_;
  Microsoft::WRL::ComPtr<ID2D1SolidColorBrush> solidBrush_;
};

} // namespace ns::win32

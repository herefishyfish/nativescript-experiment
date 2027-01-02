#pragma once

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <windowsx.h>
#include <dwmapi.h>
#include <dwrite.h>
#include <objbase.h>
#include <robuffer.h>
#include <wincodec.h>
#include <wrl/client.h>

#ifdef GetCurrentTime
#undef GetCurrentTime
#endif

#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Foundation.Numerics.h>
#include <winrt/Windows.Graphics.h>
#include <winrt/Windows.Storage.Streams.h>
#include <winrt/Windows.UI.h>
#include <winrt/Windows.UI.Text.h>
#include <winrt/Windows.UI.Xaml.Interop.h>
#include <winrt/Microsoft.UI.h>
#include <winrt/Microsoft.UI.Composition.h>
#include <winrt/Microsoft.UI.Interop.h>
#include <winrt/Microsoft.UI.Content.h>
#include <winrt/Microsoft.UI.Dispatching.h>
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.UI.Xaml.Automation.h>
#include <winrt/Microsoft.UI.Xaml.Automation.Peers.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Controls.Primitives.h>
#include <winrt/Microsoft.UI.Xaml.Hosting.h>
#include <winrt/Microsoft.UI.Xaml.Input.h>
#include <winrt/Microsoft.UI.Xaml.Markup.h>
#include <winrt/Microsoft.UI.Xaml.Media.h>
#include <winrt/Microsoft.UI.Xaml.Media.Imaging.h>
#include <winrt/Microsoft.UI.Xaml.Shapes.h>
#include <winrt/Microsoft.UI.Xaml.XamlTypeInfo.h>

#include "NsDesktopEngine.h"

#include <atomic>
#include <cstdint>
#include <cstdio>
#include <exception>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif

#ifndef DWMWA_CLOAK
#define DWMWA_CLOAK 13
#endif

#ifndef PW_RENDERFULLCONTENT
#define PW_RENDERFULLCONTENT 0x00000002
#endif

namespace ns::desktop {

using Microsoft::WRL::ComPtr;
namespace mux = winrt::Microsoft::UI::Xaml;
namespace muxc = winrt::Microsoft::UI::Xaml::Controls;
namespace muxcp = winrt::Microsoft::UI::Xaml::Controls::Primitives;
namespace muxh = winrt::Microsoft::UI::Xaml::Hosting;
namespace muxi = winrt::Microsoft::UI::Xaml::Input;
namespace muxm = winrt::Microsoft::UI::Xaml::Media;
namespace muxmi = winrt::Microsoft::UI::Xaml::Media::Imaging;
namespace muxs = winrt::Microsoft::UI::Xaml::Shapes;
namespace muxa = winrt::Microsoft::UI::Xaml::Automation;
namespace muxap = winrt::Microsoft::UI::Xaml::Automation::Peers;
namespace mud = winrt::Microsoft::UI::Dispatching;
namespace muc = winrt::Microsoft::UI::Composition;

inline constexpr const wchar_t* kHostWindowClass = L"NativeScriptWinUI3HostWindow";
inline constexpr float kWinUIPi = 3.14159265358979323846f;

// Official WinUI 3 XAML Islands Application + IXamlMetadataProvider so XamlControlsResources
// provides full Fluent 2 templates for TextBox, PasswordBox, ProgressBar, ProgressRing, etc.
struct NsWinUIIslandApp
  : mux::ApplicationT<NsWinUIIslandApp, mux::Markup::IXamlMetadataProvider> {
  winrt::Microsoft::UI::Xaml::XamlTypeInfo::XamlControlsXamlMetaDataProvider provider_;

  mux::Markup::IXamlType GetXamlType(winrt::Windows::UI::Xaml::Interop::TypeName const& type) {
    return provider_.GetXamlType(type);
  }
  mux::Markup::IXamlType GetXamlType(winrt::hstring const& fullName) {
    return provider_.GetXamlType(fullName);
  }
  winrt::com_array<mux::Markup::XmlnsDefinition> GetXmlnsDefinitions() {
    return provider_.GetXmlnsDefinitions();
  }
};

class NsWinUIPlatformBackend;

// Process/thread-wide WinUI 3 Island runtime singletons (orderly shutdown via napi env cleanup hook)
struct WinUI3RuntimeSingleton {
  bool bootstrapped = false;
  bool classRegistered = false;
  HANDLE actCtx = INVALID_HANDLE_VALUE;
  ULONG_PTR actCtxCookie = 0;
  HMODULE winAppRuntimeDll = nullptr;
  mud::DispatcherQueueController dqController{ nullptr };
  winrt::com_ptr<NsWinUIIslandApp> xamlApp;
  muxh::WindowsXamlManager xamlManager{ nullptr };
  ComPtr<IDWriteFactory> dwriteFactory;
  ComPtr<IWICImagingFactory> wicFactory;
  std::vector<NsWinUIPlatformBackend*> activeBackends;
};

struct DecodedImagePixels {
  std::vector<uint8_t> bgra;
  uint32_t width = 0;
  uint32_t height = 0;
};

// Shared runtime & conversion helpers (NsWinUIRuntime.cpp)
WinUI3RuntimeSingleton& winuiRuntimeSingleton();
std::wstring winuiUtf8ToWide(const char* data, size_t len);
std::wstring winuiUtf8ToWide(const std::string& s);
std::string winuiWideToUtf8(const wchar_t* data, size_t len);
std::string winuiWideToUtf8(const std::wstring& s);
std::string winuiHstringToUtf8(const winrt::hstring& hs);
winrt::hstring winuiUtf8ToHstring(const std::string& s);
float winuiBitsToFloat(uint32_t bits);
float winuiClamp01(float v);
NodeKind winuiNodeKindForOpcode(uint8_t opcode);
bool decodeImageWithWic(IWICImagingFactory* wic, const std::string& src, DecodedImagePixels& out);
bool saveBgraToPngFile(
  IWICImagingFactory* wic,
  const std::string& utf8PngPath,
  const uint8_t* bgraData,
  uint32_t width,
  uint32_t height,
  std::string& errOut
);
bool ensureWinUI3RuntimeInitialized(std::string& errOut);

// Visual & typography helpers (NsWinUIBackend.cpp)
winrt::Windows::UI::Color rgbaToWinColor(uint32_t rgba);
muxm::SolidColorBrush makeSolidBrush(uint32_t rgba);
std::wstring applyTextTransformW(const std::wstring& src, uint8_t mode);
winrt::Windows::UI::Text::FontStretch mapFontStretch(uint8_t pct);
DWRITE_FONT_STRETCH mapDWriteFontStretch(uint8_t pct);

inline void logWinUIException(const char* context, const winrt::hresult_error& e) noexcept {
#if defined(_DEBUG) || !defined(NDEBUG)
  char msgBuf[256] = {};
  auto wmsg = e.message();
  if (!wmsg.empty()) {
    WideCharToMultiByte(
      CP_UTF8, 0, wmsg.c_str(), static_cast<int>(wmsg.size()),
      msgBuf, static_cast<int>(sizeof(msgBuf) - 1), nullptr, nullptr);
  }
  char line[512];
  std::snprintf(
    line, sizeof(line),
    "[NsWinUIBackend] %s winrt::hresult_error (0x%08X): %s\n",
    context ? context : "(unknown)",
    static_cast<unsigned int>(e.code().value),
    msgBuf);
  OutputDebugStringA(line);
#else
  (void)context;
  (void)e;
#endif
}

inline void logWinUIStdException(const char* context, const std::exception& e) noexcept {
#if defined(_DEBUG) || !defined(NDEBUG)
  char line[512];
  std::snprintf(
    line, sizeof(line),
    "[NsWinUIBackend] %s std::exception: %s\n",
    context ? context : "(unknown)",
    e.what() ? e.what() : "(unknown)");
  OutputDebugStringA(line);
#else
  (void)context;
  (void)e;
#endif
}

/* ============================================================================
 * Per-Node Real WinUI 3 Control Record
 * ============================================================================ */

struct WinUIViewRecord {
  uint32_t nodeId = 0;
  uint8_t widgetOpcode = WOP_VIEW;
  NodeKind kind = NodeKind::Container;
  bool isAdopted = false;
  bool isDynamicPlugin = false;
  bool a11yApplied = false;
  bool suppressEvents = false;
  bool multiline = false;
  bool secure = false;
  bool editable = true;
  bool tapEnabled = false;
  bool pointerEventsNone = false;
  bool hasBgColor = false;
  bool hasGradient = false;
  bool hasTextColor = false;
  bool hasBorder = false;
  bool hasCornerRadius = false;
  bool hasBoxShadow = false;
  bool hasCssTransform = false;
  bool checked = false;
  bool busy = false;
  bool showScrollIndicator = true;

  // Real WinUI 3 XAML elements
  mux::FrameworkElement attachElement{ nullptr };   // Element added to parent Canvas
  mux::FrameworkElement primaryElement{ nullptr };  // Semantic WinUI 3 control (get_class_name)
  muxc::Border boxBorder{ nullptr };                // Border for container/text/image visuals
  muxc::Canvas childCanvas{ nullptr };              // Child host Canvas for containers & ScrollViewer
  muxm::CompositeTransform compositeTransform{ nullptr };
  muxm::ThemeShadow themeShadow{ nullptr };
  muc::SpriteVisual shadowVisual{ nullptr };
  muxs::Rectangle dashedBorderRect{ nullptr };

  // Dynamic widget plugin reference (when kind == NodeKind::Dynamic)
  std::shared_ptr<NsDesktopWidgetPlugin> plugin;
  NsNativeViewHandle pluginHandle = 0;

  // Parent attachment tracking
  uint32_t attachedParentId = UINT32_MAX;

  // Visual / widget state
  uint32_t bgColor = 0u;
  uint32_t textColor = 0u;
  uint32_t borderColor = 0u;
  float borderWidth = 0.0f;
  float cornerRadius = 0.0f;
  float cornerRadii[4] = { 0.0f, 0.0f, 0.0f, 0.0f };
  uint8_t cornerRadiusIsPct[4] = { 0, 0, 0, 0 };
  float opacity = 1.0f;
  uint8_t visibility = 0; // 0=visible, 1=hidden, 2=collapsed
  int32_t zIndex = 0;
  uint8_t borderStyle = NS_MASON_BORDER_SOLID;
  uint8_t cursor = NS_MASON_CURSOR_AUTO;
  uint32_t gestureMask = 0u;
  uint32_t swipeDirectionMask = SWIPE_DIR_ALL;
  float textIndent = 0.0f;
  uint32_t caretColor = 0u;
  std::string bgImageUrl;

  // Transform state (host OP_HOST_SET_TRANSFORM + CSS transform)
  float scaleX = 1.0f;
  float scaleY = 1.0f;
  float rotateDeg = 0.0f;
  float skewXDeg = 0.0f;
  float skewYDeg = 0.0f;
  float cssTx = 0.0f;
  float cssTy = 0.0f;
  float originX = 0.5f;
  float originY = 0.5f;

  // Text / typography state
  std::string text;
  std::string hint;
  std::string fontFamily;
  float fontSize = 14.0f;
  int fontWeight = 400;
  uint8_t fontStyle = NS_MASON_FONT_STYLE_NORMAL;
  uint8_t fontStretch = 100;
  int textAlign = 0;       // 0=left, 1=center, 2=right, 3=justify
  int verticalAlign = 1;   // 0=top, 1=center, 2=bottom
  bool textWrap = false;
  int maxLines = 0;
  float lineHeight = 0.0f;
  bool lineHeightIsPx = false;
  float letterSpacing = 0.0f;
  uint8_t textDecorations = NS_MASON_TEXT_DECO_NONE;
  uint8_t textTransform = NS_MASON_TEXT_TRANSFORM_NONE;
  uint8_t textOverflow = NS_MASON_TEXT_OVERFLOW_CLIP;
  uint8_t whiteSpace = NS_MASON_WHITE_SPACE_NORMAL;
  uint8_t direction = NS_MASON_DIR_LTR;
  int maxLength = 0;

  // Slider / Progress / Switch
  float minValue = 0.0f;
  float maxValue = 100.0f;
  float value = 0.0f;
  float step = 0.0f;

  // ScrollViewer
  int scrollOrientation = 0; // 0=vertical, 1=horizontal
  float scrollX = 0.0f;
  float scrollY = 0.0f;
  float viewportWidth = 0.0f;
  float viewportHeight = 0.0f;
  float contentWidth = 0.0f;
  float contentHeight = 0.0f;

  // Image
  std::string imageSrc;
  int imageStretch = 0;
  float imageNaturalW = 0.0f;
  float imageNaturalH = 0.0f;

  // Last applied frame (DIPs)
  float frameW = 0.0f;
  float frameH = 0.0f;

  // Event tokens for clean teardown
  winrt::event_token clickToken{};
  winrt::event_token toggledToken{};
  winrt::event_token valueChangedToken{};
  winrt::event_token textChangedToken{};
  winrt::event_token passwordChangedToken{};
  winrt::event_token gotFocusToken{};
  winrt::event_token lostFocusToken{};
  winrt::event_token viewChangedToken{};
  winrt::event_token pointerReleasedToken{};
  winrt::event_token doubleTappedToken{};
  winrt::event_token holdingToken{};
  winrt::event_token manipulationStartedToken{};
  winrt::event_token manipulationDeltaToken{};
  winrt::event_token manipulationCompletedToken{};
  winrt::event_token pointerEnteredToken{};
  winrt::event_token pointerExitedToken{};
};

/* ============================================================================
 * Real WinUI 3 (`Microsoft.UI.Xaml`) Platform View Backend
 * ============================================================================ */

class NsWinUIPlatformBackend final : public NsPlatformViewBackend {
public:
  explicit NsWinUIPlatformBackend(NsDesktopEngine* engine);
  ~NsWinUIPlatformBackend() override;

  // Window Lifecycle (NsWinUIWindow.cpp)
  bool createWindow(const NsWindowCreateOptions& opts, std::string& errOut) override;
  void destroyWindow() override;
  bool isOpen() const override;
  void setTitle(const std::string& title) override;
  void setDarkMode(bool dark) override;
  void resize(int width, int height) override;
  bool pumpEvents() override;
  float getDpiScale() const override { return dpiScale_; }
  std::string getDisplayBackend() const override { return "winui3-xaml"; }
  float getWidth() const override { return clientWidthDip_; }
  float getHeight() const override { return clientHeightDip_; }
  bool captureScreenshot(const std::string& pngPath, std::string& errOut) override;
  bool captureBurstFrames(
    uint32_t count,
    uint32_t intervalMs,
    const std::string& outDir,
    std::vector<std::string>& outPaths,
    std::string& errOut
  ) override;
  void setAnimationTickActive(bool active) override;
  NsDialogResult showDialog(const NsDialogOptions& opts) override;
  bool applyNodeA11y(uint32_t nodeId, const NsNodeA11y& a11y) override;
  bool hasNativeA11yApplied(uint32_t nodeId) const override;

  // Real WinUI 3 Platform View Lifecycle (NsWinUINodes.cpp)
  bool createNativeView(uint32_t nodeId, uint8_t widgetOpcode, uint32_t flags) override;
  bool createDynamicNativeView(
    uint32_t nodeId,
    const std::shared_ptr<NsDesktopWidgetPlugin>& plugin,
    uint32_t createFlags
  ) override;
  bool adoptNativeView(uint32_t nodeId, NsNativeViewHandle platformHandle) override;
  NsNativeViewHandle getNativeParentHandle(uint32_t parentNodeId) const override;
  void destroyNativeView(uint32_t nodeId) override;
  void attachChild(uint32_t parentId, uint32_t childId, int32_t index) override;
  void detachChild(uint32_t parentId, uint32_t childId) override;
  void applyFrame(uint32_t nodeId, float x, float y, float w, float h, bool clipped) override;

  // Property Setters, CSS Visual Styling & Measurement (NsWinUIProps.cpp & NsWinUIBackend.cpp)
  void setHostProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override;
  void setWidgetProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1
  ) override;
  void setWidgetStringProp(
    uint32_t nodeId,
    uint8_t opcode,
    uint16_t propId,
    const std::string& value
  ) override;
  void applyCssVisualStyle(uint32_t nodeId, const ns_visual_style_t& vis) override;
  void setDynamicWidgetProp(
    uint32_t nodeId,
    uint16_t propId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  ) override;
  void setGestureMask(
    uint32_t nodeId,
    uint32_t mask,
    uint32_t swipeDirectionMask = SWIPE_DIR_ALL
  ) override;
  ns_measure_size_t measureNativeView(
    uint32_t nodeId,
    float knownW,
    float knownH,
    float availW,
    float availH
  ) override;
  NsTextMetrics measureText(
    const std::string& text,
    const NsTextStyle& style,
    float maxWidth
  ) override;

  // Introspection & Synthetic Testing Hooks (NsWinUIEvents.cpp)
  std::string getNativeViewClass(uint32_t nodeId) const override;
  NsNativeViewHandle getNativeViewHandle(uint32_t nodeId) const override;
  void flushPresentation() override;
  void simulateClick(float x, float y) override;
  void simulateMove(float x, float y) override;
  void simulateScroll(float x, float y, float deltaY, float deltaX) override;
  void simulateText(const std::string& utf8Text) override;
  void simulateKey(uint32_t keyCode) override;
  void simulatePointer(NsPointerPhase phase, float x, float y, uint32_t pointerId = 0) override;
  void simulateDrag(float x1, float y1, float x2, float y2, uint32_t steps = 10, uint32_t durationMs = 160) override;
  void simulateSwipe(float x1, float y1, float x2, float y2, uint32_t durationMs = 120) override;
  void simulateLongPress(float x, float y) override;

private:
  // Internal helpers
  uint32_t effectiveWindowBgColor() const;
  uint32_t defaultTextColor() const;
  void applyDefaultInputChrome(WinUIViewRecord& rec);
  WinUIViewRecord* findRecord(uint32_t nodeId);
  void applyWindowTitlebarTheme();
  void syncSiteBridgeSize();

  void wireTextBoxEvents(WinUIViewRecord& rec, muxc::TextBox const& tb);
  void wirePasswordBoxEvents(WinUIViewRecord& rec, muxc::PasswordBox const& pb);
  void revokeControlEvents(WinUIViewRecord& rec);
  void setInputSecure(WinUIViewRecord& rec, bool secure);
  void detachElementFromCurrentParent(WinUIViewRecord& rec);

  void applyBackgroundBrush(WinUIViewRecord& rec, muxm::Brush const& brush);
  void applyBorderBrush(WinUIViewRecord& rec, muxm::Brush const& brush);
  void applyBorderThickness(WinUIViewRecord& rec, float l, float t, float r, float b);
  void applyResolvedCornerRadius(WinUIViewRecord& rec);
  void applyVisibility(WinUIViewRecord& rec);
  void applyCompositeTransform(WinUIViewRecord& rec);
  void applyForeground(WinUIViewRecord& rec, uint32_t rgba);
  void applyTypography(WinUIViewRecord& rec);
  void applyTextAlignment(WinUIViewRecord& rec);
  void applyTextWrappingAndLines(WinUIViewRecord& rec);
  void applyBorderStyleOverlay(WinUIViewRecord& rec);
  void applyCursorEvents(WinUIViewRecord& rec);
  void applyWin32Cursor(uint8_t cursorMode);
  void loadImageSource(WinUIViewRecord& rec, const std::string& src);
  void loadBackgroundImageUrl(WinUIViewRecord& rec, const std::string& url);
  void applyDecodedImageToNode(uint32_t nodeId, const std::string& expectedSrc, const std::shared_ptr<const DecodedImagePixels>& decoded);
  void applyDecodedBgImageToNode(uint32_t nodeId, const std::string& expectedUrl, const std::shared_ptr<const DecodedImagePixels>& decoded);
  bool captureClientFrameToBuffer(int& outW, int& outH, bool allowWaitFlush, std::string& errOut);
  void releaseCaptureSurface();

  uint32_t findInteractiveViewAt(float x, float y) const;
  uint32_t findGestureViewAt(float x, float y, uint32_t requiredMask) const;
  uint32_t findScrollViewAt(float x, float y) const;

  static LRESULT CALLBACK hostWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam);
  LRESULT handleHostMessage(UINT msg, WPARAM wParam, LPARAM lParam);

  NsDesktopEngine* engine_ = nullptr;
  HWND hwnd_ = nullptr;
  muxh::DesktopWindowXamlSource xamlSource_{ nullptr };
  muxc::Canvas rootHostCanvas_{ nullptr };
  mud::DispatcherQueueTimer animTimer_{ nullptr };
  winrt::event_token renderingToken_{};
  winrt::event_token animTimerToken_{};

  bool open_ = false;
  bool hidden_ = false;
  bool darkMode_ = true;
  bool animTickActive_ = false;
  uint32_t windowBgColor_ = 0x1e1e1effu;

  int minWidth_ = 480;
  int minHeight_ = 360;
  float clientWidthDip_ = 1200.0f;
  float clientHeightDip_ = 800.0f;
  float dpiScale_ = 1.0f;
  uint32_t focusedNodeId_ = 0;
  uint8_t activeCursor_ = NS_MASON_CURSOR_AUTO;

  // Reusable offscreen capture surface (zero per-frame GDI allocation)
  HDC captureMemDc_ = nullptr;
  HBITMAP captureDib_ = nullptr;
  HGDIOBJ captureOldBmp_ = nullptr;
  uint8_t* captureBits_ = nullptr;
  int captureW_ = 0;
  int captureH_ = 0;

  // Synthetic E2E pointer tracking
  bool synthPointerDown_ = false;
  uint32_t synthPointerNodeId_ = 0;
  float synthStartX_ = 0.0f;
  float synthStartY_ = 0.0f;
  float synthLastX_ = 0.0f;
  float synthLastY_ = 0.0f;
  bool synthPanActive_ = false;
  uint32_t synthLastTapNodeId_ = 0;
  int64_t synthLastTapMs_ = 0;

  std::shared_ptr<std::atomic<bool>> alive_ = std::make_shared<std::atomic<bool>>(true);
  std::unordered_map<uint32_t, std::unique_ptr<WinUIViewRecord>> views_;
};

} // namespace ns::desktop

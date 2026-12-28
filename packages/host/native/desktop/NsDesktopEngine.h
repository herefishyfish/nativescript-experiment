#pragma once

#include "NsDesktopTypes.h"
#include "NsPlatformBackend.h"

#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

namespace ns::desktop {

/**
 * Shared pure-ISO C++17 desktop engine owning:
 * - Lock-free SAB CommandRingBuffer decoding & node tree management
 * - All 8 NativeScript compat layout containers (`NsDesktopLayout.cpp`)
 * - Shared Fluent/Adwaita-aware scene painting (`paintTree(NsCanvas2D&)`)
 * - Hit-testing, hover/pressed state, Switch/Slider drag, TextField editing/caret,
 *   ScrollView wheel/clamping/scrollbars, and smooth animations.
 *
 * Delegates all OS-specific work strictly through `NsDesktopWindowBackend`,
 * `NsCanvas2D`, and `NsTextMeasurer`.
 */
class NsDesktopEngine {
public:
  NsDesktopEngine();
  ~NsDesktopEngine();

  NsDesktopEngine(const NsDesktopEngine&) = delete;
  NsDesktopEngine& operator=(const NsDesktopEngine&) = delete;

  // Lifecycle & public host API (invoked by NsDesktopNapi.cpp)
  bool createWindow(const NsWindowCreateOptions& options, std::string& errOut);
  void destroyWindow();

  uint32_t flushRing(void* data, size_t byteLen, std::string& errOut);
  bool pumpEvents(std::vector<NsDesktopEvent>& outEvents);
  void pollEvents(std::vector<NsDesktopEvent>& outEvents);
  void render();

  void setTitle(const std::string& utf8Title);
  void setDarkMode(bool dark);
  void resize(int dipWidth, int dipHeight);

  NsDesktopStats getStats() const;
  bool getNodeRect(uint32_t nodeId, float& x, float& y, float& w, float& h);
  NsTextMetrics measureText(
    const std::string& utf8Text,
    float fontSize,
    const std::string& fontFamily,
    int fontWeight,
    bool italic,
    float maxWidth
  );
  bool captureScreenshot(const std::string& utf8PngPath, std::string& errOut);

  void simulateClick(float x, float y);
  void simulateMove(float x, float y);
  void simulateScroll(float x, float y, float deltaY, float deltaX);
  void simulateText(const std::string& utf8Text);
  void simulateKey(uint32_t keyCode);

  // Backend callbacks (invoked by platform window backends on OS events & paint)
  void paintTree(NsCanvas2D& canvas);
  void ensureLayoutUpToDate();
  void onResize(float widthDip, float heightDip);
  void onCloseRequested();
  void onPointerMove(float x, float y);
  void onPointerLeave();
  void onPointerDown(float x, float y);
  void onPointerUp(float x, float y);
  void onWheel(float x, float y, float deltaY, float deltaX);
  void onCharInput(uint32_t unicodeCp);
  void onKeyDown(uint32_t keyCode);

  bool isOpen() const { return open_; }
  bool isDarkMode() const { return darkMode_; }
  bool hasFocusedInput() const { return focusedNodeId_ != 0; }
  float clientWidth() const { return clientWidthDip_; }
  float clientHeight() const { return clientHeightDip_; }
  uint32_t windowBackgroundColor() const { return windowBgColor_; }

private:
  // SAB command dispatch
  void dispatchCommand(
    uint8_t opcode,
    uint8_t flags,
    uint16_t propId,
    uint32_t nodeId,
    uint32_t arg0,
    uint32_t arg1,
    const uint8_t* slabData,
    uint32_t slabLen
  );
  void destroyNodeRecursive(uint32_t nodeId);
  void detachFromParent(uint32_t nodeId);

  // Native C++17 Layout Engine (NsDesktopLayout.cpp)
  void runLayoutPass(float viewportW, float viewportH);
  void measureNode(uint32_t nodeId, float availW, MeasureMode wMode, float availH, MeasureMode hMode);
  void layoutNode(uint32_t nodeId, float left, float top, float right, float bottom);
  void layoutChildAligned(uint32_t childId, float left, float top, float right, float bottom);
  void zeroSubtree(uint32_t nodeId);
  bool isNodeCollapsed(const NsDesktopNode& node) const;
  NsTextMetrics measureNodeTextIntrinsic(const NsDesktopNode& node, float maxWidth);
  static std::vector<GridTrackSpec> parseGridTrackSpecs(const std::string& spec);
  static float resolveDim(const DimValue& dim, float parentAvail, bool& isExplicit);
  static float clampMinMax(const NsDesktopNode& node, float val, bool isWidth, float parentAvail);

  // Shared Scene Rendering (NsDesktopEngine.cpp)
  void paintNode(NsCanvas2D& canvas, uint32_t nodeId);
  void paintTextContent(
    NsCanvas2D& canvas,
    const NsDesktopNode& node,
    const std::string& displayText,
    uint32_t colorRgba,
    bool drawCaret
  );
  void paintSwitch(NsCanvas2D& canvas, const NsDesktopNode& node);
  void paintSlider(NsCanvas2D& canvas, const NsDesktopNode& node);
  void paintProgress(NsCanvas2D& canvas, const NsDesktopNode& node);
  void paintActivityIndicator(NsCanvas2D& canvas, const NsDesktopNode& node);
  void paintScrollbars(NsCanvas2D& canvas, const NsDesktopNode& node);

  // Hit-testing & interaction
  uint32_t hitTest(float x, float y) const;
  uint32_t hitTestNode(uint32_t nodeId, float x, float y, const NsMat2D& parentTransform) const;
  uint32_t findAncestorOfKind(uint32_t startId, NodeKind kind) const;
  uint32_t findInteractiveTarget(uint32_t hitId) const;
  bool computeNodeWorldRect(uint32_t nodeId, NsRect& outRect) const;
  void updateSliderFromPoint(uint32_t nodeId, float x);
  void clampScrollOffsets(NsDesktopNode& node);
  void updateCursorForNode(uint32_t nodeId);
  void stepAnimations();
  void pushEvent(const NsDesktopEvent& ev);

  // Helpers
  static uint64_t monotonicMs();
  static float bitsToFloat(uint32_t bits);
  static NodeKind kindForOpcode(uint8_t opcode);
  static LayoutKind layoutKindForOpcode(uint8_t opcode);
  static NsMat2D computeLocalTransform(const NsDesktopNode& n);
  static NsTextStyle makeTextStyle(const NsDesktopNode& n);
  NsThemeStyle themeStyle() const;

  std::unique_ptr<NsDesktopWindowBackend> backend_;

  bool open_ = false;
  bool darkMode_ = true;
  bool dirty_ = true;
  bool layoutDirty_ = true;

  int minWidth_ = 480;
  int minHeight_ = 360;
  float clientWidthDip_ = 1200.0f;
  float clientHeightDip_ = 800.0f;
  uint32_t windowBgColor_ = 0x1e1e1effu;

  uint32_t rootId_ = 0;
  std::unordered_map<uint32_t, NsDesktopNode> nodes_;

  uint32_t hoveredNodeId_ = 0;
  uint32_t pressedNodeId_ = 0;
  uint32_t focusedNodeId_ = 0;
  uint32_t activeSliderId_ = 0;

  uint64_t frameCount_ = 0;
  double lastLayoutMs_ = 0.0;
  uint64_t lastAnimTickMs_ = 0;
  uint64_t caretResetMs_ = 0;
  float spinnerAngleDeg_ = 0.0f;

  std::vector<NsDesktopEvent> pendingEvents_;
};

} // namespace ns::desktop

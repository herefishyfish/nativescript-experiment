#pragma once

#include "NsDesktopTypes.h"
#include "NsDesktopAnimations.h"
#include "NsPlatformBackend.h"
#include "ns_mason.h"

#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

namespace ns::desktop {

struct NsDynamicWidgetRegistration {
  uint16_t widgetTypeId = 0;
  uint32_t backendId = 0;
  std::string qualifiedName;
  std::vector<std::string> propNames;
  uint8_t fallbackOpcode = WOP_VIEW;
  std::shared_ptr<NsDesktopWidgetPlugin> plugin;
};

/**
 * Pure C++17 real platform-view desktop engine (modeled after Android's
 * `NsMasonBackend` v2 + `NsAndroidRuntime`):
 * - Lock-free SAB CommandRingBuffer consumer (`flushRing`)
 * - Headless Rust + Taffy `ns-mason-core` v2 layout & view flattening
 * - Real native OS view lifecycle, prop forwarding, and dynamic widget plugins
 *   (`0x09` / `0xFF` + `syncWireRegistry`, `0x66` `HOST_ADOPT_VIEW`)
 * - ZERO custom canvas painting, custom hit-testing, custom caret, or custom scrollbars.
 *
 * Delegates all OS-specific views, styling, measurement, events, and screenshots
 * strictly through `NsPlatformViewBackend`.
 */
class NsDesktopEngine : private anim::NsDesktopAnimHost {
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
  std::string getNativeViewClass(uint32_t nodeId) const;
  NsNativeViewHandle getNativeViewHandle(uint32_t nodeId) const;
  const NsNodeA11y* getNodeA11y(uint32_t nodeId, bool* outNativeApplied = nullptr) const;
  bool getNodeVisualState(
    uint32_t nodeId,
    float& opacity,
    float& translateX,
    float& translateY,
    float& scaleX,
    float& scaleY,
    float& rotate,
    uint32_t& bgColor
  ) const;
  uint32_t getActiveAnimationCount() const { return animEngine_.activeCount(); }
  void setAnimatorDurationScale(float scale);
  float getAnimatorDurationScale() const { return animEngine_.durationScale(); }
  NsDialogResult showDialog(const NsDialogOptions& options);
  std::string dumpTreeJson();

  /** Step active NSA1 native animations using monotonic clock (called by OS timer/tick & pumpEvents). */
  bool tickAnimations();

  NsTextMetrics measureText(
    const std::string& utf8Text,
    float fontSize,
    const std::string& fontFamily,
    int fontWeight,
    bool italic,
    float maxWidth
  );
  bool captureScreenshot(const std::string& utf8PngPath, std::string& errOut);
  bool captureBurstFrames(
    uint32_t count,
    uint32_t intervalMs,
    const std::string& outDir,
    std::vector<std::string>& outPaths,
    std::string& errOut
  );

  // Dynamic widget plugin SPI & WireRegistry handshake
  NsDynamicWidgetRegistration registerDynamicWidget(
    const std::string& qualifiedName,
    const std::vector<std::string>& propNames,
    uint8_t fallbackOpcode = WOP_VIEW,
    std::shared_ptr<NsDesktopWidgetPlugin> plugin = nullptr
  );
  std::string getWireRegistryJson() const;

  // Synthetic test interaction hooks (forwarded to real OS controls in backend)
  void simulateClick(float x, float y);
  void simulateMove(float x, float y);
  void simulateScroll(float x, float y, float deltaY, float deltaX);
  void simulateText(const std::string& utf8Text);
  void simulateKey(uint32_t keyCode);
  void simulatePointer(NsPointerPhase phase, float x, float y, uint32_t pointerId = 0);
  void simulateDrag(float x1, float y1, float x2, float y2, uint32_t steps = 10, uint32_t durationMs = 160);
  void simulateSwipe(float x1, float y1, float x2, float y2, uint32_t durationMs = 120);
  void simulateLongPress(float x, float y);

  // Layout & backend event callbacks (invoked by NsPlatformViewBackend on real OS events)
  void ensureLayoutUpToDate();
  void onResize(float widthDip, float heightDip);
  void onCloseRequested();
  void onNativeTap(uint32_t nodeId, float x = 0.0f, float y = 0.0f);
  void onNativeHover(uint32_t nodeId, float x = 0.0f, float y = 0.0f);
  void onNativeTextChange(uint32_t nodeId, const std::string& utf8Text);
  void onNativeCheckedChange(uint32_t nodeId, bool checked);
  void onNativeValueChange(uint32_t nodeId, float value);
  void onNativeValueEvent(uint32_t nodeId, const std::string& eventName, const std::string& rawValue);
  void onNativeGesture(
    uint32_t nodeId,
    uint32_t gestureType,
    int32_t state,
    float x,
    float y,
    float deltaX = 0.0f,
    float deltaY = 0.0f,
    float scale = 1.0f,
    float rotation = 0.0f,
    uint32_t direction = 0u
  );
  void onNativeScroll(uint32_t nodeId, float scrollX, float scrollY);
  void onNativeFocus(uint32_t nodeId);
  void onNativeBlur(uint32_t nodeId);
  void markNodeDirty(uint32_t nodeId);

  // Read-only state queries for platform backends
  bool isOpen() const { return open_; }
  bool isDarkMode() const { return darkMode_; }
  float clientWidth() const { return clientWidthDip_; }
  float clientHeight() const { return clientHeightDip_; }
  uint32_t windowBackgroundColor() const { return windowBgColor_; }
  uint32_t rootId() const { return rootId_; }
  const NsDesktopNode* findNode(uint32_t nodeId) const;
  bool computeNodeWorldRect(uint32_t nodeId, NsRect& outRect) const;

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

  // Real native view materialization & view-flattening reconciliation
  bool shouldFlattenNode(const NsDesktopNode& node) const;
  bool ensureNativeView(NsDesktopNode& node);
  void syncNativeAttachmentForSubtree(uint32_t nodeId, uint32_t nearestNativeParentId);
  uint32_t findNearestNativeAncestor(uint32_t nodeId) const;
  void importGlobalPlugins();

  // Rust + Taffy Mason Layout Driver (NsDesktopLayout.cpp)
  void initMasonEngine();
  void resetMasonEngine();
  void syncViewportBasis(float viewportW, float viewportH);
  void syncMasonNodeFlags(const NsDesktopNode& node);
  void syncRootViewportDims(float viewportW, float viewportH);
  void restoreNodeExplicitDims(uint32_t nodeId);
  void runLayoutPass(float viewportW, float viewportH);
  void updateScrollContentSizes(uint32_t nodeId);
  bool isNodeCollapsed(const NsDesktopNode& node) const;
  ns_measure_size_t measureLeafForMason(
    uint32_t nodeId,
    float knownW,
    float knownH,
    float availW,
    float availH
  );
  static ns_measure_size_t masonMeasureCallback(
    void* userCtx,
    uint32_t nodeId,
    float knownW,
    float knownH,
    float availW,
    float availH
  );
  static uint8_t masonLayoutModeForOpcode(uint8_t opcode);
  static float normalizeMasonUnitValue(float value, uint32_t unit);

  // anim::NsDesktopAnimHost implementation
  bool hasAnimNode(uint32_t nodeId) const override;
  float readAnimScalar(uint32_t nodeId, uint32_t propId) const override;
  uint32_t readAnimColorRgba(uint32_t nodeId) const override;
  void applyAnimScalar(uint32_t nodeId, uint32_t propId, float value) override;
  void applyAnimColorRgba(uint32_t nodeId, uint32_t rgba) override;
  void emitAnimEvent(uint32_t nodeId, NsDesktopEventType evType, uint32_t animId) override;
  void applyLiveNodeFrame(const NsDesktopNode& n);

  // Helpers
  void pushEvent(const NsDesktopEvent& ev);
  void recordFrameTimeMs(double frameMs);
  void appendNodeTreeJson(uint32_t nodeId, std::string& out) const;
  static float bitsToFloat(uint32_t bits);
  static uint32_t floatToBits(float v);
  static NodeKind kindForOpcode(uint8_t opcode);
  static std::string escapeJson(const std::string& s);

  std::unique_ptr<NsPlatformViewBackend> backend_;

  bool open_ = false;
  bool darkMode_ = true;
  bool dirty_ = true;
  bool layoutDirty_ = true;
  bool treeHierarchyDirty_ = false;

  int minWidth_ = 480;
  int minHeight_ = 360;
  float clientWidthDip_ = 1200.0f;
  float clientHeightDip_ = 800.0f;
  uint32_t windowBgColor_ = 0x1e1e1effu;

  uint32_t rootId_ = 0;
  std::unordered_map<uint32_t, NsDesktopNode> nodes_;

  // Dynamic widget wire registry (1..65535)
  uint16_t nextDynamicTypeId_ = 1;
  std::unordered_map<std::string, uint16_t> dynamicNameToId_;
  std::unordered_map<uint16_t, NsDynamicWidgetRegistration> dynamicById_;

  static constexpr size_t kFrameRingCapacity = 256u;
  uint64_t frameCount_ = 0;
  double lastLayoutMs_ = 0.0;
  double lastFlushMs_ = 0.0;
  double lastRenderMs_ = 0.0;
  double maxFrameMs_ = 0.0;
  uint64_t droppedFrames_ = 0;
  uint64_t totalFlushes_ = 0;
  double frameTimesMs_[kFrameRingCapacity] = {};
  size_t frameRingHead_ = 0;
  size_t frameRingCount_ = 0;
  uint64_t masonMeasureCalls_ = 0;
  uint64_t masonMeasureCacheHits_ = 0;
  uint32_t masonFlattenedNodes_ = 0;

  ns_mason_engine_t* mason_ = nullptr;
  uint32_t lastMasonRootId_ = 0;
  float lastRootVpW_ = -1.0f;
  float lastRootVpH_ = -1.0f;
  float lastBasisVpW_ = -1.0f;
  float lastBasisVpH_ = -1.0f;
  float lastBasisDpi_ = -1.0f;
  std::vector<ns_layout_rect_t> masonRectBuf_;

  std::vector<NsDesktopEvent> pendingEvents_;
  anim::NsDesktopAnimationEngine animEngine_{this};
};

} // namespace ns::desktop

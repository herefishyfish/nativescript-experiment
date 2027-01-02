#include "NsDesktopEngine.h"

#include <algorithm>
#include <chrono>
#include <cmath>

namespace ns::desktop {

bool NsDesktopEngine::isNodeCollapsed(const NsDesktopNode& node) const {
  return node.visibility == 2 || node.display == 2;
}

uint8_t NsDesktopEngine::masonLayoutModeForOpcode(uint8_t opcode) {
  switch (opcode) {
    case WOP_STD_STACK:
      return NS_MASON_LAYOUT_MOBILE_STACK;
    case WOP_STD_GRID:
      return NS_MASON_LAYOUT_MOBILE_GRID;
    case WOP_STD_DOCK:
    case WOP_STD_CONTENT:
      // ContentView fills its single child respecting hAlign/vAlign -> MobileDock with stretchLastChild=true
      return NS_MASON_LAYOUT_MOBILE_DOCK;
    case WOP_STD_WRAP:
      return NS_MASON_LAYOUT_MOBILE_WRAP;
    case WOP_STD_ABSOLUTE:
      return NS_MASON_LAYOUT_MOBILE_ABSOLUTE;
    case WOP_SCROLL:
    case WOP_STD_SCROLL:
      // ScrollView measures content unconstrained along scroll axis and stretches cross axis -> MobileStack
      return NS_MASON_LAYOUT_MOBILE_STACK;
    case WOP_VIEW:
    case WOP_STD_FLEX:
    case WOP_STD_VIEW_HOST:
    default:
      return NS_MASON_LAYOUT_CSS_FLEX;
  }
}

float NsDesktopEngine::normalizeMasonUnitValue(float value, uint32_t unit) {
  if (unit == NS_MASON_UNIT_PERCENT && std::isfinite(value)) {
    // Accept both 0..1 fraction (compat) and 0..100 percent (kernel); ns-mason-core expects 0..100.
    if (value > 0.0f && value <= 1.0f) {
      return value * 100.0f;
    }
  }
  return value;
}

void NsDesktopEngine::initMasonEngine() {
  if (mason_) {
    ns_mason_destroy(mason_);
    mason_ = nullptr;
  }
  mason_ = ns_mason_create(256u);
  if (mason_) {
    ns_mason_set_measure_callback(mason_, 0u, &NsDesktopEngine::masonMeasureCallback, this);
  }
  lastMasonRootId_ = 0;
  lastRootVpW_ = -1.0f;
  lastRootVpH_ = -1.0f;
  lastBasisVpW_ = -1.0f;
  lastBasisVpH_ = -1.0f;
  lastBasisDpi_ = -1.0f;
  masonMeasureCalls_ = 0;
  masonMeasureCacheHits_ = 0;
  masonFlattenedNodes_ = 0;
  masonRectBuf_.clear();
}

void NsDesktopEngine::resetMasonEngine() {
  initMasonEngine();
}

void NsDesktopEngine::syncViewportBasis(float viewportW, float viewportH) {
  if (!mason_) return;
  float vw = std::max(1.0f, viewportW);
  float vh = std::max(1.0f, viewportH);
  float dpi = backend_ ? backend_->getDpiScale() : 1.0f;
  if (dpi <= 0.0f) dpi = 1.0f;
  if (std::fabs(vw - lastBasisVpW_) > 0.01f ||
      std::fabs(vh - lastBasisVpH_) > 0.01f ||
      std::fabs(dpi - lastBasisDpi_) > 0.001f) {
    ns_mason_set_viewport_basis(mason_, vw, vh, 16.0f, dpi);
    lastBasisVpW_ = vw;
    lastBasisVpH_ = vh;
    lastBasisDpi_ = dpi;
  }
}

bool NsDesktopEngine::shouldFlattenNode(const NsDesktopNode& n) const {
  if (n.kind != NodeKind::Container) return false;
  if (n.id == rootId_ || n.isAdoptedView || n.hasNativeView) return false;
  if ((n.bgColor & 0xffu) != 0u) return false;
  if (n.borderWidth > 0.0f && (n.borderColor & 0xffu) != 0u) return false;
  if (n.cornerRadius > 0.0f) return false;
  if (n.clipToBounds) return false;
  if (n.tapEnabled && !n.pointerEventsNone) return false;
  if (n.gestureMask != 0u && !n.pointerEventsNone) return false;
  if (n.hasTransform) return false;
  if (n.a11y != nullptr) return false;
  if (n.opacity < 0.999f) return false;
  if (n.visibility != 0) return false;
  if (n.hasCssVisual && mason_) {
    ns_visual_style_t vis{};
    if (ns_mason_get_visual_style(mason_, n.id, &vis) == NS_MASON_OK) {
      const uint32_t vf = vis.visual_flags;
      if ((vf & (NS_MASON_VISUAL_HAS_BG_COLOR | NS_MASON_VISUAL_HAS_GRADIENT |
                 NS_MASON_VISUAL_HAS_BORDER | NS_MASON_VISUAL_HAS_RADIUS |
                 NS_MASON_VISUAL_HAS_BOX_SHADOW | NS_MASON_VISUAL_HAS_FILTER |
                 NS_MASON_VISUAL_HAS_BACKDROP | NS_MASON_VISUAL_HAS_CLIP_PATH |
                 NS_MASON_VISUAL_HAS_TRANSFORM | NS_MASON_VISUAL_HAS_Z_INDEX)) != 0u) {
        return false;
      }
      if ((vf & NS_MASON_VISUAL_HAS_OPACITY) != 0u && vis.opacity < 0.999f) {
        return false;
      }
      if (vis.visibility != NS_MASON_VISIBILITY_VISIBLE) {
        return false;
      }
    }
  }
  return true;
}

void NsDesktopEngine::syncMasonNodeFlags(const NsDesktopNode& n) {
  if (!mason_) return;
  uint32_t flags = NS_MASON_NODE_NONE;

  const bool isLeafWidget = (n.kind != NodeKind::Container && n.kind != NodeKind::Scroll);
  bool hasPaint =
    isLeafWidget ||
    n.isAdoptedView ||
    (n.bgColor & 0xffu) != 0u ||
    (n.borderWidth > 0.0f && (n.borderColor & 0xffu) != 0u) ||
    n.cornerRadius > 0.0f ||
    n.visibility == 1;
  bool clips = n.clipToBounds || n.kind == NodeKind::Scroll;
  const bool interactive =
    !n.pointerEventsNone &&
    (n.tapEnabled ||
     n.gestureMask != 0u ||
     n.a11y != nullptr ||
     n.kind == NodeKind::Button ||
     n.kind == NodeKind::Input ||
     n.kind == NodeKind::Switch ||
     n.kind == NodeKind::Slider ||
     n.kind == NodeKind::Dynamic);
  bool hasTransform = n.hasTransform;
  bool hasOpacity = n.opacity < 0.999f;
  bool collapsed = (n.visibility == 2 || n.display == 2);
  const bool isRoot = (n.id == rootId_);

  if (n.hasCssVisual) {
    ns_visual_style_t vis{};
    if (ns_mason_get_visual_style(mason_, n.id, &vis) == NS_MASON_OK) {
      const uint32_t vf = vis.visual_flags;
      if ((vf & (NS_MASON_VISUAL_HAS_BG_COLOR | NS_MASON_VISUAL_HAS_GRADIENT |
                 NS_MASON_VISUAL_HAS_BORDER | NS_MASON_VISUAL_HAS_RADIUS |
                 NS_MASON_VISUAL_HAS_BOX_SHADOW | NS_MASON_VISUAL_HAS_FILTER |
                 NS_MASON_VISUAL_HAS_BACKDROP | NS_MASON_VISUAL_HAS_Z_INDEX)) != 0u) {
        hasPaint = true;
      }
      if ((vf & NS_MASON_VISUAL_HAS_CLIP_PATH) != 0u && vis.clip_path.kind != NS_MASON_CLIP_NONE) {
        clips = true;
        hasPaint = true;
      }
      if ((vf & NS_MASON_VISUAL_HAS_TRANSFORM) != 0u && vis.transform.has_transform != 0u) {
        hasTransform = true;
      }
      if ((vf & NS_MASON_VISUAL_HAS_OPACITY) != 0u && vis.opacity < 0.999f) {
        hasOpacity = true;
      }
      if (vis.visibility == NS_MASON_VISIBILITY_COLLAPSE) {
        collapsed = true;
      } else if (vis.visibility == NS_MASON_VISIBILITY_HIDDEN) {
        hasPaint = true;
      }
    }
  }

  if (n.kind == NodeKind::Container && !n.isAdoptedView) {
    flags |= NS_MASON_NODE_LAYOUT_ONLY;
  }
  if (hasPaint) flags |= NS_MASON_NODE_HAS_PAINT;
  if (clips) flags |= NS_MASON_NODE_CLIPS;
  if (interactive) flags |= NS_MASON_NODE_INTERACTIVE;
  if (hasTransform) flags |= NS_MASON_NODE_HAS_TRANSFORM;
  if (hasOpacity) flags |= NS_MASON_NODE_HAS_OPACITY;
  if (collapsed) flags |= NS_MASON_NODE_COLLAPSED;
  if (isRoot) flags |= NS_MASON_NODE_IS_ROOT;
  if (isLeafWidget) flags |= NS_MASON_NODE_CUSTOM_MEASURE;

  ns_mason_set_node_flags(mason_, n.id, flags, ~flags);
}

void NsDesktopEngine::restoreNodeExplicitDims(uint32_t nodeId) {
  if (!mason_ || nodeId == 0) return;
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  const auto& n = it->second;
  ns_mason_set_style_f32(
    mason_,
    nodeId,
    NS_MASON_PROP_WIDTH,
    normalizeMasonUnitValue(n.styleWidth.value, n.styleWidth.unit),
    n.styleWidth.unit
  );
  ns_mason_set_style_f32(
    mason_,
    nodeId,
    NS_MASON_PROP_HEIGHT,
    normalizeMasonUnitValue(n.styleHeight.value, n.styleHeight.unit),
    n.styleHeight.unit
  );
}

void NsDesktopEngine::syncRootViewportDims(float viewportW, float viewportH) {
  if (!mason_ || rootId_ == 0) return;
  auto it = nodes_.find(rootId_);
  if (it == nodes_.end()) return;
  const auto& root = it->second;

  if (lastMasonRootId_ != rootId_) {
    if (lastMasonRootId_ != 0) {
      restoreNodeExplicitDims(lastMasonRootId_);
      auto prevIt = nodes_.find(lastMasonRootId_);
      if (prevIt != nodes_.end()) {
        syncMasonNodeFlags(prevIt->second);
      }
    }
    lastMasonRootId_ = rootId_;
    lastRootVpW_ = -1.0f;
    lastRootVpH_ = -1.0f;
    syncMasonNodeFlags(root);
  }

  const bool hasExpW =
    root.styleWidth.unit != UNIT_AUTO && std::isfinite(root.styleWidth.value) && root.styleWidth.value >= 0.0f;
  const bool hasExpH =
    root.styleHeight.unit != UNIT_AUTO && std::isfinite(root.styleHeight.value) && root.styleHeight.value >= 0.0f;

  if (!hasExpW && std::fabs(viewportW - lastRootVpW_) > 0.01f) {
    ns_mason_set_style_f32(mason_, rootId_, NS_MASON_PROP_WIDTH, viewportW, NS_MASON_UNIT_POINTS);
    lastRootVpW_ = viewportW;
  }
  if (!hasExpH && std::fabs(viewportH - lastRootVpH_) > 0.01f) {
    ns_mason_set_style_f32(mason_, rootId_, NS_MASON_PROP_HEIGHT, viewportH, NS_MASON_UNIT_POINTS);
    lastRootVpH_ = viewportH;
  }
}

ns_measure_size_t NsDesktopEngine::masonMeasureCallback(
  void* userCtx,
  uint32_t nodeId,
  float knownW,
  float knownH,
  float availW,
  float availH
) {
  if (!userCtx) return {0.0f, 0.0f};
  return static_cast<NsDesktopEngine*>(userCtx)->measureLeafForMason(
    nodeId, knownW, knownH, availW, availH);
}

ns_measure_size_t NsDesktopEngine::measureLeafForMason(
  uint32_t nodeId,
  float knownW,
  float knownH,
  float availW,
  float availH
) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return {0.0f, 0.0f};
  const auto& node = it->second;

  if (isNodeCollapsed(node)) return {0.0f, 0.0f};

  const float border2 = node.borderWidth * 2.0f;
  const float padX = node.padLeft + node.padRight + border2;
  const float padY = node.padTop + node.padBottom + border2;

  if (node.manualFrame) {
    return {
      std::max(0.0f, node.width - padX),
      std::max(0.0f, node.height - padY),
    };
  }

  if (backend_ && node.hasNativeView) {
    return backend_->measureNativeView(nodeId, knownW, knownH, availW, availH);
  }

  return {
    knownW >= 0.0f ? knownW : 48.0f,
    knownH >= 0.0f ? knownH : 24.0f,
  };
}

void NsDesktopEngine::updateScrollContentSizes(uint32_t nodeId) {
  auto it = nodes_.find(nodeId);
  if (it == nodes_.end()) return;
  auto& n = it->second;
  if (n.kind == NodeKind::Scroll) {
    float maxR = 0.0f;
    float maxB = 0.0f;
    for (uint32_t cid : n.children) {
      auto cit = nodes_.find(cid);
      if (cit == nodes_.end() || isNodeCollapsed(cit->second)) continue;
      const auto& c = cit->second;
      maxR = std::max(maxR, c.x + c.width + c.marginRight);
      maxB = std::max(maxB, c.y + c.height + c.marginBottom);
    }
    float nextW = std::max(n.width, maxR + n.padRight + n.borderWidth);
    float nextH = std::max(n.height, maxB + n.padBottom + n.borderWidth);
    n.contentWidth = nextW;
    n.contentHeight = nextH;
    float maxX = std::max(0.0f, n.contentWidth - n.width);
    float maxY = std::max(0.0f, n.contentHeight - n.height);
    n.scrollX = std::clamp(n.scrollX, 0.0f, maxX);
    n.scrollY = std::clamp(n.scrollY, 0.0f, maxY);
    if (backend_ && n.hasNativeView) {
      backend_->setWidgetProp(
        nodeId, WOP_SCROLL, SCP_CONTENT_SIZE, floatToBits(nextW), floatToBits(nextH)
      );
    }
  }
  for (uint32_t cid : n.children) {
    updateScrollContentSizes(cid);
  }
}

void NsDesktopEngine::ensureLayoutUpToDate() {
  if (!layoutDirty_ && !treeHierarchyDirty_) return;
  if (rootId_ == 0) {
    layoutDirty_ = false;
    treeHierarchyDirty_ = false;
    return;
  }
  runLayoutPass(clientWidthDip_, clientHeightDip_);
}

void NsDesktopEngine::runLayoutPass(float viewportW, float viewportH) {
  if (!mason_ || rootId_ == 0 || nodes_.find(rootId_) == nodes_.end()) {
    layoutDirty_ = false;
    treeHierarchyDirty_ = false;
    return;
  }

  auto t0 = std::chrono::steady_clock::now();

  const float vpW = std::max(0.0f, viewportW);
  const float vpH = std::max(0.0f, viewportH);

  // Ensure root always has a real native view attached to the window root (0)
  auto rootIt = nodes_.find(rootId_);
  if (rootIt != nodes_.end()) {
    ensureNativeView(rootIt->second);
  }

  syncViewportBasis(vpW, vpH);
  syncRootViewportDims(vpW, vpH);

  if (treeHierarchyDirty_) {
    syncNativeAttachmentForSubtree(rootId_, 0u);
    treeHierarchyDirty_ = false;
  }

  const size_t minCap = std::max<size_t>(nodes_.size() + 32u, 256u);
  if (masonRectBuf_.size() < minCap) {
    masonRectBuf_.resize(minCap);
  }

  int32_t dirtyCount = ns_mason_compute_and_collect(
    mason_,
    rootId_,
    vpW,
    vpH,
    masonRectBuf_.data(),
    static_cast<uint32_t>(masonRectBuf_.size())
  );

  if (dirtyCount > 0 && backend_) {
    backend_->beginLayoutBatch();
    const size_t applied = std::min<size_t>(static_cast<size_t>(dirtyCount), masonRectBuf_.size());
    for (size_t i = 0; i < applied; ++i) {
      const auto& r = masonRectBuf_[i];
      auto it = nodes_.find(r.node_id);
      if (it == nodes_.end()) continue;
      auto& n = it->second;
      n.rectFlags = r.flags;
      n.flatParentId = r.flat_parent_id;
      n.flatX = r.flat_x;
      n.flatY = r.flat_y;

      const bool collapsed = (r.flags & NS_MASON_RECT_COLLAPSED) != 0u || isNodeCollapsed(n);
      if (!n.manualFrame) {
        if (collapsed) {
          n.x = 0.0f;
          n.y = 0.0f;
          n.width = 0.0f;
          n.height = 0.0f;
        } else {
          n.x = r.x;
          n.y = r.y;
          n.width = r.width;
          n.height = r.height;
        }
      }

      const bool flattened = (r.flags & NS_MASON_RECT_FLATTENED) != 0u && !n.hasNativeView;
      if (flattened) {
        continue;
      }

      // Materialize & verify parent attachment to nearest non-flattened ancestor
      if (!ensureNativeView(n)) continue;

      uint32_t targetParent = (n.id == rootId_) ? 0u : r.flat_parent_id;
      if (targetParent != 0u) {
        auto pit = nodes_.find(targetParent);
        if (pit != nodes_.end()) {
          ensureNativeView(pit->second);
        } else {
          targetParent = rootId_;
        }
      }
      if (n.attachedNativeParentId != targetParent) {
        if (n.attachedNativeParentId != UINT32_MAX) {
          backend_->detachChild(n.attachedNativeParentId, n.id);
        }
        backend_->attachChild(targetParent, n.id, -1);
        n.attachedNativeParentId = targetParent;
      }

      float fx = (n.id == rootId_) ? (n.manualFrame ? n.x : 0.0f) : (n.manualFrame ? n.x : r.flat_x);
      float fy = (n.id == rootId_) ? (n.manualFrame ? n.y : 0.0f) : (n.manualFrame ? n.y : r.flat_y);
      fx += n.translateX;
      fy += n.translateY;
      const float fw = collapsed ? 0.0f : n.width;
      const float fh = collapsed ? 0.0f : n.height;
      const bool clipped = n.clipToBounds || n.kind == NodeKind::Scroll;
      backend_->applyFrame(n.id, fx, fy, fw, fh, clipped);
    }
    backend_->endLayoutBatch();
  }

  updateScrollContentSizes(rootId_);

  ns_mason_stats_t mstats{};
  if (ns_mason_get_stats(mason_, &mstats) == NS_MASON_OK) {
    masonMeasureCalls_ = mstats.measure_calls;
    masonMeasureCacheHits_ = mstats.measure_cache_hits;
    masonFlattenedNodes_ = mstats.flattened_nodes;
  }

  auto t1 = std::chrono::steady_clock::now();
  lastLayoutMs_ = std::chrono::duration<double, std::milli>(t1 - t0).count();
  layoutDirty_ = false;
  dirty_ = true;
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

/*
 * @ns-experiment/host-windows — WinUI 3 C++/WinRT desktop host implementing
 * `ns_host_vtable_t` over `UIElement`, `Canvas`, `TextBlock`, and `Image`.
 *
 * Define `NS_HAS_WINUI3` when compiling inside a Windows App SDK / WinUI 3
 * C++/WinRT target. Without `NS_HAS_WINUI3`, compiles cleanly as a standard
 * C++17 host shim with full state tracking for headless verification.
 */

#include "NsWinUIHost.h"

#include <cmath>
#include <cstring>
#include <string>
#include <unordered_map>
#include <vector>

#ifdef NS_HAS_WINUI3
#include <winrt/Microsoft.UI.h>
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Media.h>
#include <winrt/Microsoft.UI.Xaml.Media.Imaging.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.UI.h>
#endif

struct NsWinUINode {
  ns_node_id_t id = NS_NODE_ID_NULL;
  uint8_t widget_opcode = NS_OP_WIDGET_VIEW;
  ns_rect_t frame = {0.0f, 0.0f, 0.0f, 0.0f};
  uint32_t bg_rgba = 0u;
  float opacity = 1.0f;
  uint32_t visibility = NS_VISIBILITY_VISIBLE;
  bool clip_to_bounds = false;
  float translate_x = 0.0f;
  float translate_y = 0.0f;
  float scale_x = 1.0f;
  float scale_y = 1.0f;
  float rotate_z = 0.0f;
  float rotate_x = 0.0f;
  float rotate_y = 0.0f;
  float origin_x = 0.5f;
  float origin_y = 0.5f;
  std::string text;
  std::string image_src;
#ifdef NS_HAS_WINUI3
  winrt::Microsoft::UI::Xaml::UIElement element{nullptr};
#endif
};

struct ns_winui_host {
  void *root_canvas_abi = nullptr;
  std::unordered_map<ns_node_id_t, NsWinUINode> nodes;
};

#ifdef NS_HAS_WINUI3
static winrt::Windows::UI::Color ns_rgba_to_winui_color(uint32_t rgba) {
  const uint8_t r = static_cast<uint8_t>((rgba >> 24u) & 0xFFu);
  const uint8_t g = static_cast<uint8_t>((rgba >> 16u) & 0xFFu);
  const uint8_t b = static_cast<uint8_t>((rgba >> 8u) & 0xFFu);
  const uint8_t a = static_cast<uint8_t>(rgba & 0xFFu);
  return winrt::Windows::UI::Color{a, r, g, b};
}
#endif

static void winui_create_view(void *ctx, ns_node_id_t node_id,
                              uint8_t widget_opcode, uint32_t flags) {
  (void)flags;
  auto *host = static_cast<ns_winui_host_t *>(ctx);
  if (host == nullptr || node_id == NS_NODE_ID_NULL) {
    return;
  }
  NsWinUINode node;
  node.id = node_id;
  node.widget_opcode = widget_opcode;

#ifdef NS_HAS_WINUI3
  using namespace winrt::Microsoft::UI::Xaml::Controls;
  if (widget_opcode == NS_OP_WIDGET_TEXT) {
    TextBlock tb;
    node.element = tb;
  } else if (widget_opcode == NS_OP_WIDGET_IMAGE) {
    Image img;
    node.element = img;
  } else {
    Canvas canvas;
    node.element = canvas;
  }
#endif
  host->nodes[node_id] = std::move(node);
}

static void winui_destroy_view(void *ctx, ns_node_id_t node_id) {
  auto *host = static_cast<ns_winui_host_t *>(ctx);
  if (host == nullptr) {
    return;
  }
  host->nodes.erase(node_id);
}

static void winui_attach_child(void *ctx, ns_node_id_t parent_id,
                               ns_node_id_t child_id, uint32_t index) {
  auto *host = static_cast<ns_winui_host_t *>(ctx);
  if (host == nullptr) {
    return;
  }
  auto pit = host->nodes.find(parent_id);
  auto cit = host->nodes.find(child_id);
  if (pit == host->nodes.end() || cit == host->nodes.end()) {
    return;
  }
#ifdef NS_HAS_WINUI3
  using namespace winrt::Microsoft::UI::Xaml::Controls;
  if (auto canvas = pit->second.element.try_as<Canvas>()) {
    auto children = canvas.Children();
    uint32_t existing = 0u;
    if (children.IndexOf(cit->second.element, existing)) {
      children.RemoveAt(existing);
    }
    if (index >= children.Size()) {
      children.Append(cit->second.element);
    } else {
      children.InsertAt(index, cit->second.element);
    }
  }
#else
  (void)index;
#endif
}

static void winui_detach_child(void *ctx, ns_node_id_t parent_id,
                               ns_node_id_t child_id) {
  auto *host = static_cast<ns_winui_host_t *>(ctx);
  if (host == nullptr) {
    return;
  }
  auto pit = host->nodes.find(parent_id);
  auto cit = host->nodes.find(child_id);
  if (pit == host->nodes.end() || cit == host->nodes.end()) {
    return;
  }
#ifdef NS_HAS_WINUI3
  using namespace winrt::Microsoft::UI::Xaml::Controls;
  if (auto canvas = pit->second.element.try_as<Canvas>()) {
    auto children = canvas.Children();
    uint32_t existing = 0u;
    if (children.IndexOf(cit->second.element, existing)) {
      children.RemoveAt(existing);
    }
  }
#endif
}

static void winui_apply_frame(void *ctx, ns_node_id_t node_id,
                              const ns_rect_t *rect) {
  auto *host = static_cast<ns_winui_host_t *>(ctx);
  if (host == nullptr || rect == nullptr) {
    return;
  }
  auto it = host->nodes.find(node_id);
  if (it == host->nodes.end()) {
    return;
  }
  it->second.frame = *rect;

#ifdef NS_HAS_WINUI3
  using namespace winrt::Microsoft::UI::Xaml;
  using namespace winrt::Microsoft::UI::Xaml::Controls;
  using namespace winrt::Microsoft::UI::Xaml::Media;
  auto elem = it->second.element;
  Canvas::SetLeft(elem, static_cast<double>(rect->x));
  Canvas::SetTop(elem, static_cast<double>(rect->y));
  if (auto fe = elem.try_as<FrameworkElement>()) {
    fe.Width(static_cast<double>(rect->width));
    fe.Height(static_cast<double>(rect->height));
  }
  if (it->second.clip_to_bounds) {
    RectangleGeometry clip;
    clip.Rect(winrt::Windows::Foundation::Rect{0.0f, 0.0f, rect->width, rect->height});
    elem.Clip(clip);
  }
#endif
}

static void winui_dispatch_op(void *ctx, uint8_t opcode, uint16_t prop_id,
                              ns_node_id_t node_id, uint32_t arg0,
                              uint32_t arg1) {
  (void)arg1;
  auto *host = static_cast<ns_winui_host_t *>(ctx);
  if (host == nullptr) {
    return;
  }
  auto it = host->nodes.find(node_id);
  if (it == host->nodes.end()) {
    return;
  }
  NsWinUINode &node = it->second;

  switch (opcode) {
    case NS_OP_HOST_SET_BG_COLOR:
      node.bg_rgba = arg0;
#ifdef NS_HAS_WINUI3
      if (auto panel = node.element.try_as<winrt::Microsoft::UI::Xaml::Controls::Panel>()) {
        panel.Background(
          winrt::Microsoft::UI::Xaml::Media::SolidColorBrush(ns_rgba_to_winui_color(arg0)));
      }
#endif
      break;
    case NS_OP_HOST_SET_OPACITY:
      node.opacity = ns_bits_to_f32(arg0);
#ifdef NS_HAS_WINUI3
      node.element.Opacity(static_cast<double>(node.opacity));
#endif
      break;
    case NS_OP_HOST_SET_VISIBILITY:
      node.visibility = arg0;
#ifdef NS_HAS_WINUI3
      node.element.Visibility(
        arg0 == NS_VISIBILITY_VISIBLE
          ? winrt::Microsoft::UI::Xaml::Visibility::Visible
          : winrt::Microsoft::UI::Xaml::Visibility::Collapsed);
#endif
      break;
    case NS_OP_HOST_SET_CLIP:
      node.clip_to_bounds = (arg0 != 0u);
      break;
    case NS_OP_HOST_SET_TRANSFORM: {
      const float val = ns_bits_to_f32(arg0);
      if (prop_id != NS_TRANSFORM_RESET && !std::isfinite(val)) {
        break;
      }
      switch (prop_id) {
        case NS_TRANSFORM_TRANSLATE_X: node.translate_x = val; break;
        case NS_TRANSFORM_TRANSLATE_Y: node.translate_y = val; break;
        case NS_TRANSFORM_SCALE_X:     node.scale_x = val; break;
        case NS_TRANSFORM_SCALE_Y:     node.scale_y = val; break;
        case NS_TRANSFORM_ROTATE:      node.rotate_z = val; break;
        case NS_TRANSFORM_ROTATE_X:    node.rotate_x = val; break;
        case NS_TRANSFORM_ROTATE_Y:    node.rotate_y = val; break;
        case NS_TRANSFORM_ORIGIN_X:    node.origin_x = val; break;
        case NS_TRANSFORM_ORIGIN_Y:    node.origin_y = val; break;
        case NS_TRANSFORM_RESET:
          node.translate_x = 0.0f;
          node.translate_y = 0.0f;
          node.scale_x = 1.0f;
          node.scale_y = 1.0f;
          node.rotate_z = 0.0f;
          node.rotate_x = 0.0f;
          node.rotate_y = 0.0f;
          node.origin_x = 0.5f;
          node.origin_y = 0.5f;
          break;
        default:
          return;
      }
#ifdef NS_HAS_WINUI3
      {
        using namespace winrt::Microsoft::UI::Xaml::Media;
        CompositeTransform ct;
        ct.TranslateX(static_cast<double>(node.translate_x));
        ct.TranslateY(static_cast<double>(node.translate_y));
        ct.ScaleX(static_cast<double>(node.scale_x));
        ct.ScaleY(static_cast<double>(node.scale_y));
        ct.Rotation(static_cast<double>(node.rotate_z));
        node.element.RenderTransformOrigin(
          winrt::Windows::Foundation::Point{node.origin_x, node.origin_y});
        node.element.RenderTransform(ct);
      }
#endif
      break;
    }
    default:
      break;
  }
}

static const ns_host_vtable_t g_winui_vtable = {
  winui_create_view,
  winui_destroy_view,
  winui_attach_child,
  winui_detach_child,
  winui_apply_frame,
  winui_dispatch_op,
  nullptr,
  nullptr
};

extern "C" {

ns_winui_host_t *ns_winui_host_create(void *root_canvas_abi) {
  auto *host = new ns_winui_host();
  host->root_canvas_abi = root_canvas_abi;
  return host;
}

void ns_winui_host_destroy(ns_winui_host_t *host) {
  delete host;
}

const ns_host_vtable_t *ns_winui_host_vtable(void) {
  return &g_winui_vtable;
}

void ns_winui_host_dispatch_widget(
  ns_winui_host_t *host,
  uint8_t opcode,
  uint16_t prop_id,
  ns_node_id_t node_id,
  uint32_t arg0,
  uint32_t arg1,
  const uint8_t *slab_data,
  uint32_t slab_len
) {
  (void)arg1;
  if (host == nullptr) {
    return;
  }
  auto it = host->nodes.find(node_id);
  if (it == host->nodes.end()) {
    return;
  }
  NsWinUINode &node = it->second;
  if (opcode == NS_OP_WIDGET_TEXT && prop_id == 1u && slab_data != nullptr) {
    node.text.assign(reinterpret_cast<const char *>(slab_data), slab_len);
#ifdef NS_HAS_WINUI3
    if (auto tb = node.element.try_as<winrt::Microsoft::UI::Xaml::Controls::TextBlock>()) {
      tb.Text(winrt::to_hstring(node.text));
    }
#endif
  } else if (opcode == NS_OP_WIDGET_TEXT && prop_id == 2u) {
#ifdef NS_HAS_WINUI3
    if (auto tb = node.element.try_as<winrt::Microsoft::UI::Xaml::Controls::TextBlock>()) {
      tb.FontSize(static_cast<double>(ns_bits_to_f32(arg0)));
    }
#else
    (void)arg0;
#endif
  } else if (opcode == NS_OP_WIDGET_IMAGE && prop_id == 1u && slab_data != nullptr) {
    node.image_src.assign(reinterpret_cast<const char *>(slab_data), slab_len);
#ifdef NS_HAS_WINUI3
    if (auto img = node.element.try_as<winrt::Microsoft::UI::Xaml::Controls::Image>()) {
      winrt::Windows::Foundation::Uri uri(winrt::to_hstring(node.image_src));
      img.Source(winrt::Microsoft::UI::Xaml::Media::Imaging::BitmapImage(uri));
    }
#endif
  }
}

} /* extern "C" */

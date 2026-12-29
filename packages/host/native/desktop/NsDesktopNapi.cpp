#include "NsNodeApi.h"
#include "NsDesktopEngine.h"

#include <cstring>
#include <memory>
#include <string>
#include <vector>

using namespace ns::desktop;

namespace {

struct EngineBox {
  std::unique_ptr<NsDesktopEngine> engine;
};

void FinalizeEngineBox(napi_env /*env*/, void* data, void* /*hint*/) {
  auto* box = static_cast<EngineBox*>(data);
  if (box) {
    if (box->engine) {
      box->engine->destroyWindow();
      box->engine.reset();
    }
    delete box;
  }
}

bool UnwrapEngine(napi_env env, napi_value val, NsDesktopEngine** outEngine) {
  void* raw = nullptr;
  if (napi_get_value_external(env, val, &raw) != napi_ok || !raw) {
    napi_throw_type_error(env, "ERR_DESKTOP_HOST_HANDLE", "Expected valid desktop host external handle");
    return false;
  }
  auto* box = static_cast<EngineBox*>(raw);
  if (!box->engine) {
    napi_throw_error(env, "ERR_DESKTOP_HOST_CLOSED", "Desktop host handle has been destroyed");
    return false;
  }
  *outEngine = box->engine.get();
  return true;
}

std::string ReadUtf8(napi_env env, napi_value val) {
  size_t len = 0;
  if (napi_get_value_string_utf8(env, val, nullptr, 0, &len) != napi_ok) return {};
  std::string out(len, '\0');
  if (len > 0) {
    napi_get_value_string_utf8(env, val, &out[0], len + 1, &len);
  }
  return out;
}

bool GetOptString(napi_env env, napi_value obj, const char* key, std::string& out) {
  bool has = false;
  if (napi_has_named_property(env, obj, key, &has) != napi_ok || !has) return false;
  napi_value v = nullptr;
  if (napi_get_named_property(env, obj, key, &v) != napi_ok) return false;
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, v, &t) != napi_ok || t != napi_string) return false;
  out = ReadUtf8(env, v);
  return true;
}

bool GetOptInt(napi_env env, napi_value obj, const char* key, int& out) {
  bool has = false;
  if (napi_has_named_property(env, obj, key, &has) != napi_ok || !has) return false;
  napi_value v = nullptr;
  if (napi_get_named_property(env, obj, key, &v) != napi_ok) return false;
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, v, &t) != napi_ok || t != napi_number) return false;
  int32_t iv = 0;
  if (napi_get_value_int32(env, v, &iv) != napi_ok) return false;
  out = iv;
  return true;
}

bool GetOptUint32(napi_env env, napi_value obj, const char* key, uint32_t& out) {
  bool has = false;
  if (napi_has_named_property(env, obj, key, &has) != napi_ok || !has) return false;
  napi_value v = nullptr;
  if (napi_get_named_property(env, obj, key, &v) != napi_ok) return false;
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, v, &t) != napi_ok || t != napi_number) return false;
  uint32_t uv = 0;
  if (napi_get_value_uint32(env, v, &uv) != napi_ok) return false;
  out = uv;
  return true;
}

bool GetOptBool(napi_env env, napi_value obj, const char* key, bool& out) {
  bool has = false;
  if (napi_has_named_property(env, obj, key, &has) != napi_ok || !has) return false;
  napi_value v = nullptr;
  if (napi_get_named_property(env, obj, key, &v) != napi_ok) return false;
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, v, &t) != napi_ok || t != napi_boolean) return false;
  return napi_get_value_bool(env, v, &out) == napi_ok;
}

bool ExtractRingMemory(napi_env env, napi_value arg, void** outData, size_t* outLen) {
  bool isTa = false;
  if (napi_is_typedarray(env, arg, &isTa) == napi_ok && isTa) {
    napi_typedarray_type taType;
    size_t elemLen = 0, byteOffset = 0;
    void* data = nullptr;
    napi_value ab = nullptr;
    if (napi_get_typedarray_info(env, arg, &taType, &elemLen, &data, &ab, &byteOffset) == napi_ok) {
      size_t elemSize = 1;
      if (taType == napi_int16_array || taType == napi_uint16_array) elemSize = 2;
      else if (taType == napi_int32_array || taType == napi_uint32_array || taType == napi_float32_array) elemSize = 4;
      else if (taType == napi_float64_array || taType == napi_bigint64_array || taType == napi_biguint64_array) elemSize = 8;
      *outData = data;
      *outLen = elemLen * elemSize;
      return true;
    }
  }
  bool isAb = false;
  if (napi_is_arraybuffer(env, arg, &isAb) == napi_ok && isAb) {
    if (napi_get_arraybuffer_info(env, arg, outData, outLen) == napi_ok) return true;
  }
  bool isBuf = false;
  if (napi_is_buffer(env, arg, &isBuf) == napi_ok && isBuf) {
    if (napi_get_buffer_info(env, arg, outData, outLen) == napi_ok) return true;
  }
  if (napi_get_arraybuffer_info(env, arg, outData, outLen) == napi_ok && *outData != nullptr) {
    return true;
  }
  napi_throw_type_error(env, "ERR_DESKTOP_RING_BUF", "Expected SharedArrayBuffer, ArrayBuffer, or Uint8Array");
  return false;
}

napi_value StatsToJs(napi_env env, const NsDesktopStats& s) {
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  napi_get_boolean(env, s.open, &v); napi_set_named_property(env, obj, "open", v);
  napi_create_uint32(env, s.nodeCount, &v); napi_set_named_property(env, obj, "nodeCount", v);
  napi_create_uint32(env, s.nativeViewCount, &v); napi_set_named_property(env, obj, "nativeViewCount", v);
  napi_create_double(env, static_cast<double>(s.frameCount), &v); napi_set_named_property(env, obj, "frameCount", v);
  napi_create_double(env, static_cast<double>(s.width), &v); napi_set_named_property(env, obj, "width", v);
  napi_create_double(env, static_cast<double>(s.height), &v); napi_set_named_property(env, obj, "height", v);
  napi_create_double(env, static_cast<double>(s.dpiScale), &v); napi_set_named_property(env, obj, "dpiScale", v);
  napi_create_double(env, s.lastLayoutMs, &v); napi_set_named_property(env, obj, "lastLayoutMs", v);
  napi_create_string_utf8(env, s.displayBackend.data(), s.displayBackend.size(), &v);
  napi_set_named_property(env, obj, "displayBackend", v);
  napi_create_double(env, static_cast<double>(s.measureCalls), &v);
  napi_set_named_property(env, obj, "measureCalls", v);
  napi_create_double(env, static_cast<double>(s.measureCacheHits), &v);
  napi_set_named_property(env, obj, "measureCacheHits", v);
  napi_create_uint32(env, s.flattenedNodes, &v);
  napi_set_named_property(env, obj, "flattenedNodes", v);
  napi_create_string_utf8(env, s.layoutEngine.data(), s.layoutEngine.size(), &v);
  napi_set_named_property(env, obj, "layoutEngine", v);
  return obj;
}

const char* EventTypeName(NsDesktopEventType t) {
  switch (t) {
    case NsDesktopEventType::Tap: return "tap";
    case NsDesktopEventType::Hover: return "hover";
    case NsDesktopEventType::TextChange: return "textChange";
    case NsDesktopEventType::CheckedChange: return "checkedChange";
    case NsDesktopEventType::ValueChange: return "valueChange";
    case NsDesktopEventType::Scroll: return "scroll";
    case NsDesktopEventType::Resize: return "resize";
    case NsDesktopEventType::Focus: return "focus";
    case NsDesktopEventType::Blur: return "blur";
    case NsDesktopEventType::Close: return "close";
    case NsDesktopEventType::NodeValue: return "nodeValue";
    case NsDesktopEventType::AnimStart: return "anim:start";
    case NsDesktopEventType::AnimFinish: return "anim:finish";
    case NsDesktopEventType::AnimCancel: return "anim:cancel";
  }
  return "tap";
}

napi_value EventToJs(napi_env env, const NsDesktopEvent& ev) {
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  const char* name = EventTypeName(ev.type);
  napi_create_string_utf8(env, name, std::strlen(name), &v);
  napi_set_named_property(env, obj, "type", v);
  napi_create_uint32(env, ev.nodeId, &v);
  napi_set_named_property(env, obj, "nodeId", v);

  switch (ev.type) {
    case NsDesktopEventType::Tap:
    case NsDesktopEventType::Hover:
      napi_create_double(env, ev.x, &v); napi_set_named_property(env, obj, "x", v);
      napi_create_double(env, ev.y, &v); napi_set_named_property(env, obj, "y", v);
      break;
    case NsDesktopEventType::TextChange:
      napi_create_string_utf8(env, ev.text.data(), ev.text.size(), &v);
      napi_set_named_property(env, obj, "text", v);
      break;
    case NsDesktopEventType::CheckedChange:
      napi_get_boolean(env, ev.checked, &v);
      napi_set_named_property(env, obj, "checked", v);
      break;
    case NsDesktopEventType::ValueChange:
      napi_create_double(env, ev.value, &v);
      napi_set_named_property(env, obj, "value", v);
      break;
    case NsDesktopEventType::Scroll:
      napi_create_double(env, ev.scrollX, &v); napi_set_named_property(env, obj, "scrollX", v);
      napi_create_double(env, ev.scrollY, &v); napi_set_named_property(env, obj, "scrollY", v);
      break;
    case NsDesktopEventType::Resize:
      napi_create_double(env, ev.width, &v); napi_set_named_property(env, obj, "width", v);
      napi_create_double(env, ev.height, &v); napi_set_named_property(env, obj, "height", v);
      break;
    case NsDesktopEventType::NodeValue:
      napi_create_string_utf8(env, ev.eventName.data(), ev.eventName.size(), &v);
      napi_set_named_property(env, obj, "eventName", v);
      napi_create_string_utf8(env, ev.text.data(), ev.text.size(), &v);
      napi_set_named_property(env, obj, "text", v);
      break;
    case NsDesktopEventType::AnimStart:
    case NsDesktopEventType::AnimFinish:
    case NsDesktopEventType::AnimCancel:
      napi_create_uint32(env, ev.animId, &v);
      napi_set_named_property(env, obj, "animId", v);
      break;
    default:
      break;
  }
  return obj;
}

napi_value EventsToJsArray(napi_env env, const std::vector<NsDesktopEvent>& events) {
  napi_value arr = nullptr;
  napi_create_array_with_length(env, events.size(), &arr);
  for (size_t i = 0; i < events.size(); ++i) {
    napi_set_element(env, arr, static_cast<uint32_t>(i), EventToJs(env, events[i]));
  }
  return arr;
}

napi_value NapiCreateWindow(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);

  NsWindowCreateOptions opts{};
  if (argc >= 1) {
    napi_valuetype t = napi_undefined;
    if (napi_typeof(env, argv[0], &t) == napi_ok && t == napi_object) {
      GetOptString(env, argv[0], "title", opts.title);
      GetOptInt(env, argv[0], "width", opts.width);
      GetOptInt(env, argv[0], "height", opts.height);
      GetOptInt(env, argv[0], "minWidth", opts.minWidth);
      GetOptInt(env, argv[0], "minHeight", opts.minHeight);
      GetOptBool(env, argv[0], "darkMode", opts.darkMode);
      GetOptUint32(env, argv[0], "backgroundColor", opts.backgroundColor);
      GetOptBool(env, argv[0], "hidden", opts.hidden);
    }
  }

  auto box = std::make_unique<EngineBox>();
  box->engine = std::make_unique<NsDesktopEngine>();
  std::string err;
  if (!box->engine->createWindow(opts, err)) {
    napi_throw_error(env, "ERR_DESKTOP_HOST_CREATE", err.c_str());
    return nullptr;
  }

  napi_value ext = nullptr;
  if (napi_create_external(env, box.get(), FinalizeEngineBox, nullptr, &ext) != napi_ok) {
    box->engine->destroyWindow();
    napi_throw_error(env, "ERR_DESKTOP_HOST_EXT", "Failed to create external handle");
    return nullptr;
  }
  box.release();
  return ext;
}

napi_value NapiDestroyWindow(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (argc >= 1) {
    void* raw = nullptr;
    if (napi_get_value_external(env, argv[0], &raw) == napi_ok && raw) {
      auto* box = static_cast<EngineBox*>(raw);
      if (box->engine) {
        box->engine->destroyWindow();
        box->engine.reset();
      }
    }
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiFlushRing(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (argc < 2) {
    napi_throw_type_error(env, "ERR_DESKTOP_ARGS", "flushRing(handle, ringBuffer) requires 2 arguments");
    return nullptr;
  }
  NsDesktopEngine* engine = nullptr;
  if (!UnwrapEngine(env, argv[0], &engine)) return nullptr;

  void* data = nullptr;
  size_t len = 0;
  if (!ExtractRingMemory(env, argv[1], &data, &len)) return nullptr;

  std::string err;
  uint32_t drained = engine->flushRing(data, len, err);
  if (!err.empty()) {
    napi_throw_error(env, "ERR_DESKTOP_RING", err.c_str());
    return nullptr;
  }
  napi_value res = nullptr;
  napi_create_uint32(env, drained, &res);
  return res;
}

napi_value NapiPumpEvents(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (argc < 1) {
    napi_throw_type_error(env, "ERR_DESKTOP_ARGS", "pumpEvents(handle) requires 1 argument");
    return nullptr;
  }
  NsDesktopEngine* engine = nullptr;
  if (!UnwrapEngine(env, argv[0], &engine)) return nullptr;

  std::vector<NsDesktopEvent> events;
  bool open = engine->pumpEvents(events);
  NsDesktopStats stats = engine->getStats();

  napi_value out = nullptr;
  napi_create_object(env, &out);
  napi_value bOpen = nullptr;
  napi_get_boolean(env, open, &bOpen);
  napi_set_named_property(env, out, "open", bOpen);
  napi_set_named_property(env, out, "events", EventsToJsArray(env, events));
  napi_set_named_property(env, out, "stats", StatsToJs(env, stats));
  return out;
}

napi_value NapiPollEvents(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 1 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;

  std::vector<NsDesktopEvent> events;
  engine->pollEvents(events);
  return EventsToJsArray(env, events);
}

napi_value NapiRender(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 1 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  engine->render();
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSetTitle(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  engine->setTitle(ReadUtf8(env, argv[1]));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSetDarkMode(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  bool dark = true;
  napi_get_value_bool(env, argv[1], &dark);
  engine->setDarkMode(dark);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiResize(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value argv[3];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 3 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  int32_t w = 800, h = 600;
  napi_get_value_int32(env, argv[1], &w);
  napi_get_value_int32(env, argv[2], &h);
  engine->resize(w, h);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiGetStats(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 1 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  return StatsToJs(env, engine->getStats());
}

napi_value NapiGetNodeRect(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  uint32_t nodeId = 0;
  napi_get_value_uint32(env, argv[1], &nodeId);
  float x = 0, y = 0, w = 0, h = 0;
  if (!engine->getNodeRect(nodeId, x, y, w, h)) {
    napi_value undef = nullptr;
    napi_get_undefined(env, &undef);
    return undef;
  }
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  napi_create_double(env, x, &v); napi_set_named_property(env, obj, "x", v);
  napi_create_double(env, y, &v); napi_set_named_property(env, obj, "y", v);
  napi_create_double(env, w, &v); napi_set_named_property(env, obj, "width", v);
  napi_create_double(env, h, &v); napi_set_named_property(env, obj, "height", v);
  return obj;
}

napi_value NapiGetNativeViewClass(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  uint32_t nodeId = 0;
  napi_get_value_uint32(env, argv[1], &nodeId);
  std::string cls = engine->getNativeViewClass(nodeId);
  napi_value res = nullptr;
  napi_create_string_utf8(env, cls.data(), cls.size(), &res);
  return res;
}

napi_value NapiGetNativeViewHandle(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  uint32_t nodeId = 0;
  napi_get_value_uint32(env, argv[1], &nodeId);
  NsNativeViewHandle h = engine->getNativeViewHandle(nodeId);
  napi_value res = nullptr;
  napi_create_double(env, static_cast<double>(h), &res);
  return res;
}

napi_value NapiGetNodeA11y(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  uint32_t nodeId = 0;
  napi_get_value_uint32(env, argv[1], &nodeId);
  bool nativeApplied = false;
  const NsNodeA11y* a11y = engine->getNodeA11y(nodeId, &nativeApplied);
  if (!a11y) {
    napi_value undef = nullptr;
    napi_get_undefined(env, &undef);
    return undef;
  }
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  napi_get_boolean(env, a11y->enabled, &v); napi_set_named_property(env, obj, "enabled", v);
  napi_get_boolean(env, a11y->hidden, &v); napi_set_named_property(env, obj, "hidden", v);
  napi_create_int32(env, a11y->role, &v); napi_set_named_property(env, obj, "role", v);
  napi_create_int32(env, a11y->state, &v); napi_set_named_property(env, obj, "state", v);
  napi_create_int32(env, a11y->liveRegion, &v); napi_set_named_property(env, obj, "liveRegion", v);
  napi_get_boolean(env, a11y->heading, &v); napi_set_named_property(env, obj, "heading", v);
  napi_create_string_utf8(env, a11y->label.data(), a11y->label.size(), &v); napi_set_named_property(env, obj, "label", v);
  napi_create_string_utf8(env, a11y->hint.data(), a11y->hint.size(), &v); napi_set_named_property(env, obj, "hint", v);
  napi_create_string_utf8(env, a11y->value.data(), a11y->value.size(), &v); napi_set_named_property(env, obj, "value", v);
  napi_create_string_utf8(env, a11y->identifier.data(), a11y->identifier.size(), &v); napi_set_named_property(env, obj, "identifier", v);
  napi_get_boolean(env, nativeApplied, &v); napi_set_named_property(env, obj, "nativeApplied", v);
  return obj;
}

napi_value NapiGetNodeVisualState(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  uint32_t nodeId = 0;
  napi_get_value_uint32(env, argv[1], &nodeId);
  float opacity = 1.0f, tx = 0.0f, ty = 0.0f, sx = 1.0f, sy = 1.0f, rot = 0.0f;
  uint32_t bg = 0u;
  if (!engine->getNodeVisualState(nodeId, opacity, tx, ty, sx, sy, rot, bg)) {
    napi_value undef = nullptr;
    napi_get_undefined(env, &undef);
    return undef;
  }
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  napi_create_double(env, opacity, &v); napi_set_named_property(env, obj, "opacity", v);
  napi_create_double(env, tx, &v); napi_set_named_property(env, obj, "translateX", v);
  napi_create_double(env, ty, &v); napi_set_named_property(env, obj, "translateY", v);
  napi_create_double(env, sx, &v); napi_set_named_property(env, obj, "scaleX", v);
  napi_create_double(env, sy, &v); napi_set_named_property(env, obj, "scaleY", v);
  napi_create_double(env, rot, &v); napi_set_named_property(env, obj, "rotate", v);
  napi_create_uint32(env, bg, &v); napi_set_named_property(env, obj, "backgroundColor", v);
  return obj;
}

napi_value NapiGetActiveAnimationCount(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 1 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  napi_value v = nullptr;
  napi_create_uint32(env, engine->getActiveAnimationCount(), &v);
  return v;
}

napi_value NapiShowDialog(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 1 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  NsDialogOptions opts{};
  if (argc >= 2) {
    napi_valuetype t = napi_undefined;
    if (napi_typeof(env, argv[1], &t) == napi_ok && t == napi_object) {
      GetOptString(env, argv[1], "kind", opts.kind);
      GetOptString(env, argv[1], "title", opts.title);
      GetOptString(env, argv[1], "message", opts.message);
      GetOptString(env, argv[1], "okButtonText", opts.okButtonText);
      GetOptString(env, argv[1], "cancelButtonText", opts.cancelButtonText);
    }
  }
  NsDialogResult res = engine->showDialog(opts);
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  napi_get_boolean(env, res.confirmed, &v); napi_set_named_property(env, obj, "confirmed", v);
  napi_get_boolean(env, res.nativeShown, &v); napi_set_named_property(env, obj, "nativeShown", v);
  napi_create_string_utf8(env, res.backend.data(), res.backend.size(), &v);
  napi_set_named_property(env, obj, "backend", v);
  return obj;
}

napi_value NapiIsDarkMode(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 1 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  napi_value v = nullptr;
  napi_get_boolean(env, engine->isDarkMode(), &v);
  return v;
}

napi_value NapiRegisterDynamicWidget(napi_env env, napi_callback_info info) {
  size_t argc = 4;
  napi_value argv[4];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;

  std::string qualifiedName = ReadUtf8(env, argv[1]);
  std::vector<std::string> propNames;
  if (argc >= 3) {
    bool isArr = false;
    if (napi_is_array(env, argv[2], &isArr) == napi_ok && isArr) {
      uint32_t len = 0;
      napi_get_array_length(env, argv[2], &len);
      propNames.reserve(len);
      for (uint32_t i = 0; i < len; ++i) {
        napi_value elem = nullptr;
        if (napi_get_element(env, argv[2], i, &elem) == napi_ok) {
          propNames.push_back(ReadUtf8(env, elem));
        }
      }
    }
  }
  uint32_t fallbackOp = WOP_VIEW;
  if (argc >= 4) {
    napi_valuetype t = napi_undefined;
    if (napi_typeof(env, argv[3], &t) == napi_ok && t == napi_number) {
      napi_get_value_uint32(env, argv[3], &fallbackOp);
    }
  }

  auto reg = engine->registerDynamicWidget(
    qualifiedName, propNames, static_cast<uint8_t>(fallbackOp & 0xffu)
  );

  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  napi_create_uint32(env, reg.widgetTypeId, &v);
  napi_set_named_property(env, obj, "id", v);
  napi_create_uint32(env, reg.backendId, &v);
  napi_set_named_property(env, obj, "backendId", v);

  napi_value propsObj = nullptr;
  napi_create_object(env, &propsObj);
  for (size_t i = 0; i < reg.propNames.size(); ++i) {
    napi_create_uint32(env, static_cast<uint32_t>(i + 1), &v);
    napi_set_named_property(env, propsObj, reg.propNames[i].c_str(), v);
  }
  napi_set_named_property(env, obj, "props", propsObj);
  return obj;
}

napi_value NapiSyncWireRegistry(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 1 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  std::string json = engine->getWireRegistryJson();
  napi_value res = nullptr;
  napi_create_string_utf8(env, json.data(), json.size(), &res);
  return res;
}

napi_value NapiMeasureText(napi_env env, napi_callback_info info) {
  size_t argc = 7;
  napi_value argv[7];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 3 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;

  std::string text = ReadUtf8(env, argv[1]);
  double fontSize = 14.0;
  napi_get_value_double(env, argv[2], &fontSize);
  std::string fontFamily = (argc >= 4) ? ReadUtf8(env, argv[3]) : "";
  int32_t fontWeight = 400;
  if (argc >= 5) napi_get_value_int32(env, argv[4], &fontWeight);
  bool italic = false;
  if (argc >= 6) napi_get_value_bool(env, argv[5], &italic);
  double maxWidth = -1.0;
  if (argc >= 7) napi_get_value_double(env, argv[6], &maxWidth);

  NsTextMetrics m = engine->measureText(
    text, static_cast<float>(fontSize), fontFamily, fontWeight, italic, static_cast<float>(maxWidth));
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value vw = nullptr, vh = nullptr;
  napi_create_double(env, m.width, &vw);
  napi_create_double(env, m.height, &vh);
  napi_set_named_property(env, obj, "width", vw);
  napi_set_named_property(env, obj, "height", vh);
  return obj;
}

napi_value NapiCaptureScreenshot(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  std::string pngPath = ReadUtf8(env, argv[1]);
  std::string err;
  if (!engine->captureScreenshot(pngPath, err)) {
    napi_throw_error(env, "ERR_DESKTOP_SCREENSHOT", err.c_str());
    return nullptr;
  }
  napi_value ok = nullptr;
  napi_get_boolean(env, true, &ok);
  return ok;
}

napi_value NapiSimulateClick(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value argv[3];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 3 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  double x = 0, y = 0;
  napi_get_value_double(env, argv[1], &x);
  napi_get_value_double(env, argv[2], &y);
  engine->simulateClick(static_cast<float>(x), static_cast<float>(y));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSimulateMove(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value argv[3];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 3 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  double x = 0, y = 0;
  napi_get_value_double(env, argv[1], &x);
  napi_get_value_double(env, argv[2], &y);
  engine->simulateMove(static_cast<float>(x), static_cast<float>(y));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSimulateScroll(napi_env env, napi_callback_info info) {
  size_t argc = 5;
  napi_value argv[5];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 4 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  double x = 0, y = 0, dy = 0, dx = 0;
  napi_get_value_double(env, argv[1], &x);
  napi_get_value_double(env, argv[2], &y);
  napi_get_value_double(env, argv[3], &dy);
  if (argc >= 5) napi_get_value_double(env, argv[4], &dx);
  engine->simulateScroll(
    static_cast<float>(x), static_cast<float>(y),
    static_cast<float>(dy), static_cast<float>(dx));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSimulateText(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  engine->simulateText(ReadUtf8(env, argv[1]));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSimulateKey(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsDesktopEngine* engine = nullptr;
  if (argc < 2 || !UnwrapEngine(env, argv[0], &engine)) return nullptr;
  uint32_t keyCode = 0;
  napi_get_value_uint32(env, argv[1], &keyCode);
  engine->simulateKey(keyCode);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value InitModule(napi_env env, napi_value exports) {
  napi_property_descriptor props[] = {
    { "createWindow",          nullptr, NapiCreateWindow,          nullptr, nullptr, nullptr, napi_default, nullptr },
    { "destroyWindow",         nullptr, NapiDestroyWindow,         nullptr, nullptr, nullptr, napi_default, nullptr },
    { "flushRing",             nullptr, NapiFlushRing,             nullptr, nullptr, nullptr, napi_default, nullptr },
    { "pumpEvents",            nullptr, NapiPumpEvents,            nullptr, nullptr, nullptr, napi_default, nullptr },
    { "pollEvents",            nullptr, NapiPollEvents,            nullptr, nullptr, nullptr, napi_default, nullptr },
    { "render",                nullptr, NapiRender,                nullptr, nullptr, nullptr, napi_default, nullptr },
    { "setTitle",              nullptr, NapiSetTitle,              nullptr, nullptr, nullptr, napi_default, nullptr },
    { "setDarkMode",           nullptr, NapiSetDarkMode,           nullptr, nullptr, nullptr, napi_default, nullptr },
    { "resize",                nullptr, NapiResize,                nullptr, nullptr, nullptr, napi_default, nullptr },
    { "getStats",              nullptr, NapiGetStats,              nullptr, nullptr, nullptr, napi_default, nullptr },
    { "getNodeRect",           nullptr, NapiGetNodeRect,           nullptr, nullptr, nullptr, napi_default, nullptr },
    { "getNativeViewClass",      nullptr, NapiGetNativeViewClass,      nullptr, nullptr, nullptr, napi_default, nullptr },
    { "getNativeViewHandle",     nullptr, NapiGetNativeViewHandle,     nullptr, nullptr, nullptr, napi_default, nullptr },
    { "getNodeA11y",             nullptr, NapiGetNodeA11y,             nullptr, nullptr, nullptr, napi_default, nullptr },
    { "getNodeVisualState",      nullptr, NapiGetNodeVisualState,      nullptr, nullptr, nullptr, napi_default, nullptr },
    { "getActiveAnimationCount", nullptr, NapiGetActiveAnimationCount, nullptr, nullptr, nullptr, napi_default, nullptr },
    { "showDialog",              nullptr, NapiShowDialog,              nullptr, nullptr, nullptr, napi_default, nullptr },
    { "isDarkMode",              nullptr, NapiIsDarkMode,              nullptr, nullptr, nullptr, napi_default, nullptr },
    { "registerDynamicWidget", nullptr, NapiRegisterDynamicWidget, nullptr, nullptr, nullptr, napi_default, nullptr },
    { "syncWireRegistry",      nullptr, NapiSyncWireRegistry,      nullptr, nullptr, nullptr, napi_default, nullptr },
    { "getWireRegistryJson",   nullptr, NapiSyncWireRegistry,      nullptr, nullptr, nullptr, napi_default, nullptr },
    { "measureText",           nullptr, NapiMeasureText,           nullptr, nullptr, nullptr, napi_default, nullptr },
    { "captureScreenshot",     nullptr, NapiCaptureScreenshot,     nullptr, nullptr, nullptr, napi_default, nullptr },
    { "simulateClick",         nullptr, NapiSimulateClick,         nullptr, nullptr, nullptr, napi_default, nullptr },
    { "simulateMove",          nullptr, NapiSimulateMove,          nullptr, nullptr, nullptr, napi_default, nullptr },
    { "simulateScroll",        nullptr, NapiSimulateScroll,        nullptr, nullptr, nullptr, napi_default, nullptr },
    { "simulateText",          nullptr, NapiSimulateText,          nullptr, nullptr, nullptr, napi_default, nullptr },
    { "simulateKey",           nullptr, NapiSimulateKey,           nullptr, nullptr, nullptr, napi_default, nullptr },
  };
  napi_define_properties(env, exports, sizeof(props) / sizeof(props[0]), props);
  return exports;
}

} // namespace

NAPI_MODULE(ns_desktop_host, InitModule)

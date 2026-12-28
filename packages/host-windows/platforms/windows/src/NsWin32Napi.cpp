#define NAPI_VERSION 8
#include <node_api.h>

#include "NsWin32D2DHost.h"

#include <cstring>
#include <memory>
#include <string>
#include <vector>

using namespace ns::win32;

namespace {

struct HostBox {
  std::unique_ptr<NsWin32D2DHost> host;
};

void FinalizeHostBox(napi_env /*env*/, void* data, void* /*hint*/) {
  auto* box = static_cast<HostBox*>(data);
  if (box) {
    if (box->host) {
      box->host->Destroy();
      box->host.reset();
    }
    delete box;
  }
}

bool UnwrapHost(napi_env env, napi_value val, NsWin32D2DHost** outHost) {
  void* raw = nullptr;
  if (napi_get_value_external(env, val, &raw) != napi_ok || !raw) {
    napi_throw_type_error(env, "ERR_WIN_HOST_HANDLE", "Expected valid Windows host external handle");
    return false;
  }
  auto* box = static_cast<HostBox*>(raw);
  if (!box->host) {
    napi_throw_error(env, "ERR_WIN_HOST_CLOSED", "Windows host handle has been destroyed");
    return false;
  }
  *outHost = box->host.get();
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
  napi_throw_type_error(env, "ERR_WIN_RING_BUF", "Expected SharedArrayBuffer, ArrayBuffer, or Uint8Array");
  return false;
}

napi_value StatsToJs(napi_env env, const WinHostStats& s) {
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  napi_get_boolean(env, s.open, &v); napi_set_named_property(env, obj, "open", v);
  napi_create_uint32(env, s.nodeCount, &v); napi_set_named_property(env, obj, "nodeCount", v);
  napi_create_double(env, static_cast<double>(s.frameCount), &v); napi_set_named_property(env, obj, "frameCount", v);
  napi_create_double(env, static_cast<double>(s.width), &v); napi_set_named_property(env, obj, "width", v);
  napi_create_double(env, static_cast<double>(s.height), &v); napi_set_named_property(env, obj, "height", v);
  napi_create_double(env, static_cast<double>(s.dpiScale), &v); napi_set_named_property(env, obj, "dpiScale", v);
  napi_create_double(env, s.lastLayoutMs, &v); napi_set_named_property(env, obj, "lastLayoutMs", v);
  return obj;
}

const char* EventTypeName(HostEventType t) {
  switch (t) {
    case HostEventType::Tap: return "tap";
    case HostEventType::Hover: return "hover";
    case HostEventType::TextChange: return "textChange";
    case HostEventType::CheckedChange: return "checkedChange";
    case HostEventType::ValueChange: return "valueChange";
    case HostEventType::Scroll: return "scroll";
    case HostEventType::Resize: return "resize";
    case HostEventType::Focus: return "focus";
    case HostEventType::Blur: return "blur";
    case HostEventType::Close: return "close";
  }
  return "tap";
}

napi_value EventToJs(napi_env env, const WinHostEvent& ev) {
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  const char* name = EventTypeName(ev.type);
  napi_create_string_utf8(env, name, std::strlen(name), &v);
  napi_set_named_property(env, obj, "type", v);
  napi_create_uint32(env, ev.nodeId, &v);
  napi_set_named_property(env, obj, "nodeId", v);

  switch (ev.type) {
    case HostEventType::Tap:
    case HostEventType::Hover:
      napi_create_double(env, ev.x, &v); napi_set_named_property(env, obj, "x", v);
      napi_create_double(env, ev.y, &v); napi_set_named_property(env, obj, "y", v);
      break;
    case HostEventType::TextChange:
      napi_create_string_utf8(env, ev.text.data(), ev.text.size(), &v);
      napi_set_named_property(env, obj, "text", v);
      break;
    case HostEventType::CheckedChange:
      napi_get_boolean(env, ev.checked, &v);
      napi_set_named_property(env, obj, "checked", v);
      break;
    case HostEventType::ValueChange:
      napi_create_double(env, ev.value, &v);
      napi_set_named_property(env, obj, "value", v);
      break;
    case HostEventType::Scroll:
      napi_create_double(env, ev.scrollX, &v); napi_set_named_property(env, obj, "scrollX", v);
      napi_create_double(env, ev.scrollY, &v); napi_set_named_property(env, obj, "scrollY", v);
      break;
    case HostEventType::Resize:
      napi_create_double(env, ev.width, &v); napi_set_named_property(env, obj, "width", v);
      napi_create_double(env, ev.height, &v); napi_set_named_property(env, obj, "height", v);
      break;
    default:
      break;
  }
  return obj;
}

napi_value NapiCreateWindow(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);

  WinWindowCreateOptions opts{};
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

  auto box = std::make_unique<HostBox>();
  box->host = std::make_unique<NsWin32D2DHost>();
  std::string err;
  if (!box->host->Create(opts, err)) {
    napi_throw_error(env, "ERR_WIN_HOST_CREATE", err.c_str());
    return nullptr;
  }

  napi_value ext = nullptr;
  if (napi_create_external(env, box.get(), FinalizeHostBox, nullptr, &ext) != napi_ok) {
    box->host->Destroy();
    napi_throw_error(env, "ERR_WIN_HOST_EXT", "Failed to create external handle");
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
      auto* box = static_cast<HostBox*>(raw);
      if (box->host) {
        box->host->Destroy();
        box->host.reset();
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
    napi_throw_type_error(env, "ERR_WIN_ARGS", "flushRing(handle, ringBuffer) requires 2 arguments");
    return nullptr;
  }
  NsWin32D2DHost* host = nullptr;
  if (!UnwrapHost(env, argv[0], &host)) return nullptr;

  void* data = nullptr;
  size_t len = 0;
  if (!ExtractRingMemory(env, argv[1], &data, &len)) return nullptr;

  std::string err;
  uint32_t drained = host->FlushRing(data, len, err);
  if (!err.empty()) {
    napi_throw_error(env, "ERR_WIN_RING", err.c_str());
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
    napi_throw_type_error(env, "ERR_WIN_ARGS", "pumpEvents(handle) requires 1 argument");
    return nullptr;
  }
  NsWin32D2DHost* host = nullptr;
  if (!UnwrapHost(env, argv[0], &host)) return nullptr;

  std::vector<WinHostEvent> events;
  bool open = host->PumpMessages(events);
  WinHostStats stats = host->GetStats();

  napi_value out = nullptr;
  napi_create_object(env, &out);
  napi_value bOpen = nullptr;
  napi_get_boolean(env, open, &bOpen);
  napi_set_named_property(env, out, "open", bOpen);

  napi_value arr = nullptr;
  napi_create_array_with_length(env, events.size(), &arr);
  for (size_t i = 0; i < events.size(); ++i) {
    napi_set_element(env, arr, static_cast<uint32_t>(i), EventToJs(env, events[i]));
  }
  napi_set_named_property(env, out, "events", arr);
  napi_set_named_property(env, out, "stats", StatsToJs(env, stats));
  return out;
}

napi_value NapiRender(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 1 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  host->Render();
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSetTitle(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 2 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  host->SetTitle(ReadUtf8(env, argv[1]));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSetDarkMode(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 2 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  bool dark = true;
  napi_get_value_bool(env, argv[1], &dark);
  host->SetDarkMode(dark);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiResize(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value argv[3];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 3 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  int32_t w = 800, h = 600;
  napi_get_value_int32(env, argv[1], &w);
  napi_get_value_int32(env, argv[2], &h);
  host->Resize(w, h);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiGetStats(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 1 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  return StatsToJs(env, host->GetStats());
}

napi_value NapiGetNodeRect(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 2 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  uint32_t nodeId = 0;
  napi_get_value_uint32(env, argv[1], &nodeId);
  float x = 0, y = 0, w = 0, h = 0;
  if (!host->GetNodeRect(nodeId, x, y, w, h)) {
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

napi_value NapiMeasureText(napi_env env, napi_callback_info info) {
  size_t argc = 7;
  napi_value argv[7];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 3 || !UnwrapHost(env, argv[0], &host)) return nullptr;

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

  WinTextMetrics m = host->MeasureText(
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
  NsWin32D2DHost* host = nullptr;
  if (argc < 2 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  std::string pngPath = ReadUtf8(env, argv[1]);
  std::string err;
  if (!host->CaptureScreenshot(pngPath, err)) {
    napi_throw_error(env, "ERR_WIN_SCREENSHOT", err.c_str());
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
  NsWin32D2DHost* host = nullptr;
  if (argc < 3 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  double x = 0, y = 0;
  napi_get_value_double(env, argv[1], &x);
  napi_get_value_double(env, argv[2], &y);
  host->SimulateClick(static_cast<float>(x), static_cast<float>(y));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSimulateMove(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value argv[3];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 3 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  double x = 0, y = 0;
  napi_get_value_double(env, argv[1], &x);
  napi_get_value_double(env, argv[2], &y);
  host->SimulateMove(static_cast<float>(x), static_cast<float>(y));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSimulateScroll(napi_env env, napi_callback_info info) {
  size_t argc = 5;
  napi_value argv[5];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 4 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  double x = 0, y = 0, dy = 0, dx = 0;
  napi_get_value_double(env, argv[1], &x);
  napi_get_value_double(env, argv[2], &y);
  napi_get_value_double(env, argv[3], &dy);
  if (argc >= 5) napi_get_value_double(env, argv[4], &dx);
  host->SimulateScroll(static_cast<float>(x), static_cast<float>(y),
                       static_cast<float>(dy), static_cast<float>(dx));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSimulateText(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 2 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  host->SimulateText(ReadUtf8(env, argv[1]));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiSimulateKey(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NsWin32D2DHost* host = nullptr;
  if (argc < 2 || !UnwrapHost(env, argv[0], &host)) return nullptr;
  uint32_t vk = 0;
  napi_get_value_uint32(env, argv[1], &vk);
  host->SimulateKey(vk);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value InitModule(napi_env env, napi_value exports) {
  napi_property_descriptor props[] = {
    { "createWindow",      nullptr, NapiCreateWindow,      nullptr, nullptr, nullptr, napi_default, nullptr },
    { "destroyWindow",     nullptr, NapiDestroyWindow,     nullptr, nullptr, nullptr, napi_default, nullptr },
    { "flushRing",         nullptr, NapiFlushRing,         nullptr, nullptr, nullptr, napi_default, nullptr },
    { "pumpEvents",        nullptr, NapiPumpEvents,        nullptr, nullptr, nullptr, napi_default, nullptr },
    { "render",            nullptr, NapiRender,            nullptr, nullptr, nullptr, napi_default, nullptr },
    { "setTitle",          nullptr, NapiSetTitle,          nullptr, nullptr, nullptr, napi_default, nullptr },
    { "setDarkMode",       nullptr, NapiSetDarkMode,       nullptr, nullptr, nullptr, napi_default, nullptr },
    { "resize",            nullptr, NapiResize,            nullptr, nullptr, nullptr, napi_default, nullptr },
    { "getStats",          nullptr, NapiGetStats,          nullptr, nullptr, nullptr, napi_default, nullptr },
    { "getNodeRect",       nullptr, NapiGetNodeRect,       nullptr, nullptr, nullptr, napi_default, nullptr },
    { "measureText",       nullptr, NapiMeasureText,       nullptr, nullptr, nullptr, napi_default, nullptr },
    { "captureScreenshot", nullptr, NapiCaptureScreenshot, nullptr, nullptr, nullptr, napi_default, nullptr },
    { "simulateClick",     nullptr, NapiSimulateClick,     nullptr, nullptr, nullptr, napi_default, nullptr },
    { "simulateMove",      nullptr, NapiSimulateMove,      nullptr, nullptr, nullptr, napi_default, nullptr },
    { "simulateScroll",    nullptr, NapiSimulateScroll,    nullptr, nullptr, nullptr, napi_default, nullptr },
    { "simulateText",      nullptr, NapiSimulateText,      nullptr, nullptr, nullptr, napi_default, nullptr },
    { "simulateKey",       nullptr, NapiSimulateKey,       nullptr, nullptr, nullptr, napi_default, nullptr },
  };
  napi_define_properties(env, exports, sizeof(props) / sizeof(props[0]), props);
  return exports;
}

} // namespace

NAPI_MODULE(ns_windows_host, InitModule)

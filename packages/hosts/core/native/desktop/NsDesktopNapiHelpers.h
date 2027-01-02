#pragma once

#include "NsNodeApi.h"
#include "NsDesktopEngine.h"

#include <cstring>
#include <string>
#include <vector>

namespace ns::desktop::napi_helpers {

inline std::string ReadUtf8(napi_env env, napi_value val) {
  size_t len = 0;
  if (napi_get_value_string_utf8(env, val, nullptr, 0, &len) != napi_ok) return {};
  std::string out(len, '\0');
  if (len > 0) {
    napi_get_value_string_utf8(env, val, &out[0], len + 1, &len);
  }
  return out;
}

inline bool GetOptString(napi_env env, napi_value obj, const char* key, std::string& out) {
  bool has = false;
  if (napi_has_named_property(env, obj, key, &has) != napi_ok || !has) return false;
  napi_value v = nullptr;
  if (napi_get_named_property(env, obj, key, &v) != napi_ok) return false;
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, v, &t) != napi_ok || t != napi_string) return false;
  out = ReadUtf8(env, v);
  return true;
}

inline bool GetOptInt(napi_env env, napi_value obj, const char* key, int& out) {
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

inline bool GetOptUint32(napi_env env, napi_value obj, const char* key, uint32_t& out) {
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

inline bool GetOptBool(napi_env env, napi_value obj, const char* key, bool& out) {
  bool has = false;
  if (napi_has_named_property(env, obj, key, &has) != napi_ok || !has) return false;
  napi_value v = nullptr;
  if (napi_get_named_property(env, obj, key, &v) != napi_ok) return false;
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, v, &t) != napi_ok || t != napi_boolean) return false;
  return napi_get_value_bool(env, v, &out) == napi_ok;
}

inline bool ExtractRingMemory(napi_env env, napi_value arg, void** outData, size_t* outLen) {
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

inline NsPointerPhase ParsePointerPhase(napi_env env, napi_value val) {
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, val, &t) == napi_ok) {
    if (t == napi_string) {
      std::string s = ReadUtf8(env, val);
      if (s == "down" || s == "pointerdown") return NsPointerPhase::Down;
      if (s == "move" || s == "pointermove") return NsPointerPhase::Move;
      if (s == "up" || s == "pointerup") return NsPointerPhase::Up;
      if (s == "cancel" || s == "pointercancel") return NsPointerPhase::Cancel;
    } else if (t == napi_number) {
      uint32_t code = 0;
      if (napi_get_value_uint32(env, val, &code) == napi_ok) {
        if (code == 1u) return NsPointerPhase::Move;
        if (code == 2u) return NsPointerPhase::Up;
        if (code == 3u) return NsPointerPhase::Cancel;
      }
    }
  }
  return NsPointerPhase::Down;
}

inline napi_value StatsToJs(napi_env env, const NsDesktopStats& s) {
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
  napi_create_double(env, s.lastFlushMs, &v); napi_set_named_property(env, obj, "lastFlushMs", v);
  napi_create_double(env, s.lastRenderMs, &v); napi_set_named_property(env, obj, "lastRenderMs", v);
  napi_create_double(env, s.p50FrameMs, &v); napi_set_named_property(env, obj, "p50FrameMs", v);
  napi_create_double(env, s.p95FrameMs, &v); napi_set_named_property(env, obj, "p95FrameMs", v);
  napi_create_double(env, s.p99FrameMs, &v); napi_set_named_property(env, obj, "p99FrameMs", v);
  napi_create_double(env, s.maxFrameMs, &v); napi_set_named_property(env, obj, "maxFrameMs", v);
  napi_create_double(env, static_cast<double>(s.droppedFrames), &v); napi_set_named_property(env, obj, "droppedFrames", v);
  napi_create_double(env, static_cast<double>(s.cssRebuildCount), &v); napi_set_named_property(env, obj, "cssRebuildCount", v);
  napi_create_double(env, s.cssRebuildMs, &v); napi_set_named_property(env, obj, "cssRebuildMs", v);
  napi_create_double(env, static_cast<double>(s.totalFlushes), &v); napi_set_named_property(env, obj, "totalFlushes", v);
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

inline const char* EventTypeName(NsDesktopEventType t) {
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
    case NsDesktopEventType::Gesture: return "gesture";
  }
  return "tap";
}

inline napi_value EventToJs(napi_env env, const NsDesktopEvent& ev) {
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
    case NsDesktopEventType::Gesture:
      napi_create_string_utf8(env, ev.eventName.data(), ev.eventName.size(), &v);
      napi_set_named_property(env, obj, "gestureName", v);
      napi_create_string_utf8(env, ev.text.data(), ev.text.size(), &v);
      napi_set_named_property(env, obj, "text", v);
      napi_create_uint32(env, ev.gestureType, &v);
      napi_set_named_property(env, obj, "gestureType", v);
      napi_create_int32(env, ev.gestureState, &v);
      napi_set_named_property(env, obj, "state", v);
      napi_create_double(env, ev.x, &v); napi_set_named_property(env, obj, "x", v);
      napi_create_double(env, ev.y, &v); napi_set_named_property(env, obj, "y", v);
      napi_create_double(env, ev.deltaX, &v); napi_set_named_property(env, obj, "deltaX", v);
      napi_create_double(env, ev.deltaY, &v); napi_set_named_property(env, obj, "deltaY", v);
      napi_create_double(env, ev.scale, &v); napi_set_named_property(env, obj, "scale", v);
      napi_create_double(env, ev.rotation, &v); napi_set_named_property(env, obj, "rotation", v);
      napi_create_uint32(env, ev.direction, &v); napi_set_named_property(env, obj, "direction", v);
      break;
    default:
      break;
  }
  return obj;
}

inline napi_value EventsToJsArray(napi_env env, const std::vector<NsDesktopEvent>& events) {
  napi_value arr = nullptr;
  napi_create_array_with_length(env, events.size(), &arr);
  for (size_t i = 0; i < events.size(); ++i) {
    napi_set_element(env, arr, static_cast<uint32_t>(i), EventToJs(env, events[i]));
  }
  return arr;
}

} // namespace ns::desktop::napi_helpers

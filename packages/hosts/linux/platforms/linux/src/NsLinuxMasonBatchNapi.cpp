/**
 * Native Node-API dlopen bridge for modular `libmasonkit.so` (`crates/mason-linux`)
 * exposing `MASON_BATCH_PROTOCOL v1` (`mason_linux_batch_*`) and GTK4 lifecycle/font/URL
 * symbols directly to Node.js on Linux / WSL2.
 *
 * Zero compile-time link dependency on `libmasonkit.so`: resolves via explicit path,
 * `NS_MASON_LINUX_LIB`, or bundled `packages/layout/mason/linux/platforms/linux/lib/x64/libmasonkit.so`.
 */
#include "NsNodeApi.h"

#include <dlfcn.h>

#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

namespace ns::mason_linux_napi {

namespace {

// Required MASON_BATCH_PROTOCOL v1 symbols
using BatchVersionFn = uint32_t (*)();
using BatchNewFn = void* (*)();
using BatchDestroyFn = void (*)(void*);
using BatchExecFn = int32_t (*)(void*, const uint8_t*, size_t, const uint8_t*, size_t);
using BatchWidgetFn = void* (*)(void*, uint32_t);
using BatchRegisterForeignFn = bool (*)(void*, uint32_t, void*);
using BatchGetRectFn = bool (*)(void*, uint32_t, float*);

// Optional extended batch symbols (landed with modular mason-linux parity)
using BatchEventCbC = void (*)(uint32_t node_id, const char* event_type, const char* json_payload);
using BatchSetEventCbFn = void (*)(void*, BatchEventCbC);
using BatchSetPointerCaptureFn = bool (*)(void*, uint32_t, int32_t);
using BatchReleasePointerCaptureFn = void (*)(void*, uint32_t, int32_t);
using BatchGetScrollOffsetFn = bool (*)(void*, uint32_t, float*);

// GTK4 lifecycle, preflight, fonts, and URL texture loader symbols
using GtkInitFn = bool (*)();
using GtkGetPreflightFn = bool (*)();
using GtkSetPreflightFn = void (*)(bool);
using GtkRegisterFontsFn = bool (*)(const char*);
using GtkFontsChangedFn = void (*)();
using GtkSetAppFolderFn = void (*)(const char*);
using GtkUrlLoaderCbC = void (*)(const char* url);
using GtkSetUrlLoaderFn = void (*)(GtkUrlLoaderCbC);
using GtkTextureLoadedFn = void (*)(const char* url, const void* data, size_t length);

struct MasonLinuxLib {
  void* dlHandle = nullptr;
  std::string loadedPath;

  BatchVersionFn batchVersion = nullptr;
  BatchNewFn batchNew = nullptr;
  BatchDestroyFn batchDestroy = nullptr;
  BatchExecFn batchExec = nullptr;
  BatchWidgetFn batchWidget = nullptr;
  BatchRegisterForeignFn batchRegisterForeign = nullptr;
  BatchGetRectFn batchGetRect = nullptr;

  BatchSetEventCbFn batchSetEventCallback = nullptr;
  BatchSetPointerCaptureFn batchSetPointerCapture = nullptr;
  BatchReleasePointerCaptureFn batchReleasePointerCapture = nullptr;
  BatchGetScrollOffsetFn batchGetScrollOffset = nullptr;

  GtkInitFn gtkInit = nullptr;
  GtkGetPreflightFn gtkGetPreflight = nullptr;
  GtkSetPreflightFn gtkSetPreflight = nullptr;
  GtkRegisterFontsFn gtkRegisterFonts = nullptr;
  GtkFontsChangedFn gtkFontsChanged = nullptr;
  GtkSetAppFolderFn gtkSetAppFolder = nullptr;
  GtkSetUrlLoaderFn gtkSetUrlLoader = nullptr;
  GtkTextureLoadedFn gtkTextureLoaded = nullptr;
};

struct MasonBatchInstance {
  std::shared_ptr<MasonLinuxLib> lib;
  void* ctx = nullptr;
  bool destroyed = false;
};

// Active JS callbacks marshaled on the GTK4/Node main thread
struct MainThreadCallbackSlot {
  napi_env env = nullptr;
  napi_ref fnRef = nullptr;
};

std::mutex gCallbackMu;
MainThreadCallbackSlot gEventCbSlot{};
MainThreadCallbackSlot gUrlLoaderSlot{};
std::shared_ptr<MasonLinuxLib> gCachedLib;

void clearCallbackSlot(MainThreadCallbackSlot& slot) {
  if (slot.env && slot.fnRef) {
    napi_delete_reference(slot.env, slot.fnRef);
  }
  slot.env = nullptr;
  slot.fnRef = nullptr;
}

void staticBatchEventTrampoline(uint32_t nodeId, const char* eventType, const char* jsonPayload) {
  napi_env env = nullptr;
  napi_ref ref = nullptr;
  {
    std::lock_guard<std::mutex> lock(gCallbackMu);
    env = gEventCbSlot.env;
    ref = gEventCbSlot.fnRef;
  }
  if (!env || !ref) return;

  napi_handle_scope scope = nullptr;
  if (napi_open_handle_scope(env, &scope) != napi_ok) return;
  napi_value fn = nullptr;
  if (napi_get_reference_value(env, ref, &fn) == napi_ok && fn) {
    napi_value recv = nullptr;
    napi_get_undefined(env, &recv);
    napi_value argv[3];
    napi_create_uint32(env, nodeId, &argv[0]);
    const char* ev = eventType ? eventType : "";
    const char* pl = jsonPayload ? jsonPayload : "{}";
    napi_create_string_utf8(env, ev, std::strlen(ev), &argv[1]);
    napi_create_string_utf8(env, pl, std::strlen(pl), &argv[2]);
    napi_call_function(env, recv, fn, 3, argv, nullptr);
  }
  napi_close_handle_scope(env, scope);
}

void staticUrlLoaderTrampoline(const char* url) {
  napi_env env = nullptr;
  napi_ref ref = nullptr;
  {
    std::lock_guard<std::mutex> lock(gCallbackMu);
    env = gUrlLoaderSlot.env;
    ref = gUrlLoaderSlot.fnRef;
  }
  if (!env || !ref) return;

  napi_handle_scope scope = nullptr;
  if (napi_open_handle_scope(env, &scope) != napi_ok) return;
  napi_value fn = nullptr;
  if (napi_get_reference_value(env, ref, &fn) == napi_ok && fn) {
    napi_value recv = nullptr;
    napi_get_undefined(env, &recv);
    const char* u = url ? url : "";
    napi_value arg = nullptr;
    napi_create_string_utf8(env, u, std::strlen(u), &arg);
    napi_call_function(env, recv, fn, 1, &arg, nullptr);
  }
  napi_close_handle_scope(env, scope);
}

std::string readUtf8(napi_env env, napi_value val) {
  size_t len = 0;
  if (napi_get_value_string_utf8(env, val, nullptr, 0, &len) != napi_ok) return {};
  std::string out(len, '\0');
  if (len > 0) napi_get_value_string_utf8(env, val, &out[0], len + 1, &len);
  return out;
}

bool extractBytes(napi_env env, napi_value arg, const uint8_t** outPtr, size_t* outLen) {
  *outPtr = nullptr;
  *outLen = 0;
  if (!arg) return true;
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, arg, &t) != napi_ok || t == napi_undefined || t == napi_null) {
    return true;
  }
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
      *outPtr = static_cast<const uint8_t*>(data);
      *outLen = elemLen * elemSize;
      return true;
    }
  }
  bool isBuf = false;
  if (napi_is_buffer(env, arg, &isBuf) == napi_ok && isBuf) {
    void* data = nullptr;
    if (napi_get_buffer_info(env, arg, &data, outLen) == napi_ok) {
      *outPtr = static_cast<const uint8_t*>(data);
      return true;
    }
  }
  bool isAb = false;
  if (napi_is_arraybuffer(env, arg, &isAb) == napi_ok && isAb) {
    void* data = nullptr;
    if (napi_get_arraybuffer_info(env, arg, &data, outLen) == napi_ok) {
      *outPtr = static_cast<const uint8_t*>(data);
      return true;
    }
  }
  return false;
}

bool unwrapPointer(napi_env env, napi_value val, void** outPtr) {
  *outPtr = nullptr;
  if (!val) return false;
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, val, &t) != napi_ok) return false;
  if (t == napi_null || t == napi_undefined) return true;
  if (t == napi_external) {
    return napi_get_value_external(env, val, outPtr) == napi_ok;
  }
  if (t == napi_bigint) {
    uint64_t addr = 0;
    bool lossless = false;
    if (napi_get_value_bigint_uint64(env, val, &addr, &lossless) == napi_ok) {
      *outPtr = reinterpret_cast<void*>(static_cast<uintptr_t>(addr));
      return true;
    }
  }
  if (t == napi_number) {
    double d = 0.0;
    if (napi_get_value_double(env, val, &d) == napi_ok) {
      *outPtr = reinterpret_cast<void*>(static_cast<uintptr_t>(d));
      return true;
    }
  }
  return false;
}

std::shared_ptr<MasonLinuxLib> loadLibMasonKit(const std::string& explicitPath, std::string& errOut) {
  if (gCachedLib && (explicitPath.empty() || gCachedLib->loadedPath == explicitPath)) {
    return gCachedLib;
  }

  std::vector<std::string> candidates;
  if (!explicitPath.empty()) candidates.push_back(explicitPath);
  if (const char* envPath = std::getenv("NS_MASON_LINUX_LIB"); envPath && envPath[0] != '\0') {
    candidates.emplace_back(envPath);
  }
  candidates.emplace_back("libmasonkit.so");

  // Preload companion libfontmanager.so if present alongside libmasonkit.so or in FONT_MANAGER_LIB_DIR
  std::vector<std::string> fmCandidates;
  if (!explicitPath.empty()) {
    size_t slash = explicitPath.rfind('/');
    if (slash != std::string::npos) {
      fmCandidates.push_back(explicitPath.substr(0, slash + 1) + "libfontmanager.so");
    }
  }
  if (const char* fmDir = std::getenv("FONT_MANAGER_LIB_DIR"); fmDir && fmDir[0] != '\0') {
    fmCandidates.push_back(std::string(fmDir) + "/libfontmanager.so");
  }
  for (const auto& fm : fmCandidates) {
    if (void* fmHandle = dlopen(fm.c_str(), RTLD_LAZY | RTLD_GLOBAL)) {
      (void)fmHandle;
      break;
    }
  }

  void* dl = nullptr;
  std::string chosen;
  std::string firstErr;
  std::string lastErr;
  for (const auto& c : candidates) {
    dlerror();
    dl = dlopen(c.c_str(), RTLD_LAZY | RTLD_GLOBAL);
    if (dl) {
      chosen = c;
      break;
    }
    const char* e = dlerror();
    if (e) {
      if (firstErr.empty()) firstErr = e;
      lastErr = e;
    }
  }
  if (!dl) {
    const std::string& detail = !firstErr.empty() ? firstErr : lastErr;
    errOut = "Failed to dlopen libmasonkit.so: " + (detail.empty() ? "not found" : detail);
    return nullptr;
  }

  auto lib = std::make_shared<MasonLinuxLib>();
  lib->dlHandle = dl;
  lib->loadedPath = chosen;

  lib->batchVersion = reinterpret_cast<BatchVersionFn>(dlsym(dl, "mason_linux_batch_version"));
  lib->batchNew = reinterpret_cast<BatchNewFn>(dlsym(dl, "mason_linux_batch_new"));
  lib->batchDestroy = reinterpret_cast<BatchDestroyFn>(dlsym(dl, "mason_linux_batch_destroy"));
  lib->batchExec = reinterpret_cast<BatchExecFn>(dlsym(dl, "mason_linux_batch_exec"));
  lib->batchWidget = reinterpret_cast<BatchWidgetFn>(dlsym(dl, "mason_linux_batch_widget"));
  lib->batchRegisterForeign =
    reinterpret_cast<BatchRegisterForeignFn>(dlsym(dl, "mason_linux_batch_register_foreign"));
  lib->batchGetRect = reinterpret_cast<BatchGetRectFn>(dlsym(dl, "mason_linux_batch_get_rect"));

  if (!lib->batchVersion || !lib->batchNew || !lib->batchDestroy || !lib->batchExec ||
      !lib->batchWidget || !lib->batchRegisterForeign || !lib->batchGetRect) {
    errOut = "libmasonkit.so loaded from " + chosen + " is missing required mason_linux_batch_* symbols";
    dlclose(dl);
    return nullptr;
  }

  // Optional extended symbols (gracefully bound when present)
  lib->batchSetEventCallback =
    reinterpret_cast<BatchSetEventCbFn>(dlsym(dl, "mason_linux_batch_set_event_callback"));
  lib->batchSetPointerCapture =
    reinterpret_cast<BatchSetPointerCaptureFn>(dlsym(dl, "mason_linux_batch_set_pointer_capture"));
  lib->batchReleasePointerCapture =
    reinterpret_cast<BatchReleasePointerCaptureFn>(dlsym(dl, "mason_linux_batch_release_pointer_capture"));
  lib->batchGetScrollOffset =
    reinterpret_cast<BatchGetScrollOffsetFn>(dlsym(dl, "mason_linux_batch_get_scroll_offset"));

  lib->gtkInit = reinterpret_cast<GtkInitFn>(dlsym(dl, "mason_gtk_init"));
  lib->gtkGetPreflight = reinterpret_cast<GtkGetPreflightFn>(dlsym(dl, "mason_gtk_get_preflight"));
  lib->gtkSetPreflight = reinterpret_cast<GtkSetPreflightFn>(dlsym(dl, "mason_gtk_set_preflight"));
  lib->gtkRegisterFonts = reinterpret_cast<GtkRegisterFontsFn>(dlsym(dl, "mason_gtk_register_fonts"));
  lib->gtkFontsChanged = reinterpret_cast<GtkFontsChangedFn>(dlsym(dl, "mason_gtk_fonts_changed"));
  lib->gtkSetAppFolder = reinterpret_cast<GtkSetAppFolderFn>(dlsym(dl, "mason_gtk_css_set_app_folder"));
  lib->gtkSetUrlLoader = reinterpret_cast<GtkSetUrlLoaderFn>(dlsym(dl, "mason_gtk_set_url_loader"));
  lib->gtkTextureLoaded = reinterpret_cast<GtkTextureLoadedFn>(dlsym(dl, "mason_gtk_texture_loaded"));

  gCachedLib = lib;
  return lib;
}

void finalizeInstance(napi_env /*env*/, void* data, void* /*hint*/) {
  auto* inst = static_cast<MasonBatchInstance*>(data);
  if (inst) {
    if (!inst->destroyed && inst->ctx && inst->lib && inst->lib->batchDestroy) {
      inst->lib->batchDestroy(inst->ctx);
      inst->ctx = nullptr;
      inst->destroyed = true;
    }
    delete inst;
  }
}

MasonBatchInstance* getInstanceFromData(napi_env env, napi_callback_info info, size_t* argc, napi_value* argv) {
  void* data = nullptr;
  napi_get_cb_info(env, info, argc, argv, nullptr, &data);
  return static_cast<MasonBatchInstance*>(data);
}

napi_value napiExec(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{nullptr, nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  if (!inst || inst->destroyed || !inst->ctx) {
    napi_throw_error(env, "ERR_MASON_DESTROYED", "MasonLinuxBatch context has been destroyed");
    return nullptr;
  }
  const uint8_t* cmdPtr = nullptr;
  size_t cmdLen = 0;
  const uint8_t* strPtr = nullptr;
  size_t strLen = 0;
  if (argc < 1 || !extractBytes(env, argv[0], &cmdPtr, &cmdLen)) {
    napi_throw_type_error(env, "ERR_MASON_ARGS", "exec(commands, strings?) expects Uint8Array/Buffer");
    return nullptr;
  }
  if (argc >= 2 && !extractBytes(env, argv[1], &strPtr, &strLen)) {
    napi_throw_type_error(env, "ERR_MASON_ARGS", "exec strings argument must be Uint8Array/Buffer");
    return nullptr;
  }
  static const uint8_t kEmpty = 0;
  int32_t rc = inst->lib->batchExec(
    inst->ctx,
    cmdPtr ? cmdPtr : &kEmpty,
    cmdLen,
    strPtr ? strPtr : &kEmpty,
    strLen
  );
  napi_value out = nullptr;
  napi_create_int32(env, rc, &out);
  return out;
}

napi_value napiGetWidget(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  if (!inst || inst->destroyed || !inst->ctx || argc < 1) {
    napi_value n = nullptr;
    napi_get_null(env, &n);
    return n;
  }
  uint32_t nodeId = 0;
  napi_get_value_uint32(env, argv[0], &nodeId);
  void* widget = inst->lib->batchWidget(inst->ctx, nodeId);
  if (!widget) {
    napi_value n = nullptr;
    napi_get_null(env, &n);
    return n;
  }
  napi_value ext = nullptr;
  napi_create_external(env, widget, nullptr, nullptr, &ext);
  return ext;
}

napi_value napiRegisterForeign(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{nullptr, nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  bool ok = false;
  if (inst && !inst->destroyed && inst->ctx && argc >= 2) {
    uint32_t nodeId = 0;
    napi_get_value_uint32(env, argv[0], &nodeId);
    void* widget = nullptr;
    if (unwrapPointer(env, argv[1], &widget) && widget) {
      ok = inst->lib->batchRegisterForeign(inst->ctx, nodeId, widget);
    }
  }
  napi_value out = nullptr;
  napi_get_boolean(env, ok, &out);
  return out;
}

napi_value napiGetRect(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  if (!inst || inst->destroyed || !inst->ctx || argc < 1) {
    napi_value n = nullptr;
    napi_get_null(env, &n);
    return n;
  }
  uint32_t nodeId = 0;
  napi_get_value_uint32(env, argv[0], &nodeId);
  float xywh[4]{0.0f, 0.0f, 0.0f, 0.0f};
  if (!inst->lib->batchGetRect(inst->ctx, nodeId, xywh)) {
    napi_value n = nullptr;
    napi_get_null(env, &n);
    return n;
  }
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  napi_create_double(env, xywh[0], &v); napi_set_named_property(env, obj, "x", v);
  napi_create_double(env, xywh[1], &v); napi_set_named_property(env, obj, "y", v);
  napi_create_double(env, xywh[2], &v); napi_set_named_property(env, obj, "width", v);
  napi_create_double(env, xywh[3], &v); napi_set_named_property(env, obj, "height", v);
  return obj;
}

napi_value napiSetEventCallback(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  if (inst && !inst->destroyed && inst->ctx && inst->lib->batchSetEventCallback) {
    std::lock_guard<std::mutex> lock(gCallbackMu);
    clearCallbackSlot(gEventCbSlot);
    napi_valuetype t = napi_undefined;
    if (argc >= 1 && napi_typeof(env, argv[0], &t) == napi_ok && t == napi_function) {
      napi_create_reference(env, argv[0], 1, &gEventCbSlot.fnRef);
      gEventCbSlot.env = env;
      inst->lib->batchSetEventCallback(inst->ctx, staticBatchEventTrampoline);
    } else {
      inst->lib->batchSetEventCallback(inst->ctx, nullptr);
    }
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSetPointerCapture(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{nullptr, nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  bool ok = false;
  if (inst && !inst->destroyed && inst->ctx && inst->lib->batchSetPointerCapture && argc >= 2) {
    uint32_t nodeId = 0;
    int32_t pointerId = 0;
    napi_get_value_uint32(env, argv[0], &nodeId);
    napi_get_value_int32(env, argv[1], &pointerId);
    ok = inst->lib->batchSetPointerCapture(inst->ctx, nodeId, pointerId);
  }
  napi_value out = nullptr;
  napi_get_boolean(env, ok, &out);
  return out;
}

napi_value napiReleasePointerCapture(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{nullptr, nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  if (inst && !inst->destroyed && inst->ctx && inst->lib->batchReleasePointerCapture && argc >= 2) {
    uint32_t nodeId = 0;
    int32_t pointerId = 0;
    napi_get_value_uint32(env, argv[0], &nodeId);
    napi_get_value_int32(env, argv[1], &pointerId);
    inst->lib->batchReleasePointerCapture(inst->ctx, nodeId, pointerId);
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiGetScrollOffset(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  if (!inst || inst->destroyed || !inst->ctx || !inst->lib->batchGetScrollOffset || argc < 1) {
    napi_value n = nullptr;
    napi_get_null(env, &n);
    return n;
  }
  uint32_t nodeId = 0;
  napi_get_value_uint32(env, argv[0], &nodeId);
  float xy[2]{0.0f, 0.0f};
  if (!inst->lib->batchGetScrollOffset(inst->ctx, nodeId, xy)) {
    napi_value n = nullptr;
    napi_get_null(env, &n);
    return n;
  }
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value v = nullptr;
  napi_create_double(env, xy[0], &v); napi_set_named_property(env, obj, "x", v);
  napi_create_double(env, xy[1], &v); napi_set_named_property(env, obj, "y", v);
  return obj;
}

napi_value napiDestroy(napi_env env, napi_callback_info info) {
  size_t argc = 0;
  auto* inst = getInstanceFromData(env, info, &argc, nullptr);
  if (inst && !inst->destroyed && inst->ctx) {
    inst->lib->batchDestroy(inst->ctx);
    inst->ctx = nullptr;
    inst->destroyed = true;
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiIsDestroyedGetter(napi_env env, napi_callback_info info) {
  size_t argc = 0;
  auto* inst = getInstanceFromData(env, info, &argc, nullptr);
  napi_value out = nullptr;
  napi_get_boolean(env, !inst || inst->destroyed, &out);
  return out;
}

napi_value napiGtkInit(napi_env env, napi_callback_info info) {
  size_t argc = 0;
  auto* inst = getInstanceFromData(env, info, &argc, nullptr);
  bool ok = (inst && inst->lib->gtkInit) ? inst->lib->gtkInit() : false;
  napi_value out = nullptr;
  napi_get_boolean(env, ok, &out);
  return out;
}

napi_value napiGetPreflight(napi_env env, napi_callback_info info) {
  size_t argc = 0;
  auto* inst = getInstanceFromData(env, info, &argc, nullptr);
  bool v = (inst && inst->lib->gtkGetPreflight) ? inst->lib->gtkGetPreflight() : false;
  napi_value out = nullptr;
  napi_get_boolean(env, v, &out);
  return out;
}

napi_value napiSetPreflight(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  if (inst && inst->lib->gtkSetPreflight && argc >= 1) {
    bool en = false;
    napi_get_value_bool(env, argv[0], &en);
    inst->lib->gtkSetPreflight(en);
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiRegisterFonts(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  bool ok = false;
  if (inst && inst->lib->gtkRegisterFonts && argc >= 1) {
    std::string dir = readUtf8(env, argv[0]);
    ok = inst->lib->gtkRegisterFonts(dir.c_str());
  }
  napi_value out = nullptr;
  napi_get_boolean(env, ok, &out);
  return out;
}

napi_value napiFontsChanged(napi_env env, napi_callback_info info) {
  size_t argc = 0;
  auto* inst = getInstanceFromData(env, info, &argc, nullptr);
  if (inst && inst->lib->gtkFontsChanged) inst->lib->gtkFontsChanged();
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSetAppFolder(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  if (inst && inst->lib->gtkSetAppFolder && argc >= 1) {
    std::string dir = readUtf8(env, argv[0]);
    inst->lib->gtkSetAppFolder(dir.c_str());
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSetUrlLoader(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  if (inst && inst->lib->gtkSetUrlLoader) {
    std::lock_guard<std::mutex> lock(gCallbackMu);
    clearCallbackSlot(gUrlLoaderSlot);
    napi_valuetype t = napi_undefined;
    if (argc >= 1 && napi_typeof(env, argv[0], &t) == napi_ok && t == napi_function) {
      napi_create_reference(env, argv[0], 1, &gUrlLoaderSlot.fnRef);
      gUrlLoaderSlot.env = env;
      inst->lib->gtkSetUrlLoader(staticUrlLoaderTrampoline);
    } else {
      inst->lib->gtkSetUrlLoader(nullptr);
    }
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiTextureLoaded(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{nullptr, nullptr};
  auto* inst = getInstanceFromData(env, info, &argc, argv);
  if (inst && inst->lib->gtkTextureLoaded && argc >= 2) {
    std::string url = readUtf8(env, argv[0]);
    const uint8_t* ptr = nullptr;
    size_t len = 0;
    if (extractBytes(env, argv[1], &ptr, &len) && ptr && len > 0) {
      inst->lib->gtkTextureLoaded(url.c_str(), ptr, len);
    }
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiLoadMasonLinuxBatch(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{nullptr, nullptr};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);

  std::string libPath;
  bool callGtkInit = true;
  if (argc >= 1) {
    napi_valuetype t = napi_undefined;
    if (napi_typeof(env, argv[0], &t) == napi_ok && t == napi_string) {
      libPath = readUtf8(env, argv[0]);
    }
  }
  if (argc >= 2) {
    napi_valuetype t = napi_undefined;
    if (napi_typeof(env, argv[1], &t) == napi_ok && t == napi_boolean) {
      napi_get_value_bool(env, argv[1], &callGtkInit);
    }
  }

  std::string err;
  auto lib = loadLibMasonKit(libPath, err);
  if (!lib) {
    napi_throw_error(env, "ERR_MASON_LINUX_DLOPEN", err.c_str());
    return nullptr;
  }

  bool gtkOk = true;
  if (callGtkInit && lib->gtkInit) {
    gtkOk = lib->gtkInit();
  }

  uint32_t ver = lib->batchVersion();
  void* ctx = lib->batchNew();
  if (!ctx) {
    napi_throw_error(env, "ERR_MASON_LINUX_CTX", "mason_linux_batch_new() returned null");
    return nullptr;
  }

  auto* inst = new MasonBatchInstance{lib, ctx, false};

  napi_value bridgeObj = nullptr;
  napi_create_object(env, &bridgeObj);

  // Tie native lifetime to bridgeObj via external holder property
  napi_value nativeHolder = nullptr;
  napi_create_external(env, inst, finalizeInstance, nullptr, &nativeHolder);
  napi_set_named_property(env, bridgeObj, "__nativeHandle", nativeHolder);

  napi_value v = nullptr;
  napi_create_uint32(env, ver, &v);
  napi_set_named_property(env, bridgeObj, "protocolVersion", v);
  napi_create_string_utf8(env, lib->loadedPath.data(), lib->loadedPath.size(), &v);
  napi_set_named_property(env, bridgeObj, "libraryPath", v);
  napi_get_boolean(env, gtkOk, &v);
  napi_set_named_property(env, bridgeObj, "gtkInitialized", v);
  napi_get_boolean(env, lib->batchSetEventCallback != nullptr, &v);
  napi_set_named_property(env, bridgeObj, "hasEventCallback", v);
  napi_get_boolean(env, lib->batchSetPointerCapture != nullptr, &v);
  napi_set_named_property(env, bridgeObj, "hasPointerCapture", v);
  napi_get_boolean(env, lib->batchGetScrollOffset != nullptr, &v);
  napi_set_named_property(env, bridgeObj, "hasScrollOffset", v);

  napi_property_descriptor props[] = {
    { "exec",                  nullptr, napiExec,                  nullptr, nullptr, nullptr, napi_default, inst },
    { "getWidget",             nullptr, napiGetWidget,             nullptr, nullptr, nullptr, napi_default, inst },
    { "registerForeign",       nullptr, napiRegisterForeign,       nullptr, nullptr, nullptr, napi_default, inst },
    { "getRect",               nullptr, napiGetRect,               nullptr, nullptr, nullptr, napi_default, inst },
    { "setEventCallback",      nullptr, napiSetEventCallback,      nullptr, nullptr, nullptr, napi_default, inst },
    { "setPointerCapture",     nullptr, napiSetPointerCapture,     nullptr, nullptr, nullptr, napi_default, inst },
    { "releasePointerCapture", nullptr, napiReleasePointerCapture, nullptr, nullptr, nullptr, napi_default, inst },
    { "getScrollOffset",       nullptr, napiGetScrollOffset,       nullptr, nullptr, nullptr, napi_default, inst },
    { "destroy",               nullptr, napiDestroy,               nullptr, nullptr, nullptr, napi_default, inst },
    { "isDestroyed",           nullptr, nullptr,                   napiIsDestroyedGetter, nullptr, nullptr, napi_default, inst },
    { "gtkInit",               nullptr, napiGtkInit,               nullptr, nullptr, nullptr, napi_default, inst },
    { "getPreflight",          nullptr, napiGetPreflight,          nullptr, nullptr, nullptr, napi_default, inst },
    { "setPreflight",          nullptr, napiSetPreflight,          nullptr, nullptr, nullptr, napi_default, inst },
    { "registerFonts",         nullptr, napiRegisterFonts,         nullptr, nullptr, nullptr, napi_default, inst },
    { "fontsChanged",          nullptr, napiFontsChanged,          nullptr, nullptr, nullptr, napi_default, inst },
    { "setAppFolder",          nullptr, napiSetAppFolder,          nullptr, nullptr, nullptr, napi_default, inst },
    { "setUrlLoader",          nullptr, napiSetUrlLoader,          nullptr, nullptr, nullptr, napi_default, inst },
    { "textureLoaded",         nullptr, napiTextureLoaded,         nullptr, nullptr, nullptr, napi_default, inst },
  };
  napi_define_properties(env, bridgeObj, sizeof(props) / sizeof(props[0]), props);
  return bridgeObj;
}

napi_value initMasonBatchModule(napi_env env, napi_value exports) {
  napi_property_descriptor props[] = {
    { "loadMasonLinuxBatch", nullptr, napiLoadMasonLinuxBatch, nullptr, nullptr, nullptr, napi_default, nullptr },
  };
  napi_define_properties(env, exports, sizeof(props) / sizeof(props[0]), props);
  return exports;
}

} // namespace

} // namespace ns::mason_linux_napi

NAPI_MODULE(ns_mason_linux_batch, ns::mason_linux_napi::initMasonBatchModule)

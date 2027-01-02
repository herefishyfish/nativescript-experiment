#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

// winsock2.h MUST precede windows.h and iphlpapi.h on Windows
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <iphlpapi.h>
#include <netioapi.h>

#include "NsWin32CoreServices.h"

#include <atomic>
#include <cstring>
#include <mutex>

namespace ns::core::win32 {

// -----------------------------------------------------------------------------
// IP Helper Interface Classification & Query
// -----------------------------------------------------------------------------

ConnectionType classifyInterfaceType(uint32_t ifType) {
  switch (ifType) {
    case IF_TYPE_IEEE80211:
      return ConnectionType::Wifi;
    case IF_TYPE_ETHERNET_CSMACD:
    case IF_TYPE_ETHERNET_3MBIT:
    case IF_TYPE_FASTETHER:
    case IF_TYPE_FASTETHER_FX:
    case IF_TYPE_GIGABITETHERNET:
      return ConnectionType::Ethernet;
    case IF_TYPE_WWANPP:
    case IF_TYPE_WWANPP2:
      return ConnectionType::Mobile;
    case IF_TYPE_TUNNEL:
    case IF_TYPE_PPP:
      return ConnectionType::Vpn;
    default:
      return ConnectionType::None;
  }
}

namespace {

bool queryBestInterfaceIndex(DWORD& outIfIndex) {
  // Pure local routing-table lookup (zero packets transmitted).
  sockaddr_in dest4{};
  dest4.sin_family = AF_INET;
  dest4.sin_port = htons(443);
  dest4.sin_addr.s_addr = htonl(0x08080808u); // 8.8.8.8

  DWORD ifIndex = 0;
  if (GetBestInterfaceEx(reinterpret_cast<sockaddr*>(&dest4), &ifIndex) == NO_ERROR &&
      ifIndex != 0) {
    outIfIndex = ifIndex;
    return true;
  }

  // Fallback for IPv6-only hosts.
  sockaddr_in6 dest6{};
  dest6.sin6_family = AF_INET6;
  dest6.sin6_port = htons(443);
  // 2001:4860:4860::8888
  static constexpr uint8_t kV6Addr[16] = {
      0x20, 0x01, 0x48, 0x60, 0x48, 0x60, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x88, 0x88,
  };
  std::memcpy(&dest6.sin6_addr, kV6Addr, sizeof(kV6Addr));

  ifIndex = 0;
  if (GetBestInterfaceEx(reinterpret_cast<sockaddr*>(&dest6), &ifIndex) == NO_ERROR &&
      ifIndex != 0) {
    outIfIndex = ifIndex;
    return true;
  }

  return false;
}

} // namespace

ConnectionType getConnectionType() {
  DWORD ifIndex = 0;
  if (!queryBestInterfaceIndex(ifIndex)) {
    return ConnectionType::None;
  }

  MIB_IF_ROW2 row{};
  row.InterfaceIndex = ifIndex;
  if (GetIfEntry2(&row) != NO_ERROR) {
    return ConnectionType::None;
  }

  if (row.OperStatus != IfOperStatusUp ||
      row.MediaConnectState == MediaConnectStateDisconnected ||
      row.Type == IF_TYPE_SOFTWARE_LOOPBACK) {
    return ConnectionType::None;
  }

  return classifyInterfaceType(row.Type);
}

// -----------------------------------------------------------------------------
// ConnectivityMonitor (NotifyIpInterfaceChange / CancelMibChangeNotify2)
// -----------------------------------------------------------------------------

struct ConnectivityMonitor::Impl {
  std::mutex callbackMutex;
  Callback callback;
  HANDLE notifyHandle = nullptr;
  std::atomic<bool> active{false};
  std::atomic<int32_t> lastType{static_cast<int32_t>(ConnectionType::None)};

  static VOID NETIOAPI_API_ onIpInterfaceChange(PVOID callerContext,
                                                PMIB_IPINTERFACE_ROW /*row*/,
                                                MIB_NOTIFICATION_TYPE /*notificationType*/) {
    auto* self = static_cast<Impl*>(callerContext);
    if (!self || !self->active.load(std::memory_order_acquire)) {
      return;
    }

    const ConnectionType next = getConnectionType();
    const int32_t nextCode = static_cast<int32_t>(next);
    const int32_t prevCode = self->lastType.exchange(nextCode, std::memory_order_acq_rel);
    if (nextCode == prevCode) {
      return;
    }

    Callback cbCopy;
    {
      std::lock_guard<std::mutex> lock(self->callbackMutex);
      cbCopy = self->callback;
    }
    if (cbCopy) {
      cbCopy(next);
    }
  }
};

ConnectivityMonitor::ConnectivityMonitor() : impl_(std::make_unique<Impl>()) {}

ConnectivityMonitor::~ConnectivityMonitor() {
  stop();
}

bool ConnectivityMonitor::start(Callback callback) {
  stop();
  {
    std::lock_guard<std::mutex> lock(impl_->callbackMutex);
    impl_->callback = std::move(callback);
  }
  impl_->lastType.store(static_cast<int32_t>(getConnectionType()), std::memory_order_release);
  impl_->active.store(true, std::memory_order_release);

  HANDLE handle = nullptr;
  const NETIO_STATUS status = NotifyIpInterfaceChange(
      AF_UNSPEC,
      &Impl::onIpInterfaceChange,
      impl_.get(),
      FALSE,
      &handle);
  if (status != NO_ERROR) {
    impl_->active.store(false, std::memory_order_release);
    std::lock_guard<std::mutex> lock(impl_->callbackMutex);
    impl_->callback = nullptr;
    return false;
  }

  impl_->notifyHandle = handle;
  return true;
}

void ConnectivityMonitor::stop() {
  if (!impl_) {
    return;
  }
  impl_->active.store(false, std::memory_order_release);
  HANDLE handle = impl_->notifyHandle;
  impl_->notifyHandle = nullptr;
  // CancelMibChangeNotify2 blocks until any in-flight callback returns; never hold callbackMutex.
  if (handle != nullptr) {
    CancelMibChangeNotify2(handle);
  }
  std::lock_guard<std::mutex> lock(impl_->callbackMutex);
  impl_->callback = nullptr;
}

bool ConnectivityMonitor::isMonitoring() const {
  return impl_ && impl_->active.load(std::memory_order_acquire) && impl_->notifyHandle != nullptr;
}

// -----------------------------------------------------------------------------
// N-API Registration: globalThis.__nsConnectivity
// -----------------------------------------------------------------------------

#if defined(NS_WIN32_CORE_HAS_NAPI)
namespace {

struct NapiConnectivityState {
  ConnectivityMonitor monitor;
  std::mutex tsfnMutex;
  napi_threadsafe_function tsfn = nullptr;

  void stopAndRelease() {
    monitor.stop();
    napi_threadsafe_function fn = nullptr;
    {
      std::lock_guard<std::mutex> lock(tsfnMutex);
      fn = tsfn;
      tsfn = nullptr;
    }
    if (fn != nullptr) {
      napi_release_threadsafe_function(fn, napi_tsfn_abort);
    }
  }
};

void callJsConnectivityCallback(napi_env env, napi_value jsCallback, void* /*context*/, void* data) {
  auto* boxedType = static_cast<int32_t*>(data);
  const int32_t typeVal = boxedType ? *boxedType : 0;
  delete boxedType;

  if (env == nullptr || jsCallback == nullptr) {
    return;
  }
  napi_value undef = nullptr;
  napi_value arg = nullptr;
  napi_get_undefined(env, &undef);
  napi_create_int32(env, typeVal, &arg);
  napi_call_function(env, undef, jsCallback, 1, &arg, nullptr);
}

void cleanupNapiConnectivity(void* arg) {
  auto* state = static_cast<NapiConnectivityState*>(arg);
  if (state) {
    state->stopAndRelease();
    delete state;
  }
}

napi_value napiConnGetType(napi_env env, napi_callback_info /*info*/) {
  napi_value out = nullptr;
  napi_create_int32(env, static_cast<int32_t>(getConnectionType()), &out);
  return out;
}

napi_value napiConnStartMonitoring(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  void* rawState = nullptr;
  napi_get_cb_info(env, info, &argc, argv, nullptr, &rawState);
  auto* state = static_cast<NapiConnectivityState*>(rawState);
  if (!state || argc < 1) {
    napi_throw_type_error(env, nullptr, "startMonitoring requires a callback function");
    return nullptr;
  }
  napi_valuetype vt = napi_undefined;
  napi_typeof(env, argv[0], &vt);
  if (vt != napi_function) {
    napi_throw_type_error(env, nullptr, "startMonitoring requires a callback function");
    return nullptr;
  }

  state->stopAndRelease();

  napi_value resourceName = nullptr;
  napi_create_string_utf8(env, "NsWin32Connectivity", NAPI_AUTO_LENGTH, &resourceName);
  napi_threadsafe_function tsfn = nullptr;
  const napi_status st = napi_create_threadsafe_function(
      env,
      argv[0],
      nullptr,
      resourceName,
      0,
      1,
      nullptr,
      nullptr,
      nullptr,
      &callJsConnectivityCallback,
      &tsfn);
  if (st != napi_ok || tsfn == nullptr) {
    napi_throw_error(env, nullptr, "Failed to create connectivity threadsafe function");
    return nullptr;
  }
  // Unref so active connectivity monitoring does not prevent clean Node process exit.
  napi_unref_threadsafe_function(env, tsfn);

  {
    std::lock_guard<std::mutex> lock(state->tsfnMutex);
    state->tsfn = tsfn;
  }

  state->monitor.start([state](ConnectionType next) {
    std::lock_guard<std::mutex> lock(state->tsfnMutex);
    if (state->tsfn == nullptr) {
      return;
    }
    auto* boxed = new int32_t(static_cast<int32_t>(next));
    if (napi_call_threadsafe_function(state->tsfn, boxed, napi_tsfn_nonblocking) != napi_ok) {
      delete boxed;
    }
  });

  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiConnStopMonitoring(napi_env env, napi_callback_info info) {
  void* rawState = nullptr;
  napi_get_cb_info(env, info, nullptr, nullptr, nullptr, &rawState);
  auto* state = static_cast<NapiConnectivityState*>(rawState);
  if (state) {
    state->stopAndRelease();
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

} // namespace

napi_status nsRegisterWin32Connectivity(napi_env env, napi_value global) {
  auto* state = new NapiConnectivityState();
  napi_add_env_cleanup_hook(env, &cleanupNapiConnectivity, state);

  napi_value connObj = nullptr;
  napi_status st = napi_create_object(env, &connObj);
  if (st != napi_ok) {
    return st;
  }

  const napi_property_descriptor props[] = {
      {"getConnectionType", nullptr, &napiConnGetType, nullptr, nullptr, nullptr, napi_default,
       state},
      {"startMonitoring", nullptr, &napiConnStartMonitoring, nullptr, nullptr, nullptr,
       napi_default, state},
      {"stopMonitoring", nullptr, &napiConnStopMonitoring, nullptr, nullptr, nullptr, napi_default,
       state},
  };

  st = napi_define_properties(env, connObj, sizeof(props) / sizeof(props[0]), props);
  if (st != napi_ok) {
    return st;
  }
  return napi_set_named_property(env, global, "__nsConnectivity", connObj);
}
#endif

} // namespace ns::core::win32

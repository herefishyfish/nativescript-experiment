#include "NsLinuxCoreServices.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/if_arp.h>
#include <linux/netlink.h>
#include <linux/rtnetlink.h>
#include <poll.h>
#include <sys/eventfd.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <unistd.h>

#include <algorithm>
#include <cctype>
#include <climits>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <sstream>

namespace ns::linux_core {

namespace {

std::string trimAscii(const std::string& s) {
  size_t start = 0;
  while (start < s.size() && std::isspace(static_cast<unsigned char>(s[start]))) {
    ++start;
  }
  size_t end = s.size();
  while (end > start && std::isspace(static_cast<unsigned char>(s[end - 1]))) {
    --end;
  }
  return s.substr(start, end - start);
}

bool readSmallTextFile(const std::string& filePath, std::string& out) {
  int fd = ::open(filePath.c_str(), O_RDONLY | O_CLOEXEC);
  if (fd < 0) return false;
  char buf[512];
  out.clear();
  for (;;) {
    ssize_t n = ::read(fd, buf, sizeof(buf));
    if (n < 0) {
      if (errno == EINTR) continue;
      ::close(fd);
      return false;
    }
    if (n == 0) break;
    out.append(buf, static_cast<size_t>(n));
    if (out.size() >= 65536) break;
  }
  ::close(fd);
  return true;
}

bool pathExists(const std::string& p) {
  struct stat st {};
  return ::stat(p.c_str(), &st) == 0;
}

bool startsWith(const std::string& value, const char* prefix) {
  const size_t n = std::strlen(prefix);
  return value.size() >= n && value.compare(0, n, prefix) == 0;
}

bool isVpnInterfaceName(const std::string& ifName) {
  return startsWith(ifName, "tun") ||
         startsWith(ifName, "tap") ||
         startsWith(ifName, "wg") ||
         startsWith(ifName, "ppp") ||
         startsWith(ifName, "ipsec") ||
         startsWith(ifName, "utun") ||
         startsWith(ifName, "tailscale") ||
         startsWith(ifName, "zt") ||
         startsWith(ifName, "nordlynx") ||
         startsWith(ifName, "proton");
}

bool isMobileInterfaceName(const std::string& ifName) {
  return startsWith(ifName, "wwan") ||
         startsWith(ifName, "wwp") ||
         startsWith(ifName, "rmnet") ||
         startsWith(ifName, "ccmni") ||
         startsWith(ifName, "cdc_mbim") ||
         startsWith(ifName, "qmi");
}

bool isBluetoothInterfaceName(const std::string& ifName) {
  return startsWith(ifName, "bnep") || startsWith(ifName, "bt");
}

bool isInterfaceUp(const std::string& ifDir) {
  std::string operstate;
  if (readSmallTextFile(ifDir + "/operstate", operstate)) {
    operstate = trimAscii(operstate);
    if (operstate == "up") {
      return true;
    }
    if (operstate == "down" || operstate == "notpresent" || operstate == "lowerlayerdown") {
      return false;
    }
  }
  // Virtual interfaces (tun/wg/veth) often report operstate="unknown"; inspect IFF_UP (0x1).
  std::string flagsStr;
  if (readSmallTextFile(ifDir + "/flags", flagsStr)) {
    flagsStr = trimAscii(flagsStr);
    unsigned long flags = std::strtoul(flagsStr.c_str(), nullptr, 0);
    if ((flags & 0x1UL) != 0) {
      std::string carrierStr;
      if (readSmallTextFile(ifDir + "/carrier", carrierStr)) {
        return trimAscii(carrierStr) != "0";
      }
      return true;
    }
  }
  return false;
}

std::string findDefaultRouteInterface(const std::string& procRoutePath) {
  std::string content;
  if (!readSmallTextFile(procRoutePath, content)) {
    return "";
  }
  std::istringstream iss(content);
  std::string line;
  // Skip header line: "Iface\tDestination\tGateway\tFlags\t..."
  if (!std::getline(iss, line)) {
    return "";
  }

  std::string bestIface;
  unsigned long bestMetric = ULONG_MAX;

  while (std::getline(iss, line)) {
    if (line.empty()) continue;
    std::istringstream ls(line);
    std::string iface;
    std::string destHex;
    std::string gwHex;
    std::string flagsHex;
    std::string refCnt;
    std::string useCnt;
    std::string metricStr;
    if (!(ls >> iface >> destHex >> gwHex >> flagsHex >> refCnt >> useCnt >> metricStr)) {
      continue;
    }
    unsigned long dest = std::strtoul(destHex.c_str(), nullptr, 16);
    unsigned long flags = std::strtoul(flagsHex.c_str(), nullptr, 16);
    unsigned long metric = std::strtoul(metricStr.c_str(), nullptr, 10);
    // RTF_UP = 0x0001; default route has Destination == 00000000
    if (dest == 0UL && (flags & 0x0001UL) != 0UL) {
      if (bestIface.empty() || metric < bestMetric) {
        bestIface = iface;
        bestMetric = metric;
      }
    }
  }
  return bestIface;
}

} // namespace

ConnectionType classifyNetworkInterface(
  const std::string& ifName,
  const std::string& sysClassNetDir
) {
  if (ifName.empty() || ifName == "lo") {
    return ConnectionType::None;
  }
  const std::string ifDir = sysClassNetDir + "/" + ifName;
  if (!pathExists(ifDir) || !isInterfaceUp(ifDir)) {
    return ConnectionType::None;
  }

  int arpType = -1;
  std::string typeStr;
  if (readSmallTextFile(ifDir + "/type", typeStr)) {
    arpType = std::atoi(trimAscii(typeStr).c_str());
  }

  if (arpType == ARPHRD_LOOPBACK) {
    return ConnectionType::None;
  }

  if (isVpnInterfaceName(ifName) ||
      arpType == ARPHRD_NONE ||
      arpType == ARPHRD_PPP ||
      arpType == ARPHRD_TUNNEL ||
      arpType == ARPHRD_TUNNEL6 ||
      arpType == ARPHRD_SIT ||
      arpType == ARPHRD_IPGRE) {
    return ConnectionType::Vpn;
  }

  std::string uevent;
  readSmallTextFile(ifDir + "/uevent", uevent);

  if (pathExists(ifDir + "/wireless") ||
      pathExists(ifDir + "/phy80211") ||
      arpType == ARPHRD_IEEE80211 ||
      uevent.find("DEVTYPE=wlan") != std::string::npos) {
    return ConnectionType::Wifi;
  }

  if (isMobileInterfaceName(ifName) ||
      uevent.find("DEVTYPE=wwan") != std::string::npos) {
    return ConnectionType::Mobile;
  }

  if (isBluetoothInterfaceName(ifName) ||
      uevent.find("DEVTYPE=bluetooth") != std::string::npos) {
    return ConnectionType::Bluetooth;
  }

  if (arpType == ARPHRD_ETHER) {
    return ConnectionType::Ethernet;
  }

  return ConnectionType::Ethernet;
}

ConnectionType detectDefaultConnectionType(const ConnectivityProbePaths& probePaths) {
  const std::string defaultIf = findDefaultRouteInterface(probePaths.procRoutePath);
  if (!defaultIf.empty()) {
    ConnectionType ct = classifyNetworkInterface(defaultIf, probePaths.sysClassNetDir);
    if (ct != ConnectionType::None) {
      return ct;
    }
  }

  // Fallback scan of /sys/class/net for active non-loopback interfaces
  DIR* dir = ::opendir(probePaths.sysClassNetDir.c_str());
  if (!dir) {
    return ConnectionType::None;
  }
  ConnectionType best = ConnectionType::None;
  while (struct dirent* ent = ::readdir(dir)) {
    if (ent->d_name[0] == '.') continue;
    ConnectionType ct = classifyNetworkInterface(ent->d_name, probePaths.sysClassNetDir);
    if (ct == ConnectionType::Vpn) {
      best = ct;
      break;
    }
    if (ct == ConnectionType::Wifi && best != ConnectionType::Ethernet) {
      best = ct;
    } else if (ct == ConnectionType::Ethernet) {
      best = ct;
    } else if (ct != ConnectionType::None && best == ConnectionType::None) {
      best = ct;
    }
  }
  ::closedir(dir);
  return best;
}

LinuxConnectivityMonitor::LinuxConnectivityMonitor()
  : probePaths_(), lastType_(detectDefaultConnectionType(probePaths_)) {}

LinuxConnectivityMonitor::LinuxConnectivityMonitor(ConnectivityProbePaths probePaths)
  : probePaths_(std::move(probePaths)), lastType_(detectDefaultConnectionType(probePaths_)) {}

LinuxConnectivityMonitor::~LinuxConnectivityMonitor() {
  stopMonitoring();
}

ConnectionType LinuxConnectivityMonitor::getConnectionType() const {
  return detectDefaultConnectionType(probePaths_);
}

bool LinuxConnectivityMonitor::isMonitoring() const {
  return running_.load(std::memory_order_acquire);
}

bool LinuxConnectivityMonitor::startMonitoring(ConnectivityCallback callback) {
  stopMonitoring();
  if (!callback) {
    return false;
  }

  int efd = ::eventfd(0, EFD_CLOEXEC | EFD_NONBLOCK);
  if (efd < 0) {
    return false;
  }

  {
    std::lock_guard<std::mutex> lock(mu_);
    callback_ = std::move(callback);
    wakeFd_ = efd;
    lastType_ = detectDefaultConnectionType(probePaths_);
    running_.store(true, std::memory_order_release);
  }

  worker_ = std::thread(&LinuxConnectivityMonitor::monitorLoop, this);
  return true;
}

void LinuxConnectivityMonitor::stopMonitoring() {
  if (!running_.exchange(false, std::memory_order_acq_rel)) {
    return;
  }

  int efd = -1;
  {
    std::lock_guard<std::mutex> lock(mu_);
    efd = wakeFd_;
  }
  if (efd >= 0) {
    uint64_t one = 1;
    ssize_t ignored = ::write(efd, &one, sizeof(one));
    (void)ignored;
  }

  if (worker_.joinable()) {
    worker_.join();
  }

  std::lock_guard<std::mutex> lock(mu_);
  if (wakeFd_ >= 0) {
    ::close(wakeFd_);
    wakeFd_ = -1;
  }
  callback_ = nullptr;
}

void LinuxConnectivityMonitor::monitorLoop() {
  int nlFd = ::socket(AF_NETLINK, SOCK_RAW | SOCK_CLOEXEC | SOCK_NONBLOCK, NETLINK_ROUTE);
  if (nlFd >= 0) {
    sockaddr_nl addr{};
    addr.nl_family = AF_NETLINK;
    addr.nl_groups = RTMGRP_LINK | RTMGRP_IPV4_ROUTE;
    if (::bind(nlFd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0) {
      ::close(nlFd);
      nlFd = -1;
    }
  }

  int efd = -1;
  {
    std::lock_guard<std::mutex> lock(mu_);
    efd = wakeFd_;
  }

  uint8_t nlBuf[4096];
  while (running_.load(std::memory_order_acquire)) {
    pollfd fds[2];
    nfds_t nfds = 0;
    fds[nfds].fd = efd;
    fds[nfds].events = POLLIN;
    fds[nfds].revents = 0;
    ++nfds;

    if (nlFd >= 0) {
      fds[nfds].fd = nlFd;
      fds[nfds].events = POLLIN;
      fds[nfds].revents = 0;
      ++nfds;
    }

    int timeoutMs = (nlFd >= 0) ? -1 : 1000;
    int rc = ::poll(fds, nfds, timeoutMs);
    if (rc < 0) {
      if (errno == EINTR) continue;
      break;
    }
    if (!running_.load(std::memory_order_acquire)) {
      break;
    }

    if (nlFd >= 0 && nfds > 1 && (fds[1].revents & POLLIN) != 0) {
      for (;;) {
        ssize_t n = ::recv(nlFd, nlBuf, sizeof(nlBuf), MSG_DONTWAIT);
        if (n <= 0) break;
      }
    }

    ConnectionType current = detectDefaultConnectionType(probePaths_);
    ConnectivityCallback cbCopy;
    bool changed = false;
    {
      std::lock_guard<std::mutex> lock(mu_);
      if (current != lastType_) {
        lastType_ = current;
        cbCopy = callback_;
        changed = static_cast<bool>(cbCopy);
      }
    }
    if (changed) {
      cbCopy(current);
    }
  }

  if (nlFd >= 0) {
    ::close(nlFd);
  }
}

#if NS_LINUX_CORE_HAS_NAPI
namespace detail {

namespace {

struct NapiConnectivityState {
  LinuxConnectivityMonitor monitor;
  std::mutex tsfnMu;
  napi_threadsafe_function tsfn = nullptr;

  void stopAndRelease() {
    monitor.stopMonitoring();
    napi_threadsafe_function fn = nullptr;
    {
      std::lock_guard<std::mutex> lock(tsfnMu);
      fn = tsfn;
      tsfn = nullptr;
    }
    if (fn != nullptr) {
      napi_release_threadsafe_function(fn, napi_tsfn_abort);
    }
  }
};

void cleanupNapiConnectivity(void* arg) {
  auto* st = static_cast<NapiConnectivityState*>(arg);
  if (st) {
    st->stopAndRelease();
    delete st;
  }
}

void callConnectivityJsCb(napi_env env, napi_value jsCb, void* /*ctx*/, void* data) {
  auto* typePtr = static_cast<int32_t*>(data);
  int32_t typeVal = typePtr ? *typePtr : 0;
  delete typePtr;
  if (!env || !jsCb) return;

  napi_value recv = nullptr;
  napi_get_undefined(env, &recv);
  napi_value arg = nullptr;
  napi_create_int32(env, typeVal, &arg);
  napi_call_function(env, recv, jsCb, 1, &arg, nullptr);
}

napi_value NapiGetConnectionType(napi_env env, napi_callback_info info) {
  void* rawState = nullptr;
  napi_get_cb_info(env, info, nullptr, nullptr, nullptr, &rawState);
  auto* st = static_cast<NapiConnectivityState*>(rawState);
  int32_t ct = st ? static_cast<int32_t>(st->monitor.getConnectionType())
                  : static_cast<int32_t>(detectDefaultConnectionType());
  napi_value out = nullptr;
  napi_create_int32(env, ct, &out);
  return out;
}

napi_value NapiStartMonitoring(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  void* rawState = nullptr;
  napi_get_cb_info(env, info, &argc, argv, nullptr, &rawState);
  auto* st = static_cast<NapiConnectivityState*>(rawState);
  napi_valuetype t = napi_undefined;
  if (!st || argc < 1 || napi_typeof(env, argv[0], &t) != napi_ok || t != napi_function) {
    napi_throw_type_error(env, "ERR_CONN_ARG", "startMonitoring(callback) requires a function");
    return nullptr;
  }

  st->stopAndRelease();

  napi_value resName = nullptr;
  napi_create_string_utf8(env, "nsLinuxConnectivity", NAPI_AUTO_LENGTH, &resName);
  napi_threadsafe_function tsfn = nullptr;
  if (napi_create_threadsafe_function(
        env,
        argv[0],
        nullptr,
        resName,
        0,
        1,
        nullptr,
        nullptr,
        nullptr,
        callConnectivityJsCb,
        &tsfn
      ) != napi_ok || tsfn == nullptr) {
    napi_throw_error(env, "ERR_CONN_TSFN", "Failed to create connectivity callback bridge");
    return nullptr;
  }
  napi_unref_threadsafe_function(env, tsfn);

  {
    std::lock_guard<std::mutex> lock(st->tsfnMu);
    st->tsfn = tsfn;
  }

  if (!st->monitor.startMonitoring([st](ConnectionType next) {
        std::lock_guard<std::mutex> lock(st->tsfnMu);
        if (!st->tsfn) return;
        auto* payload = new int32_t(static_cast<int32_t>(next));
        if (napi_call_threadsafe_function(st->tsfn, payload, napi_tsfn_nonblocking) != napi_ok) {
          delete payload;
        }
      })) {
    st->stopAndRelease();
  }

  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value NapiStopMonitoring(napi_env env, napi_callback_info info) {
  void* rawState = nullptr;
  napi_get_cb_info(env, info, nullptr, nullptr, nullptr, &rawState);
  auto* st = static_cast<NapiConnectivityState*>(rawState);
  if (st) {
    st->stopAndRelease();
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

} // namespace

bool registerLinuxConnectivityNapi(napi_env env, napi_value global) {
  if (!env || !global) return false;
  auto* st = new NapiConnectivityState();
  napi_add_env_cleanup_hook(env, &cleanupNapiConnectivity, st);

  napi_value obj = nullptr;
  if (napi_create_object(env, &obj) != napi_ok) return false;

  const napi_property_descriptor props[] = {
    {"getConnectionType", nullptr, NapiGetConnectionType, nullptr, nullptr, nullptr, napi_default, st},
    {"startMonitoring", nullptr, NapiStartMonitoring, nullptr, nullptr, nullptr, napi_default, st},
    {"stopMonitoring", nullptr, NapiStopMonitoring, nullptr, nullptr, nullptr, napi_default, st},
  };
  if (napi_define_properties(env, obj, sizeof(props) / sizeof(props[0]), props) != napi_ok) {
    return false;
  }
  return napi_set_named_property(env, global, "__nsConnectivity", obj) == napi_ok;
}

} // namespace detail
#endif // NS_LINUX_CORE_HAS_NAPI

} // namespace ns::linux_core

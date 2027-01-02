#ifndef NS_LINUX_CORE_SERVICES_H
#define NS_LINUX_CORE_SERVICES_H

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <mutex>
#include <optional>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>

#if defined(__GNUC__) || defined(__clang__)
#  define NS_LINUX_CORE_API __attribute__((visibility("default")))
#else
#  define NS_LINUX_CORE_API
#endif

#ifndef NS_LINUX_CORE_HAS_NAPI
#  if defined(__has_include)
#    if __has_include(<node_api.h>)
#      define NS_LINUX_CORE_HAS_NAPI 1
#    else
#      define NS_LINUX_CORE_HAS_NAPI 0
#    endif
#  else
#    define NS_LINUX_CORE_HAS_NAPI 0
#  endif
#endif

#if NS_LINUX_CORE_HAS_NAPI
#  include <node_api.h>
#endif

namespace ns::linux_core {

// ---------------------------------------------------------------------------
// FileSystem (Direct POSIX <fcntl.h>/<sys/stat.h>/<dirent.h> + XDG paths)
// ---------------------------------------------------------------------------

struct FsKnownPaths {
  std::string documentsPath;
  std::string externalDocumentsPath;
  std::string tempPath;
  std::string currentAppPath;
};

struct FsEntry {
  std::string name;
  std::string path;
  bool isFolder = false;
};

NS_LINUX_CORE_API FsKnownPaths resolveXdgKnownPaths();

class NS_LINUX_CORE_API LinuxFileSystem {
public:
  LinuxFileSystem();
  explicit LinuxFileSystem(FsKnownPaths paths);

  const FsKnownPaths& paths() const { return paths_; }

  bool exists(const std::string& targetPath) const;
  bool isFolder(const std::string& targetPath) const;
  bool isFile(const std::string& targetPath) const;

  bool ensureFolder(const std::string& folderPath, std::string* errOut = nullptr) const;
  bool ensureFile(const std::string& filePath, std::string* errOut = nullptr) const;

  bool readBytes(
    const std::string& filePath,
    std::vector<uint8_t>& out,
    std::string* errOut = nullptr
  ) const;
  bool writeBytes(
    const std::string& filePath,
    const uint8_t* data,
    size_t length,
    std::string* errOut = nullptr
  ) const;
  bool appendBytes(
    const std::string& filePath,
    const uint8_t* data,
    size_t length,
    std::string* errOut = nullptr
  ) const;

  bool copyFile(
    const std::string& srcPath,
    const std::string& destPath,
    std::string* errOut = nullptr
  ) const;
  bool renamePath(
    const std::string& oldPath,
    const std::string& newPath,
    std::string* errOut = nullptr
  ) const;
  bool removePath(const std::string& targetPath, std::string* errOut = nullptr) const;
  bool clearFolder(const std::string& folderPath, std::string* errOut = nullptr) const;
  bool listEntries(
    const std::string& folderPath,
    std::vector<FsEntry>& out,
    std::string* errOut = nullptr
  ) const;

  int64_t getSize(const std::string& filePath) const;
  int64_t getLastModifiedMs(const std::string& targetPath) const;

private:
  FsKnownPaths paths_;
};

// ---------------------------------------------------------------------------
// Connectivity (/proc/net/route + /sys/class/net + AF_NETLINK NETLINK_ROUTE)
// ---------------------------------------------------------------------------

enum class ConnectionType : int32_t {
  None = 0,
  Wifi = 1,
  Mobile = 2,
  Ethernet = 3,
  Bluetooth = 4,
  Vpn = 5,
};

using ConnectivityCallback = std::function<void(ConnectionType)>;

struct ConnectivityProbePaths {
  std::string procRoutePath = "/proc/net/route";
  std::string sysClassNetDir = "/sys/class/net";
};

NS_LINUX_CORE_API ConnectionType classifyNetworkInterface(
  const std::string& ifName,
  const std::string& sysClassNetDir = "/sys/class/net"
);

NS_LINUX_CORE_API ConnectionType detectDefaultConnectionType(
  const ConnectivityProbePaths& probePaths = {}
);

class NS_LINUX_CORE_API LinuxConnectivityMonitor {
public:
  LinuxConnectivityMonitor();
  explicit LinuxConnectivityMonitor(ConnectivityProbePaths probePaths);
  ~LinuxConnectivityMonitor();

  LinuxConnectivityMonitor(const LinuxConnectivityMonitor&) = delete;
  LinuxConnectivityMonitor& operator=(const LinuxConnectivityMonitor&) = delete;

  ConnectionType getConnectionType() const;
  bool startMonitoring(ConnectivityCallback callback);
  void stopMonitoring();
  bool isMonitoring() const;

private:
  void monitorLoop();

  ConnectivityProbePaths probePaths_;
  mutable std::mutex mu_;
  ConnectivityCallback callback_;
  std::thread worker_;
  std::atomic<bool> running_{false};
  int wakeFd_ = -1;
  ConnectionType lastType_ = ConnectionType::None;
};

// ---------------------------------------------------------------------------
// ApplicationSettings (XDG atomic mkstemp + fsync + rename typed key-value store)
// ---------------------------------------------------------------------------

NS_LINUX_CORE_API std::string resolveDefaultSettingsFilePath();

class NS_LINUX_CORE_API LinuxAppSettings {
public:
  enum class ValueKind : uint8_t {
    Boolean = 0,
    Number = 1,
    String = 2,
  };

  struct Entry {
    ValueKind kind = ValueKind::String;
    bool boolVal = false;
    double numberVal = 0.0;
    std::string stringVal;
  };

  LinuxAppSettings();
  explicit LinuxAppSettings(std::string filePath);

  const std::string& filePath() const { return filePath_; }

  bool hasKey(const std::string& key) const;
  std::optional<bool> getBoolean(const std::string& key) const;
  void setBoolean(const std::string& key, bool value);

  std::optional<std::string> getString(const std::string& key) const;
  void setString(const std::string& key, const std::string& value);

  std::optional<double> getNumber(const std::string& key) const;
  void setNumber(const std::string& key, double value);

  void remove(const std::string& key);
  void clear();
  bool flush();
  bool reload();
  std::vector<std::string> getAllKeys() const;

private:
  bool loadLocked();
  bool flushLocked();

  std::string filePath_;
  mutable std::mutex mu_;
  std::unordered_map<std::string, Entry> entries_;
};

// ---------------------------------------------------------------------------
// Dialogs (GTK4 GtkAlertDialog + modal GtkWindow for prompt/login)
// ---------------------------------------------------------------------------

struct Gtk4AlertOptions {
  std::string title;
  std::string message;
  std::string okButtonText;
};

struct Gtk4ConfirmOptions {
  std::string title;
  std::string message;
  std::string okButtonText;
  std::string cancelButtonText;
};

struct Gtk4PromptOptions {
  std::string title;
  std::string message;
  std::string defaultText;
  std::string okButtonText;
  std::string cancelButtonText;
  std::string inputType;
};

struct Gtk4LoginOptions {
  std::string title;
  std::string message;
  std::string userNameHint;
  std::string passwordHint;
  std::string userName;
  std::string password;
  std::string okButtonText;
  std::string cancelButtonText;
};

struct Gtk4ActionOptions {
  std::string title;
  std::string message;
  std::string cancelButtonText;
  std::vector<std::string> actions;
};

struct Gtk4ConfirmResult {
  bool confirmed = false;
  bool nativeShown = false;
};

struct Gtk4PromptResult {
  bool result = false;
  std::string text;
  bool nativeShown = false;
};

struct Gtk4LoginResult {
  bool result = false;
  std::string userName;
  std::string password;
  bool nativeShown = false;
};

struct Gtk4ActionResult {
  std::string selected;
  bool nativeShown = false;
};

NS_LINUX_CORE_API void setGtk4DialogParentWindow(void* gtkWindowPtr);
NS_LINUX_CORE_API bool isGtk4DialogAvailable();
NS_LINUX_CORE_API bool showGtk4AlertDialog(const Gtk4AlertOptions& opts);
NS_LINUX_CORE_API Gtk4ConfirmResult showGtk4ConfirmDialog(const Gtk4ConfirmOptions& opts);
NS_LINUX_CORE_API Gtk4PromptResult showGtk4PromptDialog(const Gtk4PromptOptions& opts);
NS_LINUX_CORE_API Gtk4LoginResult showGtk4LoginDialog(const Gtk4LoginOptions& opts);
NS_LINUX_CORE_API Gtk4ActionResult showGtk4ActionDialog(const Gtk4ActionOptions& opts);

#if NS_LINUX_CORE_HAS_NAPI
namespace detail {
bool registerLinuxFileSystemNapi(napi_env env, napi_value global);
bool registerLinuxConnectivityNapi(napi_env env, napi_value global);
bool registerLinuxSettingsNapi(napi_env env, napi_value global);
bool registerGtk4DialogsNapi(napi_env env, napi_value global);
} // namespace detail
#endif

} // namespace ns::linux_core

#if NS_LINUX_CORE_HAS_NAPI
extern "C" {

/**
 * Registers all Linux native core services onto the supplied JS global object:
 *  - globalThis.__nsPosixFs
 *  - globalThis.__nsConnectivity
 *  - globalThis.__nsAppSettings
 *  - globalThis.__nsDialogs
 */
NS_LINUX_CORE_API bool nsRegisterLinuxCoreServices(napi_env env, napi_value global);

} // extern "C"
#endif

#endif // NS_LINUX_CORE_SERVICES_H

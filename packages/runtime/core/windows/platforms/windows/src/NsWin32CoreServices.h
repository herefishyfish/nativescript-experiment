#pragma once

#include <cstdint>
#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <vector>

#if defined(__has_include)
#if __has_include(<node_api.h>)
#define NS_WIN32_CORE_HAS_NAPI 1
#include <node_api.h>
#endif
#endif

namespace ns::core::win32 {

// -----------------------------------------------------------------------------
// UTF-8 / UTF-16 & Path Normalization Helpers (implemented in NsWin32FileSystem.cpp)
// -----------------------------------------------------------------------------

std::wstring utf8ToWide(const std::string& utf8);
std::string wideToUtf8(const wchar_t* data, size_t len);
std::string wideToUtf8(const std::wstring& wide);
std::string normalizeForwardPath(const std::string& rawPath);
std::wstring toWin32Path(const std::string& rawPath);

// -----------------------------------------------------------------------------
// FileSystem (Direct Synchronous Win32 File APIs — Zero WinRT Spin Deadlocks)
// -----------------------------------------------------------------------------

struct KnownDirs {
  std::string documentsPath;
  std::string externalDocumentsPath;
  std::string tempPath;
  std::string currentAppPath;
};

struct FileEntry {
  std::string name;
  std::string path;
  bool isFolder = false;
};

KnownDirs getKnownDirs();
bool fsExists(const std::string& targetPath);
bool fsIsFolder(const std::string& targetPath);
bool fsIsFile(const std::string& targetPath);
bool fsEnsureFolder(const std::string& folderPath, std::string& errOut);
bool fsEnsureFile(const std::string& filePath, std::string& errOut);
bool fsReadBytes(const std::string& filePath, std::vector<uint8_t>& outBytes, std::string& errOut);
bool fsWriteBytes(const std::string& filePath, const uint8_t* data, size_t len, std::string& errOut);
bool fsAppendBytes(const std::string& filePath, const uint8_t* data, size_t len, std::string& errOut);
bool fsReadText(const std::string& filePath, std::string& outText, std::string& errOut);
bool fsWriteText(const std::string& filePath, const std::string& content, std::string& errOut);
bool fsAppendText(const std::string& filePath, const std::string& content, std::string& errOut);
bool fsCopyFile(const std::string& srcPath, const std::string& destPath, std::string& errOut);
bool fsRename(const std::string& oldPath, const std::string& newPath, std::string& errOut);
bool fsRemove(const std::string& targetPath, std::string& errOut);
bool fsClearFolder(const std::string& folderPath, std::string& errOut);
std::vector<FileEntry> fsListEntries(const std::string& folderPath);
uint64_t fsGetSize(const std::string& filePath);
double fsGetLastModifiedMs(const std::string& targetPath);

// -----------------------------------------------------------------------------
// Connectivity (Direct Win32 IP Helper API: GetBestInterfaceEx / GetIfEntry2 / NotifyIpInterfaceChange)
// -----------------------------------------------------------------------------

enum class ConnectionType : int32_t {
  None = 0,
  Wifi = 1,
  Mobile = 2,
  Ethernet = 3,
  Bluetooth = 4,
  Vpn = 5,
};

ConnectionType classifyInterfaceType(uint32_t ifType);
ConnectionType getConnectionType();

class ConnectivityMonitor {
 public:
  using Callback = std::function<void(ConnectionType)>;

  ConnectivityMonitor();
  ~ConnectivityMonitor();

  ConnectivityMonitor(const ConnectivityMonitor&) = delete;
  ConnectivityMonitor& operator=(const ConnectivityMonitor&) = delete;

  bool start(Callback callback);
  void stop();
  bool isMonitoring() const;

 private:
  struct Impl;
  std::unique_ptr<Impl> impl_;
};

// -----------------------------------------------------------------------------
// ApplicationSettings (Direct Win32 Registry API under HKCU)
// -----------------------------------------------------------------------------

inline constexpr const wchar_t* kDefaultSettingsSubKey = L"Software\\NativeScript\\AppSettings";

class Win32RegistrySettings {
 public:
  explicit Win32RegistrySettings(std::wstring subKey = kDefaultSettingsSubKey);

  const std::wstring& subKey() const { return subKey_; }
  void setSubKey(std::wstring subKey);

  bool hasKey(const std::string& key) const;
  std::optional<bool> getBoolean(const std::string& key) const;
  bool setBoolean(const std::string& key, bool value) const;
  std::optional<std::string> getString(const std::string& key) const;
  bool setString(const std::string& key, const std::string& value) const;
  std::optional<double> getNumber(const std::string& key) const;
  bool setNumber(const std::string& key, double value) const;
  bool remove(const std::string& key) const;
  bool clear() const;
  bool flush() const;
  std::vector<std::string> getAllKeys() const;

  // Deletes the entire registry subkey tree under HKCU (used for unit test cleanup).
  bool deleteSubKeyTree() const;

 private:
  std::wstring subKey_;
};

Win32RegistrySettings& defaultRegistrySettings();

// -----------------------------------------------------------------------------
// Dialogs (WinUI 3 ContentDialog with Strict Headless / Zero-Focus-Steal Guard)
// -----------------------------------------------------------------------------

struct AlertRequest {
  std::string title;
  std::string message;
  std::string okButtonText = "OK";
  bool cancelable = true;
};

struct ConfirmRequest {
  std::string title;
  std::string message;
  std::string okButtonText = "OK";
  std::string cancelButtonText = "Cancel";
  std::string neutralButtonText;
  bool cancelable = true;
};

struct PromptRequest {
  std::string title;
  std::string message;
  std::string defaultText;
  std::string okButtonText = "OK";
  std::string cancelButtonText = "Cancel";
  std::string inputType = "text";
  bool cancelable = true;
};

struct PromptResponse {
  bool result = false;
  std::string text;
};

struct LoginRequest {
  std::string title = "Login";
  std::string message;
  std::string userNameHint = "Username";
  std::string passwordHint = "Password";
  std::string userName;
  std::string password;
  std::string okButtonText = "OK";
  std::string cancelButtonText = "Cancel";
  bool cancelable = true;
};

struct LoginResponse {
  bool result = false;
  std::string userName;
  std::string password;
};

struct ActionRequest {
  std::string title;
  std::string message;
  std::string cancelButtonText = "Cancel";
  std::vector<std::string> actions;
  bool cancelable = true;
};

// Returns true when NS_NO_ACTIVATE=1, DYAD_SELFTEST_OUT is set, NS_HEADLESS_DIALOGS=1,
// or no live WinUI 3 XamlRoot is attached. When true, dialogs NEVER show or steal OS focus.
bool isDialogsHeadlessOrNoActivate();
void setActiveXamlRootAbi(void* xamlRootAbi);
void* getActiveXamlRootAbi();

void showAlertDialog(const AlertRequest& req);
bool showConfirmDialog(const ConfirmRequest& req);
PromptResponse showPromptDialog(const PromptRequest& req);
LoginResponse showLoginDialog(const LoginRequest& req);
std::string showActionDialog(const ActionRequest& req);

#if defined(NS_WIN32_CORE_HAS_NAPI)
napi_status nsRegisterWin32FileSystem(napi_env env, napi_value global);
napi_status nsRegisterWin32Connectivity(napi_env env, napi_value global);
napi_status nsRegisterWin32Settings(napi_env env, napi_value global);
napi_status nsRegisterWinUIDialogs(napi_env env, napi_value global);
napi_status nsRegisterWindowsCoreServices(napi_env env, napi_value global);
#endif

} // namespace ns::core::win32

#if defined(NS_WIN32_CORE_HAS_NAPI)
extern "C" napi_status nsRegisterWindowsCoreServices(napi_env env, napi_value global);
#endif

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <winsock2.h>
#include <windows.h>
#include <ipifcons.h>

#include "NsWin32CoreServices.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>

namespace {

int gFailures = 0;

void check(bool cond, const char* expr, int line) {
  if (!cond) {
    std::cerr << "[FAIL] line " << line << ": " << expr << "\n";
    ++gFailures;
  }
}

#define NS_CHECK(expr) check(static_cast<bool>(expr), #expr, __LINE__)

void testFileSystem() {
  using namespace ns::core::win32;

  const KnownDirs dirs = getKnownDirs();
  NS_CHECK(!dirs.documentsPath.empty());
  NS_CHECK(!dirs.tempPath.empty());
  NS_CHECK(!dirs.currentAppPath.empty());
  NS_CHECK(dirs.documentsPath.find('\\') == std::string::npos);
  NS_CHECK(dirs.tempPath.find('\\') == std::string::npos);
  NS_CHECK(dirs.currentAppPath.find('\\') == std::string::npos);

  const DWORD pid = GetCurrentProcessId();
  const std::string root = dirs.tempPath + "/ns_win32_core_test_" + std::to_string(pid);
  std::string err;

  // Ensure clean start
  (void)fsRemove(root, err);
  NS_CHECK(!fsExists(root));

  // Nested folder creation
  const std::string nested = root + "/alpha/beta";
  NS_CHECK(fsEnsureFolder(nested, err));
  NS_CHECK(fsExists(nested));
  NS_CHECK(fsIsFolder(nested));
  NS_CHECK(!fsIsFile(nested));

  // File ensure + UTF-8 write/append/read
  const std::string txtFile = nested + "/hello.txt";
  NS_CHECK(fsEnsureFile(txtFile, err));
  NS_CHECK(fsExists(txtFile));
  NS_CHECK(fsIsFile(txtFile));
  NS_CHECK(!fsIsFolder(txtFile));
  NS_CHECK(fsGetSize(txtFile) == 0);

  const std::string utf8Sample = "Hello Win32 FS! Caf\xC3\xA9 \xE2\x9C\x93";
  NS_CHECK(fsWriteText(txtFile, utf8Sample, err));
  NS_CHECK(fsAppendText(txtFile, "\nline2", err));

  std::string readBack;
  NS_CHECK(fsReadText(txtFile, readBack, err));
  NS_CHECK(readBack == utf8Sample + "\nline2");
  NS_CHECK(fsGetSize(txtFile) == readBack.size());
  NS_CHECK(fsGetLastModifiedMs(txtFile) > 1577836800000.0); // > 2020-01-01

  // Binary bytes including embedded null bytes
  const std::string binFile = root + "/payload.bin";
  const std::vector<uint8_t> payload = {0x00, 0x01, 0x7F, 0x80, 0xFE, 0xFF, 0x00, 0x42};
  NS_CHECK(fsWriteBytes(binFile, payload.data(), payload.size(), err));
  const std::vector<uint8_t> tail = {0xDE, 0xAD, 0xBE, 0xEF};
  NS_CHECK(fsAppendBytes(binFile, tail.data(), tail.size(), err));

  std::vector<uint8_t> binRead;
  NS_CHECK(fsReadBytes(binFile, binRead, err));
  NS_CHECK(binRead.size() == payload.size() + tail.size());
  NS_CHECK(binRead[0] == 0x00 && binRead[5] == 0xFF && binRead[8] == 0xDE && binRead[11] == 0xEF);

  // Folder/missing invariants
  std::vector<uint8_t> dummy;
  NS_CHECK(!fsReadBytes(nested, dummy, err));
  NS_CHECK(!fsReadBytes(root + "/does_not_exist.txt", dummy, err));
  NS_CHECK(!fsWriteBytes(nested, payload.data(), payload.size(), err));
  NS_CHECK(!fsEnsureFile(nested, err));

  // Copy & rename
  const std::string copied = root + "/subcopy/copied.bin";
  NS_CHECK(fsCopyFile(binFile, copied, err));
  NS_CHECK(fsIsFile(copied));
  NS_CHECK(fsGetSize(copied) == binRead.size());

  const std::string renamed = root + "/subcopy/renamed.bin";
  NS_CHECK(fsRename(copied, renamed, err));
  NS_CHECK(!fsExists(copied));
  NS_CHECK(fsIsFile(renamed));

  // List entries
  const std::vector<FileEntry> entries = fsListEntries(root);
  NS_CHECK(entries.size() == 3); // alpha, payload.bin, subcopy
  bool sawAlpha = false;
  bool sawBin = false;
  for (const auto& e : entries) {
    if (e.name == "alpha") {
      sawAlpha = e.isFolder;
    }
    if (e.name == "payload.bin") {
      sawBin = !e.isFolder;
    }
  }
  NS_CHECK(sawAlpha);
  NS_CHECK(sawBin);

  // Clear folder keeps folder, deletes contents
  NS_CHECK(fsClearFolder(nested, err));
  NS_CHECK(fsIsFolder(nested));
  NS_CHECK(fsListEntries(nested).empty());

  // Recursive cleanup in %TEMP%
  NS_CHECK(fsRemove(root, err));
  NS_CHECK(!fsExists(root));
}

void testRegistrySettings() {
  using namespace ns::core::win32;

  const DWORD pid = GetCurrentProcessId();
  const std::wstring testSubKey =
      L"Software\\NativeScript\\UnitTest_" + std::to_wstring(pid);

  Win32RegistrySettings settings(testSubKey);
  // Ensure clean start
  (void)settings.deleteSubKeyTree();
  NS_CHECK(!settings.hasKey("flag"));
  NS_CHECK(settings.getAllKeys().empty());

  // Boolean round-trip (REG_DWORD)
  NS_CHECK(settings.setBoolean("flagTrue", true));
  NS_CHECK(settings.setBoolean("flagFalse", false));
  NS_CHECK(settings.hasKey("flagTrue"));
  NS_CHECK(settings.getBoolean("flagTrue") == std::optional<bool>(true));
  NS_CHECK(settings.getBoolean("flagFalse") == std::optional<bool>(false));
  NS_CHECK(!settings.getBoolean("missingBool").has_value());

  // String round-trip (REG_SZ, including Unicode and empty string)
  const std::string utf8Val = "NativeScript Win32 \xE2\x9C\x93 \xF0\x9F\x9A\x80";
  NS_CHECK(settings.setString("greeting", utf8Val));
  NS_CHECK(settings.setString("emptyStr", ""));
  NS_CHECK(settings.getString("greeting") == std::optional<std::string>(utf8Val));
  NS_CHECK(settings.getString("emptyStr") == std::optional<std::string>(""));
  NS_CHECK(!settings.getString("missingStr").has_value());

  // Double precision round-trip (REG_QWORD bit-cast)
  const double pi = 3.141592653589793;
  const double neg = -42.5;
  const double maxSafe = 9007199254740991.0;
  NS_CHECK(settings.setNumber("pi", pi));
  NS_CHECK(settings.setNumber("neg", neg));
  NS_CHECK(settings.setNumber("maxSafe", maxSafe));
  NS_CHECK(settings.getNumber("pi").has_value() && *settings.getNumber("pi") == pi);
  NS_CHECK(settings.getNumber("neg").has_value() && *settings.getNumber("neg") == neg);
  NS_CHECK(settings.getNumber("maxSafe").has_value() && *settings.getNumber("maxSafe") == maxSafe);
  NS_CHECK(!settings.getNumber("missingNum").has_value());

  // Enumeration, flush, remove, clear
  const std::vector<std::string> keys = settings.getAllKeys();
  NS_CHECK(keys.size() == 7);
  NS_CHECK(settings.flush());

  NS_CHECK(settings.remove("neg"));
  NS_CHECK(!settings.hasKey("neg"));
  NS_CHECK(settings.getAllKeys().size() == 6);

  NS_CHECK(settings.clear());
  NS_CHECK(settings.getAllKeys().empty());

  // Delete isolated test subkey tree from HKCU
  NS_CHECK(settings.deleteSubKeyTree());
  HKEY checkKey = nullptr;
  const LONG openRc =
      RegOpenKeyExW(HKEY_CURRENT_USER, testSubKey.c_str(), 0, KEY_READ, &checkKey);
  if (checkKey != nullptr) {
    RegCloseKey(checkKey);
  }
  NS_CHECK(openRc != ERROR_SUCCESS);
}

void testConnectivity() {
  using namespace ns::core::win32;

  // Classification mapping checks
  NS_CHECK(classifyInterfaceType(IF_TYPE_IEEE80211) == ConnectionType::Wifi);
  NS_CHECK(classifyInterfaceType(IF_TYPE_ETHERNET_CSMACD) == ConnectionType::Ethernet);
  NS_CHECK(classifyInterfaceType(IF_TYPE_WWANPP) == ConnectionType::Mobile);
  NS_CHECK(classifyInterfaceType(IF_TYPE_WWANPP2) == ConnectionType::Mobile);
  NS_CHECK(classifyInterfaceType(IF_TYPE_TUNNEL) == ConnectionType::Vpn);
  NS_CHECK(classifyInterfaceType(IF_TYPE_PPP) == ConnectionType::Vpn);
  NS_CHECK(classifyInterfaceType(IF_TYPE_SOFTWARE_LOOPBACK) == ConnectionType::None);

  // Real iphlpapi query
  const ConnectionType current = getConnectionType();
  const int32_t code = static_cast<int32_t>(current);
  NS_CHECK(code >= 0 && code <= 5);
  std::cout << "[INFO] Win32 iphlpapi getConnectionType() = " << code << "\n";

  // Real NotifyIpInterfaceChange start/stop lifecycle
  ConnectivityMonitor monitor;
  const bool started = monitor.start([](ConnectionType /*next*/) {});
  NS_CHECK(started);
  NS_CHECK(monitor.isMonitoring());
  monitor.stop();
  NS_CHECK(!monitor.isMonitoring());
}

void testDialogsHeadlessGuard() {
  using namespace ns::core::win32;

  // Force NS_NO_ACTIVATE=1 and ensure zero focus steal / instant deterministic return
  SetEnvironmentVariableW(L"NS_NO_ACTIVATE", L"1");
  setActiveXamlRootAbi(nullptr);
  NS_CHECK(isDialogsHeadlessOrNoActivate());

  AlertRequest alertReq;
  alertReq.title = "Smoke";
  alertReq.message = "Headless alert";
  showAlertDialog(alertReq);

  ConfirmRequest confirmReq;
  confirmReq.title = "Smoke";
  confirmReq.message = "Headless confirm";
  NS_CHECK(showConfirmDialog(confirmReq) == false);

  PromptRequest promptReq;
  promptReq.defaultText = "seed";
  const PromptResponse pRes = showPromptDialog(promptReq);
  NS_CHECK(pRes.result == false);
  NS_CHECK(pRes.text == "seed");

  LoginRequest loginReq;
  loginReq.userName = "alice";
  loginReq.password = "secret";
  const LoginResponse lRes = showLoginDialog(loginReq);
  NS_CHECK(lRes.result == false);
  NS_CHECK(lRes.userName == "alice");
  NS_CHECK(lRes.password == "secret");

  ActionRequest actionReq;
  actionReq.cancelButtonText = "Dismiss";
  actionReq.actions = {"One", "Two"};
  NS_CHECK(showActionDialog(actionReq) == "Dismiss");
}

} // namespace

int main() {
  testFileSystem();
  testRegistrySettings();
  testConnectivity();
  testDialogsHeadlessGuard();

  if (gFailures > 0) {
    std::cerr << "[FAIL] ns_win32_core_test failed with " << gFailures << " error(s)\n";
    return 1;
  }
  std::cout << "[PASS] ns_win32_core_test: Win32 FileSystem, Registry Settings, IP Helper "
               "Connectivity, and Headless Dialog guard all passed.\n";
  return 0;
}

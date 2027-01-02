#include "NsLinuxCoreServices.h"

#include <sys/stat.h>
#include <unistd.h>

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <limits>
#include <string>
#include <vector>

using namespace ns::linux_core;

namespace {

int gFailures = 0;

void check(bool cond, const char* expr, int line) {
  if (!cond) {
    std::cerr << "[FAIL] line " << line << ": " << expr << "\n";
    ++gFailures;
  }
}

#define CHECK(expr) check((expr), #expr, __LINE__)

std::string makeTempRoot() {
  char tmpl[] = "/tmp/ns_linux_core_test_XXXXXX";
  char* dir = ::mkdtemp(tmpl);
  if (!dir) {
    std::cerr << "[FATAL] mkdtemp failed\n";
    std::exit(1);
  }
  return std::string(dir);
}

void testPosixFileSystem(const std::string& root) {
  FsKnownPaths kp{
    root + "/docs",
    root + "/docs",
    root + "/tmp",
    root + "/app",
  };
  LinuxFileSystem fs(kp);
  std::string err;

  CHECK(fs.ensureFolder(root + "/docs/nested/deep", &err));
  CHECK(fs.exists(root + "/docs/nested/deep"));
  CHECK(fs.isFolder(root + "/docs/nested/deep"));
  CHECK(!fs.isFile(root + "/docs/nested/deep"));

  const std::string fileA = root + "/docs/nested/deep/hello.txt";
  const std::string msg1 = "Hello Linux POSIX ";
  const std::string msg2 = "World!\n";

  CHECK(fs.writeBytes(fileA, reinterpret_cast<const uint8_t*>(msg1.data()), msg1.size(), &err));
  CHECK(fs.exists(fileA));
  CHECK(fs.isFile(fileA));
  CHECK(!fs.isFolder(fileA));
  CHECK(fs.getSize(fileA) == static_cast<int64_t>(msg1.size()));
  CHECK(fs.getLastModifiedMs(fileA) > 0);

  CHECK(fs.appendBytes(fileA, reinterpret_cast<const uint8_t*>(msg2.data()), msg2.size(), &err));
  std::vector<uint8_t> readBack;
  CHECK(fs.readBytes(fileA, readBack, &err));
  std::string combined(reinterpret_cast<const char*>(readBack.data()), readBack.size());
  CHECK(combined == msg1 + msg2);

  // Reject reading folder or writing to folder
  CHECK(!fs.readBytes(root + "/docs/nested/deep", readBack, &err));
  CHECK(!fs.writeBytes(root + "/docs/nested/deep", readBack.data(), readBack.size(), &err));

  // Copy & rename
  const std::string fileB = root + "/docs/copied.bin";
  const std::string fileC = root + "/docs/moved/renamed.bin";
  CHECK(fs.copyFile(fileA, fileB, &err));
  CHECK(fs.getSize(fileB) == static_cast<int64_t>((msg1 + msg2).size()));

  CHECK(fs.renamePath(fileB, fileC, &err));
  CHECK(!fs.exists(fileB));
  CHECK(fs.isFile(fileC));

  // Empty file creation & 0-byte read
  const std::string emptyFile = root + "/docs/empty.dat";
  CHECK(fs.ensureFile(emptyFile, &err));
  CHECK(fs.isFile(emptyFile));
  CHECK(fs.getSize(emptyFile) == 0);
  CHECK(fs.readBytes(emptyFile, readBack, &err));
  CHECK(readBack.empty());

  // List entries
  std::vector<FsEntry> entries;
  CHECK(fs.listEntries(root + "/docs", entries, &err));
  CHECK(entries.size() == 3); // empty.dat, moved, nested
  CHECK(entries[0].name == "empty.dat" && !entries[0].isFolder);
  CHECK(entries[1].name == "moved" && entries[1].isFolder);
  CHECK(entries[2].name == "nested" && entries[2].isFolder);

  // Clear folder keeps folder itself but removes children
  CHECK(fs.clearFolder(root + "/docs/moved", &err));
  CHECK(fs.isFolder(root + "/docs/moved"));
  CHECK(!fs.exists(fileC));

  // Recursive remove
  CHECK(fs.removePath(root + "/docs", &err));
  CHECK(!fs.exists(root + "/docs"));

  // XDG known paths resolution produces non-empty paths
  FsKnownPaths xdg = resolveXdgKnownPaths();
  CHECK(!xdg.documentsPath.empty());
  CHECK(!xdg.tempPath.empty());
  CHECK(!xdg.currentAppPath.empty());
}

void testAtomicSettings(const std::string& root) {
  const std::string settingsFile = root + "/xdg-config/nativescript/settings.dat";
  {
    LinuxAppSettings settings(settingsFile);
    CHECK(settings.filePath() == settingsFile);
    CHECK(!settings.hasKey("missing"));
    CHECK(!settings.getBoolean("missing").has_value());
    CHECK(!settings.getString("missing").has_value());
    CHECK(!settings.getNumber("missing").has_value());

    settings.setBoolean("darkMode", true);
    settings.setBoolean("beta", false);
    settings.setNumber("pi", 3.141592653589793);
    settings.setNumber("negativeZero", -42.5);
    settings.setNumber("infVal", std::numeric_limits<double>::infinity());
    settings.setNumber("nanVal", std::numeric_limits<double>::quiet_NaN());
    settings.setString("greeting", "Hello\tWorld\nLine2\\slash\r\n");
    settings.setString("key\twith\nmeta", "value");
    settings.setString("emptyStr", "");
    CHECK(settings.flush());

    CHECK(settings.hasKey("darkMode"));
    CHECK(settings.getBoolean("darkMode").value_or(false) == true);
    CHECK(settings.getBoolean("beta").value_or(true) == false);
    CHECK(std::abs(settings.getNumber("pi").value_or(0.0) - 3.141592653589793) < 1e-15);
    CHECK(std::isinf(settings.getNumber("infVal").value_or(0.0)));
    CHECK(std::isnan(settings.getNumber("nanVal").value_or(0.0)));
    CHECK(settings.getString("greeting").value_or("") == "Hello\tWorld\nLine2\\slash\r\n");
    CHECK(settings.getString("key\twith\nmeta").value_or("") == "value");
    CHECK(settings.getString("emptyStr").value_or("x").empty());
  }

  // Reload from disk in a brand-new instance to verify atomic persistence
  {
    LinuxAppSettings reloaded(settingsFile);
    CHECK(reloaded.hasKey("darkMode"));
    CHECK(reloaded.getBoolean("darkMode").value_or(false) == true);
    CHECK(reloaded.getBoolean("beta").value_or(true) == false);
    CHECK(std::abs(reloaded.getNumber("pi").value_or(0.0) - 3.141592653589793) < 1e-15);
    CHECK(std::abs(reloaded.getNumber("negativeZero").value_or(0.0) - (-42.5)) < 1e-12);
    CHECK(std::isinf(reloaded.getNumber("infVal").value_or(0.0)));
    CHECK(std::isnan(reloaded.getNumber("nanVal").value_or(0.0)));
    CHECK(reloaded.getString("greeting").value_or("") == "Hello\tWorld\nLine2\\slash\r\n");
    CHECK(reloaded.getString("key\twith\nmeta").value_or("") == "value");
    CHECK(reloaded.getString("emptyStr").value_or("x").empty());

    auto keys = reloaded.getAllKeys();
    CHECK(keys.size() == 9);

    reloaded.remove("beta");
    CHECK(!reloaded.hasKey("beta"));
    CHECK(reloaded.reload());
    CHECK(!reloaded.hasKey("beta"));
    CHECK(reloaded.getAllKeys().size() == 8);

    reloaded.clear();
    CHECK(reloaded.getAllKeys().empty());
    CHECK(reloaded.reload());
    CHECK(reloaded.getAllKeys().empty());
  }
}

void writeFileSimple(const LinuxFileSystem& fs, const std::string& p, const std::string& s) {
  std::string err;
  CHECK(fs.writeBytes(p, reinterpret_cast<const uint8_t*>(s.data()), s.size(), &err));
}

void testConnectivity(const std::string& root) {
  // 1. Probe real Linux /proc/net/route + /sys/class/net on this WSL2/Linux host
  ConnectionType liveType = detectDefaultConnectionType();
  int32_t liveInt = static_cast<int32_t>(liveType);
  CHECK(liveInt >= 0 && liveInt <= 5);
  std::cout << "[INFO] Live Linux kernel connectivity type = " << liveInt << "\n";

  // 2. Verify AF_NETLINK monitor start/stop lifecycle cleanly without leaks or hangs
  {
    LinuxConnectivityMonitor mon;
    CHECK(!mon.isMonitoring());
    CHECK(mon.startMonitoring([](ConnectionType) {}));
    CHECK(mon.isMonitoring());
    mon.stopMonitoring();
    CHECK(!mon.isMonitoring());
  }

  // 3. Synthetic /proc/net/route + /sys/class/net classification checks
  LinuxFileSystem fs;
  const std::string fakeSys = root + "/fake_sys_net";
  const std::string fakeRoute = root + "/fake_route";

  // Ethernet default route
  writeFileSimple(fs, fakeSys + "/eth0/operstate", "up\n");
  writeFileSimple(fs, fakeSys + "/eth0/type", "1\n");
  writeFileSimple(
    fs,
    fakeRoute,
    "Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\tMTU\tWindow\tIRTT\n"
    "eth0\t00000000\t010011AC\t0003\t0\t0\t100\t00000000\t0\t0\t0\n"
  );
  CHECK(detectDefaultConnectionType({fakeRoute, fakeSys}) == ConnectionType::Ethernet);

  // Wi-Fi interface with /wireless subdir & lower metric wins
  writeFileSimple(fs, fakeSys + "/wlan0/operstate", "up\n");
  writeFileSimple(fs, fakeSys + "/wlan0/type", "1\n");
  CHECK(fs.ensureFolder(fakeSys + "/wlan0/wireless"));
  writeFileSimple(
    fs,
    fakeRoute,
    "Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\tMTU\tWindow\tIRTT\n"
    "eth0\t00000000\t010011AC\t0003\t0\t0\t200\t00000000\t0\t0\t0\n"
    "wlan0\t00000000\t0101A8C0\t0003\t0\t0\t50\t00000000\t0\t0\t0\n"
  );
  CHECK(detectDefaultConnectionType({fakeRoute, fakeSys}) == ConnectionType::Wifi);

  // VPN tun0 interface (operstate=unknown + IFF_UP flags=0x10d1)
  writeFileSimple(fs, fakeSys + "/tun0/operstate", "unknown\n");
  writeFileSimple(fs, fakeSys + "/tun0/flags", "0x10d1\n");
  writeFileSimple(fs, fakeSys + "/tun0/type", "65534\n");
  CHECK(classifyNetworkInterface("tun0", fakeSys) == ConnectionType::Vpn);

  // Mobile wwan0 interface
  writeFileSimple(fs, fakeSys + "/wwan0/operstate", "up\n");
  writeFileSimple(fs, fakeSys + "/wwan0/type", "1\n");
  writeFileSimple(fs, fakeSys + "/wwan0/uevent", "DEVTYPE=wwan\nINTERFACE=wwan0\n");
  CHECK(classifyNetworkInterface("wwan0", fakeSys) == ConnectionType::Mobile);

  // Bluetooth bnep0 interface
  writeFileSimple(fs, fakeSys + "/bnep0/operstate", "up\n");
  writeFileSimple(fs, fakeSys + "/bnep0/type", "1\n");
  CHECK(classifyNetworkInterface("bnep0", fakeSys) == ConnectionType::Bluetooth);

  // Down interface -> None
  writeFileSimple(fs, fakeSys + "/eth1/operstate", "down\n");
  writeFileSimple(fs, fakeSys + "/eth1/type", "1\n");
  CHECK(classifyNetworkInterface("eth1", fakeSys) == ConnectionType::None);
}

} // namespace

int main() {
  const std::string root = makeTempRoot();
  testPosixFileSystem(root);
  testAtomicSettings(root);
  testConnectivity(root);

  LinuxFileSystem cleanupFs;
  std::string err;
  cleanupFs.removePath(root, &err);

  if (gFailures > 0) {
    std::cerr << "ns_linux_core_test FAILED (" << gFailures << " failure(s))\n";
    return 1;
  }
  std::cout << "ns_linux_core_test PASSED\n";
  return 0;
}

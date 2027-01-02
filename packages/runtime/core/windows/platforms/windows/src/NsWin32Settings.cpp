#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>

#include "NsWin32CoreServices.h"

#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

namespace ns::core::win32 {

namespace {

struct ScopedRegKey {
  HKEY handle = nullptr;
  ~ScopedRegKey() {
    if (handle != nullptr) {
      RegCloseKey(handle);
    }
  }
  ScopedRegKey() = default;
  ScopedRegKey(const ScopedRegKey&) = delete;
  ScopedRegKey& operator=(const ScopedRegKey&) = delete;
};

bool openSubKeyRead(const std::wstring& subKey, ScopedRegKey& outKey) {
  return RegOpenKeyExW(HKEY_CURRENT_USER, subKey.c_str(), 0, KEY_READ, &outKey.handle) ==
         ERROR_SUCCESS;
}

bool createOrOpenSubKeyWrite(const std::wstring& subKey, ScopedRegKey& outKey) {
  return RegCreateKeyExW(
             HKEY_CURRENT_USER,
             subKey.c_str(),
             0,
             nullptr,
             REG_OPTION_NON_VOLATILE,
             KEY_READ | KEY_WRITE,
             nullptr,
             &outKey.handle,
             nullptr) == ERROR_SUCCESS;
}

bool queryRawValue(HKEY hKey, const std::wstring& valueName, DWORD& outType,
                   std::vector<uint8_t>& outBytes) {
  DWORD type = 0;
  DWORD byteSize = 0;
  LONG rc = RegQueryValueExW(hKey, valueName.c_str(), nullptr, &type, nullptr, &byteSize);
  if (rc != ERROR_SUCCESS) {
    return false;
  }
  outBytes.resize(byteSize);
  if (byteSize > 0) {
    rc = RegQueryValueExW(
        hKey, valueName.c_str(), nullptr, &type, outBytes.data(), &byteSize);
    if (rc != ERROR_SUCCESS) {
      outBytes.clear();
      return false;
    }
    outBytes.resize(byteSize);
  }
  outType = type;
  return true;
}

std::string decodeWideBytesToUtf8(const std::vector<uint8_t>& bytes) {
  if (bytes.size() < sizeof(wchar_t)) {
    return {};
  }
  size_t wcharCount = bytes.size() / sizeof(wchar_t);
  std::wstring wide(wcharCount, L'\0');
  std::memcpy(&wide[0], bytes.data(), wcharCount * sizeof(wchar_t));
  while (!wide.empty() && wide.back() == L'\0') {
    wide.pop_back();
  }
  return wideToUtf8(wide);
}

} // namespace

// -----------------------------------------------------------------------------
// Win32RegistrySettings Implementation
// -----------------------------------------------------------------------------

Win32RegistrySettings::Win32RegistrySettings(std::wstring subKey)
    : subKey_(subKey.empty() ? std::wstring(kDefaultSettingsSubKey) : std::move(subKey)) {}

void Win32RegistrySettings::setSubKey(std::wstring subKey) {
  subKey_ = subKey.empty() ? std::wstring(kDefaultSettingsSubKey) : std::move(subKey);
}

bool Win32RegistrySettings::hasKey(const std::string& key) const {
  ScopedRegKey reg;
  if (!openSubKeyRead(subKey_, reg)) {
    return false;
  }
  const std::wstring wKey = utf8ToWide(key);
  return RegQueryValueExW(reg.handle, wKey.c_str(), nullptr, nullptr, nullptr, nullptr) ==
         ERROR_SUCCESS;
}

std::optional<bool> Win32RegistrySettings::getBoolean(const std::string& key) const {
  ScopedRegKey reg;
  if (!openSubKeyRead(subKey_, reg)) {
    return std::nullopt;
  }
  DWORD type = 0;
  std::vector<uint8_t> bytes;
  if (!queryRawValue(reg.handle, utf8ToWide(key), type, bytes)) {
    return std::nullopt;
  }
  if (type == REG_DWORD && bytes.size() >= sizeof(DWORD)) {
    DWORD v = 0;
    std::memcpy(&v, bytes.data(), sizeof(v));
    return v != 0;
  }
  if (type == REG_QWORD && bytes.size() >= sizeof(uint64_t)) {
    uint64_t bits = 0;
    std::memcpy(&bits, bytes.data(), sizeof(bits));
    double num = 0.0;
    std::memcpy(&num, &bits, sizeof(num));
    return num != 0.0;
  }
  if (type == REG_SZ || type == REG_EXPAND_SZ) {
    const std::string s = decodeWideBytesToUtf8(bytes);
    return s == "true" || s == "1";
  }
  return std::nullopt;
}

bool Win32RegistrySettings::setBoolean(const std::string& key, bool value) const {
  ScopedRegKey reg;
  if (!createOrOpenSubKeyWrite(subKey_, reg)) {
    return false;
  }
  const std::wstring wKey = utf8ToWide(key);
  const DWORD dw = value ? 1u : 0u;
  return RegSetValueExW(
             reg.handle,
             wKey.c_str(),
             0,
             REG_DWORD,
             reinterpret_cast<const BYTE*>(&dw),
             static_cast<DWORD>(sizeof(dw))) == ERROR_SUCCESS;
}

std::optional<std::string> Win32RegistrySettings::getString(const std::string& key) const {
  ScopedRegKey reg;
  if (!openSubKeyRead(subKey_, reg)) {
    return std::nullopt;
  }
  DWORD type = 0;
  std::vector<uint8_t> bytes;
  if (!queryRawValue(reg.handle, utf8ToWide(key), type, bytes)) {
    return std::nullopt;
  }
  if (type == REG_SZ || type == REG_EXPAND_SZ) {
    return decodeWideBytesToUtf8(bytes);
  }
  if (type == REG_DWORD && bytes.size() >= sizeof(DWORD)) {
    DWORD v = 0;
    std::memcpy(&v, bytes.data(), sizeof(v));
    return v != 0 ? std::string("true") : std::string("false");
  }
  if (type == REG_QWORD && bytes.size() >= sizeof(uint64_t)) {
    uint64_t bits = 0;
    std::memcpy(&bits, bytes.data(), sizeof(bits));
    double num = 0.0;
    std::memcpy(&num, &bits, sizeof(num));
    return std::to_string(num);
  }
  return std::nullopt;
}

bool Win32RegistrySettings::setString(const std::string& key, const std::string& value) const {
  ScopedRegKey reg;
  if (!createOrOpenSubKeyWrite(subKey_, reg)) {
    return false;
  }
  const std::wstring wKey = utf8ToWide(key);
  const std::wstring wVal = utf8ToWide(value);
  const DWORD cbData = static_cast<DWORD>((wVal.size() + 1) * sizeof(wchar_t));
  return RegSetValueExW(
             reg.handle,
             wKey.c_str(),
             0,
             REG_SZ,
             reinterpret_cast<const BYTE*>(wVal.c_str()),
             cbData) == ERROR_SUCCESS;
}

std::optional<double> Win32RegistrySettings::getNumber(const std::string& key) const {
  ScopedRegKey reg;
  if (!openSubKeyRead(subKey_, reg)) {
    return std::nullopt;
  }
  DWORD type = 0;
  std::vector<uint8_t> bytes;
  if (!queryRawValue(reg.handle, utf8ToWide(key), type, bytes)) {
    return std::nullopt;
  }
  if (type == REG_QWORD && bytes.size() >= sizeof(uint64_t)) {
    uint64_t bits = 0;
    std::memcpy(&bits, bytes.data(), sizeof(bits));
    double out = 0.0;
    std::memcpy(&out, &bits, sizeof(out));
    return out;
  }
  if (type == REG_DWORD && bytes.size() >= sizeof(DWORD)) {
    DWORD v = 0;
    std::memcpy(&v, bytes.data(), sizeof(v));
    return static_cast<double>(v);
  }
  if (type == REG_SZ || type == REG_EXPAND_SZ) {
    const std::string s = decodeWideBytesToUtf8(bytes);
    if (s.empty()) {
      return std::nullopt;
    }
    char* endPtr = nullptr;
    const double parsed = std::strtod(s.c_str(), &endPtr);
    if (endPtr != s.c_str()) {
      return parsed;
    }
  }
  return std::nullopt;
}

bool Win32RegistrySettings::setNumber(const std::string& key, double value) const {
  ScopedRegKey reg;
  if (!createOrOpenSubKeyWrite(subKey_, reg)) {
    return false;
  }
  const std::wstring wKey = utf8ToWide(key);
  uint64_t bits = 0;
  std::memcpy(&bits, &value, sizeof(bits));
  return RegSetValueExW(
             reg.handle,
             wKey.c_str(),
             0,
             REG_QWORD,
             reinterpret_cast<const BYTE*>(&bits),
             static_cast<DWORD>(sizeof(bits))) == ERROR_SUCCESS;
}

bool Win32RegistrySettings::remove(const std::string& key) const {
  ScopedRegKey reg;
  if (RegOpenKeyExW(HKEY_CURRENT_USER, subKey_.c_str(), 0, KEY_SET_VALUE, &reg.handle) !=
      ERROR_SUCCESS) {
    return true;
  }
  const std::wstring wKey = utf8ToWide(key);
  const LONG rc = RegDeleteValueW(reg.handle, wKey.c_str());
  return rc == ERROR_SUCCESS || rc == ERROR_FILE_NOT_FOUND;
}

std::vector<std::string> Win32RegistrySettings::getAllKeys() const {
  std::vector<std::string> keys;
  ScopedRegKey reg;
  if (!openSubKeyRead(subKey_, reg)) {
    return keys;
  }

  DWORD valueCount = 0;
  DWORD maxNameLen = 0;
  if (RegQueryInfoKeyW(
          reg.handle,
          nullptr,
          nullptr,
          nullptr,
          nullptr,
          nullptr,
          nullptr,
          &valueCount,
          &maxNameLen,
          nullptr,
          nullptr,
          nullptr) != ERROR_SUCCESS) {
    return keys;
  }

  std::vector<wchar_t> nameBuf(static_cast<size_t>(maxNameLen) + 2, L'\0');
  keys.reserve(valueCount);
  for (DWORD idx = 0; idx < valueCount; ++idx) {
    DWORD nameLen = static_cast<DWORD>(nameBuf.size());
    const LONG rc = RegEnumValueW(
        reg.handle, idx, nameBuf.data(), &nameLen, nullptr, nullptr, nullptr, nullptr);
    if (rc == ERROR_SUCCESS) {
      keys.push_back(wideToUtf8(nameBuf.data(), nameLen));
    } else if (rc == ERROR_NO_MORE_ITEMS) {
      break;
    }
  }
  return keys;
}

bool Win32RegistrySettings::clear() const {
  ScopedRegKey reg;
  if (RegOpenKeyExW(
          HKEY_CURRENT_USER, subKey_.c_str(), 0, KEY_READ | KEY_SET_VALUE, &reg.handle) !=
      ERROR_SUCCESS) {
    return true;
  }

  // Snapshot all value names before deleting so enumeration indices remain valid.
  const std::vector<std::string> keys = getAllKeys();
  bool allOk = true;
  for (const auto& k : keys) {
    const std::wstring wKey = utf8ToWide(k);
    const LONG rc = RegDeleteValueW(reg.handle, wKey.c_str());
    if (rc != ERROR_SUCCESS && rc != ERROR_FILE_NOT_FOUND) {
      allOk = false;
    }
  }
  return allOk;
}

bool Win32RegistrySettings::flush() const {
  ScopedRegKey reg;
  if (!openSubKeyRead(subKey_, reg)) {
    return true;
  }
  return RegFlushKey(reg.handle) == ERROR_SUCCESS;
}

bool Win32RegistrySettings::deleteSubKeyTree() const {
  const LONG rc = RegDeleteTreeW(HKEY_CURRENT_USER, subKey_.c_str());
  return rc == ERROR_SUCCESS || rc == ERROR_FILE_NOT_FOUND;
}

Win32RegistrySettings& defaultRegistrySettings() {
  static Win32RegistrySettings instance(kDefaultSettingsSubKey);
  return instance;
}

// -----------------------------------------------------------------------------
// N-API Registration: globalThis.__nsAppSettings (ApplicationSettingsBackend)
// -----------------------------------------------------------------------------

#if defined(NS_WIN32_CORE_HAS_NAPI)
namespace {

bool napiReadString(napi_env env, napi_value val, std::string& out) {
  size_t len = 0;
  if (napi_get_value_string_utf8(env, val, nullptr, 0, &len) != napi_ok) {
    return false;
  }
  out.resize(len);
  if (len > 0) {
    size_t copied = 0;
    if (napi_get_value_string_utf8(env, val, &out[0], len + 1, &copied) != napi_ok) {
      return false;
    }
  }
  return true;
}

napi_value napiSettingsHasKey(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  bool found = false;
  if (argc >= 1 && napiReadString(env, argv[0], key)) {
    found = defaultRegistrySettings().hasKey(key);
  }
  napi_value out = nullptr;
  napi_get_boolean(env, found, &out);
  return out;
}

napi_value napiSettingsGetBoolean(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  if (argc >= 1 && napiReadString(env, argv[0], key)) {
    const auto val = defaultRegistrySettings().getBoolean(key);
    if (val.has_value()) {
      napi_value out = nullptr;
      napi_get_boolean(env, *val, &out);
      return out;
    }
  }
  if (argc >= 2) {
    return argv[1];
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSettingsSetBoolean(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  bool val = false;
  if (argc < 2 || !napiReadString(env, argv[0], key) ||
      napi_get_value_bool(env, argv[1], &val) != napi_ok) {
    napi_throw_type_error(env, nullptr, "setBoolean requires (key: string, value: boolean)");
    return nullptr;
  }
  defaultRegistrySettings().setBoolean(key, val);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSettingsGetString(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  if (argc >= 1 && napiReadString(env, argv[0], key)) {
    const auto val = defaultRegistrySettings().getString(key);
    if (val.has_value()) {
      napi_value out = nullptr;
      napi_create_string_utf8(env, val->data(), val->size(), &out);
      return out;
    }
  }
  if (argc >= 2) {
    return argv[1];
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSettingsSetString(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  std::string val;
  if (argc < 2 || !napiReadString(env, argv[0], key) || !napiReadString(env, argv[1], val)) {
    napi_throw_type_error(env, nullptr, "setString requires (key: string, value: string)");
    return nullptr;
  }
  defaultRegistrySettings().setString(key, val);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSettingsGetNumber(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  if (argc >= 1 && napiReadString(env, argv[0], key)) {
    const auto val = defaultRegistrySettings().getNumber(key);
    if (val.has_value()) {
      napi_value out = nullptr;
      napi_create_double(env, *val, &out);
      return out;
    }
  }
  if (argc >= 2) {
    return argv[1];
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSettingsSetNumber(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  double val = 0.0;
  if (argc < 2 || !napiReadString(env, argv[0], key) ||
      napi_get_value_double(env, argv[1], &val) != napi_ok) {
    napi_throw_type_error(env, nullptr, "setNumber requires (key: string, value: number)");
    return nullptr;
  }
  defaultRegistrySettings().setNumber(key, val);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSettingsRemove(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  if (argc >= 1 && napiReadString(env, argv[0], key)) {
    defaultRegistrySettings().remove(key);
  }
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSettingsClear(napi_env env, napi_callback_info /*info*/) {
  defaultRegistrySettings().clear();
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiSettingsFlush(napi_env env, napi_callback_info /*info*/) {
  napi_value out = nullptr;
  napi_get_boolean(env, defaultRegistrySettings().flush(), &out);
  return out;
}

napi_value napiSettingsGetAllKeys(napi_env env, napi_callback_info /*info*/) {
  const std::vector<std::string> keys = defaultRegistrySettings().getAllKeys();
  napi_value arr = nullptr;
  napi_create_array_with_length(env, keys.size(), &arr);
  for (size_t i = 0; i < keys.size(); ++i) {
    napi_value s = nullptr;
    napi_create_string_utf8(env, keys[i].data(), keys[i].size(), &s);
    napi_set_element(env, arr, static_cast<uint32_t>(i), s);
  }
  return arr;
}

} // namespace

napi_status nsRegisterWin32Settings(napi_env env, napi_value global) {
  napi_value settingsObj = nullptr;
  napi_status st = napi_create_object(env, &settingsObj);
  if (st != napi_ok) {
    return st;
  }

  const napi_property_descriptor props[] = {
      {"hasKey", nullptr, &napiSettingsHasKey, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"getBoolean", nullptr, &napiSettingsGetBoolean, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"setBoolean", nullptr, &napiSettingsSetBoolean, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"getString", nullptr, &napiSettingsGetString, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"setString", nullptr, &napiSettingsSetString, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"getNumber", nullptr, &napiSettingsGetNumber, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"setNumber", nullptr, &napiSettingsSetNumber, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"remove", nullptr, &napiSettingsRemove, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"clear", nullptr, &napiSettingsClear, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"flush", nullptr, &napiSettingsFlush, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"getAllKeys", nullptr, &napiSettingsGetAllKeys, nullptr, nullptr, nullptr, napi_default,
       nullptr},
  };

  st = napi_define_properties(env, settingsObj, sizeof(props) / sizeof(props[0]), props);
  if (st != napi_ok) {
    return st;
  }
  return napi_set_named_property(env, global, "__nsAppSettings", settingsObj);
}
#endif

} // namespace ns::core::win32

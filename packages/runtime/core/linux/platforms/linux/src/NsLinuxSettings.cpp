#include "NsLinuxCoreServices.h"

#include <errno.h>
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iomanip>
#include <limits>
#include <locale>
#include <sstream>

namespace ns::linux_core {

namespace {

constexpr const char* kSettingsHeader = "# NSSETTINGS1\n";

std::string trimTrailingSlashes(const std::string& p) {
  if (p.empty()) return p;
  size_t end = p.size();
  while (end > 1 && p[end - 1] == '/') {
    --end;
  }
  return p.substr(0, end);
}

std::string parentDir(const std::string& rawPath) {
  std::string norm = trimTrailingSlashes(rawPath);
  size_t pos = norm.rfind('/');
  if (pos == std::string::npos) return ".";
  if (pos == 0) return "/";
  return norm.substr(0, pos);
}

bool ensureDirRecursive(const std::string& dirPath) {
  std::string norm = trimTrailingSlashes(dirPath);
  if (norm.empty() || norm == "." || norm == "/") return true;
  struct stat st {};
  if (::stat(norm.c_str(), &st) == 0) {
    return S_ISDIR(st.st_mode);
  }
  std::string parent = parentDir(norm);
  if (!parent.empty() && parent != norm && !ensureDirRecursive(parent)) {
    return false;
  }
  if (::mkdir(norm.c_str(), 0700) == 0) {
    return true;
  }
  if (errno == EEXIST) {
    return ::stat(norm.c_str(), &st) == 0 && S_ISDIR(st.st_mode);
  }
  return false;
}

std::string escapeField(const std::string& input) {
  std::string out;
  out.reserve(input.size() + 8);
  for (char ch : input) {
    switch (ch) {
      case '\\': out += "\\\\"; break;
      case '\t': out += "\\t"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\0': out += "\\0"; break;
      default: out.push_back(ch); break;
    }
  }
  return out;
}

std::string unescapeField(const std::string& input) {
  std::string out;
  out.reserve(input.size());
  for (size_t i = 0; i < input.size(); ++i) {
    if (input[i] == '\\' && i + 1 < input.size()) {
      char next = input[++i];
      switch (next) {
        case '\\': out.push_back('\\'); break;
        case 't': out.push_back('\t'); break;
        case 'n': out.push_back('\n'); break;
        case 'r': out.push_back('\r'); break;
        case '0': out.push_back('\0'); break;
        default: out.push_back(next); break;
      }
    } else {
      out.push_back(input[i]);
    }
  }
  return out;
}

std::string formatDoubleClassic(double value) {
  if (std::isnan(value)) return "NaN";
  if (std::isinf(value)) return value < 0 ? "-Infinity" : "Infinity";
  std::ostringstream oss;
  oss.imbue(std::locale::classic());
  oss << std::setprecision(17) << value;
  return oss.str();
}

bool parseDoubleClassic(const std::string& text, double& out) {
  if (text == "NaN") {
    out = std::numeric_limits<double>::quiet_NaN();
    return true;
  }
  if (text == "Infinity") {
    out = std::numeric_limits<double>::infinity();
    return true;
  }
  if (text == "-Infinity") {
    out = -std::numeric_limits<double>::infinity();
    return true;
  }
  std::istringstream iss(text);
  iss.imbue(std::locale::classic());
  double v = 0.0;
  if (!(iss >> v)) {
    return false;
  }
  out = v;
  return true;
}

bool writeAllFd(int fd, const char* data, size_t len) {
  size_t off = 0;
  while (off < len) {
    ssize_t n = ::write(fd, data + off, len - off);
    if (n < 0) {
      if (errno == EINTR) continue;
      return false;
    }
    if (n == 0) return false;
    off += static_cast<size_t>(n);
  }
  return true;
}

} // namespace

std::string resolveDefaultSettingsFilePath() {
  const char* overridePath = std::getenv("NS_APP_SETTINGS_PATH");
  if (overridePath && overridePath[0] != '\0') {
    return std::string(overridePath);
  }
  const char* xdgConfig = std::getenv("XDG_CONFIG_HOME");
  if (xdgConfig && xdgConfig[0] != '\0') {
    return trimTrailingSlashes(xdgConfig) + "/nativescript/settings.dat";
  }
  const char* home = std::getenv("HOME");
  if (home && home[0] != '\0') {
    return trimTrailingSlashes(home) + "/.config/nativescript/settings.dat";
  }
  return "/tmp/nativescript/settings.dat";
}

LinuxAppSettings::LinuxAppSettings() : filePath_(resolveDefaultSettingsFilePath()) {
  std::lock_guard<std::mutex> lock(mu_);
  loadLocked();
}

LinuxAppSettings::LinuxAppSettings(std::string filePath)
  : filePath_(filePath.empty() ? resolveDefaultSettingsFilePath() : std::move(filePath)) {
  std::lock_guard<std::mutex> lock(mu_);
  loadLocked();
}

bool LinuxAppSettings::hasKey(const std::string& key) const {
  std::lock_guard<std::mutex> lock(mu_);
  return entries_.find(key) != entries_.end();
}

std::optional<bool> LinuxAppSettings::getBoolean(const std::string& key) const {
  std::lock_guard<std::mutex> lock(mu_);
  auto it = entries_.find(key);
  if (it == entries_.end()) return std::nullopt;
  const Entry& e = it->second;
  switch (e.kind) {
    case ValueKind::Boolean: return e.boolVal;
    case ValueKind::Number: return e.numberVal != 0.0 && !std::isnan(e.numberVal);
    case ValueKind::String: return !e.stringVal.empty();
  }
  return std::nullopt;
}

void LinuxAppSettings::setBoolean(const std::string& key, bool value) {
  std::lock_guard<std::mutex> lock(mu_);
  Entry e{};
  e.kind = ValueKind::Boolean;
  e.boolVal = value;
  entries_[key] = std::move(e);
  flushLocked();
}

std::optional<std::string> LinuxAppSettings::getString(const std::string& key) const {
  std::lock_guard<std::mutex> lock(mu_);
  auto it = entries_.find(key);
  if (it == entries_.end()) return std::nullopt;
  const Entry& e = it->second;
  switch (e.kind) {
    case ValueKind::String: return e.stringVal;
    case ValueKind::Boolean: return e.boolVal ? std::string("true") : std::string("false");
    case ValueKind::Number: return formatDoubleClassic(e.numberVal);
  }
  return std::nullopt;
}

void LinuxAppSettings::setString(const std::string& key, const std::string& value) {
  std::lock_guard<std::mutex> lock(mu_);
  Entry e{};
  e.kind = ValueKind::String;
  e.stringVal = value;
  entries_[key] = std::move(e);
  flushLocked();
}

std::optional<double> LinuxAppSettings::getNumber(const std::string& key) const {
  std::lock_guard<std::mutex> lock(mu_);
  auto it = entries_.find(key);
  if (it == entries_.end()) return std::nullopt;
  const Entry& e = it->second;
  switch (e.kind) {
    case ValueKind::Number: return e.numberVal;
    case ValueKind::Boolean: return e.boolVal ? 1.0 : 0.0;
    case ValueKind::String: {
      double parsed = 0.0;
      if (parseDoubleClassic(e.stringVal, parsed)) return parsed;
      return std::numeric_limits<double>::quiet_NaN();
    }
  }
  return std::nullopt;
}

void LinuxAppSettings::setNumber(const std::string& key, double value) {
  std::lock_guard<std::mutex> lock(mu_);
  Entry e{};
  e.kind = ValueKind::Number;
  e.numberVal = value;
  entries_[key] = std::move(e);
  flushLocked();
}

void LinuxAppSettings::remove(const std::string& key) {
  std::lock_guard<std::mutex> lock(mu_);
  if (entries_.erase(key) > 0) {
    flushLocked();
  }
}

void LinuxAppSettings::clear() {
  std::lock_guard<std::mutex> lock(mu_);
  entries_.clear();
  flushLocked();
}

bool LinuxAppSettings::flush() {
  std::lock_guard<std::mutex> lock(mu_);
  return flushLocked();
}

bool LinuxAppSettings::reload() {
  std::lock_guard<std::mutex> lock(mu_);
  return loadLocked();
}

std::vector<std::string> LinuxAppSettings::getAllKeys() const {
  std::lock_guard<std::mutex> lock(mu_);
  std::vector<std::string> keys;
  keys.reserve(entries_.size());
  for (const auto& kv : entries_) {
    keys.push_back(kv.first);
  }
  std::sort(keys.begin(), keys.end());
  return keys;
}

bool LinuxAppSettings::loadLocked() {
  entries_.clear();
  int fd = ::open(filePath_.c_str(), O_RDONLY | O_CLOEXEC);
  if (fd < 0) {
    return errno == ENOENT;
  }

  std::string content;
  char buf[16384];
  for (;;) {
    ssize_t n = ::read(fd, buf, sizeof(buf));
    if (n < 0) {
      if (errno == EINTR) continue;
      ::close(fd);
      return false;
    }
    if (n == 0) break;
    content.append(buf, static_cast<size_t>(n));
  }
  ::close(fd);

  size_t pos = 0;
  while (pos < content.size()) {
    size_t eol = content.find('\n', pos);
    std::string line = (eol == std::string::npos)
      ? content.substr(pos)
      : content.substr(pos, eol - pos);
    pos = (eol == std::string::npos) ? content.size() : eol + 1;

    if (!line.empty() && line.back() == '\r') {
      line.pop_back();
    }
    if (line.size() < 3 || line[0] == '#' || line[1] != ' ') {
      continue;
    }
    char tag = line[0];
    size_t tab = line.find('\t', 2);
    if (tab == std::string::npos) {
      continue;
    }
    std::string key = unescapeField(line.substr(2, tab - 2));
    std::string rawVal = line.substr(tab + 1);

    Entry e{};
    if (tag == 'B') {
      e.kind = ValueKind::Boolean;
      e.boolVal = (rawVal == "1" || rawVal == "true");
      entries_[std::move(key)] = std::move(e);
    } else if (tag == 'N') {
      double parsed = 0.0;
      if (parseDoubleClassic(rawVal, parsed)) {
        e.kind = ValueKind::Number;
        e.numberVal = parsed;
        entries_[std::move(key)] = std::move(e);
      }
    } else if (tag == 'S') {
      e.kind = ValueKind::String;
      e.stringVal = unescapeField(rawVal);
      entries_[std::move(key)] = std::move(e);
    }
  }

  return true;
}

bool LinuxAppSettings::flushLocked() {
  const std::string dir = parentDir(filePath_);
  if (!ensureDirRecursive(dir)) {
    return false;
  }

  std::vector<std::string> sortedKeys;
  sortedKeys.reserve(entries_.size());
  for (const auto& kv : entries_) {
    sortedKeys.push_back(kv.first);
  }
  std::sort(sortedKeys.begin(), sortedKeys.end());

  std::string payload = kSettingsHeader;
  for (const std::string& key : sortedKeys) {
    const Entry& e = entries_.at(key);
    const std::string escKey = escapeField(key);
    switch (e.kind) {
      case ValueKind::Boolean:
        payload += "B ";
        payload += escKey;
        payload.push_back('\t');
        payload.push_back(e.boolVal ? '1' : '0');
        payload.push_back('\n');
        break;
      case ValueKind::Number:
        payload += "N ";
        payload += escKey;
        payload.push_back('\t');
        payload += formatDoubleClassic(e.numberVal);
        payload.push_back('\n');
        break;
      case ValueKind::String:
        payload += "S ";
        payload += escKey;
        payload.push_back('\t');
        payload += escapeField(e.stringVal);
        payload.push_back('\n');
        break;
    }
  }

  std::string tmplStr = filePath_ + ".tmp.XXXXXX";
  std::vector<char> tmpl(tmplStr.begin(), tmplStr.end());
  tmpl.push_back('\0');

  int fd = ::mkstemp(tmpl.data());
  if (fd < 0) {
    return false;
  }
  ::fcntl(fd, F_SETFD, FD_CLOEXEC);

  std::string tmpPath(tmpl.data());
  bool ok = writeAllFd(fd, payload.data(), payload.size());
  if (ok && ::fsync(fd) != 0) {
    ok = false;
  }
  if (::close(fd) != 0) {
    ok = false;
  }
  if (!ok) {
    ::unlink(tmpPath.c_str());
    return false;
  }

  if (::rename(tmpPath.c_str(), filePath_.c_str()) != 0) {
    ::unlink(tmpPath.c_str());
    return false;
  }

  int dirFd = ::open(dir.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
  if (dirFd >= 0) {
    ::fsync(dirFd);
    ::close(dirFd);
  }
  return true;
}

#if NS_LINUX_CORE_HAS_NAPI
namespace detail {

namespace {

LinuxAppSettings& defaultSettings() {
  static LinuxAppSettings instance;
  return instance;
}

bool getUtf8(napi_env env, napi_value val, std::string& out) {
  size_t len = 0;
  if (napi_get_value_string_utf8(env, val, nullptr, 0, &len) != napi_ok) return false;
  out.resize(len);
  size_t copied = 0;
  if (napi_get_value_string_utf8(env, val, out.data(), len + 1, &copied) != napi_ok) return false;
  out.resize(copied);
  return true;
}

napi_value napiUndef(napi_env env) {
  napi_value u = nullptr;
  napi_get_undefined(env, &u);
  return u;
}

napi_value napiBool(napi_env env, bool b) {
  napi_value v = nullptr;
  napi_get_boolean(env, b, &v);
  return v;
}

napi_value NapiHasKey(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  if (argc < 1 || !getUtf8(env, argv[0], key)) return napiBool(env, false);
  return napiBool(env, defaultSettings().hasKey(key));
}

napi_value NapiGetBoolean(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  if (argc < 1 || !getUtf8(env, argv[0], key)) return napiUndef(env);
  auto val = defaultSettings().getBoolean(key);
  if (val.has_value()) return napiBool(env, *val);
  return argc >= 2 ? argv[1] : napiUndef(env);
}

napi_value NapiSetBoolean(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  bool val = false;
  if (argc < 2 || !getUtf8(env, argv[0], key) || napi_get_value_bool(env, argv[1], &val) != napi_ok) {
    napi_throw_type_error(env, "ERR_SETTINGS_ARG", "setBoolean(key, value) requires string and boolean");
    return nullptr;
  }
  defaultSettings().setBoolean(key, val);
  return napiUndef(env);
}

napi_value NapiGetString(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  if (argc < 1 || !getUtf8(env, argv[0], key)) return napiUndef(env);
  auto val = defaultSettings().getString(key);
  if (val.has_value()) {
    napi_value s = nullptr;
    napi_create_string_utf8(env, val->data(), val->size(), &s);
    return s;
  }
  return argc >= 2 ? argv[1] : napiUndef(env);
}

napi_value NapiSetString(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  std::string val;
  if (argc < 2 || !getUtf8(env, argv[0], key) || !getUtf8(env, argv[1], val)) {
    napi_throw_type_error(env, "ERR_SETTINGS_ARG", "setString(key, value) requires two strings");
    return nullptr;
  }
  defaultSettings().setString(key, val);
  return napiUndef(env);
}

napi_value NapiGetNumber(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  if (argc < 1 || !getUtf8(env, argv[0], key)) return napiUndef(env);
  auto val = defaultSettings().getNumber(key);
  if (val.has_value()) {
    napi_value n = nullptr;
    napi_create_double(env, *val, &n);
    return n;
  }
  return argc >= 2 ? argv[1] : napiUndef(env);
}

napi_value NapiSetNumber(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  double val = 0.0;
  if (argc < 2 || !getUtf8(env, argv[0], key) || napi_get_value_double(env, argv[1], &val) != napi_ok) {
    napi_throw_type_error(env, "ERR_SETTINGS_ARG", "setNumber(key, value) requires string and number");
    return nullptr;
  }
  defaultSettings().setNumber(key, val);
  return napiUndef(env);
}

napi_value NapiRemove(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string key;
  if (argc >= 1 && getUtf8(env, argv[0], key)) {
    defaultSettings().remove(key);
  }
  return napiUndef(env);
}

napi_value NapiClear(napi_env env, napi_callback_info /*info*/) {
  defaultSettings().clear();
  return napiUndef(env);
}

napi_value NapiFlush(napi_env env, napi_callback_info /*info*/) {
  return napiBool(env, defaultSettings().flush());
}

napi_value NapiGetAllKeys(napi_env env, napi_callback_info /*info*/) {
  auto keys = defaultSettings().getAllKeys();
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

bool registerLinuxSettingsNapi(napi_env env, napi_value global) {
  if (!env || !global) return false;
  napi_value obj = nullptr;
  if (napi_create_object(env, &obj) != napi_ok) return false;

  const napi_property_descriptor props[] = {
    {"hasKey", nullptr, NapiHasKey, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"getBoolean", nullptr, NapiGetBoolean, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"setBoolean", nullptr, NapiSetBoolean, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"getString", nullptr, NapiGetString, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"setString", nullptr, NapiSetString, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"getNumber", nullptr, NapiGetNumber, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"setNumber", nullptr, NapiSetNumber, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"remove", nullptr, NapiRemove, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"clear", nullptr, NapiClear, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"flush", nullptr, NapiFlush, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"getAllKeys", nullptr, NapiGetAllKeys, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  if (napi_define_properties(env, obj, sizeof(props) / sizeof(props[0]), props) != napi_ok) {
    return false;
  }
  return napi_set_named_property(env, global, "__nsAppSettings", obj) == napi_ok;
}

} // namespace detail
#endif // NS_LINUX_CORE_HAS_NAPI

} // namespace ns::linux_core

#include "NsLinuxCoreServices.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <unistd.h>

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>

namespace ns::linux_core {

namespace {

std::string formatErrno(const char* op, const std::string& path, int errNum) {
  return std::string(op) + " failed for '" + path + "': " + std::strerror(errNum);
}

void setErr(std::string* errOut, const std::string& msg) {
  if (errOut) {
    *errOut = msg;
  }
}

std::string trimTrailingSlashes(const std::string& p) {
  if (p.empty()) return p;
  size_t end = p.size();
  while (end > 1 && p[end - 1] == '/') {
    --end;
  }
  return p.substr(0, end);
}

std::string getParentDir(const std::string& rawPath) {
  std::string norm = trimTrailingSlashes(rawPath);
  if (norm.empty() || norm == "/") {
    return "";
  }
  size_t pos = norm.rfind('/');
  if (pos == std::string::npos) {
    return "";
  }
  if (pos == 0) {
    return "/";
  }
  return norm.substr(0, pos);
}

std::string joinPath(const std::string& base, const std::string& child) {
  if (base.empty()) return child;
  if (base == "/") return "/" + child;
  if (base.back() == '/') return base + child;
  return base + "/" + child;
}

bool writeAllFd(int fd, const uint8_t* data, size_t len, int& outErrno) {
  size_t offset = 0;
  while (offset < len) {
    ssize_t n = ::write(fd, data + offset, len - offset);
    if (n < 0) {
      if (errno == EINTR) continue;
      outErrno = errno;
      return false;
    }
    if (n == 0) {
      outErrno = EIO;
      return false;
    }
    offset += static_cast<size_t>(n);
  }
  return true;
}

bool readAllFd(int fd, std::vector<uint8_t>& out, int& outErrno) {
  out.clear();
  struct stat st {};
  if (::fstat(fd, &st) == 0 && S_ISREG(st.st_mode) && st.st_size > 0) {
    out.reserve(static_cast<size_t>(st.st_size));
  }

  uint8_t chunk[65536];
  for (;;) {
    ssize_t n = ::read(fd, chunk, sizeof(chunk));
    if (n < 0) {
      if (errno == EINTR) continue;
      outErrno = errno;
      return false;
    }
    if (n == 0) {
      break;
    }
    out.insert(out.end(), chunk, chunk + static_cast<size_t>(n));
  }
  return true;
}

std::string nonEmptyEnv(const char* name) {
  const char* v = std::getenv(name);
  if (v && v[0] != '\0') {
    return std::string(v);
  }
  return "";
}

} // namespace

FsKnownPaths resolveXdgKnownPaths() {
  FsKnownPaths paths{};

  std::string xdgData = nonEmptyEnv("XDG_DATA_HOME");
  std::string home = nonEmptyEnv("HOME");
  if (!xdgData.empty()) {
    paths.documentsPath = joinPath(trimTrailingSlashes(xdgData), "nativescript/documents");
  } else if (!home.empty()) {
    paths.documentsPath = joinPath(trimTrailingSlashes(home), ".local/share/nativescript/documents");
  } else {
    paths.documentsPath = "/tmp/nativescript/documents";
  }
  paths.externalDocumentsPath = paths.documentsPath;

  std::string tmpDir = nonEmptyEnv("TMPDIR");
  std::string xdgCache = nonEmptyEnv("XDG_CACHE_HOME");
  if (!tmpDir.empty()) {
    paths.tempPath = joinPath(trimTrailingSlashes(tmpDir), "nativescript-temp");
  } else if (!xdgCache.empty()) {
    paths.tempPath = joinPath(trimTrailingSlashes(xdgCache), "nativescript/temp");
  } else {
    paths.tempPath = "/tmp/nativescript-temp";
  }

  char cwdBuf[PATH_MAX];
  if (::getcwd(cwdBuf, sizeof(cwdBuf)) != nullptr) {
    paths.currentAppPath = cwdBuf;
  } else if (!home.empty()) {
    paths.currentAppPath = trimTrailingSlashes(home);
  } else {
    paths.currentAppPath = "/";
  }

  return paths;
}

LinuxFileSystem::LinuxFileSystem() : paths_(resolveXdgKnownPaths()) {}

LinuxFileSystem::LinuxFileSystem(FsKnownPaths paths) : paths_(std::move(paths)) {}

bool LinuxFileSystem::exists(const std::string& targetPath) const {
  if (targetPath.empty()) return false;
  struct stat st {};
  return ::stat(targetPath.c_str(), &st) == 0;
}

bool LinuxFileSystem::isFolder(const std::string& targetPath) const {
  if (targetPath.empty()) return false;
  struct stat st {};
  return ::stat(targetPath.c_str(), &st) == 0 && S_ISDIR(st.st_mode);
}

bool LinuxFileSystem::isFile(const std::string& targetPath) const {
  if (targetPath.empty()) return false;
  struct stat st {};
  return ::stat(targetPath.c_str(), &st) == 0 && S_ISREG(st.st_mode);
}

bool LinuxFileSystem::ensureFolder(const std::string& folderPath, std::string* errOut) const {
  std::string norm = trimTrailingSlashes(folderPath);
  if (norm.empty()) {
    setErr(errOut, "Folder path cannot be empty");
    return false;
  }

  struct stat st {};
  if (::stat(norm.c_str(), &st) == 0) {
    if (S_ISDIR(st.st_mode)) {
      return true;
    }
    setErr(errOut, "Path exists as a file, not a folder: " + norm);
    return false;
  }

  std::string parent = getParentDir(norm);
  if (!parent.empty() && parent != norm) {
    if (!ensureFolder(parent, errOut)) {
      return false;
    }
  }

  if (::mkdir(norm.c_str(), 0755) == 0) {
    return true;
  }
  if (errno == EEXIST) {
    if (::stat(norm.c_str(), &st) == 0 && S_ISDIR(st.st_mode)) {
      return true;
    }
    setErr(errOut, "Path exists as a file, not a folder: " + norm);
    return false;
  }
  setErr(errOut, formatErrno("mkdir", norm, errno));
  return false;
}

bool LinuxFileSystem::ensureFile(const std::string& filePath, std::string* errOut) const {
  if (filePath.empty()) {
    setErr(errOut, "File path cannot be empty");
    return false;
  }
  struct stat st {};
  if (::stat(filePath.c_str(), &st) == 0) {
    if (S_ISDIR(st.st_mode)) {
      setErr(errOut, "Path exists as a folder, not a file: " + filePath);
      return false;
    }
    return true;
  }

  std::string parent = getParentDir(filePath);
  if (!parent.empty() && !ensureFolder(parent, errOut)) {
    return false;
  }

  int fd = ::open(filePath.c_str(), O_WRONLY | O_CREAT | O_CLOEXEC, 0644);
  if (fd < 0) {
    setErr(errOut, formatErrno("open", filePath, errno));
    return false;
  }
  ::close(fd);
  return true;
}

bool LinuxFileSystem::readBytes(
  const std::string& filePath,
  std::vector<uint8_t>& out,
  std::string* errOut
) const {
  struct stat st {};
  if (::stat(filePath.c_str(), &st) != 0) {
    setErr(errOut, "File not found: " + filePath);
    return false;
  }
  if (!S_ISREG(st.st_mode)) {
    setErr(errOut, "Path is not a regular file: " + filePath);
    return false;
  }

  int fd = ::open(filePath.c_str(), O_RDONLY | O_CLOEXEC);
  if (fd < 0) {
    setErr(errOut, formatErrno("open", filePath, errno));
    return false;
  }
  int readErr = 0;
  bool ok = readAllFd(fd, out, readErr);
  ::close(fd);
  if (!ok) {
    setErr(errOut, formatErrno("read", filePath, readErr));
    return false;
  }
  return true;
}

namespace {

bool writeBytesWithFlags(
  const LinuxFileSystem& fs,
  const std::string& filePath,
  const uint8_t* data,
  size_t length,
  int openFlags,
  std::string* errOut
) {
  if (fs.isFolder(filePath)) {
    setErr(errOut, "Path exists as a folder, not a file: " + filePath);
    return false;
  }
  std::string parent = getParentDir(filePath);
  if (!parent.empty() && !fs.ensureFolder(parent, errOut)) {
    return false;
  }
  int fd = ::open(filePath.c_str(), openFlags, 0644);
  if (fd < 0) {
    setErr(errOut, formatErrno("open", filePath, errno));
    return false;
  }
  int writeErr = 0;
  bool ok = (length == 0 || data == nullptr) ? true : writeAllFd(fd, data, length, writeErr);
  int closeRc = ::close(fd);
  if (!ok) {
    setErr(errOut, formatErrno("write", filePath, writeErr));
    return false;
  }
  if (closeRc != 0) {
    setErr(errOut, formatErrno("close", filePath, errno));
    return false;
  }
  return true;
}

} // namespace

bool LinuxFileSystem::writeBytes(
  const std::string& filePath,
  const uint8_t* data,
  size_t length,
  std::string* errOut
) const {
  return writeBytesWithFlags(*this, filePath, data, length, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, errOut);
}

bool LinuxFileSystem::appendBytes(
  const std::string& filePath,
  const uint8_t* data,
  size_t length,
  std::string* errOut
) const {
  return writeBytesWithFlags(*this, filePath, data, length, O_WRONLY | O_CREAT | O_APPEND | O_CLOEXEC, errOut);
}

bool LinuxFileSystem::copyFile(
  const std::string& srcPath,
  const std::string& destPath,
  std::string* errOut
) const {
  int srcFd = ::open(srcPath.c_str(), O_RDONLY | O_CLOEXEC);
  if (srcFd < 0) {
    setErr(errOut, formatErrno("open", srcPath, errno));
    return false;
  }
  struct stat st {};
  if (::fstat(srcFd, &st) != 0 || !S_ISREG(st.st_mode)) {
    ::close(srcFd);
    setErr(errOut, "Source is not a regular file: " + srcPath);
    return false;
  }

  std::string parent = getParentDir(destPath);
  if (!parent.empty() && !ensureFolder(parent, errOut)) {
    ::close(srcFd);
    return false;
  }

  mode_t mode = static_cast<mode_t>(st.st_mode & 0777);
  if (mode == 0) mode = 0644;
  int dstFd = ::open(destPath.c_str(), O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, mode);
  if (dstFd < 0) {
    int e = errno;
    ::close(srcFd);
    setErr(errOut, formatErrno("open", destPath, e));
    return false;
  }

  uint8_t buf[65536];
  bool ok = true;
  for (;;) {
    ssize_t n = ::read(srcFd, buf, sizeof(buf));
    if (n < 0) {
      if (errno == EINTR) continue;
      setErr(errOut, formatErrno("read", srcPath, errno));
      ok = false;
      break;
    }
    if (n == 0) break;
    int writeErr = 0;
    if (!writeAllFd(dstFd, buf, static_cast<size_t>(n), writeErr)) {
      setErr(errOut, formatErrno("write", destPath, writeErr));
      ok = false;
      break;
    }
  }

  ::close(srcFd);
  if (::close(dstFd) != 0 && ok) {
    setErr(errOut, formatErrno("close", destPath, errno));
    ok = false;
  }
  return ok;
}

bool LinuxFileSystem::renamePath(
  const std::string& oldPath,
  const std::string& newPath,
  std::string* errOut
) const {
  struct stat st {};
  if (::lstat(oldPath.c_str(), &st) != 0) {
    setErr(errOut, "Entity not found: " + oldPath);
    return false;
  }
  std::string parent = getParentDir(newPath);
  if (!parent.empty() && !ensureFolder(parent, errOut)) {
    return false;
  }
  if (::rename(oldPath.c_str(), newPath.c_str()) != 0) {
    setErr(errOut, formatErrno("rename", oldPath, errno));
    return false;
  }
  return true;
}

bool LinuxFileSystem::removePath(const std::string& targetPath, std::string* errOut) const {
  struct stat st {};
  if (::lstat(targetPath.c_str(), &st) != 0) {
    if (errno == ENOENT) {
      return true;
    }
    setErr(errOut, formatErrno("lstat", targetPath, errno));
    return false;
  }

  if (S_ISDIR(st.st_mode)) {
    DIR* dir = ::opendir(targetPath.c_str());
    if (!dir) {
      setErr(errOut, formatErrno("opendir", targetPath, errno));
      return false;
    }
    bool ok = true;
    while (struct dirent* ent = ::readdir(dir)) {
      if (std::strcmp(ent->d_name, ".") == 0 || std::strcmp(ent->d_name, "..") == 0) {
        continue;
      }
      std::string child = joinPath(targetPath, ent->d_name);
      if (!removePath(child, errOut)) {
        ok = false;
        break;
      }
    }
    ::closedir(dir);
    if (!ok) return false;
    if (::rmdir(targetPath.c_str()) != 0) {
      setErr(errOut, formatErrno("rmdir", targetPath, errno));
      return false;
    }
    return true;
  }

  if (::unlink(targetPath.c_str()) != 0 && errno != ENOENT) {
    setErr(errOut, formatErrno("unlink", targetPath, errno));
    return false;
  }
  return true;
}

bool LinuxFileSystem::clearFolder(const std::string& folderPath, std::string* errOut) const {
  if (!isFolder(folderPath)) {
    return true;
  }
  DIR* dir = ::opendir(folderPath.c_str());
  if (!dir) {
    setErr(errOut, formatErrno("opendir", folderPath, errno));
    return false;
  }
  bool ok = true;
  while (struct dirent* ent = ::readdir(dir)) {
    if (std::strcmp(ent->d_name, ".") == 0 || std::strcmp(ent->d_name, "..") == 0) {
      continue;
    }
    std::string child = joinPath(folderPath, ent->d_name);
    if (!removePath(child, errOut)) {
      ok = false;
      break;
    }
  }
  ::closedir(dir);
  return ok;
}

bool LinuxFileSystem::listEntries(
  const std::string& folderPath,
  std::vector<FsEntry>& out,
  std::string* errOut
) const {
  out.clear();
  if (!isFolder(folderPath)) {
    return true;
  }
  DIR* dir = ::opendir(folderPath.c_str());
  if (!dir) {
    setErr(errOut, formatErrno("opendir", folderPath, errno));
    return false;
  }
  while (struct dirent* ent = ::readdir(dir)) {
    if (std::strcmp(ent->d_name, ".") == 0 || std::strcmp(ent->d_name, "..") == 0) {
      continue;
    }
    FsEntry entry{};
    entry.name = ent->d_name;
    entry.path = joinPath(folderPath, entry.name);
#if defined(DT_DIR) && defined(DT_UNKNOWN) && defined(DT_LNK)
    if (ent->d_type == DT_DIR) {
      entry.isFolder = true;
    } else if (ent->d_type == DT_UNKNOWN || ent->d_type == DT_LNK) {
      entry.isFolder = isFolder(entry.path);
    } else {
      entry.isFolder = false;
    }
#else
    entry.isFolder = isFolder(entry.path);
#endif
    out.push_back(std::move(entry));
  }
  ::closedir(dir);
  std::sort(out.begin(), out.end(), [](const FsEntry& a, const FsEntry& b) {
    return a.name < b.name;
  });
  return true;
}

int64_t LinuxFileSystem::getSize(const std::string& filePath) const {
  struct stat st {};
  if (::stat(filePath.c_str(), &st) != 0 || !S_ISREG(st.st_mode)) {
    return 0;
  }
  return static_cast<int64_t>(st.st_size);
}

int64_t LinuxFileSystem::getLastModifiedMs(const std::string& targetPath) const {
  struct stat st {};
  if (::stat(targetPath.c_str(), &st) != 0) {
    return 0;
  }
  return static_cast<int64_t>(st.st_mtim.tv_sec) * 1000LL +
         static_cast<int64_t>(st.st_mtim.tv_nsec) / 1000000LL;
}

#if NS_LINUX_CORE_HAS_NAPI
namespace detail {

namespace {

LinuxFileSystem& defaultFs() {
  static LinuxFileSystem instance;
  return instance;
}

bool getUtf8String(napi_env env, napi_value val, std::string& out) {
  size_t len = 0;
  if (napi_get_value_string_utf8(env, val, nullptr, 0, &len) != napi_ok) {
    return false;
  }
  out.resize(len);
  size_t copied = 0;
  if (napi_get_value_string_utf8(env, val, out.data(), len + 1, &copied) != napi_ok) {
    return false;
  }
  out.resize(copied);
  return true;
}

bool extractBytes(napi_env env, napi_value val, const uint8_t*& ptr, size_t& len) {
  bool isTyped = false;
  if (napi_is_typedarray(env, val, &isTyped) == napi_ok && isTyped) {
    napi_typedarray_type type{};
    size_t elemCount = 0;
    void* data = nullptr;
    napi_value ab = nullptr;
    size_t byteOffset = 0;
    if (napi_get_typedarray_info(env, val, &type, &elemCount, &data, &ab, &byteOffset) == napi_ok) {
      size_t elemSize = 1;
      switch (type) {
        case napi_int16_array:
        case napi_uint16_array: elemSize = 2; break;
        case napi_int32_array:
        case napi_uint32_array:
        case napi_float32_array: elemSize = 4; break;
        case napi_float64_array:
        case napi_bigint64_array:
        case napi_biguint64_array: elemSize = 8; break;
        default: elemSize = 1; break;
      }
      ptr = static_cast<const uint8_t*>(data);
      len = elemCount * elemSize;
      return true;
    }
  }
  bool isAb = false;
  if (napi_is_arraybuffer(env, val, &isAb) == napi_ok && isAb) {
    void* data = nullptr;
    if (napi_get_arraybuffer_info(env, val, &data, &len) == napi_ok) {
      ptr = static_cast<const uint8_t*>(data);
      return true;
    }
  }
  return false;
}

napi_value napiBool(napi_env env, bool v) {
  napi_value out = nullptr;
  napi_get_boolean(env, v, &out);
  return out;
}

napi_value napiUndef(napi_env env) {
  napi_value out = nullptr;
  napi_get_undefined(env, &out);
  return out;
}

bool readOneArgStr(napi_env env, napi_callback_info info, std::string& a, const char* errMsg = nullptr) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (argc >= 1 && getUtf8String(env, argv[0], a)) return true;
  if (errMsg) napi_throw_type_error(env, "ERR_FS_ARG", errMsg);
  return false;
}

bool readTwoArgStr(napi_env env, napi_callback_info info, std::string& a, std::string& b, const char* errMsg) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (argc >= 2 && getUtf8String(env, argv[0], a) && getUtf8String(env, argv[1], b)) return true;
  napi_throw_type_error(env, "ERR_FS_ARG", errMsg);
  return false;
}

napi_value runFsBoolOp(
  napi_env env,
  napi_callback_info info,
  bool (LinuxFileSystem::*fn)(const std::string&) const
) {
  std::string p;
  return napiBool(env, readOneArgStr(env, info, p) ? (defaultFs().*fn)(p) : false);
}

napi_value runFsPathOp(
  napi_env env,
  napi_callback_info info,
  const char* argErr,
  const char* opCode,
  bool (LinuxFileSystem::*fn)(const std::string&, std::string*) const
) {
  std::string p;
  if (!readOneArgStr(env, info, p, argErr)) return nullptr;
  std::string err;
  if (!(defaultFs().*fn)(p, &err)) {
    napi_throw_error(env, opCode, err.c_str());
    return nullptr;
  }
  return napiUndef(env);
}

napi_value runFsTwoPathOp(
  napi_env env,
  napi_callback_info info,
  const char* argErr,
  const char* opCode,
  bool (LinuxFileSystem::*fn)(const std::string&, const std::string&, std::string*) const
) {
  std::string a;
  std::string b;
  if (!readTwoArgStr(env, info, a, b, argErr)) return nullptr;
  std::string err;
  if (!(defaultFs().*fn)(a, b, &err)) {
    napi_throw_error(env, opCode, err.c_str());
    return nullptr;
  }
  return napiUndef(env);
}

napi_value runFsWriteBytesOp(napi_env env, napi_callback_info info, bool append) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string p;
  const uint8_t* ptr = nullptr;
  size_t len = 0;
  if (argc < 2 || !getUtf8String(env, argv[0], p) || !extractBytes(env, argv[1], ptr, len)) {
    napi_throw_type_error(env, "ERR_FS_ARG", "requires (path: string, data: Uint8Array)");
    return nullptr;
  }
  std::string err;
  bool ok = append ? defaultFs().appendBytes(p, ptr, len, &err)
                   : defaultFs().writeBytes(p, ptr, len, &err);
  if (!ok) {
    napi_throw_error(env, append ? "ERR_FS_APPEND" : "ERR_FS_WRITE", err.c_str());
    return nullptr;
  }
  return napiUndef(env);
}

napi_value runFsWriteTextOp(napi_env env, napi_callback_info info, bool append) {
  std::string p;
  std::string text;
  if (!readTwoArgStr(env, info, p, text, "requires (path: string, content: string)")) return nullptr;
  const auto* ptr = reinterpret_cast<const uint8_t*>(text.data());
  std::string err;
  bool ok = append ? defaultFs().appendBytes(p, ptr, text.size(), &err)
                   : defaultFs().writeBytes(p, ptr, text.size(), &err);
  if (!ok) {
    napi_throw_error(env, append ? "ERR_FS_APPEND" : "ERR_FS_WRITE", err.c_str());
    return nullptr;
  }
  return napiUndef(env);
}

napi_value NapiFsExists(napi_env e, napi_callback_info i) { return runFsBoolOp(e, i, &LinuxFileSystem::exists); }
napi_value NapiFsIsFolder(napi_env e, napi_callback_info i) { return runFsBoolOp(e, i, &LinuxFileSystem::isFolder); }
napi_value NapiFsIsFile(napi_env e, napi_callback_info i) { return runFsBoolOp(e, i, &LinuxFileSystem::isFile); }
napi_value NapiFsEnsureFolder(napi_env e, napi_callback_info i) { return runFsPathOp(e, i, "ensureFolder(path) requires a string", "ERR_FS_MKDIR", &LinuxFileSystem::ensureFolder); }
napi_value NapiFsEnsureFile(napi_env e, napi_callback_info i) { return runFsPathOp(e, i, "ensureFile(path) requires a string", "ERR_FS_CREATE", &LinuxFileSystem::ensureFile); }
napi_value NapiFsRemove(napi_env e, napi_callback_info i) { return runFsPathOp(e, i, "remove(path) requires a string", "ERR_FS_REMOVE", &LinuxFileSystem::removePath); }
napi_value NapiFsClearFolder(napi_env e, napi_callback_info i) { return runFsPathOp(e, i, "clearFolder(path) requires a string", "ERR_FS_CLEAR", &LinuxFileSystem::clearFolder); }
napi_value NapiFsCopyFile(napi_env e, napi_callback_info i) { return runFsTwoPathOp(e, i, "copyFile(src, dst) requires two strings", "ERR_FS_COPY", &LinuxFileSystem::copyFile); }
napi_value NapiFsRename(napi_env e, napi_callback_info i) { return runFsTwoPathOp(e, i, "rename(oldPath, newPath) requires two strings", "ERR_FS_RENAME", &LinuxFileSystem::renamePath); }
napi_value NapiFsWriteBytes(napi_env e, napi_callback_info i) { return runFsWriteBytesOp(e, i, false); }
napi_value NapiFsAppendBytes(napi_env e, napi_callback_info i) { return runFsWriteBytesOp(e, i, true); }
napi_value NapiFsWriteText(napi_env e, napi_callback_info i) { return runFsWriteTextOp(e, i, false); }
napi_value NapiFsAppendText(napi_env e, napi_callback_info i) { return runFsWriteTextOp(e, i, true); }

napi_value NapiFsReadBytes(napi_env env, napi_callback_info info) {
  std::string p;
  if (!readOneArgStr(env, info, p, "readBytes(path) requires a string")) return nullptr;
  std::vector<uint8_t> bytes;
  std::string err;
  if (!defaultFs().readBytes(p, bytes, &err)) {
    napi_throw_error(env, "ERR_FS_READ", err.c_str());
    return nullptr;
  }
  void* abData = nullptr;
  napi_value ab = nullptr;
  if (napi_create_arraybuffer(env, bytes.size(), &abData, &ab) != napi_ok) {
    napi_throw_error(env, "ERR_FS_ALLOC", "Failed to allocate ArrayBuffer");
    return nullptr;
  }
  if (!bytes.empty() && abData != nullptr) {
    std::memcpy(abData, bytes.data(), bytes.size());
  }
  napi_value u8 = nullptr;
  napi_create_typedarray(env, napi_uint8_array, bytes.size(), ab, 0, &u8);
  return u8;
}

napi_value NapiFsReadText(napi_env env, napi_callback_info info) {
  std::string p;
  if (!readOneArgStr(env, info, p, "readText(path) requires a string")) return nullptr;
  std::vector<uint8_t> bytes;
  std::string err;
  if (!defaultFs().readBytes(p, bytes, &err)) {
    napi_throw_error(env, "ERR_FS_READ", err.c_str());
    return nullptr;
  }
  napi_value out = nullptr;
  const char* utf8Ptr = bytes.empty() ? "" : reinterpret_cast<const char*>(bytes.data());
  napi_create_string_utf8(env, utf8Ptr, bytes.size(), &out);
  return out;
}

napi_value NapiFsListEntries(napi_env env, napi_callback_info info) {
  std::string p;
  if (!readOneArgStr(env, info, p, "listEntries(path) requires a string")) return nullptr;
  std::vector<FsEntry> entries;
  std::string err;
  if (!defaultFs().listEntries(p, entries, &err)) {
    napi_throw_error(env, "ERR_FS_LIST", err.c_str());
    return nullptr;
  }
  napi_value arr = nullptr;
  napi_create_array_with_length(env, entries.size(), &arr);
  for (size_t i = 0; i < entries.size(); ++i) {
    napi_value item = nullptr;
    napi_create_object(env, &item);
    napi_value nameVal = nullptr;
    napi_value pathVal = nullptr;
    napi_create_string_utf8(env, entries[i].name.c_str(), entries[i].name.size(), &nameVal);
    napi_create_string_utf8(env, entries[i].path.c_str(), entries[i].path.size(), &pathVal);
    napi_set_named_property(env, item, "name", nameVal);
    napi_set_named_property(env, item, "path", pathVal);
    napi_set_named_property(env, item, "isFolder", napiBool(env, entries[i].isFolder));
    napi_set_element(env, arr, static_cast<uint32_t>(i), item);
  }
  return arr;
}

napi_value NapiFsGetSize(napi_env env, napi_callback_info info) {
  std::string p;
  int64_t sz = readOneArgStr(env, info, p) ? defaultFs().getSize(p) : 0;
  napi_value out = nullptr;
  napi_create_double(env, static_cast<double>(sz), &out);
  return out;
}

napi_value NapiFsGetLastModified(napi_env env, napi_callback_info info) {
  std::string p;
  int64_t ms = readOneArgStr(env, info, p) ? defaultFs().getLastModifiedMs(p) : 0;
  napi_value out = nullptr;
  napi_create_double(env, static_cast<double>(ms), &out);
  return out;
}

} // namespace

bool registerLinuxFileSystemNapi(napi_env env, napi_value global) {
  if (!env || !global) return false;
  napi_value obj = nullptr;
  if (napi_create_object(env, &obj) != napi_ok) return false;

  const FsKnownPaths& kp = defaultFs().paths();
  auto setStr = [&](const char* key, const std::string& val) {
    napi_value s = nullptr;
    napi_create_string_utf8(env, val.c_str(), val.size(), &s);
    napi_set_named_property(env, obj, key, s);
  };
  setStr("documentsPath", kp.documentsPath);
  setStr("externalDocumentsPath", kp.externalDocumentsPath);
  setStr("tempPath", kp.tempPath);
  setStr("currentAppPath", kp.currentAppPath);

  const napi_property_descriptor props[] = {
    {"exists", nullptr, NapiFsExists, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"isFolder", nullptr, NapiFsIsFolder, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"isFile", nullptr, NapiFsIsFile, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"ensureFolder", nullptr, NapiFsEnsureFolder, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"ensureFile", nullptr, NapiFsEnsureFile, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"readBytes", nullptr, NapiFsReadBytes, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"writeBytes", nullptr, NapiFsWriteBytes, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"appendBytes", nullptr, NapiFsAppendBytes, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"readText", nullptr, NapiFsReadText, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"writeText", nullptr, NapiFsWriteText, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"appendText", nullptr, NapiFsAppendText, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"copyFile", nullptr, NapiFsCopyFile, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"rename", nullptr, NapiFsRename, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"remove", nullptr, NapiFsRemove, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"clearFolder", nullptr, NapiFsClearFolder, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"listEntries", nullptr, NapiFsListEntries, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"getSize", nullptr, NapiFsGetSize, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"getLastModified", nullptr, NapiFsGetLastModified, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  if (napi_define_properties(env, obj, sizeof(props) / sizeof(props[0]), props) != napi_ok) {
    return false;
  }
  return napi_set_named_property(env, global, "__nsPosixFs", obj) == napi_ok;
}

} // namespace detail
#endif // NS_LINUX_CORE_HAS_NAPI

} // namespace ns::linux_core

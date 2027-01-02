#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <knownfolders.h>
#include <shlobj.h>

#include "NsWin32CoreServices.h"

#include <algorithm>
#include <cstring>
#include <limits>
#include <string>
#include <vector>

namespace ns::core::win32 {

// -----------------------------------------------------------------------------
// UTF-8 / UTF-16 & Path Normalization Helpers
// -----------------------------------------------------------------------------

std::wstring utf8ToWide(const std::string& utf8) {
  if (utf8.empty()) return {};
  const int needed = MultiByteToWideChar(
      CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), nullptr, 0);
  if (needed <= 0) return {};
  std::wstring out(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), &out[0], needed);
  return out;
}

std::string wideToUtf8(const wchar_t* data, size_t len) {
  if (!data || len == 0) return {};
  const int needed = WideCharToMultiByte(
      CP_UTF8, 0, data, static_cast<int>(len), nullptr, 0, nullptr, nullptr);
  if (needed <= 0) return {};
  std::string out(static_cast<size_t>(needed), '\0');
  WideCharToMultiByte(
      CP_UTF8, 0, data, static_cast<int>(len), &out[0], needed, nullptr, nullptr);
  return out;
}

std::string wideToUtf8(const std::wstring& wide) { return wideToUtf8(wide.data(), wide.size()); }

std::string normalizeForwardPath(const std::string& rawPath) {
  std::string s = rawPath;
  std::replace(s.begin(), s.end(), '\\', '/');
  while (s.size() > 1 && s.back() == '/' && !(s.size() == 3 && s[1] == ':')) {
    s.pop_back();
  }
  return s;
}

std::wstring toWin32Path(const std::string& rawPath) {
  std::wstring wide = utf8ToWide(rawPath);
  std::replace(wide.begin(), wide.end(), L'/', L'\\');
  while (wide.size() > 1 && wide.back() == L'\\' && !(wide.size() == 3 && wide[1] == L':')) {
    wide.pop_back();
  }
  return wide;
}

namespace {

std::string formatWin32Error(const char* op, const std::string& path, DWORD err) {
  return std::string(op) + " failed for \"" + path + "\" (Win32 error " +
         std::to_string(err) + ")";
}

bool queryFileAttributes(const std::wstring& winPath, WIN32_FILE_ATTRIBUTE_DATA& outData) {
  return !winPath.empty() &&
         GetFileAttributesExW(winPath.c_str(), GetFileExInfoStandard, &outData) != 0;
}

std::wstring getParentWin32Path(const std::wstring& winPath) {
  const size_t pos = winPath.find_last_of(L'\\');
  if (pos == std::wstring::npos) return {};
  if (pos == 2 && winPath.size() >= 3 && winPath[1] == L':') return winPath.substr(0, 3);
  if (pos == 0) return L"\\";
  return winPath.substr(0, pos);
}

bool ensureFolderRecursiveW(const std::wstring& winPath, std::string& errOut) {
  if (winPath.empty()) {
    errOut = "Cannot create empty folder path";
    return false;
  }
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (queryFileAttributes(winPath, attr)) {
    if ((attr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0) return true;
    errOut = "Path exists as a file, not a folder: " + normalizeForwardPath(wideToUtf8(winPath));
    return false;
  }
  size_t start = 0;
  if (winPath.size() >= 3 && winPath[1] == L':' && winPath[2] == L'\\') {
    start = 3;
  } else if (winPath.size() >= 2 && winPath[0] == L'\\' && winPath[1] == L'\\') {
    const size_t serverEnd = winPath.find(L'\\', 2);
    if (serverEnd != std::wstring::npos) {
      const size_t shareEnd = winPath.find(L'\\', serverEnd + 1);
      start = (shareEnd == std::wstring::npos) ? winPath.size() : shareEnd + 1;
    }
  }
  for (size_t i = start; i <= winPath.size(); ++i) {
    if ((i == winPath.size() || winPath[i] == L'\\') && i > start) {
      const std::wstring prefix = winPath.substr(0, i);
      WIN32_FILE_ATTRIBUTE_DATA partAttr{};
      if (queryFileAttributes(prefix, partAttr)) {
        if ((partAttr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0) {
          errOut = "Path exists as a file, not a folder: " +
                   normalizeForwardPath(wideToUtf8(prefix));
          return false;
        }
      } else if (!CreateDirectoryW(prefix.c_str(), nullptr)) {
        const DWORD err = GetLastError();
        if (err != ERROR_ALREADY_EXISTS) {
          errOut = formatWin32Error("CreateDirectoryW", wideToUtf8(prefix), err);
          return false;
        }
      }
    }
  }
  return true;
}

bool removeRecursiveW(const std::wstring& winPath, std::string& errOut);

bool clearFolderChildrenW(const std::wstring& winPath, std::string& errOut) {
  WIN32_FIND_DATAW findData{};
  HANDLE hFind = FindFirstFileW((winPath + L"\\*").c_str(), &findData);
  if (hFind == INVALID_HANDLE_VALUE) return true;
  do {
    const std::wstring name(findData.cFileName);
    if (name == L"." || name == L"..") continue;
    if (!removeRecursiveW(winPath + L"\\" + name, errOut)) {
      FindClose(hFind);
      return false;
    }
  } while (FindNextFileW(hFind, &findData) != 0);
  FindClose(hFind);
  return true;
}

bool removeRecursiveW(const std::wstring& winPath, std::string& errOut) {
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (!queryFileAttributes(winPath, attr)) return true;
  if ((attr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0) {
    if (!clearFolderChildrenW(winPath, errOut)) return false;
    if ((attr.dwFileAttributes & FILE_ATTRIBUTE_READONLY) != 0) {
      SetFileAttributesW(winPath.c_str(), attr.dwFileAttributes & ~FILE_ATTRIBUTE_READONLY);
    }
    if (!RemoveDirectoryW(winPath.c_str())) {
      const DWORD err = GetLastError();
      if (err != ERROR_FILE_NOT_FOUND && err != ERROR_PATH_NOT_FOUND) {
        errOut = formatWin32Error("RemoveDirectoryW", wideToUtf8(winPath), err);
        return false;
      }
    }
    return true;
  }
  if ((attr.dwFileAttributes & FILE_ATTRIBUTE_READONLY) != 0) {
    SetFileAttributesW(winPath.c_str(), attr.dwFileAttributes & ~FILE_ATTRIBUTE_READONLY);
  }
  if (!DeleteFileW(winPath.c_str())) {
    const DWORD err = GetLastError();
    if (err != ERROR_FILE_NOT_FOUND && err != ERROR_PATH_NOT_FOUND) {
      errOut = formatWin32Error("DeleteFileW", wideToUtf8(winPath), err);
      return false;
    }
  }
  return true;
}

bool writeAllHandle(HANDLE hFile, const uint8_t* data, size_t len, const std::string& path,
                    std::string& errOut) {
  size_t offset = 0;
  constexpr DWORD kMaxChunk = 1u << 24; // 16 MiB chunks
  while (offset < len) {
    const size_t remaining = len - offset;
    const DWORD toWrite = static_cast<DWORD>(
        remaining > static_cast<size_t>(kMaxChunk) ? kMaxChunk : remaining);
    DWORD written = 0;
    if (!WriteFile(hFile, data + offset, toWrite, &written, nullptr)) {
      errOut = formatWin32Error("WriteFile", path, GetLastError());
      return false;
    }
    if (written == 0) {
      errOut = "WriteFile wrote 0 bytes for \"" + path + "\"";
      return false;
    }
    offset += static_cast<size_t>(written);
  }
  return true;
}

} // namespace

// -----------------------------------------------------------------------------
// Public Win32 FileSystem Operations
// -----------------------------------------------------------------------------

KnownDirs getKnownDirs() {
  KnownDirs dirs;

  // 1. Documents folder via SHGetKnownFolderPath(FOLDERID_Documents)
  PWSTR docsWide = nullptr;
  if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_Documents, KF_FLAG_DEFAULT, nullptr, &docsWide)) &&
      docsWide != nullptr) {
    dirs.documentsPath = normalizeForwardPath(wideToUtf8(docsWide, wcslen(docsWide)));
    CoTaskMemFree(docsWide);
  } else {
    wchar_t profileBuf[MAX_PATH]{};
    const DWORD len = GetEnvironmentVariableW(L"USERPROFILE", profileBuf, MAX_PATH);
    if (len > 0 && len < MAX_PATH) {
      dirs.documentsPath = normalizeForwardPath(wideToUtf8(profileBuf, len) + "/Documents");
    } else {
      dirs.documentsPath = "C:/Documents";
    }
  }
  dirs.externalDocumentsPath = dirs.documentsPath;

  // 2. Temp folder via GetTempPathW
  wchar_t tempBuf[MAX_PATH + 2]{};
  const DWORD tempLen = GetTempPathW(MAX_PATH + 1, tempBuf);
  if (tempLen > 0 && tempLen <= MAX_PATH + 1) {
    dirs.tempPath = normalizeForwardPath(wideToUtf8(tempBuf, tempLen));
  } else {
    dirs.tempPath = dirs.documentsPath + "/Temp";
  }

  // 3. Current app folder via GetModuleFileNameW
  std::wstring modBuf(1024, L'\0');
  DWORD modLen = GetModuleFileNameW(nullptr, &modBuf[0], static_cast<DWORD>(modBuf.size()));
  while (modLen == modBuf.size() && modBuf.size() < 32768) {
    modBuf.resize(modBuf.size() * 2, L'\0');
    modLen = GetModuleFileNameW(nullptr, &modBuf[0], static_cast<DWORD>(modBuf.size()));
  }
  if (modLen > 0 && modLen < modBuf.size()) {
    modBuf.resize(modLen);
    const std::wstring parent = getParentWin32Path(modBuf);
    dirs.currentAppPath = normalizeForwardPath(wideToUtf8(parent.empty() ? modBuf : parent));
  } else {
    dirs.currentAppPath = dirs.documentsPath;
  }

  return dirs;
}

bool fsExists(const std::string& targetPath) {
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  return queryFileAttributes(toWin32Path(targetPath), attr);
}

bool fsIsFolder(const std::string& targetPath) {
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (!queryFileAttributes(toWin32Path(targetPath), attr)) {
    return false;
  }
  return (attr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0;
}

bool fsIsFile(const std::string& targetPath) {
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (!queryFileAttributes(toWin32Path(targetPath), attr)) {
    return false;
  }
  return (attr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0;
}

bool fsEnsureFolder(const std::string& folderPath, std::string& errOut) {
  return ensureFolderRecursiveW(toWin32Path(folderPath), errOut);
}

bool fsEnsureFile(const std::string& filePath, std::string& errOut) {
  const std::wstring winPath = toWin32Path(filePath);
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (queryFileAttributes(winPath, attr)) {
    if ((attr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0) {
      errOut = "Path exists as a folder, not a file: " + normalizeForwardPath(filePath);
      return false;
    }
    return true;
  }

  const std::wstring parent = getParentWin32Path(winPath);
  if (!parent.empty() && !ensureFolderRecursiveW(parent, errOut)) {
    return false;
  }

  HANDLE hFile = CreateFileW(
      winPath.c_str(),
      GENERIC_WRITE,
      FILE_SHARE_READ | FILE_SHARE_WRITE,
      nullptr,
      OPEN_ALWAYS,
      FILE_ATTRIBUTE_NORMAL,
      nullptr);
  if (hFile == INVALID_HANDLE_VALUE) {
    errOut = formatWin32Error("CreateFileW", filePath, GetLastError());
    return false;
  }
  CloseHandle(hFile);
  return true;
}

bool fsReadBytes(const std::string& filePath, std::vector<uint8_t>& outBytes, std::string& errOut) {
  outBytes.clear();
  const std::wstring winPath = toWin32Path(filePath);
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (!queryFileAttributes(winPath, attr) ||
      (attr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0) {
    errOut = "File not found: " + normalizeForwardPath(filePath);
    return false;
  }

  HANDLE hFile = CreateFileW(
      winPath.c_str(),
      GENERIC_READ,
      FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
      nullptr,
      OPEN_EXISTING,
      FILE_ATTRIBUTE_NORMAL,
      nullptr);
  if (hFile == INVALID_HANDLE_VALUE) {
    errOut = formatWin32Error("CreateFileW", filePath, GetLastError());
    return false;
  }

  LARGE_INTEGER fileSize{};
  if (!GetFileSizeEx(hFile, &fileSize) || fileSize.QuadPart < 0) {
    const DWORD err = GetLastError();
    CloseHandle(hFile);
    errOut = formatWin32Error("GetFileSizeEx", filePath, err);
    return false;
  }

  const uint64_t totalSize = static_cast<uint64_t>(fileSize.QuadPart);
  if (totalSize == 0) {
    CloseHandle(hFile);
    return true;
  }

  if (totalSize > static_cast<uint64_t>((std::numeric_limits<size_t>::max)())) {
    CloseHandle(hFile);
    errOut = "File exceeds addressable memory: " + normalizeForwardPath(filePath);
    return false;
  }

  outBytes.resize(static_cast<size_t>(totalSize));
  size_t offset = 0;
  constexpr DWORD kMaxChunk = 1u << 24;
  while (offset < outBytes.size()) {
    const size_t remaining = outBytes.size() - offset;
    const DWORD toRead = static_cast<DWORD>(
        remaining > static_cast<size_t>(kMaxChunk) ? kMaxChunk : remaining);
    DWORD bytesRead = 0;
    if (!ReadFile(hFile, outBytes.data() + offset, toRead, &bytesRead, nullptr)) {
      const DWORD err = GetLastError();
      CloseHandle(hFile);
      outBytes.clear();
      errOut = formatWin32Error("ReadFile", filePath, err);
      return false;
    }
    if (bytesRead == 0) {
      outBytes.resize(offset);
      break;
    }
    offset += static_cast<size_t>(bytesRead);
  }

  CloseHandle(hFile);
  return true;
}

namespace {

bool writeBytesImpl(const std::string& filePath, const uint8_t* data, size_t len, bool append,
                    std::string& errOut) {
  const std::wstring winPath = toWin32Path(filePath);
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (queryFileAttributes(winPath, attr) &&
      (attr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0) {
    errOut = "Path exists as a folder, not a file: " + normalizeForwardPath(filePath);
    return false;
  }
  const std::wstring parent = getParentWin32Path(winPath);
  if (!parent.empty() && !ensureFolderRecursiveW(parent, errOut)) {
    return false;
  }
  HANDLE hFile = CreateFileW(
      winPath.c_str(),
      append ? FILE_APPEND_DATA : GENERIC_WRITE,
      FILE_SHARE_READ,
      nullptr,
      append ? OPEN_ALWAYS : CREATE_ALWAYS,
      FILE_ATTRIBUTE_NORMAL,
      nullptr);
  if (hFile == INVALID_HANDLE_VALUE) {
    errOut = formatWin32Error("CreateFileW", filePath, GetLastError());
    return false;
  }
  const bool ok = (len == 0 || data == nullptr)
                      ? true
                      : writeAllHandle(hFile, data, len, filePath, errOut);
  CloseHandle(hFile);
  return ok;
}

} // namespace

bool fsWriteBytes(const std::string& filePath, const uint8_t* data, size_t len,
                  std::string& errOut) {
  return writeBytesImpl(filePath, data, len, false, errOut);
}

bool fsAppendBytes(const std::string& filePath, const uint8_t* data, size_t len,
                   std::string& errOut) {
  return writeBytesImpl(filePath, data, len, true, errOut);
}

bool fsReadText(const std::string& filePath, std::string& outText, std::string& errOut) {
  std::vector<uint8_t> bytes;
  if (!fsReadBytes(filePath, bytes, errOut)) {
    outText.clear();
    return false;
  }
  outText.assign(reinterpret_cast<const char*>(bytes.data()), bytes.size());
  return true;
}

bool fsWriteText(const std::string& filePath, const std::string& content, std::string& errOut) {
  return fsWriteBytes(
      filePath,
      reinterpret_cast<const uint8_t*>(content.data()),
      content.size(),
      errOut);
}

bool fsAppendText(const std::string& filePath, const std::string& content, std::string& errOut) {
  return fsAppendBytes(
      filePath,
      reinterpret_cast<const uint8_t*>(content.data()),
      content.size(),
      errOut);
}

bool fsCopyFile(const std::string& srcPath, const std::string& destPath, std::string& errOut) {
  const std::wstring srcW = toWin32Path(srcPath);
  WIN32_FILE_ATTRIBUTE_DATA srcAttr{};
  if (!queryFileAttributes(srcW, srcAttr) ||
      (srcAttr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0) {
    errOut = "File not found: " + normalizeForwardPath(srcPath);
    return false;
  }

  const std::wstring dstW = toWin32Path(destPath);
  const std::wstring parent = getParentWin32Path(dstW);
  if (!parent.empty() && !ensureFolderRecursiveW(parent, errOut)) {
    return false;
  }

  if (!CopyFileW(srcW.c_str(), dstW.c_str(), FALSE)) {
    errOut = formatWin32Error("CopyFileW", destPath, GetLastError());
    return false;
  }
  return true;
}

bool fsRename(const std::string& oldPath, const std::string& newPath, std::string& errOut) {
  const std::wstring oldW = toWin32Path(oldPath);
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (!queryFileAttributes(oldW, attr)) {
    errOut = "Entity not found: " + normalizeForwardPath(oldPath);
    return false;
  }

  const std::wstring newW = toWin32Path(newPath);
  const std::wstring parent = getParentWin32Path(newW);
  if (!parent.empty() && !ensureFolderRecursiveW(parent, errOut)) {
    return false;
  }

  if (!MoveFileExW(oldW.c_str(), newW.c_str(),
                   MOVEFILE_REPLACE_EXISTING | MOVEFILE_COPY_ALLOWED)) {
    errOut = formatWin32Error("MoveFileExW", newPath, GetLastError());
    return false;
  }
  return true;
}

bool fsRemove(const std::string& targetPath, std::string& errOut) {
  return removeRecursiveW(toWin32Path(targetPath), errOut);
}

bool fsClearFolder(const std::string& folderPath, std::string& errOut) {
  const std::wstring winPath = toWin32Path(folderPath);
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (!queryFileAttributes(winPath, attr) ||
      (attr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0) {
    return true;
  }
  return clearFolderChildrenW(winPath, errOut);
}

std::vector<FileEntry> fsListEntries(const std::string& folderPath) {
  std::vector<FileEntry> entries;
  const std::wstring winPath = toWin32Path(folderPath);
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (!queryFileAttributes(winPath, attr) ||
      (attr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0) {
    return entries;
  }

  const std::string baseForward = normalizeForwardPath(folderPath);
  const std::string prefix = (!baseForward.empty() && baseForward.back() == '/')
                                 ? baseForward
                                 : (baseForward + "/");

  const std::wstring pattern = winPath + L"\\*";
  WIN32_FIND_DATAW findData{};
  HANDLE hFind = FindFirstFileW(pattern.c_str(), &findData);
  if (hFind == INVALID_HANDLE_VALUE) {
    return entries;
  }

  do {
    const std::wstring nameW(findData.cFileName);
    if (nameW == L"." || nameW == L"..") {
      continue;
    }
    FileEntry entry;
    entry.name = wideToUtf8(nameW);
    entry.path = prefix + entry.name;
    entry.isFolder = (findData.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0;
    entries.push_back(std::move(entry));
  } while (FindNextFileW(hFind, &findData) != 0);

  FindClose(hFind);
  return entries;
}

uint64_t fsGetSize(const std::string& filePath) {
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (!queryFileAttributes(toWin32Path(filePath), attr)) {
    return 0;
  }
  if ((attr.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0) {
    return 0;
  }
  return (static_cast<uint64_t>(attr.nFileSizeHigh) << 32) |
         static_cast<uint64_t>(attr.nFileSizeLow);
}

double fsGetLastModifiedMs(const std::string& targetPath) {
  WIN32_FILE_ATTRIBUTE_DATA attr{};
  if (!queryFileAttributes(toWin32Path(targetPath), attr)) {
    return 0.0;
  }
  ULARGE_INTEGER uli{};
  uli.LowPart = attr.ftLastWriteTime.dwLowDateTime;
  uli.HighPart = attr.ftLastWriteTime.dwHighDateTime;
  constexpr uint64_t kEpochDiff100ns = 116444736000000000ULL;
  if (uli.QuadPart < kEpochDiff100ns) {
    return 0.0;
  }
  return static_cast<double>((uli.QuadPart - kEpochDiff100ns) / 10000ULL);
}

// -----------------------------------------------------------------------------
// N-API Registration: globalThis.__nsWinFs (NativeSyncFsBridge)
// -----------------------------------------------------------------------------

#if defined(NS_WIN32_CORE_HAS_NAPI)
namespace {

bool napiReadUtf8Arg(napi_env env, napi_value val, std::string& out) {
  size_t len = 0;
  if (napi_get_value_string_utf8(env, val, nullptr, 0, &len) != napi_ok) return false;
  out.resize(len);
  size_t copied = 0;
  return len == 0 || napi_get_value_string_utf8(env, val, &out[0], len + 1, &copied) == napi_ok;
}

bool napiReadBytesArg(napi_env env, napi_value val, const uint8_t*& dataOut, size_t& lenOut) {
  dataOut = nullptr;
  lenOut = 0;
  bool flag = false;
  if (napi_is_typedarray(env, val, &flag) == napi_ok && flag) {
    napi_typedarray_type t{};
    void* p = nullptr;
    napi_value ab = nullptr;
    size_t off = 0;
    if (napi_get_typedarray_info(env, val, &t, &lenOut, &p, &ab, &off) == napi_ok) {
      dataOut = static_cast<const uint8_t*>(p);
      return true;
    }
  }
  if (napi_is_buffer(env, val, &flag) == napi_ok && flag) {
    void* p = nullptr;
    if (napi_get_buffer_info(env, val, &p, &lenOut) == napi_ok) {
      dataOut = static_cast<const uint8_t*>(p);
      return true;
    }
  }
  if (napi_is_arraybuffer(env, val, &flag) == napi_ok && flag) {
    void* p = nullptr;
    if (napi_get_arraybuffer_info(env, val, &p, &lenOut) == napi_ok) {
      dataOut = static_cast<const uint8_t*>(p);
      return true;
    }
  }
  return false;
}

napi_value napiUndefined(napi_env env) {
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

template <bool (*Fn)(const std::string&)>
napi_value napiFsBool(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string path;
  const bool result = (argc >= 1 && napiReadUtf8Arg(env, argv[0], path)) ? Fn(path) : false;
  napi_value out = nullptr;
  napi_get_boolean(env, result, &out);
  return out;
}

template <bool (*Fn)(const std::string&, std::string&)>
napi_value napiFsVoidPath(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string path;
  if (argc < 1 || !napiReadUtf8Arg(env, argv[0], path)) {
    napi_throw_type_error(env, nullptr, "Expected string path argument");
    return nullptr;
  }
  std::string err;
  if (!Fn(path, err)) {
    napi_throw_error(env, nullptr, err.c_str());
    return nullptr;
  }
  return napiUndefined(env);
}

template <bool (*Fn)(const std::string&, const std::string&, std::string&)>
napi_value napiFsTwoPaths(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string a, b;
  if (argc < 2 || !napiReadUtf8Arg(env, argv[0], a) || !napiReadUtf8Arg(env, argv[1], b)) {
    napi_throw_type_error(env, nullptr, "Expected two string path arguments");
    return nullptr;
  }
  std::string err;
  if (!Fn(a, b, err)) {
    napi_throw_error(env, nullptr, err.c_str());
    return nullptr;
  }
  return napiUndefined(env);
}

napi_value napiFsReadBytes(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string path;
  if (argc < 1 || !napiReadUtf8Arg(env, argv[0], path)) {
    napi_throw_type_error(env, nullptr, "Expected string path argument");
    return nullptr;
  }
  std::vector<uint8_t> bytes;
  std::string err;
  if (!fsReadBytes(path, bytes, err)) {
    napi_throw_error(env, nullptr, err.c_str());
    return nullptr;
  }
  void* abData = nullptr;
  napi_value ab = nullptr;
  if (napi_create_arraybuffer(env, bytes.size(), &abData, &ab) != napi_ok) return nullptr;
  if (!bytes.empty() && abData != nullptr) std::memcpy(abData, bytes.data(), bytes.size());
  napi_value u8 = nullptr;
  napi_create_typedarray(env, napi_uint8_array, bytes.size(), ab, 0, &u8);
  return u8;
}

template <bool Append>
napi_value napiFsWriteBytesT(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string path;
  const uint8_t* data = nullptr;
  size_t len = 0;
  if (argc < 2 || !napiReadUtf8Arg(env, argv[0], path) ||
      !napiReadBytesArg(env, argv[1], data, len)) {
    napi_throw_type_error(env, nullptr, "Expected (path: string, data: Uint8Array)");
    return nullptr;
  }
  std::string err;
  const bool ok = Append ? fsAppendBytes(path, data, len, err) : fsWriteBytes(path, data, len, err);
  if (!ok) {
    napi_throw_error(env, nullptr, err.c_str());
    return nullptr;
  }
  return napiUndefined(env);
}

napi_value napiFsReadText(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string path, text, err;
  if (argc < 1 || !napiReadUtf8Arg(env, argv[0], path)) {
    napi_throw_type_error(env, nullptr, "Expected string path argument");
    return nullptr;
  }
  if (!fsReadText(path, text, err)) {
    napi_throw_error(env, nullptr, err.c_str());
    return nullptr;
  }
  napi_value out = nullptr;
  napi_create_string_utf8(env, text.data(), text.size(), &out);
  return out;
}

template <bool Append>
napi_value napiFsWriteTextT(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string path, text, err;
  if (argc < 2 || !napiReadUtf8Arg(env, argv[0], path) || !napiReadUtf8Arg(env, argv[1], text)) {
    napi_throw_type_error(env, nullptr, "Expected (path: string, content: string)");
    return nullptr;
  }
  const bool ok = Append ? fsAppendText(path, text, err) : fsWriteText(path, text, err);
  if (!ok) {
    napi_throw_error(env, nullptr, err.c_str());
    return nullptr;
  }
  return napiUndefined(env);
}

napi_value napiFsListEntries(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string path;
  const std::vector<FileEntry> entries =
      (argc >= 1 && napiReadUtf8Arg(env, argv[0], path)) ? fsListEntries(path)
                                                         : std::vector<FileEntry>{};
  napi_value arr = nullptr;
  napi_create_array_with_length(env, entries.size(), &arr);
  for (size_t i = 0; i < entries.size(); ++i) {
    napi_value item = nullptr, nameV = nullptr, pathV = nullptr, isFolderV = nullptr;
    napi_create_object(env, &item);
    napi_create_string_utf8(env, entries[i].name.data(), entries[i].name.size(), &nameV);
    napi_create_string_utf8(env, entries[i].path.data(), entries[i].path.size(), &pathV);
    napi_get_boolean(env, entries[i].isFolder, &isFolderV);
    napi_set_named_property(env, item, "name", nameV);
    napi_set_named_property(env, item, "path", pathV);
    napi_set_named_property(env, item, "isFolder", isFolderV);
    napi_set_element(env, arr, static_cast<uint32_t>(i), item);
  }
  return arr;
}

template <bool LastModified>
napi_value napiFsMetric(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string path;
  double val = 0.0;
  if (argc >= 1 && napiReadUtf8Arg(env, argv[0], path)) {
    val = LastModified ? fsGetLastModifiedMs(path) : static_cast<double>(fsGetSize(path));
  }
  napi_value out = nullptr;
  napi_create_double(env, val, &out);
  return out;
}

} // namespace

napi_status nsRegisterWin32FileSystem(napi_env env, napi_value global) {
  napi_value fsObj = nullptr;
  napi_status st = napi_create_object(env, &fsObj);
  if (st != napi_ok) return st;

  const KnownDirs dirs = getKnownDirs();
  napi_value docsV = nullptr, extDocsV = nullptr, tempV = nullptr, appV = nullptr;
  napi_create_string_utf8(env, dirs.documentsPath.data(), dirs.documentsPath.size(), &docsV);
  napi_create_string_utf8(
      env, dirs.externalDocumentsPath.data(), dirs.externalDocumentsPath.size(), &extDocsV);
  napi_create_string_utf8(env, dirs.tempPath.data(), dirs.tempPath.size(), &tempV);
  napi_create_string_utf8(env, dirs.currentAppPath.data(), dirs.currentAppPath.size(), &appV);

  const napi_property_descriptor props[] = {
      {"documentsPath", nullptr, nullptr, nullptr, nullptr, docsV, napi_enumerable, nullptr},
      {"externalDocumentsPath", nullptr, nullptr, nullptr, nullptr, extDocsV, napi_enumerable, nullptr},
      {"tempPath", nullptr, nullptr, nullptr, nullptr, tempV, napi_enumerable, nullptr},
      {"currentAppPath", nullptr, nullptr, nullptr, nullptr, appV, napi_enumerable, nullptr},
      {"exists", nullptr, &napiFsBool<&fsExists>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"isFolder", nullptr, &napiFsBool<&fsIsFolder>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"isFile", nullptr, &napiFsBool<&fsIsFile>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"ensureFolder", nullptr, &napiFsVoidPath<&fsEnsureFolder>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"ensureFile", nullptr, &napiFsVoidPath<&fsEnsureFile>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"readBytes", nullptr, &napiFsReadBytes, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"writeBytes", nullptr, &napiFsWriteBytesT<false>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"appendBytes", nullptr, &napiFsWriteBytesT<true>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"readText", nullptr, &napiFsReadText, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"writeText", nullptr, &napiFsWriteTextT<false>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"appendText", nullptr, &napiFsWriteTextT<true>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"copyFile", nullptr, &napiFsTwoPaths<&fsCopyFile>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"rename", nullptr, &napiFsTwoPaths<&fsRename>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"remove", nullptr, &napiFsVoidPath<&fsRemove>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"clearFolder", nullptr, &napiFsVoidPath<&fsClearFolder>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"listEntries", nullptr, &napiFsListEntries, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"getSize", nullptr, &napiFsMetric<false>, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"getLastModified", nullptr, &napiFsMetric<true>, nullptr, nullptr, nullptr, napi_default, nullptr},
  };

  st = napi_define_properties(env, fsObj, sizeof(props) / sizeof(props[0]), props);
  if (st != napi_ok) return st;
  return napi_set_named_property(env, global, "__nsWinFs", fsObj);
}
#endif

} // namespace ns::core::win32

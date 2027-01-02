#include "ns_image_cache_ndk.h"

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <sstream>

#if defined(_WIN32)
#include <io.h>
#include <process.h>
#else
#include <fcntl.h>
#include <unistd.h>
#endif

namespace ns::imagecache {

namespace {

constexpr uint64_t kFnvOffsetBasis64 = 14695981039346656037ull;
constexpr uint64_t kFnvPrime64 = 1099511628211ull;

inline uint16_t readBe16(const uint8_t* p) noexcept {
  return static_cast<uint16_t>((static_cast<uint16_t>(p[0]) << 8) | p[1]);
}
inline uint32_t readBe32(const uint8_t* p) noexcept {
  return (static_cast<uint32_t>(p[0]) << 24) | (static_cast<uint32_t>(p[1]) << 16) |
         (static_cast<uint32_t>(p[2]) << 8) | static_cast<uint32_t>(p[3]);
}
inline uint16_t readLe16(const uint8_t* p) noexcept {
  return static_cast<uint16_t>(p[0] | (static_cast<uint16_t>(p[1]) << 8));
}
inline uint32_t readLe24(const uint8_t* p) noexcept {
  return static_cast<uint32_t>(p[0]) | (static_cast<uint32_t>(p[1]) << 8) |
         (static_cast<uint32_t>(p[2]) << 16);
}
inline uint32_t readLe32(const uint8_t* p) noexcept {
  return static_cast<uint32_t>(p[0]) | (static_cast<uint32_t>(p[1]) << 8) |
         (static_cast<uint32_t>(p[2]) << 16) | (static_cast<uint32_t>(p[3]) << 24);
}

inline ImageHeaderInfo finalizeDimensions(
  ImageFormat fmt, uint32_t w, uint32_t h, const ImageValidationLimits& limits
) noexcept {
  ImageHeaderInfo info{false, fmt, w, h, ValidationError::None};
  if (w == 0u || h == 0u) { info.error = ValidationError::ZeroDimensions; return info; }
  if (w > limits.maxDimension || h > limits.maxDimension) {
    info.error = ValidationError::DimensionExceeded;
    return info;
  }
  if (static_cast<uint64_t>(w) * static_cast<uint64_t>(h) > limits.maxPixels) {
    info.error = ValidationError::PixelBudgetExceeded;
    return info;
  }
  info.valid = true;
  return info;
}

ImageHeaderInfo parsePng(const uint8_t* d, size_t len, const ImageValidationLimits& lim) noexcept {
  if (len < 24u) return {false, ImageFormat::Png, 0, 0, ValidationError::TruncatedHeader};
  if (readBe32(d + 8) < 13u || std::memcmp(d + 12, "IHDR", 4) != 0) {
    return {false, ImageFormat::Png, 0, 0, ValidationError::CorruptHeader};
  }
  return finalizeDimensions(ImageFormat::Png, readBe32(d + 16), readBe32(d + 20), lim);
}

ImageHeaderInfo parseGif(const uint8_t* d, size_t len, const ImageValidationLimits& lim) noexcept {
  if (len < 10u) return {false, ImageFormat::Gif, 0, 0, ValidationError::TruncatedHeader};
  return finalizeDimensions(ImageFormat::Gif, readLe16(d + 6), readLe16(d + 8), lim);
}

ImageHeaderInfo parseWebp(const uint8_t* d, size_t len, const ImageValidationLimits& lim) noexcept {
  if (len < 16u) return {false, ImageFormat::Webp, 0, 0, ValidationError::TruncatedHeader};
  const uint8_t* chunk = d + 12;
  if (std::memcmp(chunk, "VP8 ", 4) == 0) {
    if (len < 30u) return {false, ImageFormat::Webp, 0, 0, ValidationError::TruncatedHeader};
    if (d[23] != 0x9du || d[24] != 0x01u || d[25] != 0x2au) {
      return {false, ImageFormat::Webp, 0, 0, ValidationError::CorruptHeader};
    }
    return finalizeDimensions(
      ImageFormat::Webp, readLe16(d + 26) & 0x3fffu, readLe16(d + 28) & 0x3fffu, lim
    );
  }
  if (std::memcmp(chunk, "VP8L", 4) == 0) {
    if (len < 25u) return {false, ImageFormat::Webp, 0, 0, ValidationError::TruncatedHeader};
    if (d[20] != 0x2fu) return {false, ImageFormat::Webp, 0, 0, ValidationError::CorruptHeader};
    const uint32_t bits = readLe32(d + 21);
    return finalizeDimensions(
      ImageFormat::Webp, (bits & 0x3fffu) + 1u, ((bits >> 14) & 0x3fffu) + 1u, lim
    );
  }
  if (std::memcmp(chunk, "VP8X", 4) == 0) {
    if (len < 30u) return {false, ImageFormat::Webp, 0, 0, ValidationError::TruncatedHeader};
    return finalizeDimensions(
      ImageFormat::Webp, readLe24(d + 24) + 1u, readLe24(d + 27) + 1u, lim
    );
  }
  return {false, ImageFormat::Webp, 0, 0, ValidationError::CorruptHeader};
}

bool isJpegSofMarker(uint8_t m) noexcept {
  switch (m) {
    case 0xc0: case 0xc1: case 0xc2: case 0xc3:
    case 0xc5: case 0xc6: case 0xc7:
    case 0xc9: case 0xca: case 0xcb:
    case 0xcd: case 0xce: case 0xcf:
      return true;
    default:
      return false;
  }
}

ImageHeaderInfo parseJpeg(const uint8_t* d, size_t len, const ImageValidationLimits& lim) noexcept {
  if (len < 4u) return {false, ImageFormat::Jpeg, 0, 0, ValidationError::TruncatedHeader};
  size_t pos = 2u;
  while (pos < len) {
    if (d[pos] != 0xffu) return {false, ImageFormat::Jpeg, 0, 0, ValidationError::CorruptHeader};
    while (pos < len && d[pos] == 0xffu) ++pos;
    if (pos >= len) return {false, ImageFormat::Jpeg, 0, 0, ValidationError::TruncatedHeader};
    const uint8_t marker = d[pos++];
    if (marker == 0x00u || marker == 0x01u || (marker >= 0xd0u && marker <= 0xd8u)) continue;
    if (marker == 0xd9u || marker == 0xdau) {
      return {false, ImageFormat::Jpeg, 0, 0, ValidationError::CorruptHeader};
    }
    if (pos + 2u > len) return {false, ImageFormat::Jpeg, 0, 0, ValidationError::TruncatedHeader};
    const uint16_t segLen = readBe16(d + pos);
    if (segLen < 2u) return {false, ImageFormat::Jpeg, 0, 0, ValidationError::CorruptHeader};
    if (pos + segLen > len) return {false, ImageFormat::Jpeg, 0, 0, ValidationError::TruncatedHeader};
    if (isJpegSofMarker(marker)) {
      if (segLen < 7u || pos + 7u > len) {
        return {false, ImageFormat::Jpeg, 0, 0, ValidationError::CorruptHeader};
      }
      return finalizeDimensions(ImageFormat::Jpeg, readBe16(d + pos + 5), readBe16(d + pos + 3), lim);
    }
    pos += segLen;
  }
  return {false, ImageFormat::Jpeg, 0, 0, ValidationError::TruncatedHeader};
}

uint64_t currentPid() noexcept {
#if defined(_WIN32)
  return static_cast<uint64_t>(_getpid());
#else
  return static_cast<uint64_t>(::getpid());
#endif
}

std::string hexEncode(const std::string& input) {
  static constexpr char kHex[] = "0123456789abcdef";
  std::string out;
  out.reserve(input.size() * 2u);
  for (unsigned char c : input) {
    out.push_back(kHex[(c >> 4) & 0x0fu]);
    out.push_back(kHex[c & 0x0fu]);
  }
  return out;
}

bool hexDecode(std::string_view hex, std::string& out) {
  if ((hex.size() & 1u) != 0u) return false;
  out.clear();
  out.reserve(hex.size() / 2u);
  auto nibble = [](char c) -> int {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return 10 + (c - 'a');
    if (c >= 'A' && c <= 'F') return 10 + (c - 'A');
    return -1;
  };
  for (size_t i = 0; i < hex.size(); i += 2u) {
    const int hi = nibble(hex[i]);
    const int lo = nibble(hex[i + 1u]);
    if (hi < 0 || lo < 0) return false;
    out.push_back(static_cast<char>((hi << 4) | lo));
  }
  return true;
}

template <typename NodeT>
void listAttachFront(NodeT*& head, NodeT*& tail, NodeT* node) noexcept {
  node->prev = nullptr;
  node->next = head;
  if (head) head->prev = node;
  else tail = node;
  head = node;
}

template <typename NodeT>
void listDetach(NodeT*& head, NodeT*& tail, NodeT* node) noexcept {
  if (node->prev) node->prev->next = node->next;
  else head = node->next;
  if (node->next) node->next->prev = node->prev;
  else tail = node->prev;
  node->prev = nullptr;
  node->next = nullptr;
}

} // namespace

// ============================================================================
// FNV-1a 64-bit & Image Header Validator
// ============================================================================

uint64_t fnv1a64(std::string_view key) noexcept {
  uint64_t hash = kFnvOffsetBasis64;
  for (unsigned char c : key) {
    hash ^= static_cast<uint64_t>(c);
    hash *= kFnvPrime64;
  }
  return hash;
}

std::string fnv1a64Hex(std::string_view key) {
  static constexpr char kHex[] = "0123456789abcdef";
  const uint64_t h = fnv1a64(key);
  std::string out(16u, '0');
  for (int i = 15; i >= 0; --i) {
    out[static_cast<size_t>(i)] = kHex[(h >> ((15 - i) * 4)) & 0x0full];
  }
  return out;
}

ImageHeaderInfo validateImageHeader(
  const uint8_t* data, size_t len, const ImageValidationLimits& limits
) noexcept {
  if (!data || len == 0u) return {false, ImageFormat::Unknown, 0, 0, ValidationError::EmptyInput};
  if (len >= 8u && data[0] == 0x89u && data[1] == 0x50u && data[2] == 0x4eu && data[3] == 0x47u &&
      data[4] == 0x0du && data[5] == 0x0au && data[6] == 0x1au && data[7] == 0x0au) {
    return parsePng(data, len, limits);
  }
  if (len >= 2u && data[0] == 0xffu && data[1] == 0xd8u) return parseJpeg(data, len, limits);
  if (len >= 12u && std::memcmp(data, "RIFF", 4) == 0 && std::memcmp(data + 8, "WEBP", 4) == 0) {
    return parseWebp(data, len, limits);
  }
  if (len >= 6u && (std::memcmp(data, "GIF87a", 6) == 0 || std::memcmp(data, "GIF89a", 6) == 0)) {
    return parseGif(data, len, limits);
  }
  return {false, ImageFormat::Unknown, 0, 0, ValidationError::UnsupportedFormat};
}

// ============================================================================
// MemoryLruCache
// ============================================================================

MemoryLruCache::MemoryLruCache(size_t maxBytes) : maxBytes_(std::max<size_t>(1u, maxBytes)) {}

MemoryLruCache::~MemoryLruCache() {
  std::lock_guard<std::mutex> lock(mu_);
  freeAllNodesLocked();
}

void MemoryLruCache::attachFront(Node* node) noexcept { listAttachFront(head_, tail_, node); }
void MemoryLruCache::detach(Node* node) noexcept { listDetach(head_, tail_, node); }

void MemoryLruCache::evictTailLocked() noexcept {
  if (!tail_) return;
  Node* victim = tail_;
  detach(victim);
  map_.erase(victim->key);
  const size_t sz = victim->data.size();
  currentBytes_ = (sz <= currentBytes_) ? (currentBytes_ - sz) : 0u;
  ++evictions_;
  delete victim;
}

void MemoryLruCache::freeAllNodesLocked() noexcept {
  for (Node* cur = head_; cur != nullptr;) {
    Node* next = cur->next;
    delete cur;
    cur = next;
  }
  head_ = tail_ = nullptr;
  map_.clear();
  currentBytes_ = 0;
}

bool MemoryLruCache::put(const std::string& key, std::vector<uint8_t> data) {
  if (key.empty() || data.empty() || data.size() > maxBytes_) return false;
  std::lock_guard<std::mutex> lock(mu_);
  auto it = map_.find(key);
  if (it != map_.end()) {
    Node* node = it->second;
    const size_t oldSz = node->data.size();
    currentBytes_ = (oldSz <= currentBytes_) ? (currentBytes_ - oldSz) : 0u;
    node->data = std::move(data);
    currentBytes_ += node->data.size();
    detach(node);
    attachFront(node);
  } else {
    auto* node = new Node{key, std::move(data), nullptr, nullptr};
    currentBytes_ += node->data.size();
    map_.emplace(node->key, node);
    attachFront(node);
  }
  while (currentBytes_ > maxBytes_ && tail_) evictTailLocked();
  return true;
}

bool MemoryLruCache::get(const std::string& key, std::vector<uint8_t>& outData) {
  std::lock_guard<std::mutex> lock(mu_);
  auto it = map_.find(key);
  if (it == map_.end()) { ++misses_; return false; }
  Node* node = it->second;
  detach(node);
  attachFront(node);
  outData = node->data;
  ++hits_;
  return true;
}

bool MemoryLruCache::contains(const std::string& key) const {
  std::lock_guard<std::mutex> lock(mu_);
  return map_.find(key) != map_.end();
}

bool MemoryLruCache::erase(const std::string& key) {
  std::lock_guard<std::mutex> lock(mu_);
  auto it = map_.find(key);
  if (it == map_.end()) return false;
  Node* node = it->second;
  detach(node);
  map_.erase(it);
  const size_t sz = node->data.size();
  currentBytes_ = (sz <= currentBytes_) ? (currentBytes_ - sz) : 0u;
  delete node;
  return true;
}

void MemoryLruCache::clear() {
  std::lock_guard<std::mutex> lock(mu_);
  freeAllNodesLocked();
}

size_t MemoryLruCache::currentBytes() const {
  std::lock_guard<std::mutex> lock(mu_);
  return currentBytes_;
}

size_t MemoryLruCache::entryCount() const {
  std::lock_guard<std::mutex> lock(mu_);
  return map_.size();
}

MemoryLruStats MemoryLruCache::stats() const {
  std::lock_guard<std::mutex> lock(mu_);
  return {currentBytes_, maxBytes_, map_.size(), hits_, misses_, evictions_};
}

// ============================================================================
// DiskLruCache
// ============================================================================

DiskLruCache::DiskLruCache(std::string cacheDir, size_t maxBytes)
  : cacheDir_(std::move(cacheDir)), maxBytes_(std::max<size_t>(1u, maxBytes)) {
  if (!cacheDir_.empty()) {
    std::error_code ec;
    std::filesystem::create_directories(cacheDir_, ec);
    std::lock_guard<std::mutex> lock(mu_);
    loadIndexLocked();
  }
}

DiskLruCache::~DiskLruCache() {
  std::lock_guard<std::mutex> lock(mu_);
  freeAllNodesLocked();
}

void DiskLruCache::attachFront(DiskNode* node) noexcept { listAttachFront(head_, tail_, node); }
void DiskLruCache::detach(DiskNode* node) noexcept { listDetach(head_, tail_, node); }

void DiskLruCache::freeAllNodesLocked() noexcept {
  for (DiskNode* cur = head_; cur != nullptr;) {
    DiskNode* next = cur->next;
    delete cur;
    cur = next;
  }
  head_ = tail_ = nullptr;
  map_.clear();
  currentBytes_ = 0;
}

std::string DiskLruCache::makeFilenameForKey(const std::string& key) const {
  return fnv1a64Hex(key) + "_" + std::to_string(key.size()) + ".img";
}

bool DiskLruCache::writeFileAtomic(const std::string& finalPath, const uint8_t* data, size_t len) {
  const std::string tmpPath =
    finalPath + ".tmp." + std::to_string(currentPid()) + "." + std::to_string(++tmpSeq_);
  {
    std::ofstream ofs(tmpPath, std::ios::binary | std::ios::trunc);
    if (!ofs.is_open()) return false;
    if (len > 0u) ofs.write(reinterpret_cast<const char*>(data), static_cast<std::streamsize>(len));
    ofs.flush();
    if (!ofs.good()) {
      ofs.close();
      std::error_code ec;
      std::filesystem::remove(tmpPath, ec);
      return false;
    }
  }
#if !defined(_WIN32)
  if (const int fd = ::open(tmpPath.c_str(), O_RDONLY); fd >= 0) {
    (void)::fsync(fd);
    ::close(fd);
  }
#endif
  if (std::rename(tmpPath.c_str(), finalPath.c_str()) != 0) {
    std::error_code ec;
    std::filesystem::rename(tmpPath, finalPath, ec);
    if (ec) { std::filesystem::remove(tmpPath, ec); return false; }
  }
  return true;
}

void DiskLruCache::evictTailLocked() {
  if (!tail_) return;
  DiskNode* victim = tail_;
  detach(victim);
  map_.erase(victim->key);
  currentBytes_ = (victim->sizeBytes <= currentBytes_) ? (currentBytes_ - victim->sizeBytes) : 0u;
  std::error_code ec;
  std::filesystem::remove(std::filesystem::path(cacheDir_) / victim->filename, ec);
  ++evictions_;
  delete victim;
}

void DiskLruCache::loadIndexLocked() {
  std::ifstream ifs(std::filesystem::path(cacheDir_) / "index.nsidx");
  if (!ifs.is_open()) return;
  struct Row { std::string key; std::string filename; size_t sizeBytes; };
  std::vector<Row> rows;
  std::string line;
  while (std::getline(ifs, line)) {
    if (line.empty()) continue;
    std::istringstream iss(line);
    std::string keyHex;
    std::string filename;
    size_t declaredSize = 0;
    if (!(iss >> keyHex >> filename >> declaredSize)) continue;
    std::string key;
    if (!hexDecode(keyHex, key) || key.empty()) continue;
    const auto fullPath = std::filesystem::path(cacheDir_) / filename;
    std::error_code ec;
    if (!std::filesystem::is_regular_file(fullPath, ec)) continue;
    const uintmax_t actualSize = std::filesystem::file_size(fullPath, ec);
    if (ec || actualSize == 0u || actualSize > maxBytes_) continue;
    rows.push_back({std::move(key), std::move(filename), static_cast<size_t>(actualSize)});
  }
  for (auto it = rows.rbegin(); it != rows.rend(); ++it) {
    if (map_.find(it->key) != map_.end()) continue;
    auto* node = new DiskNode{it->key, it->filename, it->sizeBytes, nullptr, nullptr};
    currentBytes_ += node->sizeBytes;
    map_.emplace(node->key, node);
    attachFront(node);
  }
  while (currentBytes_ > maxBytes_ && tail_) evictTailLocked();
}

bool DiskLruCache::persistIndexLocked() {
  if (cacheDir_.empty()) return false;
  std::ostringstream oss;
  for (DiskNode* cur = head_; cur != nullptr; cur = cur->next) {
    oss << hexEncode(cur->key) << ' ' << cur->filename << ' ' << cur->sizeBytes << '\n';
  }
  const std::string content = oss.str();
  return writeFileAtomic(
    (std::filesystem::path(cacheDir_) / "index.nsidx").string(),
    reinterpret_cast<const uint8_t*>(content.data()),
    content.size()
  );
}

bool DiskLruCache::put(const std::string& key, const uint8_t* data, size_t len) {
  if (cacheDir_.empty() || key.empty() || !data || len == 0u || len > maxBytes_) return false;
  std::lock_guard<std::mutex> lock(mu_);
  const std::string filename = makeFilenameForKey(key);
  const std::string fullPath = (std::filesystem::path(cacheDir_) / filename).string();
  if (!writeFileAtomic(fullPath, data, len)) return false;

  auto it = map_.find(key);
  if (it != map_.end()) {
    DiskNode* node = it->second;
    currentBytes_ = (node->sizeBytes <= currentBytes_) ? (currentBytes_ - node->sizeBytes) : 0u;
    node->filename = filename;
    node->sizeBytes = len;
    currentBytes_ += len;
    detach(node);
    attachFront(node);
  } else {
    auto* node = new DiskNode{key, filename, len, nullptr, nullptr};
    currentBytes_ += len;
    map_.emplace(node->key, node);
    attachFront(node);
  }
  while (currentBytes_ > maxBytes_ && tail_) evictTailLocked();
  (void)persistIndexLocked();
  return true;
}

bool DiskLruCache::get(const std::string& key, std::vector<uint8_t>& outData) {
  std::lock_guard<std::mutex> lock(mu_);
  auto it = map_.find(key);
  if (it == map_.end()) { ++misses_; return false; }
  DiskNode* node = it->second;
  std::ifstream ifs(std::filesystem::path(cacheDir_) / node->filename, std::ios::binary | std::ios::ate);
  if (!ifs.is_open()) {
    detach(node);
    map_.erase(it);
    currentBytes_ = (node->sizeBytes <= currentBytes_) ? (currentBytes_ - node->sizeBytes) : 0u;
    delete node;
    (void)persistIndexLocked();
    ++misses_;
    return false;
  }
  const std::streamsize sz = ifs.tellg();
  if (sz <= 0) { ++misses_; return false; }
  ifs.seekg(0, std::ios::beg);
  outData.resize(static_cast<size_t>(sz));
  if (!ifs.read(reinterpret_cast<char*>(outData.data()), sz)) {
    outData.clear();
    ++misses_;
    return false;
  }
  detach(node);
  attachFront(node);
  ++hits_;
  return true;
}

std::optional<std::string> DiskLruCache::getFilePath(const std::string& key) {
  std::lock_guard<std::mutex> lock(mu_);
  auto it = map_.find(key);
  if (it == map_.end()) return std::nullopt;
  const auto fullPath = std::filesystem::path(cacheDir_) / it->second->filename;
  std::error_code ec;
  return std::filesystem::is_regular_file(fullPath, ec)
    ? std::optional<std::string>(fullPath.string())
    : std::nullopt;
}

bool DiskLruCache::contains(const std::string& key) const {
  std::lock_guard<std::mutex> lock(mu_);
  auto it = map_.find(key);
  if (it == map_.end()) return false;
  std::error_code ec;
  return std::filesystem::is_regular_file(std::filesystem::path(cacheDir_) / it->second->filename, ec);
}

bool DiskLruCache::erase(const std::string& key) {
  std::lock_guard<std::mutex> lock(mu_);
  auto it = map_.find(key);
  if (it == map_.end()) return false;
  DiskNode* node = it->second;
  detach(node);
  map_.erase(it);
  currentBytes_ = (node->sizeBytes <= currentBytes_) ? (currentBytes_ - node->sizeBytes) : 0u;
  std::error_code ec;
  std::filesystem::remove(std::filesystem::path(cacheDir_) / node->filename, ec);
  delete node;
  (void)persistIndexLocked();
  return true;
}

void DiskLruCache::clear() {
  std::lock_guard<std::mutex> lock(mu_);
  std::error_code ec;
  for (DiskNode* cur = head_; cur != nullptr; cur = cur->next) {
    std::filesystem::remove(std::filesystem::path(cacheDir_) / cur->filename, ec);
  }
  freeAllNodesLocked();
  if (!cacheDir_.empty()) {
    std::filesystem::remove(std::filesystem::path(cacheDir_) / "index.nsidx", ec);
  }
}

size_t DiskLruCache::currentBytes() const {
  std::lock_guard<std::mutex> lock(mu_);
  return currentBytes_;
}

size_t DiskLruCache::entryCount() const {
  std::lock_guard<std::mutex> lock(mu_);
  return map_.size();
}

DiskLruStats DiskLruCache::stats() const {
  std::lock_guard<std::mutex> lock(mu_);
  return {currentBytes_, maxBytes_, map_.size(), hits_, misses_, evictions_};
}

// ============================================================================
// Combined Two-Tier ImageCacheNdk + Zero-JNI C ABI
// ============================================================================

ImageCacheNdk::ImageCacheNdk(
  std::string cacheDir, size_t maxMemoryBytes, size_t maxDiskBytes, ImageValidationLimits limits
) : memory_(maxMemoryBytes), disk_(std::move(cacheDir), maxDiskBytes), limits_(limits) {}

bool ImageCacheNdk::putValidated(
  const std::string& url, const uint8_t* data, size_t len, ImageHeaderInfo* outInfo
) {
  const ImageHeaderInfo info = validateImageHeader(data, len, limits_);
  if (outInfo) *outInfo = info;
  if (!info.valid) {
    std::lock_guard<std::mutex> lock(rejectedMu_);
    ++rejectedPayloads_;
    return false;
  }
  const bool diskOk = disk_.put(url, data, len);
  const bool memOk = memory_.put(url, std::vector<uint8_t>(data, data + len));
  return diskOk || memOk;
}

ImageCacheNdk::HitSource ImageCacheNdk::get(const std::string& url, std::vector<uint8_t>& outData) {
  if (memory_.get(url, outData)) return HitSource::Memory;
  if (disk_.get(url, outData)) {
    (void)memory_.put(url, outData);
    return HitSource::Disk;
  }
  return HitSource::Miss;
}

bool ImageCacheNdk::contains(const std::string& url) const {
  return memory_.contains(url) || disk_.contains(url);
}

std::optional<std::string> ImageCacheNdk::getDiskPath(const std::string& url) {
  return disk_.getFilePath(url);
}

bool ImageCacheNdk::erase(const std::string& url) {
  return memory_.erase(url) || disk_.erase(url);
}

void ImageCacheNdk::clearMemory() { memory_.clear(); }

void ImageCacheNdk::clearAll() {
  memory_.clear();
  disk_.clear();
  std::lock_guard<std::mutex> lock(rejectedMu_);
  rejectedPayloads_ = 0;
}

NdkCacheStats ImageCacheNdk::stats() const {
  const MemoryLruStats ms = memory_.stats();
  const DiskLruStats ds = disk_.stats();
  std::lock_guard<std::mutex> lock(rejectedMu_);
  return {
    ms.currentBytes, ms.entryCount, ds.diskBytes, ds.diskFiles,
    ms.hits, ds.hits, ds.misses, rejectedPayloads_,
  };
}

} // namespace ns::imagecache

struct NsImageCacheHandle {
  ns::imagecache::ImageCacheNdk cache;
  NsImageCacheHandle(std::string dir, size_t memBytes, size_t diskBytes)
    : cache(std::move(dir), memBytes, diskBytes) {}
};

extern "C" {

uint64_t ns_imgcache_fnv1a64(const char* key, size_t len) {
  return key ? ns::imagecache::fnv1a64(std::string_view(key, len)) : ns::imagecache::fnv1a64({});
}

NsImageHeaderC ns_imgcache_validate_header(
  const uint8_t* data, size_t len, uint32_t maxDimension, uint64_t maxPixels
) {
  ns::imagecache::ImageValidationLimits lim;
  if (maxDimension > 0u) lim.maxDimension = maxDimension;
  if (maxPixels > 0u) lim.maxPixels = maxPixels;
  const auto info = ns::imagecache::validateImageHeader(data, len, lim);
  return {
    static_cast<uint8_t>(info.valid ? 1u : 0u),
    static_cast<uint8_t>(info.format),
    static_cast<uint8_t>(info.error),
    0u,
    info.width,
    info.height,
  };
}

NsImageCacheHandle* ns_imgcache_create(const char* cacheDir, size_t maxMem, size_t maxDisk) {
  return new NsImageCacheHandle(cacheDir ? std::string(cacheDir) : std::string(), maxMem, maxDisk);
}
void ns_imgcache_destroy(NsImageCacheHandle* h) { delete h; }
int ns_imgcache_put(NsImageCacheHandle* h, const char* url, const uint8_t* data, size_t len) {
  return (h && url && h->cache.putValidated(url, data, len)) ? 1 : 0;
}
int ns_imgcache_contains(const NsImageCacheHandle* h, const char* url) {
  return (h && url && h->cache.contains(url)) ? 1 : 0;
}
int ns_imgcache_delete(NsImageCacheHandle* h, const char* url) {
  return (h && url && h->cache.erase(url)) ? 1 : 0;
}
void ns_imgcache_clear_memory(NsImageCacheHandle* h) { if (h) h->cache.clearMemory(); }
void ns_imgcache_clear_all(NsImageCacheHandle* h) { if (h) h->cache.clearAll(); }
NsImageCacheStatsC ns_imgcache_get_stats(const NsImageCacheHandle* h) {
  if (!h) return {0, 0, 0, 0, 0, 0, 0, 0};
  const auto s = h->cache.stats();
  return {s.memoryBytes, s.memoryEntries, s.diskBytes, s.diskFiles, s.memoryHits, s.diskHits, s.misses, s.rejectedPayloads};
}

} // extern "C"

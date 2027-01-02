#pragma once

#include <cstddef>
#include <cstdint>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace ns::imagecache {

// ============================================================================
// Constants & Validation Limits
// ============================================================================

inline constexpr uint32_t kDefaultMaxImageDimension = 8192u;
inline constexpr uint64_t kDefaultMaxImagePixels = 64000000ull; // 64 MP
inline constexpr size_t kDefaultMaxMemoryBytes = 64u * 1024u * 1024u;
inline constexpr size_t kDefaultMaxDiskBytes = 128u * 1024u * 1024u;

enum class ImageFormat : uint8_t {
  Unknown = 0,
  Png = 1,
  Jpeg = 2,
  Webp = 3,
  Gif = 4,
};

enum class ValidationError : uint8_t {
  None = 0,
  EmptyInput = 1,
  UnsupportedFormat = 2,
  TruncatedHeader = 3,
  CorruptHeader = 4,
  ZeroDimensions = 5,
  DimensionExceeded = 6,
  PixelBudgetExceeded = 7,
};

struct ImageValidationLimits {
  uint32_t maxDimension = kDefaultMaxImageDimension;
  uint64_t maxPixels = kDefaultMaxImagePixels;
};

struct ImageHeaderInfo {
  bool valid = false;
  ImageFormat format = ImageFormat::Unknown;
  uint32_t width = 0;
  uint32_t height = 0;
  ValidationError error = ValidationError::EmptyInput;

  [[nodiscard]] uint64_t pixelCount() const noexcept {
    return static_cast<uint64_t>(width) * static_cast<uint64_t>(height);
  }
};

// ============================================================================
// Fast FNV-1a 64-bit URL Key Hasher
// ============================================================================

[[nodiscard]] uint64_t fnv1a64(std::string_view key) noexcept;
[[nodiscard]] std::string fnv1a64Hex(std::string_view key);

struct Fnv1aStringHash {
  using is_transparent = void;

  [[nodiscard]] size_t operator()(std::string_view sv) const noexcept {
    return static_cast<size_t>(fnv1a64(sv));
  }

  [[nodiscard]] size_t operator()(const std::string& s) const noexcept {
    return static_cast<size_t>(fnv1a64(s));
  }
};

// ============================================================================
// Safe Binary Header Parser & Decompression-Bomb Validator
// ============================================================================

[[nodiscard]] ImageHeaderInfo validateImageHeader(
  const uint8_t* data,
  size_t len,
  const ImageValidationLimits& limits = ImageValidationLimits{}
) noexcept;

// ============================================================================
// Thread-Safe O(1) Doubly-Linked LRU Memory Cache
// ============================================================================

struct MemoryLruStats {
  size_t currentBytes = 0;
  size_t maxBytes = 0;
  size_t entryCount = 0;
  uint64_t hits = 0;
  uint64_t misses = 0;
  uint64_t evictions = 0;
};

class MemoryLruCache {
public:
  explicit MemoryLruCache(size_t maxBytes = kDefaultMaxMemoryBytes);
  ~MemoryLruCache();

  MemoryLruCache(const MemoryLruCache&) = delete;
  MemoryLruCache& operator=(const MemoryLruCache&) = delete;

  bool put(const std::string& key, std::vector<uint8_t> data);
  bool get(const std::string& key, std::vector<uint8_t>& outData);
  [[nodiscard]] bool contains(const std::string& key) const;
  bool erase(const std::string& key);
  void clear();

  [[nodiscard]] size_t currentBytes() const;
  [[nodiscard]] size_t entryCount() const;
  [[nodiscard]] MemoryLruStats stats() const;

private:
  struct Node {
    std::string key;
    std::vector<uint8_t> data;
    Node* prev = nullptr;
    Node* next = nullptr;
  };

  void attachFront(Node* node) noexcept;
  void detach(Node* node) noexcept;
  void evictTailLocked() noexcept;
  void freeAllNodesLocked() noexcept;

  mutable std::mutex mu_;
  size_t maxBytes_;
  size_t currentBytes_ = 0;
  Node* head_ = nullptr; // MRU
  Node* tail_ = nullptr; // LRU
  std::unordered_map<std::string, Node*, Fnv1aStringHash> map_;
  uint64_t hits_ = 0;
  uint64_t misses_ = 0;
  uint64_t evictions_ = 0;
};

// ============================================================================
// Disk LRU Cache with Atomic Write-Then-Rename Persistence
// ============================================================================

struct DiskLruStats {
  size_t diskBytes = 0;
  size_t maxDiskBytes = 0;
  size_t diskFiles = 0;
  uint64_t hits = 0;
  uint64_t misses = 0;
  uint64_t evictions = 0;
};

class DiskLruCache {
public:
  DiskLruCache(std::string cacheDir, size_t maxBytes = kDefaultMaxDiskBytes);
  ~DiskLruCache();

  DiskLruCache(const DiskLruCache&) = delete;
  DiskLruCache& operator=(const DiskLruCache&) = delete;

  bool put(const std::string& key, const uint8_t* data, size_t len);
  bool get(const std::string& key, std::vector<uint8_t>& outData);
  [[nodiscard]] std::optional<std::string> getFilePath(const std::string& key);
  [[nodiscard]] bool contains(const std::string& key) const;
  bool erase(const std::string& key);
  void clear();

  [[nodiscard]] size_t currentBytes() const;
  [[nodiscard]] size_t entryCount() const;
  [[nodiscard]] DiskLruStats stats() const;

private:
  struct DiskNode {
    std::string key;
    std::string filename;
    size_t sizeBytes = 0;
    DiskNode* prev = nullptr;
    DiskNode* next = nullptr;
  };

  void attachFront(DiskNode* node) noexcept;
  void detach(DiskNode* node) noexcept;
  void evictTailLocked();
  void freeAllNodesLocked() noexcept;
  void loadIndexLocked();
  bool persistIndexLocked();
  bool writeFileAtomic(const std::string& finalPath, const uint8_t* data, size_t len);
  [[nodiscard]] std::string makeFilenameForKey(const std::string& key) const;

  mutable std::mutex mu_;
  std::string cacheDir_;
  size_t maxBytes_;
  size_t currentBytes_ = 0;
  DiskNode* head_ = nullptr; // MRU
  DiskNode* tail_ = nullptr; // LRU
  std::unordered_map<std::string, DiskNode*, Fnv1aStringHash> map_;
  uint64_t tmpSeq_ = 0;
  uint64_t hits_ = 0;
  uint64_t misses_ = 0;
  uint64_t evictions_ = 0;
};

// ============================================================================
// Combined Two-Tier Native Image Cache Facade (Memory + Disk + Bomb Guard)
// ============================================================================

struct NdkCacheStats {
  size_t memoryBytes = 0;
  size_t memoryEntries = 0;
  size_t diskBytes = 0;
  size_t diskFiles = 0;
  uint64_t memoryHits = 0;
  uint64_t diskHits = 0;
  uint64_t misses = 0;
  uint64_t rejectedPayloads = 0;
};

class ImageCacheNdk {
public:
  ImageCacheNdk(
    std::string cacheDir,
    size_t maxMemoryBytes = kDefaultMaxMemoryBytes,
    size_t maxDiskBytes = kDefaultMaxDiskBytes,
    ImageValidationLimits limits = ImageValidationLimits{}
  );

  bool putValidated(
    const std::string& url,
    const uint8_t* data,
    size_t len,
    ImageHeaderInfo* outInfo = nullptr
  );

  enum class HitSource : uint8_t {
    Miss = 0,
    Memory = 1,
    Disk = 2,
  };

  HitSource get(const std::string& url, std::vector<uint8_t>& outData);
  [[nodiscard]] bool contains(const std::string& url) const;
  [[nodiscard]] std::optional<std::string> getDiskPath(const std::string& url);
  bool erase(const std::string& url);
  void clearMemory();
  void clearAll();
  [[nodiscard]] NdkCacheStats stats() const;

private:
  MemoryLruCache memory_;
  DiskLruCache disk_;
  ImageValidationLimits limits_;
  mutable std::mutex rejectedMu_;
  uint64_t rejectedPayloads_ = 0;
};

} // namespace ns::imagecache

// ============================================================================
// Zero-JNI C ABI Entrypoints
// ============================================================================

extern "C" {

struct NsImageCacheHandle;

struct NsImageHeaderC {
  uint8_t valid;
  uint8_t format;
  uint8_t error;
  uint8_t reserved;
  uint32_t width;
  uint32_t height;
};

struct NsImageCacheStatsC {
  uint64_t memoryBytes;
  uint64_t memoryEntries;
  uint64_t diskBytes;
  uint64_t diskFiles;
  uint64_t memoryHits;
  uint64_t diskHits;
  uint64_t misses;
  uint64_t rejectedPayloads;
};

uint64_t ns_imgcache_fnv1a64(const char* key, size_t len);
NsImageHeaderC ns_imgcache_validate_header(
  const uint8_t* data,
  size_t len,
  uint32_t maxDimension,
  uint64_t maxPixels
);
NsImageCacheHandle* ns_imgcache_create(
  const char* cacheDir,
  size_t maxMemoryBytes,
  size_t maxDiskBytes
);
void ns_imgcache_destroy(NsImageCacheHandle* handle);
int ns_imgcache_put(
  NsImageCacheHandle* handle,
  const char* url,
  const uint8_t* data,
  size_t len
);
int ns_imgcache_contains(const NsImageCacheHandle* handle, const char* url);
int ns_imgcache_delete(NsImageCacheHandle* handle, const char* url);
void ns_imgcache_clear_memory(NsImageCacheHandle* handle);
void ns_imgcache_clear_all(NsImageCacheHandle* handle);
NsImageCacheStatsC ns_imgcache_get_stats(const NsImageCacheHandle* handle);

} // extern "C"

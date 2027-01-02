#include "../ns_image_cache_ndk.h"

#include <atomic>
#include <cassert>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <string>
#include <thread>
#include <vector>

using namespace ns::imagecache;

namespace {

int gTestsRun = 0;

#define EXPECT_TRUE(cond)                                                               \
  do {                                                                                  \
    ++gTestsRun;                                                                        \
    if (!(cond)) {                                                                      \
      std::fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #cond);              \
      std::exit(1);                                                                     \
    }                                                                                   \
  } while (0)

#define EXPECT_EQ(a, b)                                                                 \
  do {                                                                                  \
    ++gTestsRun;                                                                        \
    const auto _va = (a);                                                               \
    const auto _vb = (b);                                                               \
    if (!(_va == _vb)) {                                                                \
      std::fprintf(stderr, "FAIL %s:%d: %s != %s\n", __FILE__, __LINE__, #a, #b);       \
      std::exit(1);                                                                     \
    }                                                                                   \
  } while (0)

std::vector<uint8_t> makePngHeader(uint32_t w, uint32_t h) {
  std::vector<uint8_t> buf = {
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG signature
    0x00, 0x00, 0x00, 0x0d,                         // IHDR length = 13
    'I',  'H',  'D',  'R',                          // IHDR
    static_cast<uint8_t>((w >> 24) & 0xff),
    static_cast<uint8_t>((w >> 16) & 0xff),
    static_cast<uint8_t>((w >> 8) & 0xff),
    static_cast<uint8_t>(w & 0xff),
    static_cast<uint8_t>((h >> 24) & 0xff),
    static_cast<uint8_t>((h >> 16) & 0xff),
    static_cast<uint8_t>((h >> 8) & 0xff),
    static_cast<uint8_t>(h & 0xff),
    8, 6, 0, 0, 0,                                  // depth, color, comp, filter, interlace
  };
  return buf;
}

std::vector<uint8_t> makeJpegHeader(uint8_t sofMarker, uint16_t w, uint16_t h) {
  std::vector<uint8_t> buf = {
    0xff, 0xd8,             // SOI
    0xff, 0xe0, 0x00, 0x08, // APP0 length=8 (6 payload bytes)
    'J',  'F',  'I',  'F',  0x00, 0x01,
    0xff, 0xff, sofMarker,  // Fill byte + SOF0/SOF2
    0x00, 0x0b,             // segment length = 11
    0x08,                   // 8-bit precision
    static_cast<uint8_t>((h >> 8) & 0xff),
    static_cast<uint8_t>(h & 0xff),
    static_cast<uint8_t>((w >> 8) & 0xff),
    static_cast<uint8_t>(w & 0xff),
    0x01, 0x01, 0x11, 0x00, // 1 component
  };
  return buf;
}

std::vector<uint8_t> makeWebpVp8(uint16_t w, uint16_t h) {
  std::vector<uint8_t> buf(30, 0);
  std::memcpy(buf.data(), "RIFF", 4);
  std::memcpy(buf.data() + 8, "WEBP", 4);
  std::memcpy(buf.data() + 12, "VP8 ", 4);
  buf[23] = 0x9d;
  buf[24] = 0x01;
  buf[25] = 0x2a;
  buf[26] = static_cast<uint8_t>(w & 0xff);
  buf[27] = static_cast<uint8_t>((w >> 8) & 0x3f);
  buf[28] = static_cast<uint8_t>(h & 0xff);
  buf[29] = static_cast<uint8_t>((h >> 8) & 0x3f);
  return buf;
}

std::vector<uint8_t> makeWebpVp8L(uint16_t w, uint16_t h) {
  std::vector<uint8_t> buf(25, 0);
  std::memcpy(buf.data(), "RIFF", 4);
  std::memcpy(buf.data() + 8, "WEBP", 4);
  std::memcpy(buf.data() + 12, "VP8L", 4);
  buf[20] = 0x2f;
  const uint32_t bits =
    (static_cast<uint32_t>(w - 1u) & 0x3fffu) |
    ((static_cast<uint32_t>(h - 1u) & 0x3fffu) << 14);
  buf[21] = static_cast<uint8_t>(bits & 0xff);
  buf[22] = static_cast<uint8_t>((bits >> 8) & 0xff);
  buf[23] = static_cast<uint8_t>((bits >> 16) & 0xff);
  buf[24] = static_cast<uint8_t>((bits >> 24) & 0xff);
  return buf;
}

std::vector<uint8_t> makeWebpVp8X(uint32_t w, uint32_t h) {
  std::vector<uint8_t> buf(30, 0);
  std::memcpy(buf.data(), "RIFF", 4);
  std::memcpy(buf.data() + 8, "WEBP", 4);
  std::memcpy(buf.data() + 12, "VP8X", 4);
  const uint32_t wm1 = w - 1u;
  const uint32_t hm1 = h - 1u;
  buf[24] = static_cast<uint8_t>(wm1 & 0xff);
  buf[25] = static_cast<uint8_t>((wm1 >> 8) & 0xff);
  buf[26] = static_cast<uint8_t>((wm1 >> 16) & 0xff);
  buf[27] = static_cast<uint8_t>(hm1 & 0xff);
  buf[28] = static_cast<uint8_t>((hm1 >> 8) & 0xff);
  buf[29] = static_cast<uint8_t>((hm1 >> 16) & 0xff);
  return buf;
}

std::vector<uint8_t> makeGifHeader(const char* sig, uint16_t w, uint16_t h) {
  std::vector<uint8_t> buf(10, 0);
  std::memcpy(buf.data(), sig, 6);
  buf[6] = static_cast<uint8_t>(w & 0xff);
  buf[7] = static_cast<uint8_t>((w >> 8) & 0xff);
  buf[8] = static_cast<uint8_t>(h & 0xff);
  buf[9] = static_cast<uint8_t>((h >> 8) & 0xff);
  return buf;
}

void testFnv1a64() {
  // Standard FNV-1a 64-bit reference test vectors
  EXPECT_EQ(fnv1a64(""), 0xcbf29ce484222325ull);
  EXPECT_EQ(fnv1a64("a"), 0xaf63dc4c8601ec8cull);
  EXPECT_EQ(fnv1a64("foobar"), 0x85944171f73967e8ull);
  EXPECT_EQ(fnv1a64Hex("foobar"), std::string("85944171f73967e8"));
  EXPECT_TRUE(fnv1a64("https://cdn.bsky.app/a.png") != fnv1a64("https://cdn.bsky.app/b.png"));
  EXPECT_EQ(ns_imgcache_fnv1a64("foobar", 6), 0x85944171f73967e8ull);
}

void testHeaderParserAndBombGuard() {
  // Valid PNG
  {
    const auto png = makePngHeader(1920, 1080);
    const auto info = validateImageHeader(png.data(), png.size());
    EXPECT_TRUE(info.valid);
    EXPECT_EQ(info.format, ImageFormat::Png);
    EXPECT_EQ(info.width, 1920u);
    EXPECT_EQ(info.height, 1080u);
    EXPECT_EQ(info.error, ValidationError::None);
  }
  // PNG bomb > 8192 width
  {
    const auto pngBomb = makePngHeader(8193, 100);
    const auto info = validateImageHeader(pngBomb.data(), pngBomb.size());
    EXPECT_TRUE(!info.valid);
    EXPECT_EQ(info.error, ValidationError::DimensionExceeded);
  }
  // PNG bomb > 64MP (8192 x 8192 = 67,108,864 > 64,000,000)
  {
    const auto pngMpBomb = makePngHeader(8192, 8192);
    const auto info = validateImageHeader(pngMpBomb.data(), pngMpBomb.size());
    EXPECT_TRUE(!info.valid);
    EXPECT_EQ(info.error, ValidationError::PixelBudgetExceeded);
  }
  // Valid JPEG SOF0 & SOF2
  {
    const auto jpg0 = makeJpegHeader(0xc0, 640, 480);
    const auto i0 = validateImageHeader(jpg0.data(), jpg0.size());
    EXPECT_TRUE(i0.valid);
    EXPECT_EQ(i0.format, ImageFormat::Jpeg);
    EXPECT_EQ(i0.width, 640u);
    EXPECT_EQ(i0.height, 480u);

    const auto jpg2 = makeJpegHeader(0xc2, 4096, 2048);
    const auto i2 = validateImageHeader(jpg2.data(), jpg2.size());
    EXPECT_TRUE(i2.valid);
    EXPECT_EQ(i2.format, ImageFormat::Jpeg);
    EXPECT_EQ(i2.width, 4096u);
    EXPECT_EQ(i2.height, 2048u);

    const auto jpgBomb = makeJpegHeader(0xc2, 10000, 10000);
    const auto ib = validateImageHeader(jpgBomb.data(), jpgBomb.size());
    EXPECT_TRUE(!ib.valid);
    EXPECT_EQ(ib.error, ValidationError::DimensionExceeded);
  }
  // WebP VP8, VP8L, VP8X + bomb
  {
    const auto vp8 = makeWebpVp8(800, 600);
    const auto iv8 = validateImageHeader(vp8.data(), vp8.size());
    EXPECT_TRUE(iv8.valid);
    EXPECT_EQ(iv8.format, ImageFormat::Webp);
    EXPECT_EQ(iv8.width, 800u);
    EXPECT_EQ(iv8.height, 600u);

    const auto vp8l = makeWebpVp8L(1024, 768);
    const auto iv8l = validateImageHeader(vp8l.data(), vp8l.size());
    EXPECT_TRUE(iv8l.valid);
    EXPECT_EQ(iv8l.width, 1024u);
    EXPECT_EQ(iv8l.height, 768u);

    const auto vp8x = makeWebpVp8X(2048, 1536);
    const auto iv8x = validateImageHeader(vp8x.data(), vp8x.size());
    EXPECT_TRUE(iv8x.valid);
    EXPECT_EQ(iv8x.width, 2048u);
    EXPECT_EQ(iv8x.height, 1536u);

    const auto vp8xBomb = makeWebpVp8X(9000, 9000);
    const auto ivb = validateImageHeader(vp8xBomb.data(), vp8xBomb.size());
    EXPECT_TRUE(!ivb.valid);
    EXPECT_EQ(ivb.error, ValidationError::DimensionExceeded);
  }
  // GIF87a & GIF89a + bomb
  {
    const auto g87 = makeGifHeader("GIF87a", 320, 240);
    const auto ig87 = validateImageHeader(g87.data(), g87.size());
    EXPECT_TRUE(ig87.valid);
    EXPECT_EQ(ig87.format, ImageFormat::Gif);
    EXPECT_EQ(ig87.width, 320u);
    EXPECT_EQ(ig87.height, 240u);

    const auto g89 = makeGifHeader("GIF89a", 9000, 100);
    const auto ig89 = validateImageHeader(g89.data(), g89.size());
    EXPECT_TRUE(!ig89.valid);
    EXPECT_EQ(ig89.error, ValidationError::DimensionExceeded);
  }
  // Truncated / empty / unknown
  {
    const auto e0 = validateImageHeader(nullptr, 0);
    EXPECT_TRUE(!e0.valid);
    EXPECT_EQ(e0.error, ValidationError::EmptyInput);

    const uint8_t garbage[] = {1, 2, 3, 4, 5, 6, 7, 8};
    const auto eg = validateImageHeader(garbage, sizeof(garbage));
    EXPECT_TRUE(!eg.valid);
    EXPECT_EQ(eg.error, ValidationError::UnsupportedFormat);

    const auto pngShort = makePngHeader(100, 100);
    const auto es = validateImageHeader(pngShort.data(), 12);
    EXPECT_TRUE(!es.valid);
    EXPECT_EQ(es.error, ValidationError::TruncatedHeader);
  }
}

void testMemoryLruCache() {
  MemoryLruCache cache(100);
  EXPECT_TRUE(cache.put("k1", std::vector<uint8_t>(40, 1)));
  EXPECT_TRUE(cache.put("k2", std::vector<uint8_t>(40, 2)));
  EXPECT_EQ(cache.currentBytes(), 80u);
  EXPECT_EQ(cache.entryCount(), 2u);

  // Access k1 -> k2 becomes LRU
  std::vector<uint8_t> out;
  EXPECT_TRUE(cache.get("k1", out));
  EXPECT_EQ(out.size(), 40u);
  EXPECT_EQ(out[0], 1u);

  // Insert 40 bytes -> evicts k2 (exact budget 80 <= 100)
  EXPECT_TRUE(cache.put("k3", std::vector<uint8_t>(40, 3)));
  EXPECT_TRUE(cache.contains("k1"));
  EXPECT_TRUE(!cache.contains("k2"));
  EXPECT_TRUE(cache.contains("k3"));
  EXPECT_EQ(cache.currentBytes(), 80u);

  // Update k1 in place to 70 bytes -> total 110 > 100 -> evicts k3
  EXPECT_TRUE(cache.put("k1", std::vector<uint8_t>(70, 9)));
  EXPECT_TRUE(cache.contains("k1"));
  EXPECT_TRUE(!cache.contains("k3"));
  EXPECT_EQ(cache.currentBytes(), 70u);

  // Oversized entry rejected without evicting k1
  EXPECT_TRUE(!cache.put("huge", std::vector<uint8_t>(101, 7)));
  EXPECT_TRUE(cache.contains("k1"));
  EXPECT_EQ(cache.currentBytes(), 70u);

  // Multi-threaded stress test (checked with ASan + UBSan)
  MemoryLruCache mtCache(4096);
  std::vector<std::thread> threads;
  for (int t = 0; t < 4; ++t) {
    threads.emplace_back([&mtCache, t]() {
      std::vector<uint8_t> buf;
      for (int i = 0; i < 200; ++i) {
        const std::string key = "https://img.local/" + std::to_string((t * 31 + i) % 32);
        mtCache.put(key, std::vector<uint8_t>(256, static_cast<uint8_t>(i & 0xff)));
        mtCache.get(key, buf);
        if ((i % 13) == 0) {
          mtCache.erase(key);
        }
      }
    });
  }
  for (auto& th : threads) {
    th.join();
  }
  EXPECT_TRUE(mtCache.currentBytes() <= 4096u);
}

void testDiskLruPersistenceAndTwoTier() {
  const auto tempDir = std::filesystem::temp_directory_path() / "ns_image_cache_ndk_test_dir";
  std::error_code ec;
  std::filesystem::remove_all(tempDir, ec);

  const auto pngA = makePngHeader(128, 128);
  const auto pngB = makePngHeader(256, 256);
  const auto pngC = makePngHeader(512, 512);
  // Make payloads 60 bytes each, budget 125 bytes -> holds 2 files, evicts oldest on 3rd
  std::vector<uint8_t> payloadA = pngA;
  payloadA.resize(60, 0xaa);
  std::vector<uint8_t> payloadB = pngB;
  payloadB.resize(60, 0xbb);
  std::vector<uint8_t> payloadC = pngC;
  payloadC.resize(60, 0xcc);

  {
    DiskLruCache disk(tempDir.string(), 125);
    EXPECT_TRUE(disk.put("https://cdn.local/a.png", payloadA.data(), payloadA.size()));
    EXPECT_TRUE(disk.put("https://cdn.local/b.png", payloadB.data(), payloadB.size()));
    EXPECT_EQ(disk.currentBytes(), 120u);
    EXPECT_EQ(disk.entryCount(), 2u);

    // Promote a.png to MRU
    std::vector<uint8_t> readBack;
    EXPECT_TRUE(disk.get("https://cdn.local/a.png", readBack));
    EXPECT_EQ(readBack, payloadA);

    // Insert c.png -> evicts b.png
    EXPECT_TRUE(disk.put("https://cdn.local/c.png", payloadC.data(), payloadC.size()));
    EXPECT_TRUE(disk.contains("https://cdn.local/a.png"));
    EXPECT_TRUE(!disk.contains("https://cdn.local/b.png"));
    EXPECT_TRUE(disk.contains("https://cdn.local/c.png"));
    EXPECT_EQ(disk.currentBytes(), 120u);

    // Verify zero leftover .tmp files
    for (const auto& entry : std::filesystem::directory_iterator(tempDir)) {
      EXPECT_TRUE(entry.path().string().find(".tmp.") == std::string::npos);
    }
  }

  // Reload from disk into a fresh DiskLruCache instance
  {
    DiskLruCache reloaded(tempDir.string(), 125);
    EXPECT_EQ(reloaded.entryCount(), 2u);
    EXPECT_EQ(reloaded.currentBytes(), 120u);
    EXPECT_TRUE(reloaded.contains("https://cdn.local/a.png"));
    EXPECT_TRUE(reloaded.contains("https://cdn.local/c.png"));
    std::vector<uint8_t> readC;
    EXPECT_TRUE(reloaded.get("https://cdn.local/c.png", readC));
    EXPECT_EQ(readC, payloadC);
  }

  // Combined two-tier ImageCacheNdk + C ABI
  {
    std::filesystem::remove_all(tempDir, ec);
    ImageCacheNdk ndk(tempDir.string(), 1024, 2048);
    ImageHeaderInfo info;
    EXPECT_TRUE(ndk.putValidated("https://cdn.local/a.png", payloadA.data(), payloadA.size(), &info));
    EXPECT_TRUE(info.valid);
    EXPECT_EQ(info.width, 128u);

    // Decompression bomb rejected BEFORE caching
    const auto bomb = makePngHeader(16384, 16384);
    EXPECT_TRUE(!ndk.putValidated("https://evil.local/bomb.png", bomb.data(), bomb.size(), &info));
    EXPECT_EQ(info.error, ValidationError::DimensionExceeded);
    EXPECT_TRUE(!ndk.contains("https://evil.local/bomb.png"));

    // Memory hit -> clearMemory -> Disk hit -> re-promoted to memory
    std::vector<uint8_t> out;
    EXPECT_EQ(ndk.get("https://cdn.local/a.png", out), ImageCacheNdk::HitSource::Memory);
    ndk.clearMemory();
    EXPECT_EQ(ndk.get("https://cdn.local/a.png", out), ImageCacheNdk::HitSource::Disk);
    EXPECT_EQ(ndk.get("https://cdn.local/a.png", out), ImageCacheNdk::HitSource::Memory);

    const auto st = ndk.stats();
    EXPECT_EQ(st.memoryHits, 2u);
    EXPECT_EQ(st.diskHits, 1u);
    EXPECT_EQ(st.rejectedPayloads, 1u);

    // C ABI smoke test
    NsImageCacheHandle* h = ns_imgcache_create(tempDir.string().c_str(), 1024, 2048);
    EXPECT_TRUE(h != nullptr);
    EXPECT_EQ(ns_imgcache_contains(h, "https://cdn.local/a.png"), 1);
    EXPECT_EQ(ns_imgcache_put(h, "https://evil.local/b.png", bomb.data(), bomb.size()), 0);
    EXPECT_EQ(ns_imgcache_delete(h, "https://cdn.local/a.png"), 1);
    EXPECT_EQ(ns_imgcache_contains(h, "https://cdn.local/a.png"), 0);
    ns_imgcache_clear_all(h);
    ns_imgcache_destroy(h);
  }

  std::filesystem::remove_all(tempDir, ec);
}

} // namespace

int main() {
  testFnv1a64();
  testHeaderParserAndBombGuard();
  testMemoryLruCache();
  testDiskLruPersistenceAndTwoTier();
  std::printf("ns_image_cache_ndk_test: ALL %d assertions passed!\n", gTestsRun);
  return 0;
}

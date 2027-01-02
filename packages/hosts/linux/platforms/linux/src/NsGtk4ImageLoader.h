#pragma once

#include <gdk/gdk.h>
#include <gtk/gtk.h>

#include <cstdint>
#include <functional>
#include <string>
#include <vector>

namespace ns::desktop {

/**
 * Shared GTK4 async image loader with:
 *  - Thread-safe in-memory GdkTexture* LRU cache (25 MB byte cap)
 *  - Image dimension & payload size guards (max 8192x8192, max 25 MB download, max 32 MB decoded)
 *  - Synchronous decoding for data: URIs & local file:// paths
 *  - Background worker-thread HTTP/HTTPS fetching (dlopen libcurl.so.4 with POSIX socket HTTP fallback)
 *    marshaled safely back to the GTK4 main loop via g_idle_add
 */
class NsGtk4ImageLoader {
public:
  using CompletionFn = std::function<void(GdkTexture* texture, float naturalW, float naturalH)>;

  static NsGtk4ImageLoader& instance();

  /**
   * Loads `src` (`data:...`, `file://...`, local path, `http://...`, or `https://...`).
   * - If found in LRU cache or local/data URI, invokes `onReady` synchronously on the caller thread.
   * - If remote `http://`/`https://` and not cached, enqueues onto the background worker pool and
   *   invokes `onReady` on the GTK main loop via `g_idle_add` (caller must guard widget lifetime!).
   */
  void load(const std::string& src, CompletionFn onReady);

  /** Clears all cached GdkTexture entries (primarily for tests / memory pressure). */
  void clearCache();

  /** Returns current cached byte count for diagnostics. */
  size_t cachedBytes() const;

  /** Utility: decodes a base64 `data:...;base64,...` URI into raw bytes. */
  static bool decodeBase64DataUri(const std::string& uri, std::vector<uint8_t>& out);

private:
  NsGtk4ImageLoader();
  ~NsGtk4ImageLoader();
  NsGtk4ImageLoader(const NsGtk4ImageLoader&) = delete;
  NsGtk4ImageLoader& operator=(const NsGtk4ImageLoader&) = delete;

  struct Impl;
  Impl* impl_ = nullptr;
};

} // namespace ns::desktop

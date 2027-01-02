# Zero-manifest WinUI 3 native image cache plugin for @ns-experiment/image-cache-windows
add_library(ns_runtime_image_cache_windows STATIC
  src/NsWinUIImageCachePlugin.cpp
)
target_compile_features(ns_runtime_image_cache_windows PUBLIC cxx_std_20)
target_link_libraries(ns_runtime_image_cache_windows PUBLIC
  windowsapp
  user32
  winhttp
  windowscodecs
  ole32
)

# Zero-manifest GTK4 native image cache plugin for @ns-experiment/image-cache-linux
add_library(ns_runtime_image_cache_linux STATIC
  src/NsGtk4ImageCachePlugin.cpp
)
target_compile_features(ns_runtime_image_cache_linux PUBLIC cxx_std_17)
target_link_libraries(ns_runtime_image_cache_linux PUBLIC dl)

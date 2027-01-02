# Zero-manifest WinUI 3 native plugin for @ns-experiment/widget-media
add_library(ns_widget_media_windows STATIC
  src/NsWinUIMediaPlugin.cpp
)
target_compile_features(ns_widget_media_windows PUBLIC cxx_std_20)
target_link_libraries(ns_widget_media_windows PUBLIC
  windowsapp
  windowscodecs
  winhttp
  ole32
  user32
)

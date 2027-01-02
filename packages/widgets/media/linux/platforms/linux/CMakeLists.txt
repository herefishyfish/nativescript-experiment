# Zero-manifest GTK4 native plugin for @ns-experiment/widget-media
add_library(ns_widget_media_linux STATIC
  src/NsGtk4MediaPlugin.cpp
)
target_compile_features(ns_widget_media_linux PUBLIC cxx_std_17)

# Zero-manifest Win32 native plugin for @ns-experiment/widget-collection-view
add_library(ns_widget_collection_view_windows STATIC
  src/NsWin32CollectionViewPlugin.cpp
)
target_compile_features(ns_widget_collection_view_windows PUBLIC cxx_std_17)
target_link_libraries(ns_widget_collection_view_windows PUBLIC comctl32 uxtheme user32 gdi32)

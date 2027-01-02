# Zero-manifest WinUI 3 native plugin for @ns-experiment/widget-collection-view
add_library(ns_widget_collection_view_windows STATIC
  src/NsWinUICollectionViewPlugin.cpp
)
target_compile_features(ns_widget_collection_view_windows PUBLIC cxx_std_20)
target_link_libraries(ns_widget_collection_view_windows PUBLIC windowsapp user32)

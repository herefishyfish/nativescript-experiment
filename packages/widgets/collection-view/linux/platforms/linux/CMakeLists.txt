# Zero-manifest GTK4 native plugin for @ns-experiment/widget-collection-view
add_library(ns_widget_collection_view_linux STATIC
  src/NsGtk4CollectionViewTemplates.cpp
  src/NsGtk4CollectionViewPlugin.cpp
)
target_compile_features(ns_widget_collection_view_linux PUBLIC cxx_std_17)

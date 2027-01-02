# Zero-manifest GTK4 + Cairo native plugin for @ns-experiment/widget-canvas
add_library(ns_widget_canvas_linux STATIC
  src/NsGtk4CanvasPlugin.cpp
)
target_compile_features(ns_widget_canvas_linux PUBLIC cxx_std_17)

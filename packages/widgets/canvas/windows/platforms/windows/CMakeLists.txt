# Zero-manifest WinUI 3 + Direct2D + WIC native plugin for @ns-experiment/widget-canvas
add_library(ns_widget_canvas_windows STATIC
  src/NsWinUICanvasPlugin.cpp
)
target_compile_features(ns_widget_canvas_windows PUBLIC cxx_std_20)
target_link_libraries(ns_widget_canvas_windows PUBLIC windowsapp user32 d2d1 windowscodecs ole32)

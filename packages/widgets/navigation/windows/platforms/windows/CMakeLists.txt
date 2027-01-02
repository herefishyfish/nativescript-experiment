# Zero-manifest WinUI 3 native navigation plugins (ns/ActionBar + ns/FragmentHost)
add_library(ns_widget_navigation_windows STATIC
  src/NsWinUINavigationPlugin.cpp
)
target_compile_features(ns_widget_navigation_windows PUBLIC cxx_std_20)
target_link_libraries(ns_widget_navigation_windows PUBLIC windowsapp user32)

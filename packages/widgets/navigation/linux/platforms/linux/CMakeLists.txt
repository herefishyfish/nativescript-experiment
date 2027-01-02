# Zero-manifest GTK4 native navigation plugins (ns/ActionBar + ns/FragmentHost)
add_library(ns_widget_navigation_linux STATIC
  src/NsGtk4NavigationPlugin.cpp
)
target_compile_features(ns_widget_navigation_linux PUBLIC cxx_std_17)

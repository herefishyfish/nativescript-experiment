cmake_minimum_required(VERSION 3.20)
project(ns_web_fetch_windows LANGUAGES CXX)

add_library(ns_web_fetch_windows STATIC
  src/NsWebFetchWindows.cpp
)

target_compile_features(ns_web_fetch_windows PUBLIC cxx_std_17)

if(WIN32)
  target_link_libraries(ns_web_fetch_windows PUBLIC winhttp)
endif()

cmake_minimum_required(VERSION 3.18)
project(ns_web_fetch_linux LANGUAGES CXX)

add_library(ns_web_fetch_linux STATIC
  src/NsWebFetchLinux.cpp
)

target_compile_features(ns_web_fetch_linux PUBLIC cxx_std_17)
target_compile_options(ns_web_fetch_linux PRIVATE
  -O2
  -Wall
  -Wextra
  -Werror
)

if(UNIX AND NOT APPLE)
  target_link_libraries(ns_web_fetch_linux PUBLIC dl pthread)
endif()

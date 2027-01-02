cmake_minimum_required(VERSION 3.18)
project(ns_canvas_ndk C)

add_library(ns_canvas_ndk STATIC
  ns_canvas_ndk.c
  ns_canvas_ndk_paths.c
)

target_include_directories(ns_canvas_ndk PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
target_compile_features(ns_canvas_ndk PUBLIC c_std_11)

if(ANDROID)
  target_link_libraries(ns_canvas_ndk PUBLIC android log m)
elseif(UNIX)
  target_link_libraries(ns_canvas_ndk PUBLIC m)
endif()

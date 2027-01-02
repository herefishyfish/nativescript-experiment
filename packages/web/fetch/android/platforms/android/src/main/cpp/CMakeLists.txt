cmake_minimum_required(VERSION 3.18.1)
project(ns_web_fetch_ndk LANGUAGES CXX)

add_library(ns_web_fetch_ndk STATIC
  ns_web_fetch_ndk.cpp
  ns_web_fetch_ndk_http.cpp
  ns_web_fetch_ndk_ws.cpp
)

target_include_directories(ns_web_fetch_ndk PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}
)

target_compile_features(ns_web_fetch_ndk PUBLIC cxx_std_17)
target_compile_options(ns_web_fetch_ndk PRIVATE
  -O2
  -Wall
  -Wextra
  -Werror
)

if(ANDROID)
  find_library(ANDROID_LOG_LIB log)
  if(ANDROID_LOG_LIB)
    target_link_libraries(ns_web_fetch_ndk PUBLIC ${ANDROID_LOG_LIB})
  endif()
endif()

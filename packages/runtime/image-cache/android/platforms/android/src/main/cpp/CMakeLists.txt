cmake_minimum_required(VERSION 3.22.1)
project(ns_image_cache_ndk LANGUAGES CXX)

add_library(ns_image_cache_ndk STATIC
  ns_image_cache_ndk.cpp
)

target_include_directories(ns_image_cache_ndk PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}
)

target_compile_features(ns_image_cache_ndk PUBLIC cxx_std_17)

if(NOT MSVC)
  target_compile_options(ns_image_cache_ndk PRIVATE -Wall -Wextra -Werror)
endif()

option(NS_IMAGE_CACHE_NDK_BUILD_TESTS "Build standalone C++17 NDK unit tests" OFF)
if(NS_IMAGE_CACHE_NDK_BUILD_TESTS)
  add_executable(ns_image_cache_ndk_test tests/ns_image_cache_ndk_test.cpp)
  target_link_libraries(ns_image_cache_ndk_test PRIVATE ns_image_cache_ndk pthread)
  target_compile_features(ns_image_cache_ndk_test PRIVATE cxx_std_17)
  if(NOT MSVC)
    target_compile_options(ns_image_cache_ndk_test PRIVATE -Wall -Wextra -Werror)
  endif()
endif()

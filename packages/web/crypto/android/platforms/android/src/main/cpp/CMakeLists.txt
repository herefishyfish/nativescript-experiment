cmake_minimum_required(VERSION 3.22.1)
project(ns_web_crypto_ndk LANGUAGES C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)

option(NS_WEB_CRYPTO_BUILD_SHARED "Build shared library for Android NDK / dlopen" ON)
option(NS_WEB_CRYPTO_BUILD_TESTS "Build standalone C11 NIST/RFC vector test executable" OFF)
option(NS_WEB_CRYPTO_ENABLE_NAPI "Compile Node-API bindings into the NDK library" OFF)

set(NS_WEB_CRYPTO_SOURCES
  ns_web_crypto_ndk.c
  ns_web_crypto_aes_gcm.c
)

if(NS_WEB_CRYPTO_ENABLE_NAPI)
  list(APPEND NS_WEB_CRYPTO_SOURCES ns_web_crypto_napi.c)
endif()

if(NS_WEB_CRYPTO_BUILD_SHARED)
  add_library(ns_web_crypto_ndk SHARED ${NS_WEB_CRYPTO_SOURCES})
else()
  add_library(ns_web_crypto_ndk STATIC ${NS_WEB_CRYPTO_SOURCES})
endif()

target_include_directories(ns_web_crypto_ndk PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
target_compile_definitions(ns_web_crypto_ndk PRIVATE NS_WEB_CRYPTO_EXPORTS)

if(NS_WEB_CRYPTO_ENABLE_NAPI)
  target_compile_definitions(ns_web_crypto_ndk PRIVATE NS_WEB_CRYPTO_ENABLE_NAPI)
  if(DEFINED NS_WEB_CRYPTO_NAPI_INCLUDE_DIR)
    target_include_directories(ns_web_crypto_ndk PRIVATE "${NS_WEB_CRYPTO_NAPI_INCLUDE_DIR}")
  endif()
endif()

if(CMAKE_C_COMPILER_ID MATCHES "GNU|Clang")
  target_compile_options(ns_web_crypto_ndk PRIVATE
    -O3
    -Wall
    -Wextra
    -Werror
    -fvisibility=hidden
  )
endif()

if(NS_WEB_CRYPTO_BUILD_TESTS)
  add_executable(ns_web_crypto_ndk_test ns_web_crypto_ndk_test.c)
  target_link_libraries(ns_web_crypto_ndk_test PRIVATE ns_web_crypto_ndk)
  if(CMAKE_C_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(ns_web_crypto_ndk_test PRIVATE -O3 -Wall -Wextra -Werror)
  endif()
endif()

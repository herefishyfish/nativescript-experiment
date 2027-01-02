cmake_minimum_required(VERSION 3.22)
project(NsCoreLinux LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(NS_LINUX_CORE_ENABLE_GTK4 "Build GTK4 dialog backend when gtk4 is available" ON)
option(NS_LINUX_CORE_BUILD_TESTS "Build native Linux core smoke test executable" ON)

find_package(Threads REQUIRED)

set(NS_CORE_LINUX_SOURCES
  src/NsLinuxFileSystem.cpp
  src/NsLinuxConnectivity.cpp
  src/NsLinuxSettings.cpp
)

set(NS_GTK4_AVAILABLE OFF)
if(NS_LINUX_CORE_ENABLE_GTK4)
  find_package(PkgConfig QUIET)
  if(PkgConfig_FOUND)
    pkg_check_modules(GTK4 IMPORTED_TARGET gtk4)
    if(GTK4_FOUND)
      set(NS_GTK4_AVAILABLE ON)
      list(APPEND NS_CORE_LINUX_SOURCES src/NsGtk4Dialogs.cpp)
    endif()
  endif()
endif()

add_library(NsCoreLinux STATIC ${NS_CORE_LINUX_SOURCES})

target_include_directories(NsCoreLinux PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)

set(NS_DEFAULT_NAPI_INCLUDE "${CMAKE_CURRENT_SOURCE_DIR}/../../../../../../native/kernel-napi/include")
if(DEFINED NS_LINUX_CORE_NAPI_INCLUDE_DIR AND EXISTS "${NS_LINUX_CORE_NAPI_INCLUDE_DIR}/node_api.h")
  target_include_directories(NsCoreLinux PUBLIC "${NS_LINUX_CORE_NAPI_INCLUDE_DIR}")
elseif(EXISTS "${NS_DEFAULT_NAPI_INCLUDE}/node_api.h")
  target_include_directories(NsCoreLinux PUBLIC "${NS_DEFAULT_NAPI_INCLUDE}")
endif()

target_link_libraries(NsCoreLinux PUBLIC Threads::Threads)
if(NS_GTK4_AVAILABLE)
  target_link_libraries(NsCoreLinux PUBLIC PkgConfig::GTK4)
endif()

if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
  target_compile_options(NsCoreLinux PRIVATE
    -O2
    -Wall
    -Wextra
    -Werror
  )
endif()

if(NS_LINUX_CORE_BUILD_TESTS)
  add_executable(ns_linux_core_test
    tests/ns_linux_core_test.cpp
    src/NsLinuxFileSystem.cpp
    src/NsLinuxConnectivity.cpp
    src/NsLinuxSettings.cpp
  )
  target_include_directories(ns_linux_core_test PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/src
  )
  target_link_libraries(ns_linux_core_test PRIVATE Threads::Threads)
  if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(ns_linux_core_test PRIVATE
      -O2
      -Wall
      -Wextra
      -Werror
    )
  endif()
endif()

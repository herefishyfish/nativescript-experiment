cmake_minimum_required(VERSION 3.16)
project(ns_kernel_napi VERSION 0.1.0 LANGUAGES C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)

set(NS_KERNEL_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../kernel")

add_library(ns_kernel_napi SHARED
  src/ns_kernel_napi_addon.c
  "${NS_KERNEL_DIR}/src/ns_kernel.c"
  "${NS_KERNEL_DIR}/src/ns_kernel_ring.c"
  "${NS_KERNEL_DIR}/src/ns_kernel_tree.c"
  "${NS_KERNEL_DIR}/src/ns_kernel_dispatch.c"
)

target_compile_definitions(ns_kernel_napi PRIVATE
  BUILDING_NODE_EXTENSION
  NAPI_VERSION=8
)

target_include_directories(ns_kernel_napi PRIVATE
  "${CMAKE_CURRENT_SOURCE_DIR}/include"
  "${NS_KERNEL_DIR}/include"
)

set_target_properties(ns_kernel_napi PROPERTIES
  PREFIX ""
  SUFFIX ".node"
)

if(MSVC)
  target_compile_options(ns_kernel_napi PRIVATE /W4 /WX)

  get_filename_component(NS_MSVC_BIN_DIR "${CMAKE_C_COMPILER}" DIRECTORY)
  find_program(NS_MSVC_LIB_EXE NAMES lib lib.exe HINTS "${NS_MSVC_BIN_DIR}" REQUIRED)

  if(CMAKE_SIZEOF_VOID_P EQUAL 8)
    if(CMAKE_SYSTEM_PROCESSOR MATCHES "ARM64|arm64|aarch64")
      set(NS_MSVC_MACHINE "ARM64")
    else()
      set(NS_MSVC_MACHINE "X64")
    endif()
  else()
    set(NS_MSVC_MACHINE "X86")
  endif()

  set(NS_NODE_NAPI_DEF "${CMAKE_CURRENT_SOURCE_DIR}/node_napi.def")
  set(NS_NODE_NAPI_LIB "${CMAKE_CURRENT_BINARY_DIR}/node_napi.lib")

  add_custom_command(
    OUTPUT "${NS_NODE_NAPI_LIB}"
    COMMAND "${NS_MSVC_LIB_EXE}" /NOLOGO "/DEF:${NS_NODE_NAPI_DEF}" "/OUT:${NS_NODE_NAPI_LIB}" "/MACHINE:${NS_MSVC_MACHINE}"
    DEPENDS "${NS_NODE_NAPI_DEF}"
    COMMENT "Generating Node-API import library (node_napi.lib) from node_napi.def"
    VERBATIM
  )
  add_custom_target(ns_node_napi_import_lib DEPENDS "${NS_NODE_NAPI_LIB}")
  add_dependencies(ns_kernel_napi ns_node_napi_import_lib)
  target_link_libraries(ns_kernel_napi PRIVATE "${NS_NODE_NAPI_LIB}")
elseif(APPLE)
  target_compile_options(ns_kernel_napi PRIVATE -Wall -Wextra -Wpedantic -Werror)
  target_link_options(ns_kernel_napi PRIVATE -undefined dynamic_lookup)
else()
  target_compile_options(ns_kernel_napi PRIVATE -Wall -Wextra -Wpedantic -Werror)
endif()

include(CTest)
if(BUILD_TESTING)
  find_program(NS_NODE_EXE NAMES node REQUIRED)
  add_test(
    NAME napi_worker_e2e
    COMMAND "${NS_NODE_EXE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/test-napi-worker.mjs" "$<TARGET_FILE:ns_kernel_napi>"
  )
endif()

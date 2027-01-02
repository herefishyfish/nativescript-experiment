cmake_minimum_required(VERSION 3.16)
project(ns_kernel VERSION 0.1.0 LANGUAGES C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)

add_library(ns_kernel STATIC
  src/ns_kernel.c
  src/ns_kernel_ring.c
  src/ns_kernel_tree.c
  src/ns_kernel_dispatch.c
)

target_include_directories(ns_kernel PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}/include
)

if(MSVC)
  target_compile_options(ns_kernel PRIVATE /W4 /WX)
else()
  target_compile_options(ns_kernel PRIVATE -Wall -Wextra -Wpedantic -Werror)
endif()

include(CTest)
if(BUILD_TESTING)
  function(ns_add_kernel_test test_name source_file)
    add_executable(test_${test_name} ${source_file})
    target_link_libraries(test_${test_name} PRIVATE ns_kernel)
    if(MSVC)
      target_compile_options(test_${test_name} PRIVATE /W4 /WX)
    else()
      target_compile_options(test_${test_name} PRIVATE -Wall -Wextra -Wpedantic -Werror)
    endif()
    add_test(NAME ${test_name} COMMAND test_${test_name})
  endfunction()

  ns_add_kernel_test(kernel_scaffold tests/test_kernel_scaffold.c)
  ns_add_kernel_test(kernel_tree tests/test_kernel_tree.c)
  ns_add_kernel_test(cmd_ring tests/test_cmd_ring.c)
  ns_add_kernel_test(kernel_dispatch tests/test_kernel_dispatch.c)
endif()

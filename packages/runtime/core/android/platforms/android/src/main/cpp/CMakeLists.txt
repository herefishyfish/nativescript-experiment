cmake_minimum_required(VERSION 3.22.1)
project(ns_android_posix_fs LANGUAGES C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)

add_library(ns_android_posix_fs STATIC
  "${CMAKE_CURRENT_LIST_DIR}/ns_android_posix_fs.c"
)

target_include_directories(ns_android_posix_fs PUBLIC
  "${CMAKE_CURRENT_LIST_DIR}"
)

target_compile_options(ns_android_posix_fs PRIVATE
  -Wall
  -Wextra
  -Wpedantic
  -Werror
)

if(ANDROID)
  set_target_properties(ns_android_posix_fs PROPERTIES
    POSITION_INDEPENDENT_CODE ON
  )
endif()

option(NS_ANDROID_POSIX_FS_BUILD_TESTS "Build standalone POSIX FS C11 unit tests" OFF)
if(NS_ANDROID_POSIX_FS_BUILD_TESTS)
  enable_testing()
  add_executable(ns_android_posix_fs_test
    "${CMAKE_CURRENT_LIST_DIR}/tests/ns_android_posix_fs_test.c"
  )
  target_link_libraries(ns_android_posix_fs_test PRIVATE ns_android_posix_fs)
  target_compile_options(ns_android_posix_fs_test PRIVATE
    -Wall
    -Wextra
    -Wpedantic
    -Werror
  )
  add_test(NAME ns_android_posix_fs_test COMMAND ns_android_posix_fs_test)
endif()

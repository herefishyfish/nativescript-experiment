cmake_minimum_required(VERSION 3.22)
project(NsWebCryptoLinux LANGUAGES C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(NsWebCryptoLinux SHARED
  src/NsWebCryptoLinux.cpp
)

target_include_directories(NsWebCryptoLinux PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)

if(UNIX AND NOT APPLE)
  target_link_libraries(NsWebCryptoLinux PRIVATE dl)
endif()

if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
  target_compile_options(NsWebCryptoLinux PRIVATE
    -O3
    -Wall
    -Wextra
    -Werror
    -fvisibility=hidden
  )
endif()

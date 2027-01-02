cmake_minimum_required(VERSION 3.22)
project(NsWebCryptoWindows LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(NsWebCryptoWindows SHARED
  src/NsWebCryptoWindows.cpp
)

target_include_directories(NsWebCryptoWindows PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)

target_compile_definitions(NsWebCryptoWindows PRIVATE
  NS_WEB_CRYPTO_WIN_EXPORTS
  WIN32_LEAN_AND_MEAN
  NOMINMAX
)

if(WIN32)
  target_link_libraries(NsWebCryptoWindows PRIVATE bcrypt)
endif()

if(MSVC)
  target_compile_options(NsWebCryptoWindows PRIVATE /W4 /WX /O2)
else()
  target_compile_options(NsWebCryptoWindows PRIVATE -O3 -Wall -Wextra -Werror)
endif()

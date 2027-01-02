# Native Win32 / WinUI 3 core services for @ns-experiment/core-windows
cmake_minimum_required(VERSION 3.20)
project(ns_runtime_core_windows LANGUAGES CXX)

add_library(ns_runtime_core_windows STATIC
  src/NsWin32FileSystem.cpp
  src/NsWin32Connectivity.cpp
  src/NsWin32Settings.cpp
  src/NsWinUIDialogs.cpp
)

target_include_directories(ns_runtime_core_windows PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)

target_compile_features(ns_runtime_core_windows PUBLIC cxx_std_20)

target_compile_definitions(ns_runtime_core_windows PRIVATE
  WIN32_LEAN_AND_MEAN
  NOMINMAX
  UNICODE
  _UNICODE
)

if(WIN32)
  target_link_libraries(ns_runtime_core_windows PUBLIC
    iphlpapi
    advapi32
    shell32
    ole32
    ws2_32
    user32
  )
  if(NS_WINUI_DIALOGS_ENABLED)
    target_link_libraries(ns_runtime_core_windows PUBLIC windowsapp)
  endif()
endif()

if(MSVC)
  target_compile_options(ns_runtime_core_windows PRIVATE /W3 /EHsc)
endif()

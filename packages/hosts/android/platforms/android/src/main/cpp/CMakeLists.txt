cmake_minimum_required(VERSION 3.22.1)
project(ns_experiment_android LANGUAGES C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)

if(NOT DEFINED NS_EXPERIMENT_REPO_ROOT)
  get_filename_component(
    NS_EXPERIMENT_REPO_ROOT
    "${CMAKE_CURRENT_LIST_DIR}/../../../../../../.."
    REALPATH
  )
endif()

set(NS_EXPERIMENT_KERNEL_DIR "${NS_EXPERIMENT_REPO_ROOT}/native/kernel")
if(NOT EXISTS "${NS_EXPERIMENT_KERNEL_DIR}/src/ns_kernel.c")
  message(FATAL_ERROR "Could not locate ns_kernel.c at ${NS_EXPERIMENT_KERNEL_DIR}/src/ns_kernel.c")
endif()

# Consumes the Prefab v2 NativeScript::NativeScript header module shipped inside
# @nativescript/android@9.1.3 runtime AARs (NapiRuntime.h, node_api.h, js_native_api.h).
find_package(NativeScript REQUIRED CONFIG)

find_library(ANDROID_LOG_LIB log REQUIRED)
find_library(ANDROID_LIB android REQUIRED)

add_library(ns_experiment_android SHARED
  "${NS_EXPERIMENT_KERNEL_DIR}/src/ns_kernel.c"
  "${NS_EXPERIMENT_KERNEL_DIR}/src/ns_kernel_ring.c"
  "${NS_EXPERIMENT_KERNEL_DIR}/src/ns_kernel_tree.c"
  "${NS_EXPERIMENT_KERNEL_DIR}/src/ns_kernel_dispatch.c"
  "${CMAKE_CURRENT_LIST_DIR}/ns_android_napi_bridge.c"
)

target_include_directories(ns_experiment_android PRIVATE
  "${NS_EXPERIMENT_KERNEL_DIR}/include"
)

target_compile_definitions(ns_experiment_android PRIVATE
  NAPI_VERSION=8
  NS_EXPERIMENT_ANDROID_BRIDGE=1
)

target_compile_options(ns_experiment_android PRIVATE
  -Wall
  -Wextra
  -Wpedantic
  -Werror
)

# Link directly against libNativeScript.so so DT_NEEDED records libNativeScript.so
# cleanly for Android API 24+ linker namespaces and strict -Wl,--no-undefined checking.
set(NS_RUNTIME_SO "${NS_EXPERIMENT_RUNTIME_JNI_DIR}/jni/${ANDROID_ABI}/libNativeScript.so")
if(DEFINED NS_EXPERIMENT_RUNTIME_JNI_DIR AND EXISTS "${NS_RUNTIME_SO}")
  add_library(NativeScriptRuntime SHARED IMPORTED)
  set_target_properties(NativeScriptRuntime PROPERTIES
    IMPORTED_LOCATION "${NS_RUNTIME_SO}"
  )
  target_link_libraries(ns_experiment_android PRIVATE
    NativeScript::NativeScript
    NativeScriptRuntime
    ${ANDROID_LOG_LIB}
    ${ANDROID_LIB}
  )
else()
  target_link_libraries(ns_experiment_android PRIVATE
    NativeScript::NativeScript
    ${ANDROID_LOG_LIB}
    ${ANDROID_LIB}
  )
  target_link_options(ns_experiment_android PRIVATE
    "-Wl,--unresolved-symbols=ignore-all"
  )
endif()

# 16 KB page-size support (required for Android 15+ devices with 16 KB pages and Google Play):
# without it the whole app runs in page-size compatibility mode.
target_link_options(ns_experiment_android PRIVATE "-Wl,-z,max-page-size=16384")

// swift-tools-version: 5.9
import PackageDescription

let package = Package(
  name: "NsExperimentIos",
  platforms: [
    .iOS(.v15),
    .macOS(.v13),
  ],
  products: [
    .library(name: "CNsKernel", targets: ["CNsKernel"]),
    .library(name: "CNsIosBridge", targets: ["CNsIosBridge"]),
    .library(name: "NsExperimentIosRuntime", targets: ["NsExperimentIosRuntime"]),
    .library(name: "NsExperimentStandardIos", targets: ["NsExperimentStandardIos"]),
    .library(name: "NsExperimentCollectionViewIos", targets: ["NsExperimentCollectionViewIos"]),
    .library(name: "NsExperimentImageCacheIos", targets: ["NsExperimentImageCacheIos"]),
    .library(name: "NsExperimentNavigationIos", targets: ["NsExperimentNavigationIos"]),
    .library(name: "NsExperimentCoreIos", targets: ["NsExperimentCoreIos"]),
  ],
  targets: [
    .target(
      name: "CNsKernel",
      path: "native/kernel",
      exclude: ["CMakeLists.txt", "project.json", "tests"],
      sources: ["src/ns_kernel.c"],
      publicHeadersPath: "include"
    ),
    .target(
      name: "CNsIosBridge",
      dependencies: ["CNsKernel"],
      path: "native/ios-bridge",
      sources: ["src/ns_ios_napi_bridge.mm"],
      publicHeadersPath: "include",
      cxxSettings: [
        .define("NS_IOS_NO_NAPI_MODULE_INIT", to: "1"),
      ]
    ),
    .target(
      name: "NsExperimentIosRuntime",
      dependencies: ["CNsKernel", "CNsIosBridge"],
      path: "packages/ios-runtime/Sources/NsExperimentIosRuntime"
    ),
    .target(
      name: "NsExperimentStandardIos",
      dependencies: ["NsExperimentIosRuntime"],
      path: "packages/compat/platforms/ios/src"
    ),
    .target(
      name: "NsExperimentCollectionViewIos",
      dependencies: ["NsExperimentIosRuntime"],
      path: "packages/widget-collection-view/platforms/ios/src"
    ),
    .target(
      name: "NsExperimentImageCacheIos",
      dependencies: ["NsExperimentIosRuntime"],
      path: "packages/image-cache/platforms/ios/src"
    ),
    .target(
      name: "NsExperimentNavigationIos",
      dependencies: ["NsExperimentIosRuntime"],
      path: "packages/widget-navigation/platforms/ios/src"
    ),
    .target(
      name: "NsExperimentCoreIos",
      dependencies: ["NsExperimentIosRuntime"],
      path: "packages/core/platforms/ios/src"
    ),
    .testTarget(
      name: "NsExperimentIosRuntimeTests",
      dependencies: ["NsExperimentIosRuntime", "CNsKernel", "CNsIosBridge"],
      path: "packages/ios-runtime/Tests/NsExperimentIosRuntimeTests"
    ),
  ],
  cLanguageStandard: .c11,
  cxxLanguageStandard: .cxx17
)

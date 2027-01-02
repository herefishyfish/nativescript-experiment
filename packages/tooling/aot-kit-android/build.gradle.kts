plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

// Path to the installed @nstudio/nativescript-compiler/kit-android directory.
// Passed by scripts/build-android-aot.mjs (--kit=experiment) via -PnstudioKitDir=...
val nstudioKitDirPath: String =
    providers.gradleProperty("nstudioKitDir").orNull
        ?: file("../../../node_modules/@nstudio/nativescript-compiler/kit-android").absolutePath
val nstudioKitDir: File = file(nstudioKitDirPath).canonicalFile

require(nstudioKitDir.isDirectory) {
    "nstudioKitDir not found: $nstudioKitDir (pass -PnstudioKitDir=<path-to-@nstudio/nativescript-compiler/kit-android>)"
}

val nstudioMainKotlin: File = File(nstudioKitDir, "src/main/kotlin").canonicalFile
val nstudioGeneratedKotlin: File = File(nstudioKitDir, "generated/kotlin").canonicalFile
val nstudioFromCoreKotlin: File = File(nstudioKitDir, "src/fromcore/kotlin").canonicalFile
val nstudioGeneratedPkgDir: File = File(nstudioGeneratedKotlin, "org/nativescript/kit").canonicalFile

val localSrcRoot: File = file("src/main/kotlin").canonicalFile
val localOverrideRelPaths: Set<String> =
    if (localSrcRoot.isDirectory) {
        localSrcRoot
            .walkTopDown()
            .filter { it.isFile && it.extension == "kt" }
            .map { it.relativeTo(localSrcRoot).invariantSeparatorsPath }
            .toSet()
    } else {
        emptySet()
    }

android {
    namespace = "org.nativescript.kit"
    compileSdk = 36

    defaultConfig {
        minSdk = 24
        consumerProguardFiles(File(nstudioKitDir, "consumer-rules.pro"))
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
}

// Mount the stock @nstudio/nativescript-compiler kit-android source roots alongside our
// local overrides under packages/tooling/aot-kit-android/src/main/kotlin.
android.sourceSets["main"].java.srcDir(nstudioMainKotlin)
android.sourceSets["main"].java.srcDir(nstudioGeneratedKotlin)
android.sourceSets["main"].java.srcDir(nstudioFromCoreKotlin)

// Preserve stock compiler -PkitOverlay / -PkitOverlayReplaces (e.g. xml-free overlay).
val overlay = providers.gradleProperty("kitOverlay").orNull
val replaced = providers.gradleProperty("kitOverlayReplaces").orNull?.split(",")?.toSet() ?: emptySet()
if (overlay != null) {
    android.sourceSets["main"].java.srcDir("$overlay/kotlin")
}

// Preserve stock compiler -PkitAdapterSources (framework adapters).
providers.gradleProperty("kitAdapterSources").orNull?.split(",")?.forEach {
    android.sourceSets["main"].java.srcDir(it)
}

tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>().configureEach {
    exclude { elem ->
        if (elem.isDirectory) return@exclude false
        val f = elem.file.canonicalFile
        if (f.parentFile == nstudioGeneratedPkgDir && f.name in replaced) return@exclude true
        val rel =
            when {
                f.startsWith(nstudioMainKotlin) ->
                    f.relativeTo(nstudioMainKotlin).invariantSeparatorsPath
                f.startsWith(nstudioGeneratedKotlin) ->
                    f.relativeTo(nstudioGeneratedKotlin).invariantSeparatorsPath
                f.startsWith(nstudioFromCoreKotlin) ->
                    f.relativeTo(nstudioFromCoreKotlin).invariantSeparatorsPath
                else -> null
            }
        rel != null && rel in localOverrideRelPaths
    }
    if (name.contains("Release")) {
        compilerOptions.freeCompilerArgs.addAll(
            "-Xno-param-assertions",
            "-Xno-call-assertions",
            "-Xno-receiver-assertions",
        )
    }
}

val widgetsAar: String = providers.gradleProperty("nativescriptWidgetsAar").get()

dependencies {
    api(files(widgetsAar))
    api("androidx.appcompat:appcompat:1.7.0")
    api("androidx.activity:activity:1.8.1")
    api("androidx.fragment:fragment:1.8.5")
    api("androidx.core:core:1.13.0")
    implementation("androidx.transition:transition:1.5.1")
    implementation("androidx.exifinterface:exifinterface:1.3.7")
}

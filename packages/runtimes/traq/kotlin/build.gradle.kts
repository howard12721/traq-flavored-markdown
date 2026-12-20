import org.jetbrains.kotlin.gradle.plugin.mpp.KotlinNativeTarget

plugins {
    alias(libs.plugins.ktlint)
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.android.kotlin.multiplatform.library)
}

val workspace = rootDir
val nativeDir = workspace.resolve("target/native")
val hostOS = System.getProperty("os.name")
val isWindows = hostOS.startsWith("Windows")
val isMac = hostOS == "Mac OS X"
val androidApi = checkNotNull(kotlin.android.minSdk)

// GUI builds often inherit a minimal PATH without rustup's proxy directory.
val cargo =
    providers.gradleProperty("cargoExecutable").orElse(
        providers.provider {
            val executable = if (isWindows) "cargo.exe" else "cargo"
            val cargoHome = System.getenv("CARGO_HOME")?.let(::File) ?: File(System.getProperty("user.home"), ".cargo")
            val paths =
                System
                    .getenv("PATH")
                    .orEmpty()
                    .split(File.pathSeparator)
                    .filter(String::isNotEmpty)
            (paths.map(::File) + cargoHome.resolve("bin"))
                .map { it.resolve(executable) }
                .firstOrNull { it.isFile && it.canExecute() }
                ?.absolutePath
                ?: error("Cargo not found. Install rustup or set -PcargoExecutable=/path/to/cargo")
        },
    )

fun buildRust(
    name: String,
    target: String? = null,
) = tasks.register<Exec>(name) {
    workingDir(workspace)
    commandLine(cargo.get(), "build", "--locked", "--profile", "native", "-p", "traq-markdown-c-api")
    args("--target-dir", workspace.resolve("target"))
    if (target != null) args("--target", target)
}

fun KotlinNativeTarget.bindRust(triple: String) {
    val directory = workspace.resolve("target/$triple/native")
    val rust = buildRust("buildRust${name.replaceFirstChar(Char::uppercase)}", triple)
    val traq =
        compilations["main"].cinterops.create("traq") {
            includeDirs(file("../include"))
            extraOpts("-libraryPath", directory.absolutePath, "-staticLibrary", "libtraq_markdown.a")
        }
    tasks.named(traq.interopProcessingTaskName) {
        dependsOn(rust)
        inputs.files(file("../include/traq_markdown.h"), directory.resolve("libtraq_markdown.a"))
    }
}

val jniSource = file("src/jniMain/cpp/traq_jni.cpp")
val headers = file("../include")

// Compile against the C header and embed the Rust static library in a single JNI library.
fun Exec.linkJni(
    compiler: String,
    archive: File,
    output: File,
    android: Boolean = false,
) {
    inputs.files(jniSource, headers.resolve("traq_markdown.h"), archive)
    outputs.file(output)
    if (!android && isWindows) {
        workingDir(output.parentFile)
        commandLine(
            compiler,
            "/nologo",
            "/std:c++17",
            "/O2",
            "/LD",
            "/MD",
            "/I$headers",
            jniSource,
            archive,
            "/Fe:$output",
            "advapi32.lib",
            "bcrypt.lib",
            "kernel32.lib",
            "ntdll.lib",
            "userenv.lib",
            "ws2_32.lib",
            "shell32.lib",
            "ole32.lib",
            "dbghelp.lib",
        )
    } else {
        commandLine(
            compiler,
            "-std=c++17",
            "-O2",
            "-fPIC",
            "-fvisibility=hidden",
            "-fno-exceptions",
            "-fno-rtti",
            "-Wall",
            "-Wextra",
            "-Werror",
            "-I$headers",
            jniSource,
            archive,
            "-o",
            output,
        )
        if (isMac && !android) {
            args("-dynamiclib", "-Wl,-dead_strip", "-Wl,-exported_symbol,_Java_*")
        } else {
            args("-shared", "-Wl,--exclude-libs,ALL", "-Wl,--gc-sections", "-Wl,-z,defs", "-s")
            if (android) {
                args("-Wl,-soname,${output.name}", "-Wl,-z,max-page-size=16384", "-llog")
            } else {
                args("-pthread")
            }
            args("-ldl", "-lm")
        }
    }
}

val rustJvm = buildRust("buildRustJvm")
val jvmLibrary = layout.buildDirectory.file("jni/jvm/" + System.mapLibraryName("traq_markdown_jni"))
val linkJniJvm =
    tasks.register<Exec>("linkJniJvm") {
        dependsOn(rustJvm)
        val archive = nativeDir.resolve(if (isWindows) "traq_markdown.lib" else "libtraq_markdown.a")
        linkJni(if (isWindows) "cl" else "cc", archive, jvmLibrary.get().asFile)

        // Android Studio's bundled macOS runtime may omit JNI headers.
        var include = File(System.getProperty("java.home"), "include")
        if (!include.resolve("jni.h").isFile && isMac) {
            val home =
                providers
                    .exec { commandLine("/usr/libexec/java_home") }
                    .standardOutput.asText
                    .get()
                    .trim()
            include = File(home, "include")
        }
        val platform =
            when {
                isWindows -> "win32"
                isMac -> "darwin"
                else -> "linux"
            }
        inputs.files(include.resolve("jni.h"), include.resolve("$platform/jni_md.h"))
        val flag = if (isWindows) "/I" else "-I"
        args("$flag$include", "$flag$include/$platform")
        inputs.property("command", commandLine)
    }

abstract class AndroidLibraries : Sync() {
    @get:OutputDirectory abstract val outputDirectory: DirectoryProperty
}

val ndkVersion =
    libs.versions.android.ndk
        .get()
val androidNdk =
    providers
        .environmentVariable("ANDROID_NDK_HOME")
        .map(::File)
        .orElse(androidComponents.sdkComponents.sdkDirectory.map { it.dir("ndk/$ndkVersion").asFile })
val androidAbis = mapOf("arm64-v8a" to "aarch64-linux-android", "x86_64" to "x86_64-linux-android")
val androidBuilds =
    androidAbis.map { entry ->
        val abi = entry.key
        val triple = entry.value
        val arch = triple.substringBefore('-').replaceFirstChar(Char::uppercase)
        val host =
            when {
                isWindows -> "windows"
                isMac -> "darwin"
                else -> "linux"
            }
        val suffix = if (isWindows) ".cmd" else ""
        val clang =
            androidNdk.map {
                it.resolve("toolchains/llvm/prebuilt/$host-x86_64/bin/$triple$androidApi-clang$suffix")
            }
        val rust = buildRust("buildRustAndroid$arch", triple)
        rust.configure {
            val key = "CARGO_TARGET_${triple.uppercase().replace('-', '_')}_LINKER"
            doFirst {
                val linker = clang.get()
                check(linker.isFile) { "Install NDK $ndkVersion or set ANDROID_NDK_HOME. Missing $linker" }
                environment(key, linker)
            }
        }
        tasks.register<Exec>("linkJniAndroid$arch") {
            dependsOn(rust)
            val archive = workspace.resolve("target/$triple/native/libtraq_markdown.a")
            val output = layout.buildDirectory.file("jni/android/$abi/libtraq_markdown_jni.so")
            linkJni(clang.get().absolutePath, archive, output.get().asFile, android = true)
            inputs.property("command", commandLine)
        }
    }
val androidLibraries =
    tasks.register<AndroidLibraries>("androidLibraries") {
        dependsOn(androidBuilds)
        from(layout.buildDirectory.dir("jni/android"))
        into(outputDirectory)
    }

kotlin {
    compilerOptions.optIn.add("jp.traq.markdown.sdk.spi.RuntimeImplementationApi")

    android {
        optimization.consumerKeepRules.publish = true
        optimization.consumerKeepRules.file("consumer-rules.pro")
        withDeviceTestBuilder {
            sourceSetTreeName = "test"
        }.configure {
            instrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        }
    }
    (targets["iosArm64"] as KotlinNativeTarget).bindRust("aarch64-apple-ios")
    (targets["iosSimulatorArm64"] as KotlinNativeTarget).bindRust("aarch64-apple-ios-sim")

    sourceSets {
        commonMain.dependencies {
            api(project(":sdk"))
            api(project(":profile-traq"))
        }
        jvmMain { kotlin.srcDir("src/jniMain/kotlin") }
        androidMain { kotlin.srcDir("src/jniMain/kotlin") }
        getByName("androidDeviceTest").dependencies {
            implementation(libs.androidx.test.runner)
        }
    }
}

androidComponents.onVariants { variant ->
    variant.sources.jniLibs!!.addGeneratedSourceDirectory(androidLibraries, AndroidLibraries::outputDirectory)
    // Android host tests run System.loadLibrary on the build machine.
    variant.hostTests.values.forEach { host ->
        host.configureTestTask { test ->
            test.dependsOn(linkJniJvm)
            test.inputs.file(jvmLibrary)
            test.systemProperty("java.library.path", jvmLibrary.get().asFile.parent)
        }
    }
}

tasks.named<ProcessResources>("jvmProcessResources") {
    dependsOn(linkJniJvm)
    from(jvmLibrary) { into("META-INF/native") }
}

tasks.withType<Test>().configureEach {
    jvmArgs("--enable-native-access=ALL-UNNAMED")
}

tasks.named<Test>("jvmTest") {
    jvmArgs("-Xcheck:jni")
}

tasks.named<ProcessResources>("jvmTestProcessResources") {
    from(workspace.resolve("tests/fixtures/traq")) { include("traq-v1-*.json") }
}

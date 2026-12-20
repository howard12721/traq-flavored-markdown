package jp.traq.markdown.build

import org.gradle.api.Project
import org.gradle.api.file.Directory
import org.gradle.api.file.DirectoryProperty
import org.gradle.api.provider.Provider
import org.gradle.api.tasks.Exec
import org.gradle.api.tasks.OutputDirectory
import org.gradle.api.tasks.Sync
import org.gradle.api.tasks.TaskProvider
import org.gradle.kotlin.dsl.register
import java.io.File

abstract class AndroidLibraries : Sync() {
    @get:OutputDirectory abstract val outputDirectory: DirectoryProperty
}

class NativeBuild(
    project: Project,
) {
    private val tasks = project.tasks
    private val providers = project.providers
    private val layout = project.layout
    private val workspace = project.rootDir
    private val nativeDir = workspace.resolve("target/native")
    private val hostOS = System.getProperty("os.name")
    private val isWindows = hostOS.startsWith("Windows")
    private val isMac = hostOS == "Mac OS X"
    private val jniSource = project.file("src/jniMain/cpp/traq_jni.cpp")
    private val headers = project.file("../include")

    // GUI builds often inherit a minimal PATH without rustup's proxy directory.
    private val cargo =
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

    // Compile against the C header and embed the Rust static library in a single JNI library.
    private fun Exec.linkJni(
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

    private val rustJvm = buildRust("buildRustJvm")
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

    fun androidLibraries(
        sdk: Provider<Directory>,
        ndkVersion: String,
        androidApi: Int,
        androidAbis: Map<String, String>,
    ): TaskProvider<AndroidLibraries> {
        val androidNdk =
            providers
                .environmentVariable("ANDROID_NDK_HOME")
                .map(::File)
                .orElse(sdk.map { it.dir("ndk/$ndkVersion").asFile })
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
        return tasks.register<AndroidLibraries>("androidLibraries") {
            dependsOn(androidBuilds)
            from(layout.buildDirectory.dir("jni/android"))
            into(outputDirectory)
        }
    }
}

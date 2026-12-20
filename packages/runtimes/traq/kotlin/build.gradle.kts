import jp.traq.markdown.build.AndroidLibraries
import jp.traq.markdown.build.NativeBuild
import org.jetbrains.kotlin.gradle.plugin.mpp.KotlinNativeTarget

plugins {
    alias(libs.plugins.ktlint)
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.android.kotlin.multiplatform.library)
}

val native = NativeBuild(project)
val androidLibraries =
    native.androidLibraries(
        sdk = androidComponents.sdkComponents.sdkDirectory,
        ndkVersion =
            libs.versions.android.ndk
                .get(),
        androidApi = checkNotNull(kotlin.android.minSdk),
        androidAbis = mapOf("arm64-v8a" to "aarch64-linux-android", "x86_64" to "x86_64-linux-android"),
    )

fun KotlinNativeTarget.bindRust(triple: String) {
    val directory = rootDir.resolve("target/$triple/native")
    val rust = native.buildRust("buildRust${name.replaceFirstChar(Char::uppercase)}", triple)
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
            test.dependsOn(native.linkJniJvm)
            test.inputs.file(native.jvmLibrary)
            test.systemProperty(
                "java.library.path",
                native.jvmLibrary
                    .get()
                    .asFile.parent,
            )
        }
    }
}

tasks.named<ProcessResources>("jvmProcessResources") {
    dependsOn(native.linkJniJvm)
    from(native.jvmLibrary) { into("META-INF/native") }
}

tasks.withType<Test>().configureEach {
    jvmArgs("--enable-native-access=ALL-UNNAMED")
}

tasks.named<Test>("jvmTest") {
    jvmArgs("-Xcheck:jni")
}

tasks.named<ProcessResources>("jvmTestProcessResources") {
    from(rootDir.resolve("tests/fixtures/traq")) { include("traq-v1-*.json") }
}

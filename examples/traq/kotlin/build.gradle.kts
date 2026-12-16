import org.jetbrains.kotlin.gradle.ExperimentalKotlinGradlePluginApi

plugins {
    alias(libs.plugins.ktlint)
    alias(libs.plugins.kotlin.multiplatform)
}

kotlin {
    sourceSets.commonMain.dependencies {
        implementation(project(":runtime-traq"))
    }

    @OptIn(ExperimentalKotlinGradlePluginApi::class)
    jvm().mainRun {
        mainClass.set("MainKt")
    }
}

tasks.withType<JavaExec>().configureEach {
    jvmArgs("--enable-native-access=ALL-UNNAMED")
}

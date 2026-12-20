plugins {
    alias(libs.plugins.ktlint)
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.android.kotlin.multiplatform.library)
}

kotlin {
    iosArm64()
    iosSimulatorArm64()

    compilerOptions.optIn.add("jp.traq.markdown.sdk.spi.RuntimeImplementationApi")

    sourceSets.commonMain.dependencies {
        api(project(":core"))
        api(libs.kotlinx.serialization.json)
        implementation(libs.kotlinx.atomicfu)
    }
}

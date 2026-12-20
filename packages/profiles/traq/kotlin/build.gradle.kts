plugins {
    alias(libs.plugins.ktlint)
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.android.kotlin.multiplatform.library)
}

kotlin {
    iosArm64()
    iosSimulatorArm64()

    sourceSets.commonMain.dependencies {
        api(project(":sdk"))
        api(project(":plugin-commonmark"))
        api(project(":plugin-extensions"))
        api(project(":plugin-traq"))
    }
}

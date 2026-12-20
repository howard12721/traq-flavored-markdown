plugins {
    `kotlin-dsl`
    alias(libs.plugins.ktlint)
}

ktlint {
    version.set(libs.versions.ktlint)
}

repositories {
    gradlePluginPortal()
    mavenCentral()
}

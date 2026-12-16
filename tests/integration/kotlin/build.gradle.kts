plugins {
    alias(libs.plugins.ktlint)
    alias(libs.plugins.kotlin.multiplatform)
}

kotlin {
    sourceSets.jvmTest.dependencies {
        implementation(project(":runtime-traq"))
        implementation(libs.kotlinx.serialization.json)
    }
}

tasks.named<Test>("jvmTest") {
    jvmArgs("--enable-native-access=ALL-UNNAMED")
}

tasks.named<ProcessResources>("jvmTestProcessResources") {
    from(rootProject.file("tests/fixtures")) {
        include("source-spans.json", "traq/traq-v1-*.json", "traq/processing-plain-text.json")
    }
}

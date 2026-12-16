pluginManagement {
    repositories {
        mavenCentral()
        google()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositories {
        mavenCentral()
        google()
    }
}

rootProject.name = "traq-flavored-markdown"

fun markdownModule(
    name: String,
    directory: String,
) {
    include(":$name")
    project(":$name").projectDir = file("packages/$directory/kotlin")
}

markdownModule("core", "core")
markdownModule("sdk", "sdk")

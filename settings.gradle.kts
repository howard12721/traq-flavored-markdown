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
markdownModule("plugin-commonmark", "plugins/commonmark")
markdownModule("plugin-extensions", "plugins/extensions")
markdownModule("plugin-traq", "plugins/traq")
markdownModule("profile-traq", "profiles/traq")
markdownModule("runtime-traq", "runtimes/traq")

include(":examples")
project(":examples").projectDir = file("examples/traq/kotlin")

include(":integration")
project(":integration").projectDir = file("tests/integration/kotlin")

import com.android.build.api.dsl.KotlinMultiplatformAndroidLibraryTarget
import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import org.jetbrains.kotlin.gradle.dsl.KotlinMultiplatformExtension
import org.jlleitschuh.gradle.ktlint.KtlintExtension

plugins {
    alias(libs.plugins.ktlint)
    alias(libs.plugins.kotlin.multiplatform) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.android.kotlin.multiplatform.library) apply false
}

val catalog = libs
val bytecodeTarget = JvmTarget.fromTarget(catalog.versions.jvmTarget.get())

allprojects {
    pluginManager.withPlugin(
        catalog.plugins.ktlint
            .get()
            .pluginId,
    ) {
        extensions.configure<KtlintExtension> {
            version.set(catalog.versions.ktlint)
            filter { exclude("**/Generated*.kt") }
        }
    }
}

subprojects {
    group = "jp.traq.markdown"

    pluginManager.withPlugin(
        catalog.plugins.kotlin.multiplatform
            .get()
            .pluginId,
    ) {
        extensions.configure<KotlinMultiplatformExtension> {
            jvm { compilerOptions.jvmTarget.set(bytecodeTarget) }
            sourceSets.commonTest.dependencies { implementation(catalog.kotlin.test) }
        }
    }

    pluginManager.withPlugin(
        catalog.plugins.android.kotlin.multiplatform.library
            .get()
            .pluginId,
    ) {
        extensions.configure<KotlinMultiplatformExtension> {
            iosArm64()
            iosSimulatorArm64()
            targets.named<KotlinMultiplatformAndroidLibraryTarget>("android") {
                namespace = "jp.traq.markdown." + project.name.replace('-', '.')
                compileSdk =
                    catalog.versions.android.compileSdk
                        .get()
                        .toInt()
                minSdk =
                    catalog.versions.android.minSdk
                        .get()
                        .toInt()
                compilerOptions.jvmTarget.set(bytecodeTarget)
                withHostTest {}
            }
        }
    }
}

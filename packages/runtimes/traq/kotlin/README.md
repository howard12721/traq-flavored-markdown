# traQ Markdown for Kotlin Multiplatform

The `:runtime-traq` module provides parsing, syntax markers, extraction,
plain-text rendering and reference processing through the
[native C ABI](../include/traq_markdown.h).

## Use from another project

Include the repository as a Gradle composite in `settings.gradle.kts`.
Use the path to your checkout.

```kotlin
includeBuild("../traq-flavored-markdown")
```

Choose one dependency in `commonMain`. Each includes the modules it needs.

| Gradle module under `jp.traq.markdown`                        | Use                                                        |
| ------------------------------------------------------------- | ---------------------------------------------------------- |
| [`core`](../../../core/README.md#kotlin-multiplatform)        | Generic document model, source edits and validation        |
| `plugin-commonmark`, `plugin-extensions`, `plugin-traq`       | Typed nodes and schema for a single plugin                 |
| [`profile-traq`](../../../profiles/traq/README.md)            | All three plugins, combined traQ schema and v1 recipe      |
| [`sdk`](../../../sdk/README.md#implementing-a-kotlin-runtime) | Parser API, grammar DSL and SPI for implementing a runtime |
| `runtime-traq`                                                | The SDK, traQ profile and native backend                   |

Only `runtime-traq` needs the Rust library. To parse Markdown, use the following.

```kotlin
kotlin {
    sourceSets.commonMain.dependencies {
        implementation("jp.traq.markdown:runtime-traq")
    }
}
```

## Process a message with the Kotlin DSL

Run the [Kotlin examples](../../../../examples/traq/README.md) with
`./gradlew -q :examples:jvmRun` from the repository root.

```kotlin
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.Origin
import jp.traq.markdown.runtime.traq.parse
import jp.traq.markdown.runtime.traq.withParser

data class Preview(val text: String, val attachments: List<String>)

fun previews(sources: List<String>, baseUrl: String): List<Preview> = withParser(v1) {
    val origin = Origin(baseUrl)
    sources.map { source ->
        val result = parse(source) {
            plainText(origin)
            extract(origin)
        }
        Preview(result.requirePlainText(), result.requireExtraction().attachments)
    }
}
```

Use `parse(source)` or `parseInline(source)` for just the AST. To request
one or more outputs, import the corresponding extension from
`jp.traq.markdown.runtime.traq` and pass a selection block. The block
registers jobs. After it returns, the runtime parses the source once
and returns a `ParseResult`. Read selected values with the matching
`require…()` methods. Reading the same value again does no extra work.

```kotlin
val text = withParser(v1) { parse(source) { plainText() }.requirePlainText() }
```

| Selection                  | Read the selected value                  |
| -------------------------- | ---------------------------------------- |
| `extract(origin)`          | `result.requireExtraction()`             |
| `plainText(origin)`        | `result.requirePlainText()`              |
| `ast()`                    | `result.requireDocument()`               |
| `planReferenceEmbedding()` | `result.requireReferenceEmbeddingPlan()` |
| `unembedReferences()`      | `result.requireUnembeddedReferences()`   |

Requiring an unselected output throws `IllegalStateException` naming the
missing selection. An empty string is a valid result. For extraction and
rendering, use `Origin(baseUrl)` to specify a link origin or omit it to
use the default.

Supply a recipe, a `configure` block, or both. Use `v1` for traQ syntax.
A `configure` block without a recipe starts with no plugins. Add `CORE` to
supply the required text provider. Omitting both arguments is a compile error.

```kotlin
import jp.traq.markdown.plugins.commonmark.Syntax.CORE
import jp.traq.markdown.plugins.extensions.Syntax.MATH
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.withParser

val withoutMath = withParser(v1, configure = { removePlugin(MATH) }) { parse(source) }
val commonMark = withParser(configure = { addPlugin(CORE) }) { parse(source) }
val custom = withParser(configure = {
    addPlugin(CORE)
    addPlugin(MATH)
    moveRuleBefore(inlineRule(MATH, "math"), inlineRule(CORE, "code"))
}) { parse(source) }
```

Put the loop inside the block to reuse one parser. Both forms of `withParser`
lend a `Parser<Traq>`, even when you customize the grammar. Import `Parser`
from `jp.traq.markdown.sdk` and `Traq` from `jp.traq.markdown.runtime.traq`
when writing a helper that uses traQ processing. Helpers that only use shared
parsing operations can take `Parser<*>`.

On normal return, early return, or failure, the block releases the native
handle. Calling a parser after its block ends throws `IllegalStateException`.

Rust builds one document per request, uses it for all selected jobs and
drops it after composing the reply. Only `ast()` requests encoding, transfer
and reconstruction of that tree in Kotlin. Results remain readable after
the block ends. Reference candidates expose a UTF-8 `span` that can be
passed directly to `document.slice(candidate.span)`. Their `kind` uses the same
`jp.traq.markdown.plugins.traq.ReferenceKind` as `Reference.type`.

Select at least one output. Identical requests share one job. Requesting
the same output with different options throws `IllegalArgumentException`.

```kotlin
val documents = withParser(v1) {
    sources.map { parse(it) }
}
```

See the
[grammar example](../../../../examples/traq/kotlin/src/commonMain/kotlin/03_grammar.kt)
for customization.

## Process existing documents

To process existing
[documents](../../../core/README.md#kotlin-multiplatform), including edited
snapshots, create a renderer or extractor once and reuse it.

```kotlin
val origin = Origin(baseUrl)
val texts = withPlainTextRenderer(origin, WhitespacePolicy.PRESERVE) {
    documents.map { render(it) }
}
val extractions = withExtractor(origin) {
    documents.map { extract(it) }
}
```

Both functions live in `jp.traq.markdown.runtime.traq` and release their own
handle on exit.

- Catch `ValidationError` for local document and source validation failures.
  Invalid Unicode in Kotlin inputs has code `INVALID_UTF8`.
- Catch `MarkdownException` for structured engine failures and documents
  that cannot be sent to this runtime. Inspect `error` for the code and path.
- Catch `ProtocolException` for malformed responses or incompatible contracts.
  Decoder failures retain the original exception as their cause.
- Invalid selections and conflicting options throw `IllegalArgumentException`.
  Using a closed session or requiring an unselected output throws
  `IllegalStateException`.

Import `jp.traq.markdown.runtime.traq.capabilities` for the grammar catalog
and resource limits. The binding compares `tfm_abi_id()`
with the generated header’s `TFM_ABI_ID` before reading the contract.
Before opening a session it verifies the generated wire contract ID and
document limits. The [SDK](../../../sdk/README.md#implementing-a-kotlin-runtime)
derives payload readers and writers from the profile schema and verifies
the [binary layout](../binary.md). Parsing builds a Kotlin-owned document
that survives the parser block. Standalone consumers receive a binary frame
with the full source, including when you pass an edited snapshot.
The [traQ runtime](src/commonMain/kotlin/jp/traq/markdown/runtime/traq/internal/ProjectionCodec.kt)
encodes the source and selected processing jobs into one JSON request.
It validates and decodes the ordered results from a JSON reply or, when
`ast()` is selected, from the last section of a TFMB frame. Selecting only
`ast()` uses the ordinary parser.

## Build and test

Use JDK 21 and rustup. Run these commands at the repository root. Gradle
builds `traq-markdown-c-api` with the Cargo `native` profile for the requested
platforms. Generated Kotlin sources are checked in. Run `bun run generate:bindings`
after editing the Rust contracts or the shared profile recipe.

Use the checked-in Gradle Wrapper. The [version catalog](../../../../gradle/libs.versions.toml)
pins the Kotlin and Android plugins, libraries, JVM target, and Android SDK
and NDK versions for all modules. The Gradle distribution and its checksum
are in [gradle-wrapper.properties](../../../../gradle/wrapper/gradle-wrapper.properties).

Gradle searches `PATH` and then the rustup proxy directory (`$CARGO_HOME/bin`
or `~/.cargo/bin`). This also works when Android Studio starts without your
shell environment. For a nonstandard installation, set
`cargoExecutable=/absolute/path/to/cargo` in your user Gradle properties
or pass `-PcargoExecutable=/absolute/path/to/cargo`.

Android and JVM share a [JNI bridge](src/jniMain/cpp/traq_jni.cpp). Gradle
links the Rust static library into `traq_markdown_jni` for each target.

### JVM

```sh
./gradlew jvmTest :runtime-traq:jvmJar
```

Use a full JDK with JNI headers and a C++17 compiler (Xcode Command Line
Tools on macOS, GCC or Clang on Linux, MSVC in a developer shell on Windows).
The JAR embeds the JNI library for the build host's OS and architecture.
The JVM loader calls `System.load` on an extracted copy. Windows locks loaded
DLLs through JVM shutdown, so the loader reuses a verified copy per SHA-256
digest under `%LOCALAPPDATA%\traq-markdown\native` (falling back to the user
home directory). Independent class loaders in one JVM use numbered copies
of the same DLL, which later runs can reuse. Other platforms use a temporary file.
Build on each platform you ship.

On JDK 24 and later, pass `--enable-native-access=ALL-UNNAMED` to the JVM
when running an application with the runtime JAR on the classpath.
The Gradle example and tests already set this flag.

### Android

Install Android SDK platform 36 and NDK r28c (`28.2.13676358`) with SDK Manager.
Gradle uses the SDK's side-by-side NDK by default. Set `ANDROID_NDK_HOME`
to select another compatible NDK. The runtime AAR contains
`libtraq_markdown_jni.so` for `arm64-v8a` and `x86_64` and targets API 24
or higher. Limit the application's ABI filters to these architectures.

```sh
rustup target add aarch64-linux-android x86_64-linux-android
./gradlew testAndroidHostTest
./gradlew :runtime-traq:bundleAndroidMainAar
./gradlew :runtime-traq:connectedAndroidDeviceTest
```

Host tests run the common suite using the build machine's JNI library.
The last command tests the packaged Android library on a connected device
or emulator.

#### Local unit tests in an Android app

Local unit tests run on the host JVM. The Android runtime calls
`System.loadLibrary("traq_markdown_jni")`, so the app's test JVM needs
the JNI library built for the host. Gradle configures this automatically
for the runtime module's own tests only.

With the [composite build](#use-from-another-project) above, install the
[JVM build prerequisites](#jvm) and add this to the app module's
`build.gradle.kts`:

```kotlin
val markdown = gradle.includedBuild("traq-flavored-markdown")
val hostJni = markdown.projectDir.resolve("packages/runtimes/traq/kotlin/build/jni/jvm")

tasks.withType<Test>().configureEach {
    dependsOn(markdown.task(":runtime-traq:linkJniJvm"))
    inputs.dir(hostJni)
    systemProperty("java.library.path", hostJni.absolutePath)
}
```

Run `./gradlew :app:testDebugUnitTest` from the app's project root.
Instrumented tests use the Android libraries packaged in the AAR.

### iOS

Use an Apple silicon Mac with Xcode and an installed iOS simulator runtime.

```sh
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
./gradlew :runtime-traq:compileKotlinIosArm64 iosSimulatorArm64Test
```

Kotlin/Native cinterop reads the C header and embeds the per-target Rust
static library in its interop library for device and simulator builds.

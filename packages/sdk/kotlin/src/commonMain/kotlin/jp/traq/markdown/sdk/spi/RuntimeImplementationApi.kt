package jp.traq.markdown.sdk.spi

/** Opt in when implementing a Markdown runtime. Parser clients use the public DSL. */
@RequiresOptIn(
    message = "This API is intended for Markdown runtime implementers.",
    level = RequiresOptIn.Level.ERROR,
)
@Retention(AnnotationRetention.BINARY)
@Target(AnnotationTarget.CLASS, AnnotationTarget.FUNCTION)
annotation class RuntimeImplementationApi

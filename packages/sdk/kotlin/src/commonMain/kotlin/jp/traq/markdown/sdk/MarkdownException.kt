package jp.traq.markdown.sdk

class MarkdownException(
    val error: MarkdownError,
) : RuntimeException(error.message)

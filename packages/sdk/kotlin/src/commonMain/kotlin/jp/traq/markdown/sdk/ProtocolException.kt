package jp.traq.markdown.sdk

/** The backend returned malformed data or implements an incompatible protocol. */
class ProtocolException(
    message: String,
    cause: Throwable? = null,
) : RuntimeException(message, cause)

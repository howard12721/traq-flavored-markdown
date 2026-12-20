package jp.traq.markdown.core

/** A document or source failure with a machine-readable location and limit. */
class ValidationError(
    val path: String,
    message: String,
    val code: Code = Code.INVALID_DOCUMENT,
    val resource: String? = null,
    val span: Span? = null,
    cause: Throwable? = null,
) : IllegalArgumentException("$path: $message", cause) {
    enum class Code { INVALID_DOCUMENT, INVALID_UTF8, RESOURCE_LIMIT }
}

internal fun limit(
    path: String,
    resource: String,
): Nothing = throw ValidationError(path, "$resource limit exceeded", ValidationError.Code.RESOURCE_LIMIT, resource)

internal inline fun <T> validateAt(
    path: String,
    action: () -> T,
): T =
    try {
        action()
    } catch (error: ValidationError) {
        throw error
    } catch (error: CharacterCodingException) {
        throw ValidationError(path, "Invalid Unicode", ValidationError.Code.INVALID_UTF8, cause = error)
    } catch (error: IllegalArgumentException) {
        throw ValidationError(path, error.message ?: "Invalid value", cause = error)
    }

internal fun String.utf8(path: String): ByteArray = validateAt(path) { encodeToByteArray(throwOnInvalidSequence = true) }

/** Validate Unicode and count UTF-8 bytes without allocating an encoded copy. */
fun String.utf8ByteLength(path: String): Long {
    var size = 0L
    forEachUtf8Width(path) { size += it }
    return size
}

/** JSON Schema string lengths count Unicode scalars, including combining marks. */
fun String.unicodeScalarCount(): Int {
    var count = 0
    forEachUtf8Width("$") { count++ }
    return count
}

internal inline fun String.forEachUtf8Width(
    path: String,
    consume: (Int) -> Unit,
) {
    var i = 0

    while (i < length) {
        val char = this[i++]

        when {
            char.code < 0x80 -> {
                consume(1)
            }

            char.code < 0x800 -> {
                consume(2)
            }

            !char.isSurrogate() -> {
                consume(3)
            }

            char.isHighSurrogate() && getOrNull(i)?.isLowSurrogate() == true -> {
                i++
                consume(4)
            }

            else -> {
                throw ValidationError(path, "Invalid Unicode", ValidationError.Code.INVALID_UTF8)
            }
        }
    }
}

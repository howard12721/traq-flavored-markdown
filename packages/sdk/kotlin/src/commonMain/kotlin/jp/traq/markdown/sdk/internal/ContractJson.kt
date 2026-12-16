package jp.traq.markdown.sdk.internal

import kotlinx.serialization.json.*

/** Reject duplicate keys, invalid literals and unpaired surrogates in JSON. */
internal object ContractJson {
    // Bound the JSON parser's stack independently of AST node depth.
    private const val MAX_NESTING = 260

    fun parse(bytes: ByteArray): JsonElement {
        val text = bytes.decodeToString(throwOnInvalidSequence = true)
        val fields = scan(text)
        val value = Json.parseToJsonElement(text)
        // An object loses one field for each duplicate, including escaped spellings of a key.
        require(countFields(value) == fields) { "Duplicate JSON field" }
        return value
    }

    // Scan before building the tree so even malformed input has bounded nesting. Every
    // object member has exactly one colon outside strings. Leave JSON syntax to kotlinx.
    private fun scan(text: String): Int {
        var quoted = false
        var escaped = false
        var fields = 0
        var depth = 0
        for (char in text) {
            if (quoted) {
                when {
                    char < ' ' -> throw IllegalArgumentException("Unescaped control character")
                    escaped -> escaped = false
                    char == '\\' -> escaped = true
                    char == '"' -> quoted = false
                }
            } else {
                when (char) {
                    '"' -> quoted = true
                    ':' -> fields++
                    '{', '[' -> require(++depth <= MAX_NESTING) { "JSON nesting limit exceeded" }
                    '}', ']' -> depth--
                }
            }
        }
        return fields
    }

    private fun countFields(element: JsonElement): Int =
        when (element) {
            is JsonObject -> {
                for (key in element.keys) checkUnicode(key)
                element.size + element.values.sumOf(::countFields)
            }

            is JsonArray -> {
                element.sumOf(::countFields)
            }

            is JsonPrimitive -> {
                if (element.isString) {
                    checkUnicode(element.content)
                } else {
                    val token = element.content
                    require(token == "null" || token == "true" || token == "false" || number.matches(token)) {
                        "Invalid JSON literal"
                    }
                }
                0
            }
        }

    private fun checkUnicode(value: String) {
        if (value.any { it.isSurrogate() }) {
            val _ = value.encodeToByteArray(throwOnInvalidSequence = true)
        }
    }

    private val number = Regex("""-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?""")
}

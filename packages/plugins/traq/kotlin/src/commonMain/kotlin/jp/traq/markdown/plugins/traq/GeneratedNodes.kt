// Generated from Rust contracts. Do not edit.
package jp.traq.markdown.plugins.traq

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*

data object BlankLine : Payload

data class Embedding(
    val id: ReferenceIdentity,
    val label: String,
    val literal: String,
    val type: EmbeddingKind,
) : Payload

enum class EmbeddingKind {
    FILE,
    MESSAGE,
}

typealias ReferenceIdentity = String

data class Reference(
    val id: ReferenceIdentity,
    val label: String,
    val type: ReferenceKind,
) : Payload

enum class ReferenceKind {
    USER,
    GROUP,
    CHANNEL,
}

data object Spoiler : Payload

data class Stamp(
    val effects: StampEffects,
    val kind: StampKind,
    val literal: String,
) : Payload

enum class StampAnimation {
    ROTATE,
    ROTATE_INV,
    WIGGLE,
    PARROT,
    ZOOM,
    INVERSION,
    TURN,
    TURN_V,
    HAPPA,
    PYON,
    FLASHY,
    PULL,
    ATSUMORI,
    STRETCH,
    STRETCH_V,
    CONGA,
    CONGA_INV,
    RAINBOW,
    ASCENSION,
    SHAKE,
    PARTY,
    ATTRACT,
}

data class StampEffects(
    val animations: kotlin.collections.List<StampAnimation>,
    val size: StampSize,
) {
    init {
        require(animations.size <= 5)
    }
}

sealed interface StampKind {
    data class Normal(
        val name: String,
    ) : StampKind

    data class User(
        val name: String,
    ) : StampKind

    data class HexColor(
        val rgb: Int,
    ) : StampKind {
        init {
            require(rgb >= 0 && rgb <= 16777215)
        }
    }

    data class HexRgbaColor(
        val rgba: Long,
    ) : StampKind {
        init {
            require(rgba >= 0 && rgba <= 4294967295)
        }
    }

    data class HslColor(
        val hue: Int,
        val lightness: Double,
        val saturation: Double,
    ) : StampKind {
        init {
            require(hue >= 0 && hue <= 359)
            require(lightness >= 0 && lightness <= 100)
            require(saturation >= 0 && saturation <= 100)
        }
    }
}

enum class StampSize {
    NONE,
    EX_LARGE,
    LARGE,
    SMALL,
}

fun DocumentBuilder.node(span: Span, payload: BlankLine) =
    node("traq.blank_line", span, payload)

fun DocumentBuilder.node(span: Span, payload: Embedding) =
    node("traq.embedding", span, payload)

fun DocumentBuilder.node(span: Span, payload: Reference) =
    node("traq.reference", span, payload)

fun DocumentBuilder.node(span: Span, payload: Spoiler, children: (DocumentBuilder.() -> Unit)? = null) =
    node("traq.spoiler", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: Stamp) =
    node("traq.stamp", span, payload)

val schema = DocumentSchema(mapOf(
    "traq.blank_line" to nodeDefinition<BlankLine>("block", Children.Leaf,
        payload = singleton(BlankLine),
    ),
    "traq.embedding" to nodeDefinition<Embedding>("inline", Children.Leaf,
        payload = record<Embedding>(immutable = true) {
            val idField = field("id", Embedding::id, StringShape)
            val labelField = field("label", Embedding::label, StringShape)
            val literalField = field("literal", Embedding::literal, StringShape)
            val typeField = field("type", Embedding::type, Enumeration(
                "file" to EmbeddingKind.FILE,
                "message" to EmbeddingKind.MESSAGE,
            ))
            construct { Embedding(id = it[idField], label = it[labelField], literal = it[literalField], type = it[typeField]) }
        },
    ),
    "traq.reference" to nodeDefinition<Reference>("inline", Children.Leaf,
        payload = record<Reference>(immutable = true) {
            val idField = field("id", Reference::id, StringShape)
            val labelField = field("label", Reference::label, StringShape)
            val typeField = field("type", Reference::type, Enumeration(
                "user" to ReferenceKind.USER,
                "group" to ReferenceKind.GROUP,
                "channel" to ReferenceKind.CHANNEL,
            ))
            construct { Reference(id = it[idField], label = it[labelField], type = it[typeField]) }
        },
    ),
    "traq.spoiler" to nodeDefinition<Spoiler>("inline", Children.Roles(listOf("inline"), false),
        payload = singleton(Spoiler),
    ),
    "traq.stamp" to nodeDefinition<Stamp>("inline", Children.Leaf,
        payload = record<Stamp>(immutable = true) {
            val effectsField = field("effects", Stamp::effects, record<StampEffects>(immutable = true) {
                val animationsField = field("animations", StampEffects::animations, ListShape(Enumeration(
                    "rotate" to StampAnimation.ROTATE,
                    "rotate-inv" to StampAnimation.ROTATE_INV,
                    "wiggle" to StampAnimation.WIGGLE,
                    "parrot" to StampAnimation.PARROT,
                    "zoom" to StampAnimation.ZOOM,
                    "inversion" to StampAnimation.INVERSION,
                    "turn" to StampAnimation.TURN,
                    "turn-v" to StampAnimation.TURN_V,
                    "happa" to StampAnimation.HAPPA,
                    "pyon" to StampAnimation.PYON,
                    "flashy" to StampAnimation.FLASHY,
                    "pull" to StampAnimation.PULL,
                    "atsumori" to StampAnimation.ATSUMORI,
                    "stretch" to StampAnimation.STRETCH,
                    "stretch-v" to StampAnimation.STRETCH_V,
                    "conga" to StampAnimation.CONGA,
                    "conga-inv" to StampAnimation.CONGA_INV,
                    "rainbow" to StampAnimation.RAINBOW,
                    "ascension" to StampAnimation.ASCENSION,
                    "shake" to StampAnimation.SHAKE,
                    "party" to StampAnimation.PARTY,
                    "attract" to StampAnimation.ATTRACT,
                )))
                val sizeField = field("size", StampEffects::size, Enumeration(
                    "none" to StampSize.NONE,
                    "ex-large" to StampSize.EX_LARGE,
                    "large" to StampSize.LARGE,
                    "small" to StampSize.SMALL,
                ))
                construct { StampEffects(animations = it[animationsField], size = it[sizeField]) }
            })
            val kindField = field("kind", Stamp::kind, Choice<StampKind>(
                "normal" to record<StampKind.Normal>(immutable = true) {
                    val nameField = field("name", StampKind.Normal::name, StringShape)
                    construct { StampKind.Normal(name = it[nameField]) }
                },
                "user" to record<StampKind.User>(immutable = true) {
                    val nameField = field("name", StampKind.User::name, StringShape)
                    construct { StampKind.User(name = it[nameField]) }
                },
                "hex_color" to record<StampKind.HexColor>(immutable = true) {
                    val rgbField = field("rgb", StampKind.HexColor::rgb, IntShape)
                    construct { StampKind.HexColor(rgb = it[rgbField]) }
                },
                "hex_rgba_color" to record<StampKind.HexRgbaColor>(immutable = true) {
                    val rgbaField = field("rgba", StampKind.HexRgbaColor::rgba, LongShape)
                    construct { StampKind.HexRgbaColor(rgba = it[rgbaField]) }
                },
                "hsl_color" to record<StampKind.HslColor>(immutable = true) {
                    val hueField = field("hue", StampKind.HslColor::hue, IntShape)
                    val lightnessField = field("lightness", StampKind.HslColor::lightness, DoubleShape)
                    val saturationField = field("saturation", StampKind.HslColor::saturation, DoubleShape)
                    construct { StampKind.HslColor(hue = it[hueField], lightness = it[lightnessField], saturation = it[saturationField]) }
                },
            ))
            val literalField = field("literal", Stamp::literal, StringShape)
            construct { Stamp(effects = it[effectsField], kind = it[kindField], literal = it[literalField]) }
        },
    ),
))

package jp.traq.markdown.profile.traq

import jp.traq.markdown.plugins.commonmark.schema as commonmark
import jp.traq.markdown.plugins.extensions.schema as extensions
import jp.traq.markdown.plugins.traq.schema as traq

val schema = commonmark + extensions + traq

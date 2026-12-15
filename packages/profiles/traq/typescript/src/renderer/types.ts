import type { DocumentConsumer } from '@traq-flavored-markdown/core'

import type { MessageResourceLink } from '../traq/messages/analysis.js'
import type { HtmlRendererOptions } from '../traq/profile/options.js'

export interface MessageRendererOptions extends HtmlRendererOptions {
  origin: string
}

export interface MessageRenderer {
  readonly renderStandard: DocumentConsumer<string>
  readonly renderCondensed: DocumentConsumer<string>
  readonly extractResourceLinks: DocumentConsumer<
    readonly MessageResourceLink[]
  >
}

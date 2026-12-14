import type { DocumentConsumer } from '@traq-flavored-markdown/core'

import type { ResourceLink } from '../traq/messages/resource-links.js'
import type { HtmlRendererOptions } from '../traq/profile/options.js'

export interface MessageRendererOptions extends HtmlRendererOptions {
  origin: string
}

export interface MessageRenderer {
  readonly renderStandard: DocumentConsumer<string>
  readonly renderCondensed: DocumentConsumer<string>
  readonly extractResourceLinks: DocumentConsumer<readonly ResourceLink[]>
}

import type {
  DocumentConsumer,
  DocumentContext,
  DocumentInput
} from '@traq-flavored-markdown/core'

import type { MessageAnalysis } from '../traq/messages/analysis.js'
import type { ResourceCard } from '../traq/messages/cards.js'
import type { HtmlRendererOptions } from '../traq/profile/options.js'

export interface MessageRendererOptions extends HtmlRendererOptions {
  origin: string
}

export interface RenderedMessage {
  rawText: string
  html: string
  cards: ResourceCard[]
}

export interface RenderedMessageViews {
  standard: RenderedMessage
  condensed: RenderedMessage
}

export interface MessageViewRenderer {
  render: DocumentConsumer<RenderedMessage>
}

export interface PreparedMessage {
  readonly context: DocumentContext
  readonly analysis: MessageAnalysis
  renderStandard(): RenderedMessage
  renderCondensed(): RenderedMessage
}

export interface MessageRenderer {
  prepare(document: DocumentInput): PreparedMessage
  render: DocumentConsumer<RenderedMessageViews>
  readonly standard: MessageViewRenderer
  readonly condensed: MessageViewRenderer
}

import { DocumentContext } from '@traq-flavored-markdown/core'
import type { ReadonlyDocument } from '@traq-flavored-markdown/core'
import { expect, test } from 'bun:test'

import fixtures from '../../../fixtures/document-structure.json' with { type: 'json' }
import { schema } from '../../../support/traq-markdown.ts'

test('SDK document validation follows the shared cross-language structure contract', () => {
  for (const fixture of fixtures) {
    const validate = () =>
      new DocumentContext(fixture.document as ReadonlyDocument, {
        schema: schema.withUnknownNodes()
      })

    if (fixture.valid) {
      expect(validate, fixture.name).not.toThrow()
    } else {
      expect(validate, fixture.name).toThrow()
    }
  }
})

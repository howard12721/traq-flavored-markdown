import { expect, test } from 'bun:test'

import linkFixtures from '../../../../../tests/fixtures/traq/traq-links.json' with { type: 'json' }
import { classifyTraqLink } from '../src/traq/messages/resource-links.js'

test('URL classification follows the shared Rust contract', () => {
  for (const fixture of linkFixtures) {
    expect(fixture.target, fixture.name).toEqual(
      classifyTraqLink(fixture.url, fixture.origin) ?? null
    )
  }
})

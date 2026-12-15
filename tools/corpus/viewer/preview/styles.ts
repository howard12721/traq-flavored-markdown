import candidate from '@traq-flavored-markdown/profile-traq/index.css?inline'
import highlight from 'highlight.js/styles/atom-one-light.css?inline'
import katex from 'katex/dist/katex.min.css?inline'

import content from './content.css?inline'
import reset from './reset.css?inline'

function sheet(css: string) {
  const result = new CSSStyleSheet()
  // Match link selectors against the inert marker instead of a navigable URL.
  result.replaceSync(css.replaceAll('[href]', '[data-link]'))
  return result
}

export function createPreviewStyles() {
  const baseline = document.getElementById('baseline-css')?.textContent
  const before = baseline ? sheet(JSON.parse(baseline) as string) : undefined
  const after = sheet(candidate)
  const math = sheet(katex)

  // Font faces must be registered on the document for shadow trees to see them.
  const fonts = Array.from(math.cssRules)
    .filter(rule => rule instanceof CSSFontFaceRule)
    .map(rule => rule.cssText)
  document.adoptedStyleSheets.push(sheet(fonts.join('\n')))

  const base = sheet(reset)
  const shared = [sheet(highlight), math, sheet(content)]

  return {
    before: [base, before ?? after, ...shared],
    after: [base, after, ...shared],
    fallback: !before
  }
}

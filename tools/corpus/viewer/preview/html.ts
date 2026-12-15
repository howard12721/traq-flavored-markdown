const allowed = new Set(
  'p div span pre code br hr strong b em i del s ins mark sub sup a ul ol li blockquote h1 h2 h3 h4 h5 h6 table thead tbody tr td th cite svg path line'.split(
    ' '
  )
)

const styleNames = [
  'height',
  'width',
  'min-width',
  'vertical-align',
  'margin-right',
  'margin-left',
  'top',
  'background-color',
  'text-align'
]

/** Preserve presentation inside the shadow tree without navigation or fetches. */
export function createInertPreviewFragment(
  html: string,
  document: Document = globalThis.document
) {
  const { Node, Element, HTMLElement, SVGElement } =
    document.defaultView ?? globalThis
  const template = document.createElement('template')
  template.innerHTML = html

  const copy = (node: Node): Node => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent ?? '')
    }

    if (!(node instanceof Element)) return document.createTextNode('')

    const element = node

    if (element.localName === 'img') {
      const span = document.createElement('span')
      span.className = 'preview-image'

      span.textContent =
        '[画像: ' + (element.getAttribute('alt') || '外部画像') + ']'

      return span
    }

    if (!allowed.has(element.localName)) return document.createTextNode('')

    const name = element.localName

    const value = ['svg', 'path', 'line'].includes(name)
      ? document.createElementNS('http://www.w3.org/2000/svg', name)
      : document.createElement(name)

    for (const attr of [
      'title',
      'dir',
      'preserveAspectRatio',
      'colspan',
      'rowspan',
      'start',
      'aria-hidden',
      'viewBox',
      'd',
      'width',
      'height',
      'x1',
      'x2',
      'y1',
      'y2'
    ]) {
      const text = element.getAttribute(attr)
      if (text !== null) value.setAttribute(attr, text)
    }

    for (const name of element.classList) value.classList.add(name)

    if (
      (element instanceof HTMLElement || element instanceof SVGElement) &&
      (value instanceof HTMLElement || value instanceof SVGElement)
    ) {
      for (const key of styleNames) {
        const text = element.style.getPropertyValue(key)
        if (text && !/url|var\(|attr\(/i.test(text)) {
          value.style.setProperty(key, text)
        }
      }
    }

    if (/^(p|h[1-6]|li|th|td)$/.test(name) && !value.hasAttribute('dir')) {
      value.setAttribute('dir', 'auto')
    }

    if (element.localName === 'a') {
      if (element.hasAttribute('href')) value.setAttribute('data-link', '')
      value.setAttribute('title', element.getAttribute('href') || 'リンク')
    }

    if (element.classList.contains('emoji')) {
      value.setAttribute(
        'title',
        element.getAttribute('title') || element.textContent || 'スタンプ'
      )
    }

    for (const child of Array.from(element.childNodes)) {
      value.appendChild(copy(child))
    }

    return value
  }

  const result = document.createDocumentFragment()

  for (const child of Array.from(template.content.childNodes)) {
    result.appendChild(copy(child))
  }

  return result
}

import { v1 } from '@traq-flavored-markdown/profile-traq'
import {
  analyzeForEditing,
  describeSource
} from '@traq-flavored-markdown/profile-traq/editor'
import '@traq-flavored-markdown/profile-traq/index.css'
import { createHtmlRenderer } from '@traq-flavored-markdown/profile-traq/renderer'
import { loadRuntime } from '@traq-flavored-markdown/runtime-traq/browser'
import type { MarkdownServices } from '@traq-flavored-markdown/vue-editor'
import '@traq-flavored-markdown/vue-editor/index.css'
import { createApp } from 'vue'

import App from './App.vue'

// Initialize the parser and renderer where the host provides editor services.
async function main() {
  const runtime = await loadRuntime()
  const parser = runtime.createParser(v1)
  const renderer = createHtmlRenderer()

  const markdown: MarkdownServices = {
    analyze: (source: string) =>
      describeSource(analyzeForEditing(parser.parseWithSyntax(source))),

    render: (document, node) =>
      renderer.createSession(document).render({ roots: [node] })
  }

  const app = createApp(App, { markdown })
  app.mount('#app')

  window.addEventListener('pagehide', () => app.unmount(), { once: true })
}

main().catch(error => {
  const root = document.querySelector('#app')
  if (root) root.textContent = String(error)
})

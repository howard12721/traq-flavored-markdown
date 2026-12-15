import { v1 } from '@traq-flavored-markdown/profile-traq'
import {
  analyzeForEditing,
  describeSource
} from '@traq-flavored-markdown/profile-traq/editor'
import { createHtmlRenderer } from '@traq-flavored-markdown/profile-traq/renderer'
import { loadRuntime } from '@traq-flavored-markdown/runtime-traq/browser'
import type { MarkdownServices } from '@traq-flavored-markdown/vue-editor'
import '@traq-flavored-markdown/vue-editor/index.css'
import { createApp } from 'vue'

import App from './App.vue'

async function main() {
  const runtime = await loadRuntime()
  const parser = runtime.createParser(v1)
  const renderer = createHtmlRenderer()

  const markdown: MarkdownServices = {
    analyze: text =>
      describeSource(analyzeForEditing(parser.parseWithSyntax(text))),

    render: (document, node) =>
      renderer.createSession(document).render({ roots: [node] })
  }

  const app = createApp(App, { markdown })
  app.mount('#app')

  window.addEventListener('pagehide', () => app.unmount(), { once: true })
}

main().catch(error => {
  const root = document.getElementById('app')
  if (root) root.textContent = String(error)
})

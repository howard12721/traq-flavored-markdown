const [markdown, traq, extensions] = await Promise.all([
  Bun.file(new URL('../styles/markdown.css', import.meta.url)).text(),
  Bun.file(
    new URL(
      import.meta.resolve('@traq-flavored-markdown/plugin-traq/index.css')
    )
  ).text(),
  Bun.file(
    new URL(
      import.meta.resolve('@traq-flavored-markdown/plugin-extensions/index.css')
    )
  ).text()
])

await Bun.write(
  new URL('../dist/index.css', import.meta.url),
  `${markdown}
@scope (.markdown-body, .markdown-inline-body) {
${traq}
${extensions}
}
`
)

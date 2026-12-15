import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/browser/fixtures/gallery.html')
  await expect(page.locator('#status')).toHaveText('Ready')
})

test('profile styles stay within the Markdown roots', async ({ page }) => {
  await page.locator('#host-content').evaluate(element => {
    ;(element as HTMLElement).style.setProperty('--tfm-mark-bg', 'red')
  })

  await expect(page.locator('#host-content mark')).toHaveCSS(
    'background-color',
    'rgb(255, 255, 0)'
  )

  await expect(page.locator('#host-content .emoji')).toHaveCSS(
    'display',
    'inline'
  )

  await expect(page.locator('#host-content .spoiler strong')).toHaveCSS(
    'visibility',
    'visible'
  )
})

test('links and mentions inherit independent theme colors', async ({
  page
}) => {
  await page.addStyleTag({
    content: `#gallery {
      --tfm-link-color: red;
      --tfm-mention-color: blue;
      --tfm-mention-bg: yellow;
      --tfm-mention-highlight-color: white;
      --tfm-mention-highlight-bg: black;
    }`
  })

  for (const id of ['standard', 'condensed']) {
    const root = page.locator('#' + id)

    await root.evaluate(element => {
      element.innerHTML = `
        <a href="#">link</a>
        <a href="#" class="message-channel-link">#general</a>
        <a href="#" class="message-user-link message-user-link-highlight">@user</a>
      `
    })

    const channel = root.locator('.message-channel-link')
    const user = root.locator('.message-user-link')

    await expect(root.getByText('link')).toHaveCSS('color', 'rgb(255, 0, 0)')
    await expect(channel).toHaveCSS('color', 'rgb(0, 0, 255)')
    await expect(channel).toHaveCSS('background-color', 'rgb(255, 255, 0)')
    await expect(user).toHaveCSS('color', 'rgb(255, 255, 255)')
    await expect(user).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  }
})

test('body references move to a fresh line and wrap only when wider than it', async ({
  page
}) => {
  const body = page.locator('#standard')
  const row = body.locator('div')
  const link = row.locator('a')
  const preview = page.locator('#condensed a')

  await expect(body).toHaveCSS('overflow-wrap', 'anywhere')
  await expect(body).toHaveCSS('line-break', 'loose')

  await body.evaluate(element => {
    element.innerHTML =
      '<div style="font: 16px/20px monospace; width: 12ch">12345678 <a href="#"></a></div>'
  })

  await page.locator('#condensed').evaluate(element => {
    element.innerHTML = '<a href="#"></a>'
  })

  for (const type of ['user', 'group', 'channel']) {
    for (const reference of [link, preview]) {
      await reference.evaluate((element, type) => {
        element.setAttribute('class', `message-${type}-link`)
        element.textContent = '@abc def'
      }, type)
    }

    await expect(link).toHaveCSS('font-variant-ligatures', 'no-contextual')
    expect(await link.evaluate(el => el.getClientRects().length)).toBe(1)
    await expect(row).toHaveCSS('height', '40px')

    await link.evaluate(element => {
      element.textContent = '@abcdefghijklmnopqrstuvwxyz'
    })

    expect(await row.evaluate(el => el.clientHeight)).toBeGreaterThan(40)
    expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(
      true
    )

    await expect(preview).toHaveCSS('display', 'inline')
    await expect(preview).toHaveCSS('overflow-wrap', 'normal')
  }
})

test('real browser applies plugin layout, spoiler and stamp styles', async ({
  page
}) => {
  await expect(page.locator('#blocks h1')).toHaveText('Heading')
  await expect(page.locator('#blocks li')).toHaveCount(2)
  await expect(page.locator('#blocks blockquote')).toHaveText('quoted')
  await expect(page.locator('#table th')).toHaveCount(2)

  await expect(page.locator('#table td').last()).toHaveCSS(
    'text-align',
    'right'
  )

  await expect(page.locator('#table tbody tr').last()).toHaveCSS(
    'background-color',
    'rgb(246, 248, 250)'
  )

  await expect(page.locator('#blocks h5')).toHaveCSS('transform', 'none')
  await expect(page.locator('#blocks h6')).toHaveCSS('transform', 'none')

  await expect(page.locator('#inline strong').first()).toHaveCSS(
    'font-weight',
    '700'
  )

  const spoiler = page.locator('#inline .spoiler')
  await expect(spoiler).toHaveCSS('color', 'rgba(0, 0, 0, 0)')
  await expect(spoiler.locator('strong')).toHaveCSS('visibility', 'hidden')
  await spoiler.evaluate(element => element.setAttribute('shown', ''))
  await expect(spoiler.locator('strong')).toHaveCSS('visibility', 'visible')

  await expect(page.locator('#inline .emoji')).toHaveCSS(
    'background-color',
    'rgb(255, 0, 0)'
  )

  await expect(page.locator('#inline .emoji')).toHaveCSS(
    'display',
    'inline-block'
  )

  await expect(page.locator('#image img')).toHaveAttribute('alt', 'alternative')
  await expect(page.locator('#image img')).toHaveJSProperty('naturalWidth', 8)
})

test('scoped stamp animations share sizes and accelerate repeated effects', async ({
  page
}) => {
  const effects = page.locator('#effects')
  const stamp = effects.locator('.emoji')

  await expect(stamp).toHaveCSS('width', '32px')
  await expect(stamp).toHaveCSS('animation-duration', '0.5s')
  await expect(stamp).toHaveCSS('background-repeat', 'repeat-x')

  expect(await stamp.evaluate(element => element.getAnimations().length)).toBe(
    1
  )

  await effects.evaluate(element => {
    element.classList.replace('markdown-body', 'markdown-inline-body')
  })

  await expect(stamp).toHaveCSS('width', '24px')

  for (const wrapper of await effects.locator('.emoji-effect').all()) {
    await expect(wrapper).toHaveCSS('font-size', '24px')
  }
})

test('RGB and RGBA stamps apply their parsed alpha values in the browser', async ({
  page
}) => {
  const stamps = page.locator('#colors .emoji')

  const colors = [
    'ff0000',
    'ff000088',
    'ff0000',
    'ff000080',
    'ff000000',
    'ff0000ff'
  ]

  await expect(stamps).toHaveCount(colors.length)

  for (const [index, color] of colors.entries()) {
    await expect(stamps.nth(index)).toHaveAttribute(
      'style',
      `background-color: #${color};`
    )
  }

  // CSSOM may serialize 0x80 alpha as either 0.5 or 0.502. Compare pixels.
  const pixels = await stamps.evaluateAll(elements => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas unavailable')

    return elements.map(element => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = getComputedStyle(element).backgroundColor
      context.fillRect(0, 0, 1, 1)
      return Array.from(context.getImageData(0, 0, 1, 1).data)
    })
  })

  expect(pixels).toEqual([
    [255, 0, 0, 255],
    [255, 0, 0, 136],
    [255, 0, 0, 255],
    [255, 0, 0, 128],
    [0, 0, 0, 0],
    [255, 0, 0, 255]
  ])
})

test('optional math and highlighting adapters work with the published browser modules', async ({
  page
}) => {
  const math = page.locator('#math .katex')

  await expect(math).toBeVisible()
  await expect(math).toHaveCSS('display', 'inline-flex')
  await expect(math).toHaveCSS('overflow-x', 'auto')
  await expect(math).toHaveCSS('font-family', /KaTeX_Main/)

  await expect(page.locator('#math pre code .hljs-keyword')).toHaveText('const')
  await expect(page.locator('#condensed')).toHaveText('hello')
  await expect(page.locator('#condensed a')).toHaveCount(0)
  await expect(page.locator('#cards')).toHaveText('file')
})

test('fallback image labels keep formatting and reference names in one link', async ({
  page
}) => {
  await expect(page.locator('#fallback strong')).toHaveText('important')
  await expect(page.locator('#fallback code')).toHaveText('code')
  await expect(page.locator('#fallback')).toContainText('#general')
  await expect(page.locator('#fallback')).not.toContainText('"type"')
  await expect(page.locator('#fallback a')).toHaveCount(1)

  await expect(page.locator('#fallback a')).toHaveAttribute(
    'href',
    'https://example.test/no.png'
  )
})

test('URL boundaries keep surrounding prose and explicit punctuation in browser link targets', async ({
  page
}) => {
  const links = page.locator('#links')
  await expect(links).toContainText('hogehoge(https://example.test/a)fugafuga')

  await expect(links).toContainText(
    'hogehoge(https://en.wikipedia.org/wiki/Function_(mathematics))fugafuga'
  )

  expect(
    await links
      .locator('a')
      .evaluateAll(elements =>
        elements.map(element => (element as HTMLAnchorElement).href)
      )
  ).toEqual([
    'https://example.test/a',
    'https://example.test/tail_',
    'https://example.test/tail-',
    'https://example.test/~user/page',
    'https://example.test/a',
    'https://example.test/a(b)~_-',
    'https://example.test/a_',
    'https://en.wikipedia.org/wiki/Function_(mathematics)',
    'https://example.test/a(b(c))',
    'https://example.test/a'
  ])

  await expect(links.locator('s a')).toHaveText('https://example.test/a')
  await expect(links.locator('em a')).toHaveText('https://example.test/a_')
})

test('safe rendering and explicit drafts preserve the owned document', async ({
  page
}) => {
  await expect(page.locator('#safe img')).toHaveCount(0)
  await expect(page.locator('#safe a[href^="javascript:"]')).toHaveCount(0)
  await expect(page.locator('body')).not.toHaveAttribute('data-injected')

  await expect(
    page.locator('#safe a[href="https://example.test"]')
  ).toHaveAttribute('rel', /noopener/)

  await page.getByRole('button', { name: 'Edit draft' }).click()
  await expect(page.locator('#edited')).toHaveText('modified')
  await expect(page.locator('#original')).toHaveText('original')
})

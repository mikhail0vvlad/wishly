import { expect, test } from '@playwright/test'

const viewports = [
  { width: 320, height: 800, columns: 2, name: 'mobile-320' },
  { width: 1440, height: 900, columns: 4, name: 'desktop' },
]

for (const { width, height, columns, name } of viewports) {
  test(`публичная доска помещается в окно ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height })
    await page.goto('./#/list/demo-2027')
    await expect(page.getByRole('heading', { level: 1, name: 'Новый год 2027' })).toBeVisible()

    await expect.poll(() => page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement
      return scrollWidth - clientWidth
    })).toBe(0)
    await expect.poll(() => page.getByRole('article').evaluateAll(cards =>
      new Set(cards.map(card => card.getBoundingClientRect().left)).size,
    )).toBe(columns)

    const screenshot = testInfo.outputPath(`board-${name}.png`)
    await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled' })
    await testInfo.attach(`board-${name}`, { path: screenshot, contentType: 'image/png' })
  })
}

test('тёмная тема применяется и сохраняется после перезагрузки', async ({ page }, testInfo) => {
  await page.goto('./#/list/demo-2027')
  const card = page.getByRole('article', { name: 'Горнолыжная маска POC', exact: true })
  const lightBackground = await card.evaluate(element => getComputedStyle(element).backgroundColor)
  const lightToggle = page.getByRole('button', { name: 'Включить светлую тему' })
  await page.getByRole('button', { name: 'Включить тёмную тему' }).click()
  await expect(lightToggle).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await expect(card).not.toHaveCSS('background-color', lightBackground)
  await page.reload()
  await expect(lightToggle).toBeVisible()
  await expect(card).not.toHaveCSS('background-color', lightBackground)

  const screenshot = testInfo.outputPath('board-dark.png')
  await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled' })
  await testInfo.attach('board-dark', { path: screenshot, contentType: 'image/png' })

  await lightToggle.click()
  await expect(card).toHaveCSS('background-color', lightBackground)
})

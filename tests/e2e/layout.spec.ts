import { expect, test } from '@playwright/test'
import { boardRoute, testBackend } from './backend'

for (const width of [320, 1440]) {
  test(`публичный список помещается в окно ${width}px`, async ({ page }) => {
    await testBackend().use(page)
    await page.setViewportSize({ width, height: 900 })
    await page.goto('./' + boardRoute)
    await expect(page.getByRole('heading', { name: 'Подарки на праздник' })).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(2)
    await expect.poll(() => page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement
      return scrollWidth - clientWidth
    })).toBe(0)
  })
}

test('гость сортирует подарки по цене', async ({ page }) => {
  await testBackend().use(page)
  await page.goto('./' + boardRoute)
  const titles = page.getByRole('article').getByRole('heading')
  const sort = page.getByRole('combobox', { name: 'Сортировка' })
  await sort.selectOption({ label: 'Сначала дешевле' })
  await expect(titles).toHaveText(['Книга', 'Термокружка'])
  await sort.selectOption({ label: 'Сначала дороже' })
  await expect(titles).toHaveText(['Термокружка', 'Книга'])
})

import { expect, test, type Locator } from '@playwright/test'
import { backend, boardRoute, giftTitle, guest, owner, privateList, testBackend } from './backend'

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test.describe(reducedMotion, () => {
    test.use({ reducedMotion, permissions: ['clipboard-read', 'clipboard-write'] })

    async function expectCat(scope: Locator, mood: string) {
      const cat = scope.locator('img.cat.cat--' + mood)
      await expect(cat).toBeVisible()
      await expect(cat).toHaveJSProperty('complete', true)
      expect(await cat.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
      await expect(cat).toHaveAttribute('aria-hidden', 'true')
      await expect(cat).toHaveCSS('pointer-events', 'none')
      if (reducedMotion === 'reduce') {
        expect(await cat.evaluate(img => getComputedStyle(img).animationName === 'none')).toBe(true)
      }
    }

    test('пустой список, вставка ссылки и доступность формы во время поиска', async ({ page }) => {
      await testBackend().use(page, owner)
      await page.goto('./#/list/' + privateList)
      await expectCat(page.getByText('Список пока пуст'), 'sad')
      await page.getByRole('button', { name: 'Добавить подарок' }).click()
      const dialog = page.getByRole('dialog')
      const pending = page.waitForRequest(request =>
        request.url() === backend + '/functions/v1/product-metadata' && request.method() === 'POST')
      let respond!: () => void
      const ready = new Promise<void>(resolve => { respond = resolve })
      await page.route(backend + '/functions/v1/product-metadata', async route => {
        if (route.request().method() === 'OPTIONS') return route.fallback()
        await ready
        await route.fulfill({ json: { title: 'Книга' } })
      })
      const url = 'https://www.ozon.ru/product/12345/'
      await page.evaluate(value => navigator.clipboard.writeText(value), url)
      await dialog.getByLabel('Ссылки на магазины').focus()
      await page.keyboard.press('ControlOrMeta+v')
      try {
        await pending
        await expectCat(dialog.getByRole('status'), 'typing')
        await dialog.getByLabel('Комментарий').fill('В подарок')
      } finally { respond() }
      await expect(dialog.getByLabel('Название')).toHaveValue('Книга')
      await expect(dialog.locator('.cat--typing')).toHaveCount(0)
    })

    test('копирование и бронирование оставляют ссылку и карточку рабочими', async ({ page }) => {
      await testBackend().use(page, guest)
      await page.goto('./' + boardRoute)
      await page.getByRole('button', { name: 'Поделиться' }).click()
      await expectCat(page.getByRole('status').filter({ hasText: 'Ссылка скопирована' }), 'copied')
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url())
      const gift = page.getByRole('article', { name: giftTitle })
      await gift.getByRole('button', { name: 'Забронировать' }).click()
      await expectCat(page.getByRole('status').filter({ hasText: 'Подарок забронирован' }), 'dance')
      await gift.getByRole('button', { name: 'Отменить бронь' }).click()
      await expect(gift.getByRole('button', { name: 'Забронировать' })).toBeVisible()
    })

    test('с 404 можно вернуться по логотипу и открыть пасхалку с клавиатуры', async ({ page }) => {
      await testBackend().use(page, owner)
      await page.goto('./#/missing')
      await expectCat(page.getByRole('main'), 'confused')
      await expect(page.getByRole('heading', { name: /404/ })).toBeVisible()
      const brand = page.getByRole('link', { name: 'Wishly' })
      await brand.click()
      await expect(page.getByRole('heading', { name: 'Мои списки' })).toBeVisible()
      await brand.focus()
      for (let i = 0; i < 4; i++) await brand.press('Enter')
      await expectCat(page.getByRole('status').filter({ hasText: 'Мяу' }), 'secret')
      await page.getByRole('button', { name: 'Создать список' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
    })

    test('лапа смахивает только выбранную карточку', async ({ page }) => {
      await testBackend().use(page, owner)
      await page.goto('./' + boardRoute)
      const gift = page.getByRole('article', { name: giftTitle })
      await gift.getByRole('button', { name: 'Удалить' }).click()
      const book = page.getByRole('article', { name: 'Книга' })
      // Capture the other card during the swipe. A retried click would wait for it to finish.
      const otherCardEnabled = reducedMotion === 'no-preference'
        ? book.getByRole('button', { name: 'Редактировать' }).evaluate(button =>
          new Promise<boolean>(resolve => {
            const started = (event: AnimationEvent) => {
              if (!(event.target instanceof Element) || !event.target.matches('.cat-dismiss')) return
              document.removeEventListener('animationstart', started)
              resolve(!button.matches(':disabled'))
            }
            document.addEventListener('animationstart', started)
          }))
        : undefined
      await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click()
      const dismissal = page.locator('.cat-dismiss')
      if (reducedMotion === 'no-preference') await expectCat(dismissal, 'paw')
      await expect(dismissal).toHaveCount(0)
      await expect(gift).toHaveCount(0)
      if (otherCardEnabled) expect(await otherCardEnabled).toBe(true)
      await book.getByRole('button', { name: 'Редактировать' }).click()
      await expect(page.getByRole('dialog').getByLabel('Название')).toHaveValue('Книга')
    })
  })
}

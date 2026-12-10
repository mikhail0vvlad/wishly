import { expect, test } from '@playwright/test'
import { importToken, testBackend } from './backend'

test('после подтверждения импорта список доступен гостям по ссылке', async ({ page, browser }) => {
  const api = testBackend()
  const route = '#/import/' + importToken
  await api.use(page)
  await page.goto('./' + route)
  await page.getByRole('button', { name: 'Войти через Яндекс ID' }).click()
  await page.getByRole('button', { name: 'Продолжить вход' }).click()
  await expect(page).toHaveURL(url => url.hash === route && !url.search)
  await expect(page.getByText('Добавить шесть подарков в аккаунт «Гость»?')).toBeVisible()
  await expect(page.getByText('Список будет доступен по ссылке.')).toBeVisible()
  await page.getByRole('button', { name: 'Добавить в мои списки' }).click()
  await expect(page).toHaveURL(/#\/list\/[a-f0-9-]+$/)
  await expect(page.getByRole('article')).toHaveCount(6)

  const visitor = await browser.newPage()
  try {
    await api.use(visitor)
    await visitor.goto(page.url())
    await expect(visitor.getByRole('article')).toHaveCount(6)
    await expect(visitor.getByRole('button', { name: 'Добавить подарок' })).toHaveCount(0)
  } finally { await visitor.close() }
})

import { expect, test } from '@playwright/test'
import { boardRoute, owner, testBackend } from './backend'

test('владелец создаёт список, добавляет, редактирует и удаляет подарок', async ({ page }) => {
  await testBackend().use(page, owner)
  await page.goto('./#/')
  await expect(page.getByRole('heading', { name: 'Мои списки' })).toBeVisible()
  await page.getByRole('button', { name: 'Создать список' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Название').fill('Снаряжение для похода')
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Снаряжение для похода' })).toBeVisible()

  await page.getByRole('button', { name: 'Добавить подарок' }).click()
  await dialog.getByLabel('Название').fill('Кружка для походов')
  await dialog.getByLabel('Цена, ₽').fill('1250')
  await dialog.getByLabel('Ссылки на магазины').fill('https://shop.example/gift')
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const gift = page.getByRole('article', { name: 'Кружка для походов', exact: true })
  await expect(gift.getByRole('list', { name: 'Магазины' }).getByRole('link')).toHaveAttribute('href', 'https://shop.example/gift')

  await gift.getByRole('button', { name: 'Редактировать' }).click()
  await expect(dialog.getByLabel('Цена, ₽')).toHaveValue('1250')
  await dialog.getByLabel('Название').fill('Термокружка для походов')
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const updated = page.getByRole('article', { name: 'Термокружка для походов', exact: true })
  await expect(updated).toBeVisible()
  await page.reload()
  await expect(updated).toBeVisible()

  await updated.getByRole('button', { name: 'Удалить' }).click()
  await page.getByRole('dialog', { name: 'Удалить подарок?' }).getByRole('button', { name: 'Удалить' }).click()
  await expect(updated).toHaveCount(0)
})

test('после закрытия списка старая ссылка недоступна гостю', async ({ page, browser }) => {
  const backend = testBackend()
  await backend.use(page, owner)
  await page.goto('./' + boardRoute)
  await page.getByRole('button', { name: 'Редактировать список' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('checkbox', { name: 'Доступен всем, у кого есть ссылка' }).uncheck()
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByText('Приватный список', { exact: true })).toBeVisible()

  const guestPage = await browser.newPage()
  try {
    await backend.use(guestPage)
    await guestPage.goto(page.url())
    await expect(guestPage.getByRole('heading', { name: 'Список недоступен' })).toBeVisible()
    await expect(guestPage.getByRole('article')).toHaveCount(0)
  } finally { await guestPage.close() }
})

test('фото из ссылки видно при редактировании и в сохранённой карточке', async ({ page }) => {
  await testBackend().use(page, owner)
  const photo = 'https://ir.ozone.ru/cup.svg'
  await page.route('**/functions/v1/product-metadata', route => route.fulfill({ json: { image_url: photo } }))
  await page.route(photo, route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>',
  }))
  await page.goto('./' + boardRoute)
  const card = page.getByRole('article', { name: 'Термокружка', exact: true })
  await card.getByRole('button', { name: 'Редактировать' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Ссылки на магазины').fill('https://www.ozon.ru/product/cup-12345/')
  await dialog.getByRole('button', { name: 'Найти фото по ссылкам' }).click()
  await expect(dialog.getByAltText('Предпросмотр фото товара')).toBeVisible()
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(card.locator('img')).toHaveAttribute('src', photo)
  await page.reload()
  await expect(card.locator('img')).toHaveJSProperty('naturalWidth', 100)
})

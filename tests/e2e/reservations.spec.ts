import { expect, test } from '@playwright/test'
import { boardRoute, giftId, giftTitle, guest, otherGuest, owner, testBackend } from './backend'

test('гость возвращается после входа и подтверждает именно выбранный подарок', async ({ page }) => {
  const api = testBackend()
  await api.use(page)
  await page.goto('./#/')
  await expect(page.getByRole('heading', { name: 'Мои списки' })).toBeVisible()
  await page.goto('./' + boardRoute)
  const gift = page.getByRole('article', { name: giftTitle })
  const reserve = gift.getByRole('button', { name: 'Забронировать', exact: true })
  const dialog = page.getByRole('dialog', { name: giftTitle })
  await reserve.click()
  await dialog.getByRole('button', { name: 'Войти через Яндекс ID' }).click()
  const provider = page.getByRole('button', { name: 'Продолжить вход' })
  await expect(provider).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(url => url.hash === boardRoute)
  await expect(reserve).toBeVisible()
  expect(api.calls()).toEqual({ authorizeCount: 1, exchangeCount: 0 })

  await reserve.click()
  await dialog.getByRole('button', { name: 'Войти через Яндекс ID' }).click()
  await provider.click()
  await expect(page).toHaveURL(url => url.hash === boardRoute && !url.search)
  await expect(dialog.getByText('Забронировать этот подарок?')).toBeVisible()
  expect(api.reservations.size).toBe(0)
  await dialog.getByRole('button', { name: 'Забронировать', exact: true }).click()
  await expect(gift.getByText('Ваша бронь')).toBeVisible()
  expect(api.reservations.get(giftId)).toBe(guest)

  await page.goBack()
  await expect(page).toHaveURL(url => url.origin !== 'https://wishly-supabase.test' && !url.search)
  await expect(provider).toHaveCount(0)
  expect(api.calls()).toEqual({ authorizeCount: 2, exchangeCount: 1 })

  await page.goto('./#/')
  await expect(page.getByRole('link', { name: 'Мои бронирования' })).toBeVisible()
  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByRole('button', { name: 'Войти через Яндекс ID' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Войти через Яндекс ID' })).toBeVisible()
})

test('бронь видна другим гостям, скрыта от владельца и отменяется в моих бронированиях', async ({ page, browser }) => {
  const api = testBackend()
  await api.use(page, guest)
  await page.goto('./' + boardRoute)
  const gift = page.getByRole('article', { name: giftTitle })
  await gift.getByRole('button', { name: 'Забронировать', exact: true }).click()
  await expect(gift.getByText('Ваша бронь')).toBeVisible()

  const visitor = await browser.newPage()
  const observer = await browser.newPage()
  try {
    await api.use(visitor, otherGuest)
    await api.use(observer, owner)
    const boardUrl = page.url()
    await Promise.all([visitor.goto(boardUrl), observer.goto(boardUrl)])
    const visitorGift = visitor.getByRole('article', { name: giftTitle })
    const ownerGift = observer.getByRole('article', { name: giftTitle })
    await expect(visitorGift.getByText('Забронирован', { exact: true })).toBeVisible()
    await expect(visitorGift.getByRole('button')).toHaveCount(0)
    await expect(ownerGift.getByRole('button', { name: 'Редактировать' })).toBeVisible()
    await expect(ownerGift.getByRole('status')).toHaveCount(0)

    await page.getByRole('button', { name: 'Мои списки' }).click()
    await page.getByRole('link', { name: 'Мои бронирования' }).click()
    await expect(page.getByRole('heading', { name: 'Мои бронирования' })).toBeVisible()
    await expect(page.getByText(giftTitle)).toBeVisible()
    await page.getByRole('button', { name: 'Отменить бронирование' }).click()
    await expect(page.getByText('Пока нет забронированных подарков.')).toBeVisible()
    await visitor.reload()
    await expect(visitorGift.getByRole('button', { name: 'Забронировать', exact: true })).toBeVisible()
  } finally {
    await Promise.all([visitor.close(), observer.close()])
  }
})

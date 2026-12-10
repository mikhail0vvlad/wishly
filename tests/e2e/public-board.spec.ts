import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('./#/list/demo-2027')
  await expect(page.getByRole('heading', { level: 1, name: 'Новый год 2027' })).toBeVisible()
})

test('гость фильтрует подарки по категории и бюджету и сортирует по цене', async ({ page }) => {
  const cards = page.getByRole('article')
  const category = page.getByRole('combobox', { name: 'Категория' })
  const budget = page.getByRole('combobox', { name: 'Бюджет' })

  await category.selectOption({ label: 'Спортпит' })
  await expect(cards.getByRole('heading')).toHaveText([
    'Протеин', 'Креатин 1WIN Monohydrate', 'Цинк', 'Магний',
  ])
  await budget.selectOption({ label: 'До 3 000 ₽' })
  await page.getByRole('combobox', { name: 'Сортировка' }).selectOption({ label: 'Сначала дешевле' })
  await expect(cards.getByRole('heading')).toHaveText(['Цинк', 'Магний', 'Креатин 1WIN Monohydrate'])

  await category.selectOption({ label: 'Сноуборд' })
  await expect(page.getByRole('heading', { name: 'Подарки не найдены' })).toBeVisible()
  await expect(cards).toHaveCount(0)
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click()
  await expect(cards).toHaveCount(13)
})

test('гость бронирует подарок, видит бронь после перезагрузки и отменяет её', async ({ page }) => {
  const giftName = 'Горнолыжная маска POC'
  const card = page.getByRole('article', { name: giftName, exact: true })
  const openGift = card.getByRole('button', { name: `Открыть подарок ${giftName}` })
  const gift = page.getByRole('dialog', { name: giftName, exact: true })
  const reserve = gift.getByRole('button', { name: 'Забронировать', exact: true })

  await expect(page.getByRole('button', { name: 'Добавить подарок' })).toHaveCount(0)
  await openGift.click()
  await reserve.click()
  await expect(gift.getByRole('status')).toHaveText('Вы забронировали этот подарок')
  await gift.getByRole('button', { name: 'Закрыть' }).click()
  await expect(card.getByText('Ваша бронь', { exact: true })).toBeVisible()

  await page.reload()
  await openGift.click()
  await gift.getByRole('button', { name: 'Отменить бронь', exact: true }).click()
  await expect(reserve).toBeVisible()
  await gift.getByRole('button', { name: 'Закрыть' }).click()
  await expect(card.getByText('Ваша бронь', { exact: true })).toHaveCount(0)
})

import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('./#/me')
  await page.getByRole('dialog', { name: 'Мои списки' })
    .getByRole('link', { name: 'Открыть демо-список' }).click()
  await expect(page.getByRole('heading', { name: 'Новый год 2027', level: 1 })).toBeVisible()
})

test('владелец добавляет и редактирует подарок', async ({ page }) => {
  await page.getByRole('button', { name: 'Добавить подарок' }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Название', exact: true }).fill('Кружка для походов')
  await dialog.getByRole('spinbutton', { name: 'Цена, ₽' }).fill('1250')
  await dialog.getByRole('combobox', { name: 'Приоритет' }).selectOption({ label: 'Высокий' })
  await dialog.getByRole('textbox', { name: 'Категория' }).fill('Туризм')
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Открыть подарок Кружка для походов', exact: true }).click()
  await dialog.getByRole('button', { name: 'Редактировать', exact: true }).click()
  const title = dialog.getByRole('textbox', { name: 'Название', exact: true })
  await expect(title).toHaveValue('Кружка для походов')
  await expect(dialog.getByRole('spinbutton', { name: 'Цена, ₽' })).toHaveValue('1250')
  await title.fill('Термокружка для походов')
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const updated = page.getByRole('article', { name: 'Термокружка для походов', exact: true })
  await expect(updated).toBeVisible()
  await page.reload()
  await expect(updated).toBeVisible()
  await expect(page.getByRole('article', { name: 'Кружка для походов', exact: true })).toHaveCount(0)
})

test('приватная доска недоступна гостю по прежней публичной ссылке', async ({ page }) => {
  await page.getByRole('button', { name: 'Редактировать список' }).click()

  const dialog = page.getByRole('dialog')
  const publicAccess = dialog.getByRole('checkbox', { name: 'Доступен всем, у кого есть ссылка' })
  await expect(publicAccess).toBeChecked()
  await publicAccess.uncheck()
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByText('Приватный список', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Как видят гости', exact: true }).click()
  await expect(page).toHaveURL(/#\/list\/demo-2027$/)
  const unavailable = page.getByRole('heading', { name: 'Список недоступен', exact: true })
  await expect(unavailable).toBeVisible()

  await page.getByRole('link', { name: 'Мои списки', exact: true }).click()
  const account = page.getByRole('dialog', { name: 'Мои списки' })
  await account.getByRole('button', { name: /^Выйти(?: из демо)?$/ }).click()
  await expect(account.getByRole('button', { name: 'Войти в демо', exact: true })).toBeVisible()
  await page.goto('./#/list/demo-2027')
  await expect(unavailable).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(0)
})

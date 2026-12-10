import { client, session } from './auth'

export async function importWishlist(token: string): Promise<string> {
  if (!client) throw new Error('Облако пока не подключено.')
  if (!await session()) throw new Error('Войдите, чтобы импортировать список.')

  const { data, error } = await client.rpc('import_wishlist', { p_token: token })
  if (error?.code === '42501') throw new Error('Эта ссылка для импорта недоступна.')
  if (error || typeof data !== 'string') throw new Error('Не удалось импортировать список.')
  return data
}

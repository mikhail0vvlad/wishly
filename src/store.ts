import { client, login, logout, session } from './auth'
import { demoStore } from './demo'
import type { Gift, Reservation, Store, Wishlist } from './model'

export { demoStore }
const bucket = 'gift-images'
const reference = 'storage:'
const storageRefs = new Map<string, string>()
function unwrap<T>(result: { data: T; error: { message: string; code?: string } | null }): T {
  if (result.error?.code === '23505' && result.error.message === 'Gift already reserved') {
    throw new Error('Подарок только что забронировали.')
  }
  if (result.error?.code === '42501') throw new Error('Это действие недоступно для вашего аккаунта.')
  if (result.error) throw new Error(result.error.message)
  return result.data
}
function database() {
  if (!client) throw new Error('Облако пока не подключено.')
  return client
}
async function resolveImages(gifts: Gift[]): Promise<Gift[]> {
  const paths = [...new Set(gifts.filter(g => g.image_url.startsWith(reference)).map(g => g.image_url.slice(reference.length)))]
  if (!paths.length) return gifts
  const rows = unwrap(await database().storage.from(bucket).createSignedUrls(paths, 600)) ?? []
  const urls = new Map<string, string>()
  rows.forEach(row => {
    if (row.path && row.signedUrl) {
      urls.set(row.path, row.signedUrl)
      storageRefs.set(row.signedUrl, reference + row.path)
    }
  })
  return gifts.map(g => g.image_url.startsWith(reference)
    ? { ...g, image_url: urls.get(g.image_url.slice(reference.length)) ?? '' } : g)
}
export async function uploadImage(file: File, listId: string): Promise<string> {
  const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
  const extension = extensions[file.type]
  if (!extension) throw new Error('Выберите файл JPEG, PNG или WebP.')
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error('Изображение должно быть размером до 5 МБ.')
  if (!client || listId.startsWith('demo-')) {
    if (file.size > 1024 * 1024) throw new Error('Для демо выберите изображение до 1 МБ.')
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('Не удалось прочитать изображение.'))
      reader.readAsDataURL(file)
    })
  }
  const path = listId + '/' + crypto.randomUUID() + '.' + extension
  unwrap(await client.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false }))
  return reference + path
}
const cloudStore: Store = {
  demo: false, session, login, logout,
  async mine() {
    const user = await session()
    if (!user) return []
    return (unwrap(await database().from('wishlists').select('*').eq('owner_id', user.id).order('created_at', { ascending: false })) ?? []) as Wishlist[]
  },
  async getList(id) {
    return unwrap(await database().from('wishlists').select('*').eq('id', id).maybeSingle()) as Wishlist | null
  },
  async gifts(id) {
    const rows = unwrap(await database().from('gifts').select('*').eq('wishlist_id', id).order('created_at', { ascending: false }))
    return resolveImages((rows ?? []) as Gift[])
  },
  async saveList(input, id) {
    const table = database().from('wishlists')
    if (id) return unwrap(await table.update(input).eq('id', id).select().single()) as Wishlist
    const user = await session()
    if (!user) throw new Error('Войдите, чтобы создать список.')
    return unwrap(await table.insert({ ...input, owner_id: user.id }).select().single()) as Wishlist
  },
  async deleteList(id) {
    unwrap(await database().from('wishlists').delete().eq('id', id).select('id').single())
  },
  async saveGift(listId, input, id) {
    const table = database().from('gifts')
    const values = { ...input, image_url: storageRefs.get(input.image_url) ?? input.image_url }
    const query = id ? table.update(values).eq('id', id).eq('wishlist_id', listId) : table.insert({ ...values, wishlist_id: listId })
    unwrap(await query.select('id').single())
  },
  async deleteGift(id) { unwrap(await database().from('gifts').delete().eq('id', id).select('id').single()) },
  async reservations(listId) {
    const result = unwrap(await database().rpc('reservation_status', { p_list_id: listId })) as { gift_id: string; status: Reservation }[] | null
    return Object.fromEntries((result ?? []).map(row => [row.gift_id, row.status]))
  },
  async reserve(id) { unwrap(await database().rpc('reserve_gift', { p_gift_id: id })) },
  async cancel(id) { unwrap(await database().rpc('cancel_reservation', { p_gift_id: id })) },
}
export const store = client ? cloudStore : demoStore

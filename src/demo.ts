import type { Gift, Reservation, Store, Wishlist } from './model'
import { demoGifts, demoList } from './seed'

const dataKey = 'wishly.demo.v1'
const sessionKey = 'wishly.demo.session'
const guestKey = 'wishly.demo.guest'
interface LocalData {
  lists: Wishlist[]
  gifts: Gift[]
  bookings: Record<string, string>
}
function read(): LocalData {
  const saved = localStorage.getItem(dataKey)
  return saved ? JSON.parse(saved) : structuredClone({ lists: [demoList], gifts: demoGifts, bookings: {} })
}
async function mutate<T>(fn: (data: LocalData) => T): Promise<T> {
  const write = () => {
    const data = read()
    const result = fn(data)
    localStorage.setItem(dataKey, JSON.stringify(data))
    return result
  }
  return globalThis.navigator?.locks ? navigator.locks.request(dataKey, async () => write()) : write()
}
function guest(): string {
  let id = sessionStorage.getItem(guestKey)
  if (!id) { id = crypto.randomUUID(); sessionStorage.setItem(guestKey, id) }
  return id
}
function owner() { return localStorage.getItem(sessionKey) === 'owner' }
function writable(data: LocalData, id: string) {
  const list = data.lists.find(l => l.id === id)
  if (!list || !owner()) throw new Error('Войдите в демо-кабинет, чтобы изменить список.')
  return list
}
function bookable(data: LocalData, id: string) {
  const gift = data.gifts.find(g => g.id === id)
  if (!gift || !data.lists.some(l => l.id === gift.wishlist_id && l.is_public)) {
    throw new Error('Подарок недоступен.')
  }
}
export const demoStore: Store = {
  demo: true,
  async session() { return owner() ? { id: demoList.owner_id, name: 'Демо-профиль' } : null },
  async login() { localStorage.setItem(sessionKey, 'owner') },
  async logout() { localStorage.removeItem(sessionKey) },
  async mine() { return owner() ? read().lists : [] },
  async getList(id) { return read().lists.find(l => l.id === id && (l.is_public || owner())) ?? null },
  async gifts(id) { return await this.getList(id) ? read().gifts.filter(g => g.wishlist_id === id) : [] },
  saveList(input, id) {
    return mutate(data => {
      if (id) return Object.assign(writable(data, id), input)
      if (!owner()) throw new Error('Войдите в демо-кабинет.')
      const list = { ...input, owner_id: demoList.owner_id, id: 'demo-' + crypto.randomUUID(), created_at: new Date().toISOString() }
      data.lists.unshift(list)
      return list
    })
  },
  deleteList(id) {
    return mutate(data => {
      writable(data, id)
      data.gifts.filter(g => g.wishlist_id === id).forEach(g => delete data.bookings[g.id])
      data.gifts = data.gifts.filter(g => g.wishlist_id !== id)
      data.lists = data.lists.filter(l => l.id !== id)
    })
  },
  saveGift(listId, input, id) {
    return mutate(data => {
      writable(data, listId)
      if (id) {
        const gift = data.gifts.find(g => g.id === id && g.wishlist_id === listId)
        if (!gift) throw new Error('Подарок уже удалён.')
        Object.assign(gift, input)
      } else {
        data.gifts.unshift({ ...input, id: crypto.randomUUID(), wishlist_id: listId, created_at: new Date().toISOString() })
      }
    })
  },
  deleteGift(id) {
    return mutate(data => {
      const gift = data.gifts.find(g => g.id === id)
      if (!gift) throw new Error('Подарок уже удалён.')
      writable(data, gift.wishlist_id)
      data.gifts = data.gifts.filter(g => g.id !== id)
      delete data.bookings[id]
    })
  },
  async reservations(listId) {
    const data = read()
    const statuses: Record<string, Reservation> = {}
    if (data.lists.some(l => l.id === listId && l.is_public)) {
      for (const gift of data.gifts.filter(g => g.wishlist_id === listId)) {
        const booking = data.bookings[gift.id]
        statuses[gift.id] = !booking ? 'available' : booking === guest() ? 'mine' : 'taken'
      }
    }
    return statuses
  },
  reserve(id) {
    return mutate(data => {
      bookable(data, id)
      if (data.bookings[id] && data.bookings[id] !== guest()) throw new Error('Подарок уже забронировали.')
      data.bookings[id] = guest()
    })
  },
  cancel(id) {
    return mutate(data => {
      bookable(data, id)
      if (data.bookings[id] !== guest()) throw new Error('Можно отменить только свою бронь.')
      delete data.bookings[id]
    })
  },
}

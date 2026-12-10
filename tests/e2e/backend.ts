import { expect, type Page, type Route } from '@playwright/test'
import type { Gift, MyReservation, Wishlist } from '../../src/model'

export const backend = 'https://wishly-supabase.test'
export const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
export const guest = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
export const otherGuest = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
export const publicList = '11111111-1111-4111-8111-111111111111'
export const privateList = '22222222-2222-4222-8222-222222222222'
export const boardRoute = '#/list/' + publicList
export const giftId = '33333333-3333-4333-8333-333333333333'
export const giftTitle = 'Термокружка'
export const importToken = 'test-import-token'

const created_at = '2026-12-10T00:00:00.000Z'

function session(id: string) {
  return {
    access_token: id, refresh_token: id, token_type: 'bearer',
    expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id, user_metadata: { name: id === owner ? 'Владелец' : 'Гость' } },
  }
}

export function testBackend() {
  let authorizeCount = 0
  let exchangeCount = 0
  const lists: Wishlist[] = [
    { id: publicList, title: 'Подарки на праздник', description: 'Идеи для друзей', is_public: true, owner_id: owner, created_at },
    { id: privateList, title: 'Личные идеи', description: '', is_public: false, owner_id: owner, created_at },
  ]
  const gifts: Gift[] = [
    { id: giftId, title: giftTitle, wishlist_id: publicList, price: 1800, comments: '', image_url: '', links: [], created_at },
    { id: '44444444-4444-4444-8444-444444444444', title: 'Книга', wishlist_id: publicList,
      price: 750, comments: 'В твёрдом переплёте', image_url: '', links: [], created_at },
  ]
  const reservations = new Map<string, string>()
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }

  async function handle(route: Route) {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const id = request.headers().authorization?.replace('Bearer ', '') ?? ''
    const filter = (column: string) => url.searchParams.get(column)?.replace(/^eq\./, '')
    const json = (body: unknown, status = 200) => route.fulfill({ json: body, status, headers: cors })
    const failure = (message: string, code = '42501') => json({ message, code }, 400)
    const data = ['POST', 'PATCH'].includes(method) ? request.postDataJSON() : undefined

    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    switch (url.pathname) {
      case '/functions/v1/yandex-oauth/status':
        return json({ configured: true })
      case '/auth/v1/authorize': {
        authorizeCount++
        expect(url.searchParams.get('provider')).toBe('custom:yandex')
        expect(url.searchParams.get('code_challenge_method')).toBe('s256')
        expect(url.searchParams.get('code_challenge')).toBeTruthy()
        const callback = new URL(url.searchParams.get('redirect_to')!)
        expect(callback.hash).toBe('')
        expect(callback.search).toBe('')
        callback.searchParams.set('code', 'one-time-code')
        const accept = JSON.stringify(callback.href)
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body:
          `<button id="accept">Продолжить вход</button><script>document.getElementById('accept').onclick=()=>location.replace(${accept})</script>`,
        })
      }
      case '/auth/v1/token':
        exchangeCount++
        expect(url.searchParams.get('grant_type')).toBe('pkce')
        expect(data.auth_code).toBe('one-time-code')
        expect(data.code_verifier).toBeTruthy()
        return json(session(guest))
      case '/auth/v1/logout':
        return route.fulfill({ status: 204, headers: cors })
      case '/rest/v1/wishlists': {
        const list = lists.find(entry => entry.id === filter('id'))
        if (method === 'POST') {
          const created = { ...data, id: crypto.randomUUID(), created_at }
          lists.push(created)
          return json(created, 201)
        }
        if (method === 'PATCH' && list?.owner_id === id) {
          Object.assign(list, data)
          return json(list)
        }
        if (method === 'DELETE' && list?.owner_id === id) {
          lists.splice(lists.indexOf(list), 1)
          return json({ id: list.id })
        }
        if (method !== 'GET') return failure('Unexpected wishlist mutation')
        if (filter('id')) return json(list && (list.is_public || list.owner_id === id) ? [list] : [])
        return json(lists.filter(entry => entry.owner_id === id))
      }
      case '/rest/v1/gifts': {
        const gift = gifts.find(entry => entry.id === filter('id'))
        if (method === 'POST') {
          const created = { ...data, id: crypto.randomUUID(), created_at }
          gifts.push(created)
          return json({ id: created.id }, 201)
        }
        if (method === 'PATCH' && gift) {
          Object.assign(gift, data)
          return json({ id: gift.id })
        }
        if (method === 'DELETE' && gift) {
          gifts.splice(gifts.indexOf(gift), 1)
          return json({ id: gift.id })
        }
        if (method !== 'GET') return failure('Unexpected gift mutation')
        return json(gifts.filter(entry => entry.wishlist_id === filter('wishlist_id')))
      }
      case '/rest/v1/rpc/reservation_status': {
        const list = lists.find(entry => entry.id === data.p_list_id)
        if (!list?.is_public || list.owner_id === id) return json([])
        return json(gifts.filter(gift => gift.wishlist_id === list.id).map(gift => {
          const reserver = reservations.get(gift.id)
          return { gift_id: gift.id, status: reserver ? (reserver === id ? 'mine' : 'taken') : 'available' }
        }))
      }
      case '/rest/v1/rpc/my_reservations': {
        const rows: MyReservation[] = []
        for (const gift of gifts) {
          const list = lists.find(entry => entry.id === gift.wishlist_id)
          if (list?.is_public && reservations.get(gift.id) === id) {
            rows.push({ gift_id: gift.id, gift_title: gift.title, wishlist_id: list.id, wishlist_title: list.title })
          }
        }
        return json(rows)
      }
      case '/rest/v1/rpc/reserve_gift':
        if (reservations.has(data.p_gift_id)) return failure('Gift already reserved', '23505')
        reservations.set(data.p_gift_id, id)
        return json(null)
      case '/rest/v1/rpc/cancel_reservation':
        if (reservations.get(data.p_gift_id) !== id) return failure('Reservation unavailable')
        reservations.delete(data.p_gift_id)
        return json(null)
      case '/rest/v1/rpc/import_wishlist': {
        if (id !== guest || data.p_token !== importToken) return failure('Import unavailable')
        const title = 'Мой вишлист на Новый год 2027'
        const list = { id: crypto.randomUUID(), title, description: '', is_public: true, owner_id: id, created_at }
        lists.push(list)
        const titles = ['Фонарь', 'Рюкзак', 'Перчатки', 'Плед', 'Термос', 'Блокнот']
        gifts.push(...titles.map(title => ({
          id: crypto.randomUUID(), title, wishlist_id: list.id, price: null, image_url: '', links: [], comments: '', created_at,
        })))
        return json(list.id)
      }
      default:
        throw new Error(`Unhandled test backend request: ${method} ${url.pathname}`)
    }
  }

  return {
    async use(page: Page, user?: string) {
      await page.route(backend + '/**', handle)
      if (user) {
        await page.addInitScript(
          state => localStorage.setItem('sb-wishly-supabase-auth-token', JSON.stringify(state)), session(user),
        )
      }
    },
    reservations,
    calls: () => ({ authorizeCount, exchangeCount }),
  }
}

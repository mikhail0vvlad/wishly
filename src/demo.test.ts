import { beforeEach, describe, expect, it, vi } from 'vitest'
import { demoStore } from './demo'
import { demoList, demoGifts } from './seed'

function storage() {
  const values = new Map<string, string>()
  return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v), removeItem: (k: string) => values.delete(k) }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', storage())
  vi.stubGlobal('sessionStorage', storage())
})

describe('offline demo', () => {
  it('starts with the 13 requested gifts and no fabricated shop links', async () => {
    const gifts = await demoStore.gifts(demoList.id)
    expect(gifts).toHaveLength(13)
    expect(new Set(gifts.map(gift => gift.id)).size).toBe(13)
    expect(gifts.every(gift => gift.links.length === 0)).toBe(true)
  })

  it('hides private lists and gifts after logout', async () => {
    await demoStore.login()
    const privateList = await demoStore.saveList({ title: 'Сюрприз', description: '', is_public: false })
    await demoStore.saveGift(privateList.id, { ...demoGifts[0], title: 'Подарок' })
    expect(await demoStore.gifts(privateList.id)).toHaveLength(1)
    await demoStore.logout()
    expect(await demoStore.getList(privateList.id)).toBe(null)
    expect(await demoStore.gifts(privateList.id)).toEqual([])
    await expect(demoStore.deleteList(privateList.id)).rejects.toThrow()
  })

  it('keeps a booking atomic and lets only the original guest cancel', async () => {
    const item = demoGifts[0].id
    const first = sessionStorage
    await demoStore.reserve(item)
    expect((await demoStore.reservations(demoList.id))[item]).toBe('mine')
    vi.stubGlobal('sessionStorage', storage())
    await expect(demoStore.reserve(item)).rejects.toThrow()
    await expect(demoStore.cancel(item)).rejects.toThrow()
    expect((await demoStore.reservations(demoList.id))[item]).toBe('taken')
    vi.stubGlobal('sessionStorage', first)
    await demoStore.cancel(item)
    expect((await demoStore.reservations(demoList.id))[item]).toBe('available')
  })
})

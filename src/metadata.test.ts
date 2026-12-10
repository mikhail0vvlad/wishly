import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lookupProduct } from './metadata'

const { getSession, invoke, authModule } = vi.hoisted(() => {
  const getSession = vi.fn()
  const invoke = vi.fn()
  const api = { auth: { getSession }, functions: { invoke } }
  return { getSession, invoke, authModule: { client: api as typeof api | null } }
})

vi.mock('./auth', () => authModule)

const url = 'https://www.ozon.ru/product/chashka-12345/'
const metadata = { title: 'Чашка', image_url: 'https://ir.ozone.ru/cup.webp', price: 1499.5 }
const user = { access_token: 'user-session-token', user: { is_anonymous: false } }

beforeEach(() => {
  vi.resetAllMocks()
  authModule.client = { auth: { getSession }, functions: { invoke } }
  getSession.mockResolvedValue({ data: { session: user }, error: null })
})

describe('lookupProduct', () => {
  it('passes the user session and returns partial or complete metadata', async () => {
    invoke.mockResolvedValueOnce({ data: metadata, error: null })
    expect(await lookupProduct(' ' + url + ' ')).toEqual(metadata)
    expect(invoke).toHaveBeenCalledWith('product-metadata', {
      body: { url }, headers: { Authorization: 'Bearer user-session-token' }, timeout: 8000,
    })
    invoke.mockResolvedValueOnce({ data: { title: metadata.title }, error: null })
    expect(await lookupProduct(url)).toEqual({ title: metadata.title })
  })

  it('skips unsupported URLs, demo mode and missing or anonymous sessions', async () => {
    expect(await lookupProduct('https://unknown.example/shop')).toEqual({})
    expect(getSession).not.toHaveBeenCalled()
    authModule.client = null
    expect(await lookupProduct(url)).toEqual({})
    authModule.client = { auth: { getSession }, functions: { invoke } }
    getSession.mockResolvedValueOnce({ data: { session: null }, error: null })
    expect(await lookupProduct(url)).toEqual({})
    getSession.mockResolvedValueOnce({ data: { session: { ...user, user: { is_anonymous: true } } }, error: null })
    expect(await lookupProduct(url)).toEqual({})
    expect(invoke).not.toHaveBeenCalled()
  })

  it('falls back to manual entry when the request fails', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: new Error('Unavailable') })
    expect(await lookupProduct(url)).toEqual({})
    invoke.mockRejectedValueOnce(new Error('Network failed'))
    expect(await lookupProduct(url)).toEqual({})
  })
})

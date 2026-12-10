import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
  getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
  signInWithOAuth: vi.fn().mockResolvedValue({
    data: { url: 'https://supabase.example/auth/v1/authorize', flowId: 'flow-123' },
    error: null,
  }),
}))
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth }) }))

const routeKey = 'wishly:yandex:route'
const listRoute = '#/list/11111111-2222-4333-8444-555555555555'
const importRoute = '#/import/8y5NMYJXPmXl_4q-0TQtoA'
const root = 'https://wishly.example/wishlist/'
const values = new Map<string, string>()
const replaceState = vi.fn()
const assign = vi.fn()

function setLocation(path: string) {
  vi.stubGlobal('window', {
    location: Object.assign(new URL(root + path), { assign }),
    history: { replaceState },
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  })
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  values.clear()
  vi.stubEnv('VITE_SUPABASE_URL', 'https://supabase.example/')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-test-key')
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ configured: true })))
})

describe('Яндекс ID', () => {
  it.each(['#/', '#/reservations', listRoute, importRoute])('возвращает на %s и обменивает код один раз', async (route) => {
    setLocation(route)
    const { login } = await import('../../src/auth')
    await login()
    expect(fetch).toHaveBeenCalledWith('https://supabase.example/functions/v1/yandex-oauth/status', expect.anything())
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'custom:yandex', options: { redirectTo: root, skipBrowserRedirect: true },
    })
    expect(assign).toHaveBeenCalledTimes(1)

    vi.resetModules()
    setLocation('?code=oauth-code&sb_flow_id=untrusted-flow')
    const { session } = await import('../../src/auth')
    await Promise.all([session(), session()])
    expect(replaceState).toHaveBeenCalledTimes(1)
    expect(String(replaceState.mock.calls[0][2])).toBe(root + route)
    expect(auth.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('oauth-code', { flowId: 'flow-123' })
    expect(values.has(routeKey)).toBe(false)
  })

  it.each(['https://outside.example/', '#//outside.example', '#/list/%2Foutside', '#/import/%0Ainvalid'])(
    'отбрасывает неподдерживаемый маршрут %s', async (route) => {
      values.set(routeKey, route)
      setLocation('?code=oauth-code&error_code=unused')
      const { session } = await import('../../src/auth')
      await session()
      expect(String(replaceState.mock.calls[0][2])).toBe(root + '#/')
    },
  )

  it('восстанавливает маршрут при отказе и даёт повторить чтение сессии', async () => {
    values.set(routeKey, importRoute)
    setLocation('#error=access_denied&error_description=cancelled')
    const { session } = await import('../../src/auth')
    await expect(session()).rejects.toThrow('Не удалось войти через Яндекс ID.')
    await expect(session()).resolves.toBeNull()
    expect(String(replaceState.mock.calls[0][2])).toBe(root + importRoute)
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled()
  })

  it('игнорирует код без начатого в этой вкладке входа', async () => {
    setLocation('?code=unsolicited')
    const { session } = await import('../../src/auth')
    await expect(session()).resolves.toBeNull()
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled()
    expect(replaceState).not.toHaveBeenCalled()
  })

  it('показывает ошибку обмена без повторной отправки одноразового кода', async () => {
    values.set(routeKey, listRoute)
    auth.exchangeCodeForSession.mockResolvedValueOnce({ error: new Error('Rejected code') })
    setLocation('?code=expired')
    const { session } = await import('../../src/auth')
    const results = await Promise.allSettled([session(), session()])
    expect(results.map(result => result.status)).toEqual(['rejected', 'rejected'])
    await expect(session()).resolves.toBeNull()
    expect(auth.exchangeCodeForSession).toHaveBeenCalledTimes(1)
  })

  it('показывает ошибку конфигурации без перехода к провайдеру', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ configured: false })))
    setLocation(listRoute)
    const { login } = await import('../../src/auth')
    await expect(login()).rejects.toThrow('Вход через Яндекс ID пока не подключён.')
    expect(auth.signInWithOAuth).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
    expect(values.has(routeKey)).toBe(false)
  })
})

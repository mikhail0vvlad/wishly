/// <reference types="vite/client" />

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { SessionInfo } from './model'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const client: SupabaseClient | null = url && key
  ? createClient(url, key, { auth: { flowType: 'pkce', detectSessionInUrl: false } })
  : null

const returnRouteKey = 'wishly:yandex:route'

function takeCallback() {
  const callback = new URL(window.location.href)
  const fragment = new URLSearchParams(callback.hash.slice(1))
  const code = callback.searchParams.get('code')
  const error = callback.searchParams.get('error') || fragment.get('error')
  if (!code && !error) return null
  const route = window.sessionStorage.getItem(returnRouteKey)
  if (route === null) return null

  window.sessionStorage.removeItem(returnRouteKey)
  for (const param of ['code', 'error', 'error_code', 'error_description']) {
    callback.searchParams.delete(param)
  }
  callback.hash = route
  window.history.replaceState(window.history.state, '', callback)
  return { code, error }
}

// Restore the hash before the app reads its initial route. The code is consumed once below.
const callback = client && typeof window !== 'undefined' ? takeCallback() : null
let exchange: Promise<void> | undefined

async function exchangeCallback(auth: SupabaseClient['auth']) {
  if (callback?.error) throw new Error('Не удалось войти через Яндекс ID.')
  if (!callback?.code) return
  const { error } = await auth.exchangeCodeForSession(callback.code)
  if (error) throw error
}

export async function session(): Promise<SessionInfo | null> {
  if (!client) return null
  await (exchange ??= exchangeCallback(client.auth))
  const { data: { session: current }, error } = await client.auth.getSession()
  if (error) throw error
  if (!current) return null
  const name = current.user.user_metadata.name
  return {
    id: current.user.id,
    name: typeof name === 'string' && name.trim() ? name.trim() : 'Пользователь Яндекс ID',
  }
}

export async function login(): Promise<void> {
  if (!client) throw new Error('Вход через Яндекс ID не настроен.')
  const status = await fetch(url + '/functions/v1/yandex-oauth/status', { signal: AbortSignal.timeout(8000) })
  if (!status.ok || !(await status.json()).configured) {
    throw new Error('Вход через Яндекс ID пока не подключён. Вы можете открыть демо-кабинет.')
  }
  const redirect = new URL(window.location.href)
  redirect.hash = ''
  redirect.search = ''

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'custom:yandex',
    options: { redirectTo: redirect.href, skipBrowserRedirect: true },
  })
  if (error) throw error
  if (!data.url) throw new Error('Не удалось открыть вход через Яндекс ID.')
  window.sessionStorage.setItem(returnRouteKey, window.location.hash)
  window.location.assign(data.url)
}

export async function logout(): Promise<void> {
  if (!client) return
  await exchange?.catch(() => undefined)
  const { error } = await client.auth.signOut({ scope: 'local' })
  if (error) throw error
}

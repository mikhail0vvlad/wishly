/// <reference types="vite/client" />

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { SessionInfo } from './model'

const url = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '')
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const client: SupabaseClient | null = url && key
  ? createClient(url, key, { auth: { flowType: 'pkce', detectSessionInUrl: false } })
  : null

const returnRouteKey = 'wishly:yandex:route'
const flowIdKey = 'wishly:yandex:flow'
const home = '#/'

function safeRoute(route: string) {
  if (route === home || route === '#/reservations') return route
  if (/^#\/list\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(route)) return route
  if (/^#\/import\/[a-zA-Z0-9_-]+$/.test(route)) return route
  return home
}

function takeCallback() {
  const callback = new URL(window.location.href)
  const fragment = new URLSearchParams(callback.hash.slice(1))
  const code = callback.searchParams.get('code')
  const error = callback.searchParams.get('error') || fragment.get('error')
  if (!code && !error) return null
  const route = window.sessionStorage.getItem(returnRouteKey)
  if (route === null) return null

  const flowId = window.sessionStorage.getItem(flowIdKey)
  window.sessionStorage.removeItem(returnRouteKey)
  window.sessionStorage.removeItem(flowIdKey)
  for (const param of ['code', 'error', 'error_code', 'error_description', 'sb_flow_id']) {
    callback.searchParams.delete(param)
  }
  callback.hash = safeRoute(route)
  window.history.replaceState(window.history.state, '', callback)
  return { code, error, flowId }
}

// Restore the hash before the app reads its initial route. The code is consumed once below.
let callback = client && typeof window !== 'undefined' ? takeCallback() : null
let exchange: Promise<void> | undefined

async function exchangeCallback(auth: SupabaseClient['auth']) {
  const pending = callback
  callback = null
  if (pending?.error) throw new Error('Не удалось войти через Яндекс ID.')
  if (!pending?.code) return
  const { error } = await auth.exchangeCodeForSession(pending.code, pending.flowId ? { flowId: pending.flowId } : undefined)
  if (error) throw new Error('Не удалось войти через Яндекс ID.')
}

export async function session(): Promise<SessionInfo | null> {
  if (!client) return null
  await (exchange ??= exchangeCallback(client.auth).catch(error => {
    exchange = undefined
    throw error
  }))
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
  const redirect = new URL(window.location.href)
  const route = safeRoute(redirect.hash)
  redirect.hash = ''
  redirect.search = ''

  const status = await fetch(url + '/functions/v1/yandex-oauth/status', { signal: AbortSignal.timeout(8000) })
  if (!status.ok || !(await status.json()).configured) {
    throw new Error('Вход через Яндекс ID пока не подключён.')
  }

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'custom:yandex',
    options: { redirectTo: redirect.href, skipBrowserRedirect: true },
  })
  if (error) throw error
  if (!data.url) throw new Error('Не удалось открыть вход через Яндекс ID.')
  if (data.flowId) window.sessionStorage.setItem(flowIdKey, data.flowId)
  else window.sessionStorage.removeItem(flowIdKey)
  window.sessionStorage.setItem(returnRouteKey, route)
  window.location.assign(data.url)
}

export async function logout(): Promise<void> {
  if (!client) return
  await exchange?.catch(() => undefined)
  const { error } = await client.auth.signOut({ scope: 'local' })
  if (error) throw error
}

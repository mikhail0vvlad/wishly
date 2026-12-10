import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createYandexHandler } from '../supabase/functions/yandex-oauth/handler.ts'

const clientId = 'wishly'
const clientSecret = 'test-secret'
const verifier = 'x'.repeat(43)
const origin = 'https://example.supabase.co/functions/v1/yandex-oauth'
const authorization = 'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64')

function tokenRequest(codeVerifier = verifier, credentials = authorization) {
  return new Request(origin + '/token', {
    method: 'POST',
    headers: { Authorization: credentials },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: 'yandex-code',
      code_verifier: codeVerifier,
    }),
  })
}

function userinfoRequest(token: string) {
  return new Request(origin + '/userinfo', { headers: { Authorization: 'Bearer ' + token } })
}

test('exchanges a PKCE code and maps a Yandex ID without exposing email or Yandex tokens', async () => {
  const calls: string[] = []
  let now = 0
  const handler = createYandexHandler(clientId, clientSecret, async (url, init) => {
    calls.push(String(url))
    if (calls.length === 1) {
      assert.equal(String(url), 'https://oauth.yandex.ru/token')
      assert.equal(init?.method, 'POST')
      assert.equal(new Headers(init?.headers).get('Authorization'), authorization)
      assert.equal((init?.body as URLSearchParams).get('code_verifier'), verifier)
      assert.equal((init?.body as URLSearchParams).get('code'), 'yandex-code')
      return Response.json({ access_token: 'yandex-access', refresh_token: 'yandex-refresh' })
    }
    assert.equal(String(url), 'https://login.yandex.ru/info?format=json')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'OAuth yandex-access')
    return Response.json({
      id: '1000034426', client_id: clientId, display_name: 'Иван',
      default_email: 'ivan@example.com', email_verified: true,
    })
  }, () => now)

  const exchange = await handler(tokenRequest())
  assert.equal(exchange.status, 200)
  assert.equal(exchange.headers.get('cache-control'), 'no-store')
  const result = await exchange.json()
  assert.equal(result.token_type, 'Bearer')
  assert.equal(result.refresh_token, undefined)
  assert.doesNotMatch(JSON.stringify(result), /yandex-access|yandex-refresh|ivan@example.com/)

  const profile = await handler(userinfoRequest(result.access_token))
  assert.deepEqual(await profile.json(), { sub: '1000034426', name: 'Иван' })
  assert.equal((await handler(userinfoRequest('x' + result.access_token))).status, 401)
  now = result.expires_in * 1000
  assert.equal((await handler(userinfoRequest(result.access_token))).status, 401)
  assert.equal(calls.length, 2)
})

test('rejects invalid client credentials and missing PKCE before contacting Yandex', async () => {
  const handler = createYandexHandler(clientId, clientSecret, async () => {
    assert.fail('Yandex must not be contacted')
  })
  assert.equal((await handler(tokenRequest(verifier, 'Basic invalid'))).status, 401)
  assert.equal((await handler(tokenRequest(''))).status, 400)
})

test('rejects profiles issued to another OAuth app and profiles without a stable ID', async () => {
  for (const profile of [{ client_id: 'other-app', id: '42' }, { client_id: clientId }]) {
    const handler = createYandexHandler(clientId, clientSecret, async (url) =>
      Response.json(String(url).includes('/token') ? { access_token: 'yandex-access' } : profile))
    assert.equal((await handler(tokenRequest())).status, 502)
  }
})

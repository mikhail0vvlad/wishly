import assert from 'node:assert/strict'
import test from 'node:test'
import { connectYandex } from './connect-yandex.mjs'

const project = 'npfseiqolavotradcxnk'
const management = `https://api.supabase.com/v1/projects/${project}`
const auth = `https://${project}.supabase.co/auth/v1/admin/custom-providers`
const site = 'https://mikhail0vvlad.github.io/wishly/'
const existingRedirect = 'https://example.test/keep'
const credentials = { accessToken: 'test-pat', clientId: 'test-id', clientSecret: 'test-secret' }
const authKey = 'sb_secret_mock'

function supabase({ existingProvider, blockAuth = false, failFirstCreate = false } = {}) {
  let provider = existingProvider
  const config = { site_url: 'https://example.test/', uri_allow_list: existingRedirect, custom_oauth_enabled: true }
  const writes = []
  let secrets = []

  async function fetch(url, { method, headers, body, redirect }) {
    assert.equal(redirect, 'error')
    if (url.startsWith(management)) {
      assert.equal(headers.authorization, 'Bearer test-pat')
      assert.equal(headers.apikey, undefined)
    } else {
      assert.ok(url === auth || url === `${auth}/custom:yandex`)
      assert.equal(headers.apikey, authKey)
      assert.equal(headers.authorization, undefined)
    }
    const data = body && JSON.parse(body)
    if (method !== 'GET') writes.push([method, url])
    if (url === `${management}/config/auth`) {
      if (method === 'PATCH') Object.assign(config, data)
      return Response.json(config)
    }
    if (url === `${management}/functions/yandex-oauth`) {
      return Response.json({ slug: 'yandex-oauth', status: 'ACTIVE', verify_jwt: false })
    }
    if (url === `${management}/api-keys?reveal=true`) {
      return Response.json([{ type: 'secret', api_key: authKey }])
    }
    if (url === `${management}/secrets` && method === 'POST') {
      secrets = data
      return new Response(null, { status: 201 })
    }
    if (url === auth && method === 'GET') {
      if (blockAuth) return new Response('body echoes test-secret', { status: 403 })
      return Response.json({ providers: provider ? [provider] : [] })
    }
    if ((url === auth && method === 'POST') || (url === `${auth}/custom:yandex` && method === 'PUT')) {
      if (failFirstCreate && method === 'POST') {
        failFirstCreate = false
        return new Response(null, { status: 503 })
      }
      assert.equal(data.client_secret, credentials.clientSecret)
      const { client_secret: _secret, ...fields } = data
      provider = { ...provider, ...fields }
      return Response.json(provider)
    }
    assert.fail(`Unexpected request: ${method} ${url}`)
  }

  return { fetch, config, writes, get provider() { return provider }, get secrets() { return secrets } }
}

test('creates the Yandex provider and preserves existing redirect URLs on repeated runs', async () => {
  const mock = supabase()
  await connectYandex(credentials, mock.fetch)
  await connectYandex(credentials, mock.fetch)

  assert.equal(mock.config.site_url, site)
  assert.deepEqual(mock.config.uri_allow_list.split(','), [existingRedirect, site, 'http://localhost:5173/'])
  assert.deepEqual(mock.secrets, [
    { name: 'YANDEX_CLIENT_ID', value: 'test-id' },
    { name: 'YANDEX_CLIENT_SECRET', value: 'test-secret' },
  ])
  assert.deepEqual(mock.provider, {
    provider_type: 'oauth2', identifier: 'custom:yandex', name: 'Яндекс ID', client_id: 'test-id',
    authorization_url: 'https://oauth.yandex.ru/authorize',
    token_url: `https://${project}.supabase.co/functions/v1/yandex-oauth/token`,
    userinfo_url: `https://${project}.supabase.co/functions/v1/yandex-oauth/userinfo`,
    scopes: ['login:info'], pkce_enabled: true, email_optional: true, enabled: true, attribute_mapping: {},
  })
  assert.equal(mock.writes.filter(([method, url]) => method === 'POST' && url === auth).length, 1)
  assert.equal(mock.writes.filter(([method, url]) => method === 'PUT' && url === `${auth}/custom:yandex`).length, 1)
  assert.equal(mock.writes.filter(([method]) => method === 'PATCH').length, 1)
})

test('stops without writes when Auth Admin is unavailable and omits the response body', async () => {
  const mock = supabase({ blockAuth: true })
  await assert.rejects(() => connectYandex(credentials, mock.fetch), (error) => {
    assert.match(error.message, /Auth Admin.*403/)
    assert.doesNotMatch(error.message, /test-secret/)
    return true
  })
  assert.deepEqual(mock.writes, [])
})

test('does not replace a provider with the same identifier and a different type', async () => {
  const mock = supabase({ existingProvider: { identifier: 'custom:yandex', provider_type: 'oidc' } })
  await assert.rejects(() => connectYandex(credentials, mock.fetch), /провайдером другого типа/)
  assert.deepEqual(mock.writes, [])
})

test('a rerun completes setup after the provider write fails', async () => {
  const mock = supabase({ failFirstCreate: true })
  await assert.rejects(() => connectYandex(credentials, mock.fetch), /создание custom:yandex.*503/)
  assert.equal(mock.secrets.length, 2)
  assert.equal(mock.config.uri_allow_list, existingRedirect)
  await connectYandex(credentials, mock.fetch)
  assert.equal(mock.provider.identifier, 'custom:yandex')
  assert.equal(mock.config.site_url, site)
})

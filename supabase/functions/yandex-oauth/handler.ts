import { Buffer } from 'node:buffer'
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const expiresIn = 60

function json(body: object, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

export function createYandexHandler(
  clientId: string,
  clientSecret: string,
  fetchUpstream = fetch,
  now = Date.now,
) {
  const basic = 'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64')
  const digest = (value: string) => createHash('sha256').update(value).digest()
  const authorizationDigest = digest(basic)
  const ticketKey = digest('wishly-yandex-userinfo\0' + clientSecret)

  async function exchange(request: Request) {
    const authorization = request.headers.get('Authorization') ?? ''
    if (!timingSafeEqual(digest(authorization), authorizationDigest)) {
      return json({ error: 'invalid_client' }, 401)
    }

    const form = await request.formData().catch(() => null)
    const code = form?.get('code')
    const verifier = form?.get('code_verifier')
    if (form?.get('grant_type') !== 'authorization_code' ||
        typeof code !== 'string' || !code ||
        typeof verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) {
      return json({ error: 'invalid_request' }, 400)
    }

    const upstreamOptions = { redirect: 'error', signal: AbortSignal.timeout(10_000) } as const
    const tokenResult = await fetchUpstream('https://oauth.yandex.ru/token', {
      ...upstreamOptions,
      method: 'POST',
      headers: { Authorization: basic },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code, code_verifier: verifier,
      }),
    })
    if (!tokenResult.ok) {
      return tokenResult.status === 400
        ? json({ error: 'invalid_grant' }, 400)
        : json({ error: 'server_error' }, 502)
    }
    const token = await tokenResult.json()
    if (typeof token?.access_token !== 'string' || !token.access_token) {
      return json({ error: 'server_error' }, 502)
    }

    const profileResult = await fetchUpstream('https://login.yandex.ru/info?format=json', {
      ...upstreamOptions,
      headers: { Authorization: 'OAuth ' + token.access_token },
    })
    if (!profileResult.ok) return json({ error: 'server_error' }, 502)
    const profile = await profileResult.json()
    if (profile?.client_id !== clientId || typeof profile.id !== 'string' || !profile.id.trim()) {
      return json({ error: 'server_error' }, 502)
    }

    const name = [profile.display_name, profile.real_name, profile.login]
      .find((value): value is string => typeof value === 'string' && value.trim().length > 0)
    // GoTrue relays the provider token to the browser. Give it only a short-lived userinfo ticket.
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', ticketKey, nonce)
    const claims = { sub: profile.id, name: name?.trim(), expiresAt: now() + expiresIn * 1000 }
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(claims)), cipher.final()])
    const ticket = Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url')
    return json({ access_token: ticket, token_type: 'Bearer', expires_in: expiresIn })
  }

  function userinfo(request: Request) {
    const ticket = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1]
    if (ticket) {
      try {
        const data = Buffer.from(ticket, 'base64url')
        const decipher = createDecipheriv('aes-256-gcm', ticketKey, data.subarray(0, 12))
        decipher.setAuthTag(data.subarray(12, 28))
        const claims = JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString())
        if (claims.expiresAt > now()) return json({ sub: claims.sub, name: claims.name })
      } catch {
        // Malformed or unauthenticated tickets are invalid.
      }
    }
    return json({ error: 'invalid_token' }, 401)
  }

  return async (request: Request): Promise<Response> => {
    const path = new URL(request.url).pathname
    if (request.method === 'GET' && path.endsWith('/userinfo')) return userinfo(request)
    if (request.method === 'POST' && path.endsWith('/token')) {
      try {
        return await exchange(request)
      } catch {
        return json({ error: 'server_error' }, 502)
      }
    }
    return json({ error: 'not_found' }, 404)
  }
}

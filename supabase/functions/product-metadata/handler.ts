import { parseProduct } from './parse.ts'
import { productPage, type ProductPage } from './urls.ts'

const maxHtml = 2 * 1024 * 1024
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Cache-Control': 'no-store',
}
const json = (body: object, status = 200) => Response.json(body, { status, headers: cors })

async function readLimited(body: ReadableStream<Uint8Array> | null, limit: number) {
  if (!body) return
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    bytes += value.byteLength
    if (bytes > limit) {
      void reader.cancel().catch(() => undefined)
      return
    }
    text += decoder.decode(value, { stream: true })
  }
}

async function lookup(first: ProductPage, fetcher: typeof fetch) {
  let page = first
  const signal = AbortSignal.timeout(5000)
  for (let hop = 0; hop <= 2; hop++) {
    const response = await fetcher(page.url, {
      redirect: 'manual', signal,
      headers: { Accept: 'text/html' },
    })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      void response.body?.cancel().catch(() => undefined)
      const next = productPage(response.headers.get('location'), page.url)
      if (!next || next.key !== first.key) return {}
      page = next
      continue
    }

    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (!response.ok || type !== 'text/html' || Number(response.headers.get('content-length')) > maxHtml) {
      void response.body?.cancel().catch(() => undefined)
      return {}
    }
    const html = await readLimited(response.body, maxHtml)
    return html ? parseProduct(html, page) : {}
  }
  return {}
}

export function createProductMetadataHandler(config: { supabaseUrl?: string; publicKey?: string }, fetcher = fetch) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return json({}, 405)

    const authorization = request.headers.get('authorization')
    if (!authorization || !/^Bearer [^\s,]+$/i.test(authorization)) return json({}, 401)
    const { supabaseUrl, publicKey } = config
    if (!supabaseUrl || !publicKey) return json({}, 503)

    try {
      const auth = await fetcher(new URL('/auth/v1/user', supabaseUrl), {
        headers: { apikey: publicKey, authorization },
        redirect: 'error', signal: AbortSignal.timeout(2500),
      })
      if (!auth.ok) {
        void auth.body?.cancel().catch(() => undefined)
        return json({}, 401)
      }
      const user = await auth.json()
      if (typeof user?.id !== 'string' || !user.id || user.role !== 'authenticated' || user.is_anonymous === true) return json({}, 401)
    } catch {
      return json({}, 503)
    }

    try {
      const body = await readLimited(request.body, 8192)
      const page = body && productPage(JSON.parse(body)?.url)
      return json(page ? await lookup(page, fetcher) : {})
    } catch {
      return json({})
    }
  }
}

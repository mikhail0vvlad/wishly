import { createYandexHandler } from './handler.ts'

const clientId = Deno.env.get('YANDEX_CLIENT_ID')
const secret = Deno.env.get('YANDEX_CLIENT_SECRET')
const handler = clientId && secret ? createYandexHandler(clientId, secret) : null

Deno.serve(request => {
  if (request.method === 'GET' && new URL(request.url).pathname.endsWith('/status')) {
    return Response.json({ configured: Boolean(handler) }, {
      headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' },
    })
  }
  return handler ? handler(request) : Response.json({ error: 'provider_not_configured' }, { status: 503 })
})

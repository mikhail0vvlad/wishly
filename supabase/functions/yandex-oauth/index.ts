import { createYandexHandler } from './handler.ts'

const clientId = Deno.env.get('YANDEX_CLIENT_ID')
const clientSecret = Deno.env.get('YANDEX_CLIENT_SECRET')

if (!clientId || !clientSecret) throw new Error('Yandex OAuth credentials are missing')

Deno.serve(createYandexHandler(clientId, clientSecret))

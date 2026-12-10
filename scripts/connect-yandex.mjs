import { stdin, stderr } from 'node:process'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const projectRef = 'npfseiqolavotradcxnk'
const siteUrl = 'https://mikhail0vvlad.github.io/wishly/'
const localUrl = 'http://localhost:5173/'
const projectUrl = `https://${projectRef}.supabase.co`
const managementUrl = `https://api.supabase.com/v1/projects/${projectRef}`
const authAdminUrl = `${projectUrl}/auth/v1/admin/custom-providers`
const functionUrl = `${projectUrl}/functions/v1/yandex-oauth`
const identifier = 'custom:yandex'
const dashboard = `https://supabase.com/dashboard/project/${projectRef}`

class SetupError extends Error {}

async function request(fetch, label, url, headers, method = 'GET', body) {
  let response
  try {
    response = await fetch(url, {
      method,
      headers: { ...headers, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    })
  } catch {
    throw new SetupError(`${label}: запрос не завершился. Проверьте соединение и повторите запуск.`)
  }
  // An upstream error can echo submitted credentials. Report only the status.
  if (!response.ok) throw new SetupError(`${label}: HTTP ${response.status}.`)
  if (method === 'GET') {
    try {
      return await response.json()
    } catch {
      throw new SetupError(`${label}: Supabase вернул неожиданный ответ.`)
    }
  }
}

function parseRedirects(value) {
  if (value != null && typeof value !== 'string') {
    throw new SetupError('Supabase вернул allowlist в неожиданном формате.')
  }
  return (value ?? '').split(',').map((url) => url.trim()).filter(Boolean)
}

export async function connectYandex({ accessToken, clientId, clientSecret }, fetch = globalThis.fetch) {
  const management = (label, path, method, body) =>
    request(fetch, label, `${managementUrl}${path}`, { authorization: `Bearer ${accessToken}` }, method, body)

  const config = await management('Management API · чтение Auth', '/config/auth')
  parseRedirects(config.uri_allow_list)
  const adapter = await management('Management API · функция yandex-oauth', '/functions/yandex-oauth')
  if (adapter.status !== 'ACTIVE' || adapter.verify_jwt !== false) {
    throw new SetupError('Функция yandex-oauth должна быть активна и развёрнута с --no-verify-jwt.')
  }
  const apiKeys = await management('Management API · ключ для Auth Admin', '/api-keys?reveal=true')
  const authKey = apiKeys.find(({ type, api_key }) => type === 'secret' && api_key?.startsWith('sb_secret_'))?.api_key
  if (!authKey) throw new SetupError('В Wishly нужен секретный API-ключ Supabase (sb_secret_…).')

  if (config.custom_oauth_enabled === false) {
    await management('Management API · включение Custom OAuth', '/config/auth', 'PATCH', { custom_oauth_enabled: true })
  }
  const authAdmin = (label, path = '', method, body) =>
    request(fetch, `Auth Admin · ${label}`, `${authAdminUrl}${path}`, { apikey: authKey }, method, body)
  const { providers } = await authAdmin('список провайдеров')
  if (!Array.isArray(providers)) throw new SetupError('Auth Admin вернул неожиданный список провайдеров.')
  const provider = providers.find((entry) => entry.identifier === identifier)
  if (provider && provider.provider_type !== 'oauth2') {
    throw new SetupError('Идентификатор custom:yandex уже занят провайдером другого типа.')
  }

  await management('Management API · запись секретов функции', '/secrets', 'POST', [
    { name: 'YANDEX_CLIENT_ID', value: clientId },
    { name: 'YANDEX_CLIENT_SECRET', value: clientSecret },
  ])
  const settings = {
    name: 'Яндекс ID',
    client_id: clientId,
    client_secret: clientSecret,
    authorization_url: 'https://oauth.yandex.ru/authorize',
    token_url: `${functionUrl}/token`,
    userinfo_url: `${functionUrl}/userinfo`,
    scopes: ['login:info'],
    pkce_enabled: true,
    email_optional: true,
    enabled: true,
    attribute_mapping: {},
  }
  if (provider) {
    await authAdmin('обновление custom:yandex', `/${identifier}`, 'PUT', settings)
  } else {
    await authAdmin('создание custom:yandex', '', 'POST', { ...settings, identifier, provider_type: 'oauth2' })
  }

  const latest = await management('Management API · чтение URL', '/config/auth')
  const redirects = parseRedirects(latest.uri_allow_list)
  const missing = [siteUrl, localUrl].filter((url) => !redirects.includes(url))
  const update = {}
  if (latest.site_url !== siteUrl) update.site_url = siteUrl
  if (missing.length) update.uri_allow_list = [...redirects, ...missing].join(',')
  if (Object.keys(update).length) {
    await management('Management API · запись URL', '/config/auth', 'PATCH', update)
  }
}

async function readCredentials() {
  if (!stdin.isTTY || !stderr.isTTY) throw new SetupError('Откройте интерактивный терминал для скрытого ввода.')

  const silent = new Writable({ write(_chunk, _encoding, done) { done() } })
  const terminal = createInterface({ input: stdin, output: silent, terminal: true, historySize: 0 })
  terminal.on('SIGINT', () => terminal.close())
  function ask(label) {
    stderr.write(`${label} (ввод скрыт) `)
    return new Promise((resolve, reject) => {
      const cancel = () => {
        stderr.write('\n')
        reject(new SetupError('Ввод прерван.'))
      }
      terminal.once('close', cancel)
      terminal.question('', (answer) => {
        terminal.off('close', cancel)
        stderr.write('\n')
        const value = answer.trim()
        if (!value) reject(new SetupError('Пустой ввод. Запустите скрипт повторно.'))
        else resolve(value)
      })
    })
  }

  try {
    return {
      accessToken: await ask('Supabase Personal Access Token'),
      clientId: await ask('Yandex Client ID'),
      clientSecret: await ask('Yandex Client Secret'),
    }
  } finally {
    terminal.close()
  }
}

async function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log(`Запуск: node scripts/connect-yandex.mjs
Проект Supabase: ${projectRef}
Сайт Wishly: ${siteUrl}
Redirect URI для веб-приложения Яндекс OAuth: ${projectUrl}/auth/v1/callback
Запрашиваемый доступ: login:info
Настройка и ручной путь: docs/deployment.md`)
    return
  }
  if (args.length) throw new SetupError('Запускайте скрипт без аргументов. Доступна справка --help.')

  console.log(`Настройка Wishly (${projectRef}) для ${siteUrl}`)
  await connectYandex(await readCredentials())
  console.log(`Настройки приняты Supabase. Проверьте вход на ${siteUrl}`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    await main(process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof SetupError ? error.message : 'Не удалось завершить настройку Wishly.')
    console.error(`Повторный запуск применит те же настройки. Ручная настройка описана в docs/deployment.md.\n${dashboard}`)
    process.exitCode = 1
  }
}

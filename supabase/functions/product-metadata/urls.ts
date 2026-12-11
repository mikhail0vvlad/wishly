const slug = '(?:[a-z0-9_-]|%[89a-f][0-9a-f])+'
const numberedSlug = `(?:${slug}-)?([1-9][0-9]*)`

const shops = [
  { hosts: ['ozon.ru', 'www.ozon.ru'], routes: [new RegExp(`^/product/${numberedSlug}/?$`, 'i')] },
  { hosts: ['wildberries.ru', 'www.wildberries.ru'], routes: [/^\/catalog\/([1-9][0-9]*)\/detail\.aspx$/] },
  { hosts: ['market.yandex.ru'], routes: [
    new RegExp(`^/card/${slug}/([1-9][0-9]*)/?$`, 'i'),
    new RegExp(`^/product--${slug}/([1-9][0-9]*)/?$`, 'i'),
  ] },
  { hosts: ['dns-shop.ru', 'www.dns-shop.ru'], routes: [new RegExp(`^/product/([0-9a-f]{16})(?:/${slug})?/?$`, 'i')] },
  { hosts: ['mvideo.ru', 'www.mvideo.ru'], routes: [new RegExp(`^/products/${numberedSlug}/?$`, 'i')] },
]

const tracking = /^(?:utm_[a-z0-9_]+|gclid|yclid|fbclid|from_share|sh)$/i

export interface ProductPage { url: URL; key: string; article: string }

export function productPage(input: unknown, base?: URL): ProductPage | undefined {
  if (typeof input !== 'string' || input.length > 2048 || !input.trim()) return
  let url: URL
  try {
    url = new URL(input, base)
  } catch {
    return
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return
  const shop = shops.find(entry => entry.hosts.includes(url.hostname))
  if (!shop) return
  for (const route of shop.routes) {
    const article = route.exec(url.pathname)?.[1]?.toLowerCase()
    if (!article) continue
    // Unknown query parameters can select a different SKU or seller.
    const retry = shop.hosts[0] === 'ozon.ru' ? url.searchParams.get('__rr') : null
    if (retry && /^\d{1,2}$/.test(retry)) url.searchParams.delete('__rr')
    if ([...url.searchParams.keys()].some(param => !tracking.test(param))) return
    url.search = ''
    if (retry) url.searchParams.set('__rr', retry)
    url.hash = ''
    return { url, article, key: shop.hosts[0] + ':' + route.source + ':' + article }
  }
}

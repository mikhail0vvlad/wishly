import { productPage, type ProductPage } from './urls.ts'

export interface ProductMetadata { title?: string; image_url?: string; price?: number }
type Fields = Record<string, unknown>

const record = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : undefined
const items = (value: unknown) => Array.isArray(value) ? value : value === undefined ? [] : [value]
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''

function hasType(node: Fields, type: string) {
  return items(node['@type']).some(value => value === type || value === 'https://schema.org/' + type || value === 'http://schema.org/' + type)
}

function rublePrice(amount: unknown, currency: unknown) {
  if (text(currency).toUpperCase() !== 'RUB') return
  const decimal = typeof amount === 'number' ? String(amount) : text(amount)
  if (!/^\d{1,12}(?:[.,]\d{1,2})?$/.test(decimal)) return
  return Number(decimal.replace(',', '.'))
}

function productImage(value: unknown, page: URL) {
  for (const image of items(value)) {
    const node = record(image)
    const source = text(node?.contentUrl ?? node?.url ?? image)
    if (!source || source.length > 2048 || source.startsWith('#')) continue
    try {
      const url = new URL(source, page)
      if (url.protocol === 'https:' && !url.username && !url.password && !url.port
        && /\.[a-z][a-z0-9-]+$/i.test(url.hostname) && !/\.(?:local|localhost|internal)$/i.test(url.hostname)) return url.href
    } catch {
      continue
    }
  }
}

function metadata(name: unknown, image: unknown, price: number | undefined, page: URL): ProductMetadata {
  const title = text(name).replace(/\s+/g, ' ')
  const image_url = productImage(image, page)
  return {
    ...(title && title.length <= 300 ? { title } : {}),
    ...(image_url ? { image_url } : {}),
    ...(price !== undefined ? { price } : {}),
  }
}

function matches(value: unknown, page: ProductPage) {
  const node = record(value)
  const url = text(node?.url ?? node?.['@id'] ?? value)
  return /^(?:https:\/\/|\/)/i.test(url) && productPage(url, page.url)?.key === page.key
}

function offerPrice(node: Fields, page: ProductPage) {
  const prices = items(node.offers).map((value: unknown) => {
    const offer = record(value)
    if (!offer || !hasType(offer, 'Offer')) return
    if (offer.url !== undefined && !matches(offer.url, page)) return
    if (offer.itemOffered !== undefined && !matches(offer.itemOffered, page)) return
    return rublePrice(offer.price, offer.priceCurrency)
  })
  if (prices.every(price => price === prices[0])) return prices[0]
}

const entities: Record<string, string> = { amp: '&', apos: "'", quot: '"', lt: '<', gt: '>', nbsp: '\u00a0' }
function decodeAttribute(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|apos|quot|lt|gt|nbsp);/gi, (whole, entity: string) => {
    if (!entity.startsWith('#')) return entities[entity.toLowerCase()]
    const number = entity.slice(1).replace(/^x/i, '0x')
    const code = Number(number)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })
}

function attributes(tag: string) {
  const result = new Map<string, string>()
  for (const match of tag.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    const key = match[1].toLowerCase()
    if (!result.has(key)) result.set(key, decodeAttribute(match[2] ?? match[3] ?? match[4] ?? ''))
  }
  return result
}

export function parseProduct(html: string, page: ProductPage): ProductMetadata {
  const linkedProducts: Fields[] = []
  const og = new Map<string, string>()
  // Only inspect metadata tags and JSON-LD. HTML text, templates and other script bodies are ignored.
  const tags = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][a-z0-9:-]*)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^"'<>])*)>/gi
  let inHead = true
  let templates = 0

  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    if (!tag[2]) continue
    const name = tag[2].toLowerCase()
    const closing = Boolean(tag[1])
    if (name === 'template') templates = Math.max(0, templates + (closing ? -1 : 1))
    if (closing && name !== 'head') continue
    if (!closing && name === 'plaintext') break
    if (!closing && /^(?:script|style|title|textarea|xmp|iframe|noembed|noframes|noscript)$/.test(name)) {
      const end = new RegExp(`</${name}(?=[\\s/>])[^>]*>`, 'gi')
      end.lastIndex = tags.lastIndex
      const closingTag = end.exec(html)
      if (!closingTag) break
      const content = html.slice(tags.lastIndex, closingTag.index)
      tags.lastIndex = end.lastIndex
      if (templates || name !== 'script' || attributes(tag[3]).get('type')?.toLowerCase() !== 'application/ld+json') continue
      try {
        for (const root of items(JSON.parse(content))) {
          for (const candidate of [root, ...items(record(root)?.['@graph'])]) {
            const node = record(candidate)
            if (!node || !hasType(node, 'Product')) continue
            const pageLinks = [node.url, node.mainEntityOfPage].filter(value => value !== undefined)
            const ids = pageLinks.length ? pageLinks : items(node['@id'])
            const sku = typeof node.sku === 'number' ? String(node.sku) : text(node.sku)
            if (ids.length ? ids.every(value => matches(value, page)) : sku === page.article) {
              linkedProducts.push(node)
            }
          }
        }
      } catch {
        continue
      }
    }
    if (templates) continue
    if ((name === 'head' && closing) || name === 'body') inHead = false
    if (inHead && name === 'meta') {
      const attrs = attributes(tag[3])
      const key = attrs.get('property')?.toLowerCase()
      const content = attrs.get('content')
      if (key && content) og.set(key, og.has(key) && og.get(key) !== content ? '' : content)
    }
  }

  if (linkedProducts.length > 1) return {}
  const product = linkedProducts[0]
  if (product) {
    const result = metadata(product.name, product.image, offerPrice(product, page), page.url)
    if (!result.image_url && matches(og.get('og:url'), page)) {
      const photo = productImage(og.get('og:image'), page.url)
      if (photo) result.image_url = photo
    }
    return result
  }
  // Only accept its product CDN and reject an explicitly different page.
  if (page.url.hostname.endsWith('ozon.ru') && (!og.has('og:url') || matches(og.get('og:url'), page))) {
    const photo = productImage(og.get('og:image'), page.url)
    if (photo && /^https:\/\/ir(?:-\d+)?\.ozone\.ru\/s3\/multimedia[-/]/i.test(photo)
        && (!og.has('og:url') || og.get('og:type') !== 'product')) return { image_url: photo }
  }
  if (og.get('og:type') !== 'product' || !matches(og.get('og:url'), page)) return {}
  return metadata(
    og.get('og:title'), og.get('og:image'),
    rublePrice(og.get('product:price:amount'), og.get('product:price:currency')), page.url,
  )
}

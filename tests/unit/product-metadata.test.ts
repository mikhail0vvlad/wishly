import { describe, expect, it, vi } from 'vitest'
import { createProductMetadataHandler } from '../../supabase/functions/product-metadata/handler'

const page = 'https://www.ozon.ru/product/chashka-12345/'
const authUrl = 'https://test.supabase.co/auth/v1/user'
const user = { id: 'user-id', role: 'authenticated', is_anonymous: false }
const product = {
  '@type': 'Product',
  url: page,
  name: 'Чашка',
  image: 'https://ir.ozone.ru/cup.webp',
  offers: { '@type': 'Offer', priceCurrency: 'RUB', price: '1499.50' },
}
const productData = { title: 'Чашка', image_url: product.image, price: 1499.5 }
const jsonLd = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`
const html = (body: string) => new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } })

function setup(merchant: () => Response | Promise<Response> = () => html(jsonLd(product)), auth = () => Response.json(user)) {
  const fetcher = vi.fn<typeof fetch>(async url => String(url) === authUrl ? auth() : merchant())
  const handler = createProductMetadataHandler({ supabaseUrl: 'https://test.supabase.co', publicKey: 'public' }, fetcher)
  const lookup = (url = page, authorization = 'Bearer session-token') => handler(new Request(
    'https://test.supabase.co/functions/v1/product-metadata',
    { method: 'POST', headers: { authorization }, body: JSON.stringify({ url }) },
  ))
  return { lookup, fetcher, handler }
}

describe('product-metadata', () => {
  it('authenticates against this project and fetches only the requested product', async () => {
    const { lookup, fetcher } = setup(() => html(jsonLd({ '@graph': [
      { ...product, url: 'https://ozon.ru/product/77777/', name: 'Рекомендация', image: 'https://ir.ozone.ru/other.jpg' },
      product,
    ] })))
    expect(await (await lookup(page + '?utm_source=share#reviews')).json()).toEqual(productData)
    expect(String(fetcher.mock.calls[0][0])).toBe(authUrl)
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer session-token')
    expect(String(fetcher.mock.calls[1][0])).toBe(page)
    expect(new Headers(fetcher.mock.calls[1][1]?.headers).has('authorization')).toBe(false)
    expect(fetcher.mock.calls[1][1]).toMatchObject({ redirect: 'manual', signal: expect.any(AbortSignal) })
  })

  it('allows browser preflight without contacting Auth or a shop', async () => {
    const { handler, fetcher } = setup()
    const result = await handler(new Request('https://test.supabase.co/functions/v1/product-metadata', { method: 'OPTIONS' }))
    expect(result.status).toBe(204)
    expect(result.headers.get('access-control-allow-headers')).toContain('authorization')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('requires an authenticated, non-anonymous Supabase user', async () => {
    const missing = setup()
    expect((await missing.lookup(page, '')).status).toBe(401)
    expect(missing.fetcher).not.toHaveBeenCalled()
    for (const auth of [
      () => new Response(null, { status: 401 }),
      () => Response.json({ ...user, is_anonymous: true }),
      () => Response.json({ ...user, role: 'service_role' }),
    ]) {
      const { lookup, fetcher } = setup(undefined, auth)
      expect((await lookup()).status).toBe(401)
      expect(fetcher).toHaveBeenCalledTimes(1)
    }
  })

  it.each([
    'https://unknown.example/product/12345/',
    'https://ozon.ru.example/product/12345/',
    'http://www.ozon.ru/product/12345/',
    'https://www.ozon.ru:444/product/12345/',
    'https://name@www.ozon.ru/product/12345/',
    'https://www.ozon.ru/category/12345/',
    'https://www.ozon.ru/product/12345/?variant=999',
  ])('skips URLs outside the approved product routes (%s)', async url => {
    const { lookup, fetcher } = setup()
    expect(await (await lookup(url)).json()).toEqual({})
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it.each([
    'https://example.test/product/12345/',
    'https://www.ozon.ru/product/99999/',
    'https://www.wildberries.ru/catalog/12345/detail.aspx',
    'https://www.ozon.ru/product/12345/?variant=999',
  ])('blocks redirects outside the same product (%s)', async url => {
    const { lookup, fetcher } = setup(() => redirect(url))
    expect(await (await lookup()).json()).toEqual({})
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('follows bounded canonical redirects with the same time budget', async () => {
    const merchant = vi.fn<() => Response>()
      .mockImplementationOnce(() => redirect('https://ozon.ru/product/12345/'))
      .mockImplementationOnce(() => redirect('/product/other-slug-12345/'))
      .mockImplementationOnce(() => html(jsonLd(product)))
    const { lookup, fetcher } = setup(merchant)
    expect(await (await lookup()).json()).toEqual(productData)
    expect(fetcher.mock.calls.slice(1).map(([, init]) => init?.signal)).toEqual(Array(3).fill(fetcher.mock.calls[1][1]?.signal))
    const loop = setup(() => redirect('/product/12345/'))
    expect(await (await loop.lookup()).json()).toEqual({})
    expect(loop.fetcher).toHaveBeenCalledTimes(4)
  })

  it.each([
    jsonLd({ ...product, url: page.replace('12345', '77777') }),
    jsonLd({ ...product, url: '?utm_source=share' }),
    jsonLd({ ...product, mainEntityOfPage: page.replace('12345', '77777') }),
    jsonLd({ ...product, url: undefined }),
    jsonLd({ '@type': 'ItemList', itemListElement: [product] }),
    jsonLd([product, { ...product, name: 'Другая чашка' }]),
    `<!-- ${jsonLd(product)} -->`,
    `<script>${jsonLd(product).replace('</script>', '')}</script>`,
    `<template>${jsonLd(product)}</template>`,
    '<meta property="og:title" content="Каталог"><meta property="og:image" content="https://ir.ozone.ru/banner.png">',
  ])('leaves the form empty without confirmed product evidence', async body => {
    expect(await (await setup(() => html(body)).lookup()).json()).toEqual({})
  })

  it.each([
    'https://www.wildberries.ru/catalog/12345/detail.aspx',
    'https://market.yandex.ru/card/chashka/12345',
    'https://market.yandex.ru/product--chashka/12345',
    'https://www.dns-shop.ru/product/d6e01b17d41ded20/chashka/',
    'https://www.mvideo.ru/products/chashka-12345',
  ])('supports direct product routes with matching metadata (%s)', async url => {
    const body = jsonLd({ ...product, url })
    expect(await (await setup(() => html(body)).lookup(url)).json()).toEqual(productData)
  })

  it('reads an Ozon share preview after a same-product __rr redirect', async () => {
    const link = 'https://www.ozon.ru/product/249284541/?__rr=1'
    const photo = 'https://ir-20.ozone.ru/s3/multimedia-1-z/wc1000/13539741659.jpg'
    const merchant = vi.fn<() => Response>()
      .mockImplementationOnce(() => redirect('?__rr=2'))
      .mockImplementationOnce(() => html(`<meta property="og:image" content="${photo}">`))
    const { lookup, fetcher } = setup(merchant)
    expect(await (await lookup(link)).json()).toEqual({ image_url: photo })
    expect(String(fetcher.mock.calls[2][0])).toBe(link.replace('__rr=1', '__rr=2'))
  })

  it('uses the exact SKU when product link fields are absent', async () => {
    const body = jsonLd([{ ...product, url: undefined, sku: 77777 }, { ...product, url: undefined, sku: '12345' }])
    expect(await (await setup(() => html(body)).lookup()).json()).toEqual(productData)
  })

  it('uses the matching page image when the product has no photo', async () => {
    const body = jsonLd({ ...product, image: undefined }) +
      `<meta property="og:url" content="${page}"><meta property="og:image" content="${product.image}">`
    expect(await (await setup(() => html(body)).lookup()).json()).toEqual(productData)
  })

  it('omits image URLs with unsafe schemes or local destinations', async () => {
    const body = jsonLd({ ...product, image: ['data:image/svg+xml,test', 'https://127.0.0.1/image', 'https://app.local/image'] })
    expect(await (await setup(() => html(body)).lookup()).json()).toEqual({ title: product.name, price: 1499.5 })
  })

  it.each([
    { ...product.offers, priceCurrency: 'USD' },
    { ...product.offers, priceCurrency: undefined },
    { ...product.offers, price: '1 499–2 999' },
    { '@type': 'AggregateOffer', priceCurrency: 'RUB', lowPrice: '199' },
    { ...product.offers, url: page.replace('12345', '77777') },
    [product.offers, { ...product.offers, price: '1999' }],
  ])('omits foreign, unlinked or ambiguous prices', async offers => {
    const result = await setup(() => html(jsonLd({ ...product, offers }))).lookup()
    expect(await result.json()).toEqual({ title: product.name, image_url: product.image })
  })

  it('uses product-scoped Open Graph data only with matching og:url', async () => {
    const tags = `<meta content="product" property="og:type">
      <meta property='og:title' content='Чашка &amp; блюдце'>
      <meta property="og:image" content="/images/cup.webp">
      <meta property="product:price:amount" content="1499.5">
      <meta property="product:price:currency" content="RUB">`
    const markup = (url: string) => `<head>${tags}<meta property="og:url" content="${url}"></head>`
    expect(await (await setup(() => html(markup(page))).lookup()).json()).toEqual({
      title: 'Чашка & блюдце', image_url: 'https://www.ozon.ru/images/cup.webp', price: 1499.5,
    })
    expect(await (await setup(() => html(markup(page.replace('12345', '77777')))).lookup()).json()).toEqual({})
  })

  it('returns no metadata for blocked, non-HTML or oversized shop responses', async () => {
    const cancel = vi.fn()
    for (const merchant of [
      () => new Response(null, { status: 403 }),
      () => Response.json(product),
      () => html(jsonLd(product) + 'x'.repeat(2 * 1024 * 1024)),
      () => new Response(new ReadableStream({
        start: stream => stream.enqueue(new Uint8Array(2 * 1024 * 1024 + 1)),
        cancel,
      }), { headers: { 'content-type': 'text/html' } }),
      () => Promise.reject(new DOMException('Aborted', 'TimeoutError')),
    ]) {
      expect(await (await setup(merchant).lookup()).json()).toEqual({})
    }
    expect(cancel).toHaveBeenCalledOnce()
  })
})

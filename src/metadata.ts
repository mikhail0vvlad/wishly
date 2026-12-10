import { client } from './auth'
import type { ProductMetadata } from '../supabase/functions/product-metadata/parse'
import { productPage } from '../supabase/functions/product-metadata/urls'

export async function lookupProduct(url: string): Promise<ProductMetadata> {
  const page = productPage(url)
  if (!client || !page) return {}

  try {
    const { data: { session }, error } = await client.auth.getSession()
    if (error || !session?.access_token || session.user.is_anonymous) return {}
    const result = await client.functions.invoke<ProductMetadata>('product-metadata', {
      body: { url: page.url.href },
      headers: { Authorization: 'Bearer ' + session.access_token },
      timeout: 8000,
    })
    return result.error ? {} : result.data ?? {}
  } catch {
    return {}
  }
}

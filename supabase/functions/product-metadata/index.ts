import { createProductMetadataHandler } from './handler.ts'

function publicKey() {
  const keys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')
  if (keys) {
    const available: Record<string, string> = JSON.parse(keys)
    const key = available.default ?? Object.values(available)[0]
    if (key) return key
  }
  return Deno.env.get('SUPABASE_ANON_KEY')
}

Deno.serve(createProductMetadataHandler({
  supabaseUrl: Deno.env.get('SUPABASE_URL'),
  publicKey: publicKey(),
}))

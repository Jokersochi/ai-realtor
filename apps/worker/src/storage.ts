import { createClient } from '@supabase/supabase-js';

let client: ReturnType<typeof createClient> | null = null;
function getClient() {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('SUPABASE service role credentials не заданы');
    client = createClient(url, key, { auth: { persistSession: false } });
  }
  return client;
}

/**
 * Загружает PDF в Supabase Storage и возвращает публичный URL.
 * Bucket должен быть создан заранее (см. infra/supabase/buckets.sql).
 */
export async function uploadPdf(path: string, buffer: Buffer): Promise<string> {
  const bucket = process.env.STORAGE_BUCKET ?? 'ai-realtor';
  const supabase = getClient();
  const { error } = await supabase.storage.from(bucket).upload(path, buffer, {
    contentType: 'application/pdf',
    upsert: true,
  });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

import { getOpenAI } from '../client.js';

/**
 * Генерация embeddings. Приоритет: Voyage (voyage-3, 1024 dim, сильна на русском).
 * Fallback: OpenAI text-embedding-3-small (1536 → нужно будет обрезать до 1024).
 * В Phase 0 используем OpenAI как запасной вариант — Voyage SDK нестабилен для TS.
 */

const VOYAGE_API_URL = 'https://api.voyageai.com/v1/embeddings';

export async function embedText(text: string, opts?: { model?: string }): Promise<number[]> {
  const voyageKey = process.env.VOYAGE_API_KEY;

  if (voyageKey) {
    const res = await fetch(VOYAGE_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${voyageKey}`,
      },
      body: JSON.stringify({
        input: [text],
        model: opts?.model ?? 'voyage-3',
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Voyage embeddings failed (${res.status}): ${body}`);
    }
    const json = (await res.json()) as { data: Array<{ embedding: number[] }> };
    const first = json.data[0];
    if (!first) throw new Error('Voyage вернул пустой ответ');
    return first.embedding;
  }

  // OpenAI fallback — text-embedding-3-small = 1536, обрезаем до 1024
  const openai = getOpenAI();
  const resp = await openai.embeddings.create({
    model: 'text-embedding-3-small',
    input: text,
    dimensions: 1024,
  });
  const item = resp.data[0];
  if (!item) throw new Error('OpenAI вернул пустой ответ');
  return item.embedding;
}

export async function embedBatch(texts: string[], opts?: { model?: string }): Promise<number[][]> {
  // Voyage поддерживает batch до 128, OpenAI — до 2048. В Phase 0 упрощаем: последовательно.
  return Promise.all(texts.map((t) => embedText(t, opts)));
}

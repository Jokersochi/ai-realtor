import { prisma } from '@ai-realtor/db';
import type { RagChunk } from '@ai-realtor/shared';
import { embedText } from '../embeddings/index.js';

/**
 * RAG-поиск по property_embeddings с pgvector cosine distance.
 * Возвращает top-K релевантных чанков для указанного объекта.
 */
export async function searchPropertyKnowledge(
  propertyId: string,
  query: string,
  topK = 5,
): Promise<RagChunk[]> {
  const queryEmbedding = await embedText(query);
  const vectorLiteral = `[${queryEmbedding.join(',')}]`;

  // pgvector: оператор <=> — cosine distance (0 = identical, 2 = opposite)
  const rows = await prisma.$queryRawUnsafe<
    Array<{ id: string; content: string; metadata: Record<string, unknown>; distance: number }>
  >(
    `SELECT id, content, metadata, embedding <=> $1::vector AS distance
     FROM property_embeddings
     WHERE "propertyId" = $2::uuid
     ORDER BY embedding <=> $1::vector
     LIMIT $3`,
    vectorLiteral,
    propertyId,
    topK,
  );

  return rows.map((r) => ({
    id: r.id,
    content: r.content,
    metadata: r.metadata as Record<string, string | number | boolean>,
    score: 1 - r.distance,
  }));
}

/**
 * Индексация текста как RAG-чанка. Разбивает на 400-токенные куски (грубо по символам).
 */
export async function indexPropertyContent(
  propertyId: string,
  content: string,
  chunkType: 'description' | 'faq' | 'dialog' | 'manual',
  metadata: Record<string, string | number | boolean> = {},
): Promise<number> {
  const chunks = splitIntoChunks(content, 1600); // ≈400 токенов
  let indexed = 0;
  for (const chunk of chunks) {
    const embedding = await embedText(chunk);
    const vectorLiteral = `[${embedding.join(',')}]`;
    await prisma.$executeRawUnsafe(
      `INSERT INTO property_embeddings (id, "propertyId", "chunkType", content, embedding, metadata, "createdAt")
       VALUES (gen_random_uuid(), $1::uuid, $2, $3, $4::vector, $5::jsonb, NOW())`,
      propertyId,
      chunkType,
      chunk,
      vectorLiteral,
      JSON.stringify(metadata),
    );
    indexed++;
  }
  return indexed;
}

function splitIntoChunks(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];
  let buffer = '';
  for (const p of paragraphs) {
    if (buffer.length + p.length + 2 > maxChars && buffer.length > 0) {
      chunks.push(buffer.trim());
      buffer = p;
    } else {
      buffer = buffer ? `${buffer}\n\n${p}` : p;
    }
  }
  if (buffer.trim()) chunks.push(buffer.trim());
  return chunks;
}

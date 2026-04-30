import { OLLAMA_EMBED_MODEL, OLLAMA_URL } from './ollamaConfig.js';

/**
 * 优先使用新版 `/api/embed`（`input`），失败时回退旧版 `/api/embeddings`（`prompt`）。
 * @param {string} prompt
 * @param {AbortSignal} [signal]
 * @returns {Promise<number[]>}
 */
export async function embedText(prompt, signal) {
  const bodyEmbed = JSON.stringify({
    model: OLLAMA_EMBED_MODEL,
    input: prompt,
  });
  let res = await fetch(`${OLLAMA_URL}/api/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: bodyEmbed,
    signal,
  });

  if (res.ok) {
    const data = await res.json();
    const emb = data.embeddings?.[0] ?? data.embedding;
    if (Array.isArray(emb) && emb.length > 0) return emb;
  }

  res = await fetch(`${OLLAMA_URL}/api/embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: OLLAMA_EMBED_MODEL,
      prompt,
    }),
    signal,
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Ollama embed/embeddings error ${res.status}: ${detail.slice(0, 500)}`);
  }

  const data = await res.json();
  const emb = data.embeddings?.[0] ?? data.embedding;
  if (!Array.isArray(emb) || emb.length === 0) {
    throw new Error('Ollama returned empty embedding');
  }
  return emb;
}

import fs from 'fs/promises';
import path from 'path';
import {
  RAG_ENABLED,
  RAG_INDEX_PRIVATE_DIR,
  RAG_INDEX_PUBLIC_FILE,
  RAG_TOP_K_MERGED,
  RAG_TOP_K_PRIVATE,
  RAG_TOP_K_PUBLIC,
} from './ragConfig.js';
import { cosineSimilarity } from './ragCosine.js';

/** @type {{ embedModel?: string, chunks: any[] } | null} */
let publicCache = null;
/** @type {Map<string, { embedModel?: string, chunks: any[] }>} */
const privateCache = new Map();

export async function warmupRagIndexes() {
  if (!RAG_ENABLED) return;
  try {
    const raw = await fs.readFile(RAG_INDEX_PUBLIC_FILE, 'utf8');
    publicCache = JSON.parse(raw);
    if (!publicCache || !Array.isArray(publicCache.chunks)) {
      publicCache = { chunks: [] };
    }
  } catch (e) {
    if (e && e.code === 'ENOENT') {
      publicCache = { chunks: [] };
    } else {
      throw e;
    }
  }
}

function sortByScore(items) {
  return items.sort((a, b) => b._score - a._score);
}

/**
 * @param {any[]} chunks
 * @param {number[]} queryVec
 * @param {number} k
 */
function topK(chunks, queryVec, k) {
  const dim = queryVec.length;
  const scored = [];
  for (const c of chunks) {
    if (!Array.isArray(c.embedding) || c.embedding.length !== dim) continue;
    const _score = cosineSimilarity(queryVec, c.embedding);
    scored.push({ ...c, _score });
  }
  sortByScore(scored);
  return scored.slice(0, k);
}

/**
 * @param {string} phone 原始手机号（将规范为纯数字）
 * @param {number[]} queryEmbedding
 * @returns {Promise<{ label: '公开' | '仅当前用户', source: string, text: string, score: number }[]>}
 */
export async function retrieveMerged(phone, queryEmbedding) {
  if (!RAG_ENABLED || !queryEmbedding?.length) {
    return [];
  }

  if (!publicCache) {
    await warmupRagIndexes();
  }

  const pubChunks = publicCache?.chunks ?? [];
  const safe = String(phone).replace(/\D/g, '');

  let privDoc = privateCache.get(safe);
  if (!privDoc) {
    const fp = path.join(RAG_INDEX_PRIVATE_DIR, `user_${safe}.json`);
    try {
      const raw = await fs.readFile(fp, 'utf8');
      privDoc = JSON.parse(raw);
      if (!privDoc || !Array.isArray(privDoc.chunks)) privDoc = { chunks: [] };
    } catch (e) {
      if (e && e.code === 'ENOENT') {
        privDoc = { chunks: [] };
      } else {
        throw e;
      }
    }
    privateCache.set(safe, privDoc);
  }

  const privChunks = (privDoc?.chunks ?? []).filter(
    (c) => c.scope === 'private' && String(c.owner_phone ?? '').replace(/\D/g, '') === safe,
  );

  const topPub = topK(pubChunks, queryEmbedding, RAG_TOP_K_PUBLIC).map((c) => ({
    label: /** @type {const} */ ('公开'),
    source: c.source,
    text: c.text,
    score: c._score,
  }));

  const topPriv = topK(privChunks, queryEmbedding, RAG_TOP_K_PRIVATE).map((c) => ({
    label: /** @type {const} */ ('仅当前用户'),
    source: c.source,
    text: c.text,
    score: c._score,
  }));

  const merged = [...topPub, ...topPriv];
  merged.sort((a, b) => b.score - a.score);
  return merged.slice(0, RAG_TOP_K_MERGED);
}

/**
 * @param {{ label: string, source: string, text: string }[]} hits
 */
export function formatRagContextBlock(hits) {
  if (!hits.length) return '';
  const lines = hits.map((h) => {
    const tag = h.label === '仅当前用户' ? '[仅当前用户]' : '[公开]';
    return `### ${tag} ${h.source}\n${h.text}`;
  });
  return lines.join('\n\n');
}

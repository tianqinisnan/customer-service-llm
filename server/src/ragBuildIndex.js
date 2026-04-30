import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { OLLAMA_EMBED_MODEL } from './ollamaConfig.js';
import { chunkText } from './ragChunk.js';
import { embedText } from './ragEmbed.js';
import {
  KNOWLEDGE_PRIVATE_DIR,
  KNOWLEDGE_PUBLIC_DIR,
  RAG_CHUNK_MAX_CHARS,
  RAG_CHUNK_OVERLAP,
  RAG_INDEX_PRIVATE_DIR,
  RAG_INDEX_PUBLIC_FILE,
  RAG_INDEX_ROOT,
} from './ragConfig.js';

const TEXT_GLOB = /\.(md|txt)$/i;

function idFor(scope, source, chunkIndex) {
  const h = crypto
    .createHash('sha256')
    .update(`${scope}:${source}:${chunkIndex}`)
    .digest('hex')
    .slice(0, 16);
  return `${scope}-${h}`;
}

async function listTextFilesRecursive(dir, base = dir) {
  const names = await fs.readdir(dir, { withFileTypes: true });
  const out = [];
  for (const ent of names) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...(await listTextFilesRecursive(full, base)));
    } else if (ent.isFile() && TEXT_GLOB.test(ent.name)) {
      out.push({ full, rel: path.relative(base, full) });
    }
  }
  return out;
}

/**
 * @param {{ full: string, rel: string }[]} files
 * @param {'public' | 'private'} scope
 * @param {string | null} owner_phone
 */
async function fileChunksToRecords(files, scope, owner_phone) {
  const records = [];
  for (const { full, rel } of files) {
    const raw = await fs.readFile(full, 'utf8');
    const pieces = chunkText(raw, {
      maxChars: RAG_CHUNK_MAX_CHARS,
      overlap: RAG_CHUNK_OVERLAP,
    });
    let i = 0;
    for (const text of pieces) {
      const source = rel.split(path.sep).join('/');
      records.push({
        id: idFor(scope, source, i),
        text,
        source,
        scope,
        owner_phone,
      });
      i += 1;
    }
  }
  return records;
}

async function embedRecords(records, label) {
  const chunks = [];
  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    process.stdout.write(`\r[rag:index] ${label} ${i + 1}/${records.length}   `);
    const embedding = await embedText(r.text);
    chunks.push({
      id: r.id,
      text: r.text,
      source: r.source,
      scope: r.scope,
      owner_phone: r.owner_phone,
      embedding,
    });
  }
  if (records.length) process.stdout.write('\n');
  return chunks;
}

/**
 * @returns {Promise<{ embedModel: string, chunks: object[] }>}
 */
export async function buildPublicIndexDoc() {
  await fs.mkdir(KNOWLEDGE_PUBLIC_DIR, { recursive: true });
  let files = [];
  try {
    files = await listTextFilesRecursive(KNOWLEDGE_PUBLIC_DIR, KNOWLEDGE_PUBLIC_DIR);
  } catch (e) {
    if (e && e.code === 'ENOENT') files = [];
    else throw e;
  }
  const records = await fileChunksToRecords(files, 'public', null);
  const chunks = await embedRecords(records, 'public');
  return { embedModel: OLLAMA_EMBED_MODEL, chunks };
}

/**
 * @param {string} phoneDigits 纯数字 phone
 */
export async function buildPrivateIndexDocForPhone(phoneDigits) {
  const safe = String(phoneDigits).replace(/\D/g, '');
  const userDir = path.join(KNOWLEDGE_PRIVATE_DIR, `user_${safe}`);
  let files = [];
  try {
    files = await listTextFilesRecursive(userDir, userDir);
  } catch (e) {
    if (e && e.code === 'ENOENT') files = [];
    else throw e;
  }
  const records = await fileChunksToRecords(files, 'private', safe);
  const chunks = await embedRecords(records, `private/${safe}`);
  return { embedModel: OLLAMA_EMBED_MODEL, owner_phone: safe, chunks };
}

export async function buildAllIndexes() {
  await fs.mkdir(RAG_INDEX_ROOT, { recursive: true });
  await fs.mkdir(RAG_INDEX_PRIVATE_DIR, { recursive: true });

  const pubDoc = await buildPublicIndexDoc();
  await fs.writeFile(RAG_INDEX_PUBLIC_FILE, JSON.stringify(pubDoc), 'utf8');
  console.log(`[rag:index] wrote ${pubDoc.chunks.length} public chunks → ${RAG_INDEX_PUBLIC_FILE}`);

  let privNames = [];
  try {
    privNames = await fs.readdir(KNOWLEDGE_PRIVATE_DIR, { withFileTypes: true });
  } catch (e) {
    if (e && e.code === 'ENOENT') privNames = [];
    else throw e;
  }

  const userDirs = privNames.filter((d) => d.isDirectory() && /^user_\d+$/.test(d.name));
  for (const d of userDirs) {
    const m = d.name.match(/^user_(\d+)$/);
    const digits = m ? m[1] : '';
    if (!digits) continue;
    const doc = await buildPrivateIndexDocForPhone(digits);
    const outPath = path.join(RAG_INDEX_PRIVATE_DIR, `user_${digits}.json`);
    await fs.writeFile(outPath, JSON.stringify(doc), 'utf8');
    console.log(`[rag:index] wrote ${doc.chunks.length} private chunks → ${outPath}`);
  }

  if (userDirs.length === 0) {
    console.log('[rag:index] no private/user_* dirs under knowledge/private');
  }
}

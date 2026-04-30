/**
 * 按段落合并后再对过长块做滑动窗口切分。
 * @param {string} text
 * @param {{ maxChars?: number, overlap?: number }} opts
 * @returns {string[]}
 */
export function chunkText(text, { maxChars = 600, overlap = 80 } = {}) {
  const normalized = String(text).replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paras = normalized.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const merged = [];
  let buf = '';

  const flushBuf = () => {
    const t = buf.trim();
    if (t) merged.push(t);
    buf = '';
  };

  for (const p of paras) {
    if (!buf) {
      buf = p;
      continue;
    }
    if (`${buf}\n\n${p}`.length <= maxChars) {
      buf = `${buf}\n\n${p}`;
    } else {
      flushBuf();
      buf = p;
    }
  }
  flushBuf();

  const out = [];
  for (const block of merged) {
    if (block.length <= maxChars) {
      out.push(block);
      continue;
    }
    let start = 0;
    while (start < block.length) {
      const end = Math.min(start + maxChars, block.length);
      const piece = block.slice(start, end).trim();
      if (piece) out.push(piece);
      if (end >= block.length) break;
      start = Math.max(0, end - overlap);
      if (start === end) start = end;
    }
  }
  return out;
}

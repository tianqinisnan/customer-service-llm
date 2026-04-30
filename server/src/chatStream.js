import { OLLAMA_MODEL, OLLAMA_URL } from './ollamaConfig.js';
import { embedText } from './ragEmbed.js';
import {
  RAG_ENABLED,
  RAG_FALLBACK_ON_ERROR,
} from './ragConfig.js';
import {
  formatRagContextBlock,
  retrieveMerged,
} from './ragRuntime.js';
import { getSessionUser } from './sessionAuth.js';

const SYSTEM_PROMPT_BASE =
  '你是客服助手，回答简洁、友好。请使用 Markdown 格式输出（标题、列表、加粗等），条理清晰。';

const RAG_INSTRUCTION =
  '以下是仅供回答参考的资料（含 [公开] 与 [仅当前用户] 片段）。请优先依据资料作答；资料中没有的信息请明确说明「资料中未提及」，不要编造。';

function buildSystemPrompt(ragBlock) {
  if (!ragBlock) return SYSTEM_PROMPT_BASE;
  return `${SYSTEM_PROMPT_BASE}\n\n${RAG_INSTRUCTION}\n\n${ragBlock}`;
}

/**
 * POST /api/chat — 流式转发 Ollama，对外 SSE：data: {"delta":"..."}\n\n ，结束 data: {"done":true}\n\n
 */
export async function postChatStream(req, res) {
  const { message, phone, encry } = req.body ?? {};
  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({
      error: 'Invalid body: "message" must be a non-empty string',
    });
  }

  const user = await getSessionUser(
    typeof phone === 'string' ? phone : '',
    typeof encry === 'string' ? encry : '',
  );
  if (!user) {
    return res.status(401).json({ error: '未登录或登录已失效' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);

  let queryEmbedding = null;
  if (RAG_ENABLED) {
    const embedAbort = new AbortController();
    const embedTimeout = setTimeout(() => embedAbort.abort(), 45_000);
    try {
      queryEmbedding = await embedText(message.trim(), embedAbort.signal);
    } catch (err) {
      clearTimeout(embedTimeout);
      clearTimeout(timeout);
      if (!RAG_FALLBACK_ON_ERROR) {
        const connRefused =
          err.cause?.code === 'ECONNREFUSED' ||
          err.code === 'ECONNREFUSED' ||
          /ECONNREFUSED|fetch failed/i.test(String(err.message));
        if (connRefused) {
          return res.status(502).json({
            error:
              'Cannot connect to Ollama (embeddings). Start `ollama serve` and ensure `ollama pull nomic-embed-text` (or set OLLAMA_EMBED_MODEL).',
          });
        }
        return res.status(502).json({
          error: err.message || 'Embedding request failed',
        });
      }
      queryEmbedding = null;
    }
    clearTimeout(embedTimeout);
  }

  let ragBlock = '';
  if (RAG_ENABLED && queryEmbedding) {
    try {
      const hits = await retrieveMerged(user.phone, queryEmbedding);
      ragBlock = formatRagContextBlock(hits);
    } catch (err) {
      if (!RAG_FALLBACK_ON_ERROR) {
        clearTimeout(timeout);
        return res.status(502).json({
          error: err.message || 'RAG retrieve failed',
        });
      }
    }
  }

  const systemContent = buildSystemPrompt(ragBlock);

  let ollamaRes;
  try {
    ollamaRes = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: message.trim() },
        ],
        stream: true,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeout);
    if (err.name === 'AbortError') {
      return res.status(504).json({ error: 'Ollama request timed out (120s)' });
    }
    const connRefused =
      err.cause?.code === 'ECONNREFUSED' ||
      err.code === 'ECONNREFUSED' ||
      /ECONNREFUSED|fetch failed/i.test(String(err.message));
    if (connRefused) {
      return res.status(502).json({
        error:
          'Cannot connect to Ollama. Start it with `ollama serve` or install from https://ollama.com',
      });
    }
    return res.status(502).json({
      error: err.message || 'Failed to call Ollama',
    });
  }

  clearTimeout(timeout);

  if (!ollamaRes.ok) {
    const detail = await ollamaRes.text();
    return res.status(502).json({
      error: 'Ollama returned an error',
      detail,
    });
  }

  if (!ollamaRes.body) {
    return res.status(502).json({ error: 'Ollama returned empty body' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  const reader = ollamaRes.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const writeSse = (obj) => {
    res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let obj;
        try {
          obj = JSON.parse(trimmed);
        } catch {
          continue;
        }
        const delta = obj.message?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          writeSse({ delta });
        }
        if (obj.done === true) {
          writeSse({ done: true });
          res.end();
          return;
        }
      }
    }

    if (buffer.trim()) {
      try {
        const obj = JSON.parse(buffer.trim());
        const delta = obj.message?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          writeSse({ delta });
        }
      } catch {
        /* ignore trailing garbage */
      }
    }
    writeSse({ done: true });
    res.end();
  } catch (err) {
    writeSse({
      error: err.message || 'Stream interrupted',
    });
    res.end();
  }
}

import cors from 'cors';
import express from 'express';
import { postChatStream } from './chatStream.js';
import { postLogin, postVerify } from './authHandlers.js';
import {
  postHistoryAppend,
  postHistoryDeleteSession,
  postHistoryLoad,
  postHistoryRename,
  postHistorySoftDeleteAnswer,
  postHistoryTurnFeedback,
} from './historyHandlers.js';
import { OLLAMA_MODEL, OLLAMA_URL } from './ollamaConfig.js';
import { ensureHistoryDir } from './historyStore.js';
import { warmupRagIndexes } from './ragRuntime.js';
import { ensureDataFiles } from './userStore.js';

const app = express();
const PORT = Number(process.env.PORT) || 3001;

await ensureDataFiles();
await ensureHistoryDir();
await warmupRagIndexes().catch((err) => {
  console.error('[rag] warmup failed:', err.message || err);
});

app.use(
  cors({
    origin: [
      'http://localhost:9527',
      'http://127.0.0.1:9527',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ],
  }),
);
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/auth/login', postLogin);
app.post('/api/auth/verify', postVerify);

/** 历史记录，见 docs/v4.0.chat-history.md · v5.0 扩展 */
app.post('/api/history/load', postHistoryLoad);
app.post('/api/history/append', postHistoryAppend);
app.post('/api/history/rename', postHistoryRename);
app.post('/api/history/delete-session', postHistoryDeleteSession);
app.post('/api/history/turn-feedback', postHistoryTurnFeedback);
app.post('/api/history/soft-delete-answer', postHistorySoftDeleteAnswer);

/** 流式对话（SSE），见 docs/v3.0.streaming-markdown-ui.md */
app.post('/api/chat', postChatStream);

app.listen(PORT, () => {
  console.log(`API server http://localhost:${PORT}`);
  console.log(`Ollama: ${OLLAMA_URL}  model: ${OLLAMA_MODEL}`);
});

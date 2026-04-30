/**
 * @param {{ phone: string, encry: string }} auth
 * @returns {Promise<{ user_id: string, phone: string, data: { label: string, list: { question: string, answer: string }[] }[] }>}
 */
export async function fetchHistoryLoad(auth) {
  const res = await fetch('/api/history/load', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: auth.phone, encry: auth.encry }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof body.error === 'string' ? body.error : '加载历史失败';
    throw new Error(msg);
  }
  if (!body.data || typeof body.data !== 'object') {
    throw new Error('历史数据无效');
  }
  return body.data;
}

/**
 * @param {{ phone: string, encry: string }} auth
 * @param {{ sessionIndex: number | null, question: string, answer: string }} payload
 */
export async function fetchHistoryAppend(auth, { sessionIndex, question, answer }) {
  const res = await fetch('/api/history/append', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone: auth.phone,
      encry: auth.encry,
      sessionIndex,
      question,
      answer,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof body.error === 'string' ? body.error : '保存历史失败';
    throw new Error(msg);
  }
  if (!body.data || typeof body.data !== 'object') {
    throw new Error('保存历史返回无效');
  }
  return body.data;
}

async function postHistoryOk(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof j.error === 'string' ? j.error : '请求失败';
    throw new Error(msg);
  }
  if (!j.data || typeof j.data !== 'object') {
    throw new Error('返回数据无效');
  }
  return j.data;
}

/**
 * @param {{ phone: string, encry: string }} auth
 * @param {{ sessionIndex: number, label: string }} p
 */
export function fetchHistoryRename(auth, p) {
  return postHistoryOk('/api/history/rename', { phone: auth.phone, encry: auth.encry, ...p });
}

/**
 * @param {{ phone: string, encry: string }} auth
 * @param {{ sessionIndex: number }} p
 */
export function fetchHistoryDeleteSession(auth, p) {
  return postHistoryOk('/api/history/delete-session', { phone: auth.phone, encry: auth.encry, ...p });
}

/**
 * @param {{ phone: string, encry: string }} auth
 * @param {{ sessionIndex: number, turnIndex: number, feedback: 'none' | 'useful' | 'not_useful' }} p
 */
export function fetchHistoryTurnFeedback(auth, p) {
  return postHistoryOk('/api/history/turn-feedback', { phone: auth.phone, encry: auth.encry, ...p });
}

/**
 * @param {{ phone: string, encry: string }} auth
 * @param {{ sessionIndex: number, turnIndex: number }} p
 */
export function fetchHistorySoftDeleteAnswer(auth, p) {
  return postHistoryOk('/api/history/soft-delete-answer', { phone: auth.phone, encry: auth.encry, ...p });
}

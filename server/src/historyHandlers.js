import {
  labelFromFirstQuestion,
  loadHistoryDocForUser,
  writeHistoryFile,
} from './historyStore.js';
import { getSessionUser } from './sessionAuth.js';

export async function postHistoryLoad(req, res) {
  try {
    const { phone, encry } = req.body ?? {};
    const user = await getSessionUser(phone, encry);
    if (!user) {
      return res.status(401).json({ error: '未登录或登录已失效' });
    }
    const data = await loadHistoryDocForUser(user);
    return res.json({ ok: true, data });
  } catch (err) {
    return res.status(500).json({
      error: err.message || 'Load history failed',
      detail: process.env.NODE_ENV === 'development' ? String(err) : undefined,
    });
  }
}

/**
 * body: { phone, encry, sessionIndex: null 表示新会话, number 表示追加到该下标, question, answer }
 */
export async function postHistoryAppend(req, res) {
  try {
    const { phone, encry, sessionIndex, question, answer } = req.body ?? {};
    const user = await getSessionUser(phone, encry);
    if (!user) {
      return res.status(401).json({ error: '未登录或登录已失效' });
    }
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'Invalid body: "question" must be a non-empty string' });
    }
    if (typeof answer !== 'string') {
      return res.status(400).json({ error: 'Invalid body: "answer" must be a string' });
    }

    const turn = { question: question.trim(), answer };
    const doc = await loadHistoryDocForUser(user);
    if (doc.phone !== user.phone || doc.user_id !== user.user_id) {
      return res.status(500).json({ error: 'History 数据与账号不一致' });
    }

    if (sessionIndex === null || sessionIndex === undefined) {
      const label = labelFromFirstQuestion(turn.question);
      doc.data.push({ label, list: [turn] });
    } else {
      const i = Number(sessionIndex);
      if (!Number.isInteger(i) || i < 0 || i >= doc.data.length) {
        return res.status(400).json({ error: 'Invalid sessionIndex' });
      }
      if (doc.data[i].isDelete === true) {
        return res.status(400).json({ error: '该对话已删除，请新建对话' });
      }
      if (!Array.isArray(doc.data[i].list)) {
        doc.data[i].list = [];
      }
      doc.data[i].list.push(turn);
    }

    await writeHistoryFile(user.phone, doc);
    return res.json({ ok: true, data: doc });
  } catch (err) {
    return res.status(500).json({
      error: err.message || 'Save history failed',
      detail: process.env.NODE_ENV === 'development' ? String(err) : undefined,
    });
  }
}

/**
 * 按「持久化下标」定位 `data[sessionIndex]`，不得为已软删会话
 */
function resolveSessionForWrite(doc, sessionIndex) {
  const i = Number(sessionIndex);
  if (!Number.isInteger(i) || i < 0 || i >= doc.data.length) {
    return { error: 'Invalid sessionIndex' };
  }
  if (doc.data[i].isDelete === true) {
    return { error: '会话已删除' };
  }
  return { index: i };
}

export async function postHistoryRename(req, res) {
  try {
    const { phone, encry, sessionIndex, label } = req.body ?? {};
    const user = await getSessionUser(phone, encry);
    if (!user) {
      return res.status(401).json({ error: '未登录或登录已失效' });
    }
    if (typeof label !== 'string' || !label.trim()) {
      return res.status(400).json({ error: '「对话名称」不能为空' });
    }
    const doc = await loadHistoryDocForUser(user);
    const r = resolveSessionForWrite(doc, sessionIndex);
    if (r.error) {
      return res.status(400).json({ error: r.error });
    }
    doc.data[r.index].label = label.trim();
    await writeHistoryFile(user.phone, doc);
    return res.json({ ok: true, data: doc });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Rename failed' });
  }
}

export async function postHistoryDeleteSession(req, res) {
  try {
    const { phone, encry, sessionIndex } = req.body ?? {};
    const user = await getSessionUser(phone, encry);
    if (!user) {
      return res.status(401).json({ error: '未登录或登录已失效' });
    }
    const doc = await loadHistoryDocForUser(user);
    const i = Number(sessionIndex);
    if (!Number.isInteger(i) || i < 0 || i >= doc.data.length) {
      return res.status(400).json({ error: 'Invalid sessionIndex' });
    }
    doc.data[i].isDelete = true;
    await writeHistoryFile(user.phone, doc);
    return res.json({ ok: true, data: doc });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Delete session failed' });
  }
}

const FEEDBACK_VALUES = new Set(['none', 'useful', 'not_useful']);

export async function postHistoryTurnFeedback(req, res) {
  try {
    const { phone, encry, sessionIndex, turnIndex, feedback } = req.body ?? {};
    const user = await getSessionUser(phone, encry);
    if (!user) {
      return res.status(401).json({ error: '未登录或登录已失效' });
    }
    if (!FEEDBACK_VALUES.has(feedback)) {
      return res.status(400).json({ error: 'Invalid feedback' });
    }
    const j = Number(turnIndex);
    if (!Number.isInteger(j) || j < 0) {
      return res.status(400).json({ error: 'Invalid turnIndex' });
    }
    const doc = await loadHistoryDocForUser(user);
    const r = resolveSessionForWrite(doc, sessionIndex);
    if (r.error) {
      return res.status(400).json({ error: r.error });
    }
    const list = doc.data[r.index].list;
    if (!Array.isArray(list) || j >= list.length) {
      return res.status(400).json({ error: 'Invalid turnIndex' });
    }
    if (feedback === 'none') {
      delete list[j].feedback;
    } else {
      list[j].feedback = feedback;
    }
    await writeHistoryFile(user.phone, doc);
    return res.json({ ok: true, data: doc });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Feedback failed' });
  }
}

export async function postHistorySoftDeleteAnswer(req, res) {
  try {
    const { phone, encry, sessionIndex, turnIndex } = req.body ?? {};
    const user = await getSessionUser(phone, encry);
    if (!user) {
      return res.status(401).json({ error: '未登录或登录已失效' });
    }
    const j = Number(turnIndex);
    if (!Number.isInteger(j) || j < 0) {
      return res.status(400).json({ error: 'Invalid turnIndex' });
    }
    const doc = await loadHistoryDocForUser(user);
    const r = resolveSessionForWrite(doc, sessionIndex);
    if (r.error) {
      return res.status(400).json({ error: r.error });
    }
    const list = doc.data[r.index].list;
    if (!Array.isArray(list) || j >= list.length) {
      return res.status(400).json({ error: 'Invalid turnIndex' });
    }
    list[j].isDelete = true;
    await writeHistoryFile(user.phone, doc);
    return res.json({ ok: true, data: doc });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Soft delete answer failed' });
  }
}

import fs from 'fs/promises';
import path from 'path';
import { PROJECT_ROOT } from './config.js';

const HISTORY_DIR = path.join(PROJECT_ROOT, 'data', 'history');

export async function ensureHistoryDir() {
  await fs.mkdir(HISTORY_DIR, { recursive: true });
}

/** 文件名用数字即可；与 phone 在 user 库中一般一致。 */
export function historyFilePath(phone) {
  const safe = String(phone).replace(/\D/g, '') || 'unknown';
  return path.join(HISTORY_DIR, `user_${safe}.json`);
}

/** 首问截断为侧栏 label。 */
export function labelFromFirstQuestion(q) {
  const t = String(q).trim();
  if (t.length <= 20) return t;
  return t.slice(0, 20) + '…';
}

/**
 * @param {string} phone
 * @returns {Promise<{ user_id: string, phone: string, data: any[] } | null>}
 */
export async function readHistoryFile(phone) {
  await ensureHistoryDir();
  const fp = historyFilePath(phone);
  let raw;
  try {
    raw = await fs.readFile(fp, 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return null;
    throw e;
  }
  try {
    const data = JSON.parse(raw);
    if (data && typeof data === 'object' && !Array.isArray(data) && Array.isArray(data.data)) {
      return {
        user_id: String(data.user_id ?? ''),
        phone: String(data.phone ?? phone),
        data: data.data,
      };
    }
  } catch {
    /* fallthrough */
  }
  return null;
}

/**
 * 未落盘时返回仅内存的默认结构，不创建空文件（首次追加时再写盘）。
 * @param {{ user_id: string, phone: string }} user
 */
export async function loadHistoryDocForUser(user) {
  const existing = await readHistoryFile(user.phone);
  if (existing) {
    if (existing.user_id !== user.user_id) {
      return { ...existing, user_id: user.user_id };
    }
    return existing;
  }
  return { user_id: user.user_id, phone: user.phone, data: [] };
}

/**
 * @param {string} phone
 * @param {{ user_id: string, phone: string, data: { label: string, list: { question: string, answer: string }[] }[] }} doc
 */
export async function writeHistoryFile(phone, doc) {
  await ensureHistoryDir();
  const fp = historyFilePath(phone);
  const body = {
    user_id: doc.user_id,
    phone: doc.phone,
    data: Array.isArray(doc.data) ? doc.data : [],
  };
  await fs.writeFile(fp, JSON.stringify(body, null, 2), 'utf8');
}

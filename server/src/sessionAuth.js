import { findUserByPhone, readPasswords, readUsers } from './userStore.js';

/**
 * 与 /api/auth/verify 相同规则，用于 /api/history 等受保护接口。
 * @param {string} phone
 * @param {string} encry
 * @returns {Promise<{ user_id: string, user_name: string, phone: string } | null>}
 */
export async function getSessionUser(phone, encry) {
  if (typeof phone !== 'string' || typeof encry !== 'string' || !phone.trim() || !encry) {
    return null;
  }
  const p = phone.trim();
  const passwords = await readPasswords();
  const rec = passwords[p];
  if (!rec || rec.encry !== encry) {
    return null;
  }
  const users = await readUsers();
  return findUserByPhone(users, p);
}

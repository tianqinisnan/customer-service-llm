import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { PROJECT_ROOT } from './config.js';

const USER_JSON = path.join(PROJECT_ROOT, 'data', 'user', 'user.json');
const PASSWORD_JSON = path.join(PROJECT_ROOT, 'data', 'user', 'password.json');

export async function ensureDataFiles() {
  await fs.mkdir(path.join(PROJECT_ROOT, 'data', 'user'), { recursive: true });
  try {
    await fs.access(USER_JSON);
  } catch {
    await fs.writeFile(USER_JSON, '{}', 'utf8');
  }
  try {
    await fs.access(PASSWORD_JSON);
  } catch {
    await fs.writeFile(PASSWORD_JSON, '{}', 'utf8');
  }
}

export async function readUsers() {
  await ensureDataFiles();
  const raw = await fs.readFile(USER_JSON, 'utf8');
  try {
    const data = JSON.parse(raw);
    return typeof data === 'object' && data !== null && !Array.isArray(data)
      ? data
      : {};
  } catch {
    return {};
  }
}

export async function writeUsers(users) {
  await ensureDataFiles();
  await fs.writeFile(USER_JSON, JSON.stringify(users, null, 2), 'utf8');
}

export async function readPasswords() {
  await ensureDataFiles();
  const raw = await fs.readFile(PASSWORD_JSON, 'utf8');
  try {
    const data = JSON.parse(raw);
    return typeof data === 'object' && data !== null && !Array.isArray(data)
      ? data
      : {};
  } catch {
    return {};
  }
}

export async function writePasswords(passwords) {
  await ensureDataFiles();
  await fs.writeFile(PASSWORD_JSON, JSON.stringify(passwords, null, 2), 'utf8');
}

/** SHA256(phone|password)，十六进制小写 */
export function hashPassword(phone, password) {
  return crypto
    .createHash('sha256')
    .update(`${phone}|${password}`, 'utf8')
    .digest('hex');
}

/**
 * @param {string} phone
 * @param {Record<string, object>} existingUsers
 * @returns {string} 10 位数字字符串
 */
export function generateUserId(phone, existingUsers) {
  const keys = new Set(Object.keys(existingUsers));
  for (;;) {
    const timestamp = Date.now();
    const nonceHex = crypto.randomBytes(16).toString('hex');
    const payload = `${timestamp}|${phone}|${nonceHex}`;
    const digest = crypto.createHash('sha256').update(payload, 'utf8').digest();
    const n = BigInt(`0x${digest.toString('hex')}`) % 10n ** 10n;
    const id = n.toString().padStart(10, '0');
    if (!keys.has(id)) return id;
  }
}

/** 在 user.json 结构中按 phone 查找用户对象 */
export function findUserByPhone(users, phone) {
  for (const [userId, u] of Object.entries(users)) {
    if (u && typeof u === 'object' && u.phone === phone) {
      return {
        user_id: u.user_id ?? userId,
        user_name: u.user_name ?? '',
        phone: u.phone,
      };
    }
  }
  return null;
}

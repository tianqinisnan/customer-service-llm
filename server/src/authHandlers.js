import {
  findUserByPhone,
  generateUserId,
  hashPassword,
  readPasswords,
  readUsers,
  writePasswords,
  writeUsers,
} from './userStore.js';

const PHONE_RE = /^1\d{10}$/;

export async function postLogin(req, res) {
  try {
    const { phone, password } = req.body ?? {};
    if (
      typeof phone !== 'string' ||
      typeof password !== 'string' ||
      !phone.trim() ||
      !password
    ) {
      return res.status(400).json({
        error: 'Invalid body: "phone" and "password" must be non-empty strings',
      });
    }
    const p = phone.trim();
    if (!PHONE_RE.test(p)) {
      return res.status(400).json({ error: 'Invalid phone format' });
    }

    const encryCandidate = hashPassword(p, password);
    const passwords = await readPasswords();
    const users = await readUsers();

    if (!passwords[p]) {
      const userId = generateUserId(p, users);
      const user_name = `用户${p.slice(-4)}`;
      users[userId] = { user_id: userId, user_name, phone: p };
      passwords[p] = { password, encry: encryCandidate };
      await writeUsers(users);
      await writePasswords(passwords);
      return res.json({
        ok: true,
        user: { user_id: userId, user_name, phone: p },
        encry: encryCandidate,
      });
    }

    if (passwords[p].encry === encryCandidate) {
      const user = findUserByPhone(users, p);
      if (!user) {
        return res.status(500).json({
          error: 'User data inconsistent: phone in password.json but not in user.json',
        });
      }
      return res.json({
        ok: true,
        user,
        encry: encryCandidate,
      });
    }

    return res.status(401).json({ error: '账户名或密码错误' });
  } catch (err) {
    return res.status(500).json({
      error: err.message || 'Login failed',
      detail: process.env.NODE_ENV === 'development' ? String(err) : undefined,
    });
  }
}

export async function postVerify(req, res) {
  try {
    const { phone, encry } = req.body ?? {};
    if (
      typeof phone !== 'string' ||
      typeof encry !== 'string' ||
      !phone.trim() ||
      !encry
    ) {
      return res.status(400).json({
        error: 'Invalid body: "phone" and "encry" must be non-empty strings',
      });
    }
    const p = phone.trim();
    if (!PHONE_RE.test(p)) {
      return res.status(400).json({ error: 'Invalid phone format' });
    }

    const passwords = await readPasswords();
    const rec = passwords[p];
    if (!rec || rec.encry !== encry) {
      return res.status(401).json({ error: '未登录或登录已失效' });
    }

    const users = await readUsers();
    const user = findUserByPhone(users, p);
    if (!user) {
      return res.status(401).json({ error: '未登录或登录已失效' });
    }

    return res.json({ ok: true, user });
  } catch (err) {
    return res.status(500).json({
      error: err.message || 'Verify failed',
      detail: process.env.NODE_ENV === 'development' ? String(err) : undefined,
    });
  }
}

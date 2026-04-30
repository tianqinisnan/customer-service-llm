const CS_AUTH_KEY = 'cs_auth';

/** @returns {{ user: object, phone: string, encry: string } | null} */
export function loadAuth() {
  try {
    const raw = localStorage.getItem(CS_AUTH_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    const { user, phone, encry } = data;
    if (!user || typeof encry !== 'string' || !encry) return null;
    const p = typeof phone === 'string' ? phone : user.phone;
    if (typeof p !== 'string' || !/^1\d{10}$/.test(p)) return null;
    return { user, phone: p, encry };
  } catch {
    return null;
  }
}

export function saveAuth({ user, encry }) {
  const phone = user.phone;
  localStorage.setItem(CS_AUTH_KEY, JSON.stringify({ user, phone, encry }));
}

export function clearAuth() {
  localStorage.removeItem(CS_AUTH_KEY);
}

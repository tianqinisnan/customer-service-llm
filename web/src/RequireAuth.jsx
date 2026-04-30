import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { clearAuth, loadAuth, saveAuth } from './authStorage.js';

export default function RequireAuth({ children }) {
  const [state, setState] = useState('loading');

  useEffect(() => {
    const auth = loadAuth();
    if (!auth?.phone || !auth?.encry) {
      setState('redirect');
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const res = await fetch('/api/auth/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: auth.phone, encry: auth.encry }),
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          clearAuth();
          setState('redirect');
          return;
        }
        if (data.user) {
          saveAuth({ user: data.user, encry: auth.encry });
        }
        setState('ok');
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg === 'Failed to fetch' ||
          /Load failed|NetworkError|fetch/i.test(msg)
        ) {
          console.warn(
            '[RequireAuth] verify 网络异常，请确认 API 已启动（npm run dev 或 npm run dev:server）',
          );
        }
        clearAuth();
        setState('redirect');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (state === 'loading') {
    return <div className="auth-loading">验证登录中…</div>;
  }
  if (state === 'redirect') {
    return <Navigate to="/login" replace />;
  }
  return children;
}

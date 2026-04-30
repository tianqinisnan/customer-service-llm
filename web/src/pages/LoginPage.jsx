import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { loadAuth, saveAuth } from '../authStorage.js';
import '../App.css';

export default function LoginPage() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const hasSession = Boolean(loadAuth()?.encry);

  async function doLogin() {
    const p = phone.trim();
    if (!p || !password || loading) return;

    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: p, password }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const msg =
          typeof data.error === 'string'
            ? data.error
            : res.statusText || '请求失败';
        throw new Error(msg);
      }

      if (!data.user || typeof data.encry !== 'string') {
        throw new Error('登录响应无效');
      }

      saveAuth({ user: data.user, encry: data.encry });
      navigate('/', { replace: true });
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (
        raw === 'Failed to fetch' ||
        /Load failed|NetworkError|fetch/i.test(raw)
      ) {
        setError('网络异常，请确认已在项目根目录启动 API（如 npm run dev 或 npm run dev:server）');
      } else {
        setError(raw);
      }
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      void doLogin();
    }
  }

  return (
    <div className="app login-page">
      <header className="header">
        <h1>登录 / 注册</h1>
        <p className="subtitle">
          {hasSession
            ? '当前已登录，可输入其他手机号与密码以切换账号'
            : '手机号未注册将自动注册并登录'}
        </p>
      </header>

      <form
        className="panel login-form"
        autoComplete="off"
        onSubmit={handleFormSubmit}
      >
        <label htmlFor="login-phone">手机号</label>
        <input
          id="login-phone"
          className="input"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="11 位手机号"
          disabled={loading}
        />

        <label htmlFor="login-password">密码</label>
        <input
          id="login-password"
          className="input"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="密码"
          disabled={loading}
        />

        {error ? (
          <div className="error" role="alert">
            {error}
          </div>
        ) : null}

        <button
          type="button"
          className="send-btn login-submit"
          disabled={loading || !phone.trim() || !password}
          onClick={() => void doLogin()}
        >
          {loading ? '提交中…' : '提交'}
        </button>
      </form>
    </div>
  );
}

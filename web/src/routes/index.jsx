import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import RequireAuth from '../RequireAuth.jsx';
import ChatPage from '../pages/ChatPage.jsx';
import LoginPage from '../pages/LoginPage.jsx';
import NotFoundPage from '../pages/NotFoundPage.jsx';

/**
 * 路由配置（集中在此目录维护）
 *
 * 使用 BrowserRouter + Routes（声明式），避免 createBrowserRouter 在部分环境下的异常。
 * 顺序：先具体路径 /login、/404，再 /，最后 * 兜底。
 *
 * - 公开：/login、/404
 * - 需登录：仅 /
 */
export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/404" element={<NotFoundPage />} />
        <Route
          path="/"
          element={
            <RequireAuth>
              <ChatPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/404" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

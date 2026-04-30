import { Link } from 'react-router-dom';
import '../App.css';

export default function NotFoundPage() {
  return (
    <div className="app not-found-page">
      <header className="header">
        <h1>404</h1>
        <p className="subtitle">页面不存在</p>
      </header>
      <p className="not-found-hint">
        请检查网址，或返回以下页面。需要登录时请先前往「登录」。
      </p>
      <nav className="not-found-nav">
        <Link to="/" className="not-found-link">
          首页
        </Link>
        <Link to="/login" className="not-found-link">
          登录
        </Link>
      </nav>
    </div>
  );
}

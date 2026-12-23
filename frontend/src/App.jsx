import { useState, useEffect, useCallback, useRef } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import BoardsPage from './pages/BoardsPage';
import Whiteboard from './pages/Whiteboard';
import './App.css';

export function getBoardIdFromPath(pathname = window.location.pathname) {
  const match = pathname.match(/^\/boards\/(\d+)\/?$/);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function AppRoutes() {
  const { isAuthenticated, loading } = useAuth();
  const [authView, setAuthView] = useState('login'); // 'login' | 'register'
  const [activeBoardId, setActiveBoardId] = useState(() => getBoardIdFromPath());
  const wasAuthenticatedRef = useRef(false);

  // Clear board selection and URL when an authenticated user logs out or expires (401)
  useEffect(() => {
    if (wasAuthenticatedRef.current && !isAuthenticated) {
      setActiveBoardId(null);
      if (window.location.pathname !== '/') {
        window.history.replaceState({}, '', '/');
      }
    }
    wasAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  // Sync activeBoardId with browser Back / Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      setActiveBoardId(getBoardIdFromPath());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectBoard = useCallback((id) => {
    const nextPath = `/boards/${id}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ boardId: id }, '', nextPath);
    }
    setActiveBoardId(id);
  }, []);

  const handleBackToBoards = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setActiveBoardId(null);
  }, []);

  if (loading) {
    return (
      <div className="whiteboard-loading-screen" data-testid="auth-loading">
        <div className="spinner" />
        <p>Checking session...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return authView === 'register' ? (
      <RegisterPage onSwitchToLogin={() => setAuthView('login')} />
    ) : (
      <LoginPage onSwitchToRegister={() => setAuthView('register')} />
    );
  }

  return activeBoardId ? (
    <Whiteboard
      boardId={activeBoardId}
      onBackToBoards={handleBackToBoards}
    />
  ) : (
    <BoardsPage onSelectBoard={handleSelectBoard} />
  );
}

function App() {
  return (
    <AuthProvider>
      <div className="app-root">
        <AppRoutes />
      </div>
    </AuthProvider>
  );
}

export default App;

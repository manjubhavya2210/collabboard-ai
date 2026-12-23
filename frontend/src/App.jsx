import { useState, useEffect, useCallback, useRef } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import BoardsPage from './pages/BoardsPage';
import ProfilePage from './pages/ProfilePage';
import Whiteboard from './pages/Whiteboard';
import './App.css';

export function getBoardIdFromPath(pathname = window.location.pathname) {
  const match = pathname.match(/^\/boards\/(\d+)\/?$/);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function getRouteViewFromPath(pathname = window.location.pathname) {
  if (/^\/profile\/?$/.test(pathname)) {
    return { view: 'profile', boardId: null };
  }
  const boardId = getBoardIdFromPath(pathname);
  if (boardId) {
    return { view: 'board', boardId };
  }
  return { view: 'boards', boardId: null };
}

function AppRoutes() {
  const { isAuthenticated, loading } = useAuth();
  const [authView, setAuthView] = useState('login'); // 'login' | 'register'
  const [routeState, setRouteState] = useState(() => getRouteViewFromPath());
  const wasAuthenticatedRef = useRef(false);

  // Clear board/profile selection and URL when an authenticated user logs out or expires (401)
  useEffect(() => {
    if (wasAuthenticatedRef.current && !isAuthenticated) {
      setRouteState({ view: 'boards', boardId: null });
      if (window.location.pathname !== '/') {
        window.history.replaceState({}, '', '/');
      }
    }
    wasAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  // Sync routeState with browser Back / Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      setRouteState(getRouteViewFromPath());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectBoard = useCallback((id) => {
    const nextPath = `/boards/${id}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ boardId: id }, '', nextPath);
    }
    setRouteState({ view: 'board', boardId: id });
  }, []);

  const handleBackToBoards = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setRouteState({ view: 'boards', boardId: null });
  }, []);

  const handleOpenProfile = useCallback(() => {
    if (window.location.pathname !== '/profile') {
      window.history.pushState({ view: 'profile' }, '', '/profile');
    }
    setRouteState({ view: 'profile', boardId: null });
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

  if (routeState.view === 'profile') {
    return <ProfilePage onBackToBoards={handleBackToBoards} />;
  }

  return routeState.view === 'board' && routeState.boardId ? (
    <Whiteboard
      boardId={routeState.boardId}
      onBackToBoards={handleBackToBoards}
      onOpenProfile={handleOpenProfile}
      onNavigateBoard={handleSelectBoard}
    />
  ) : (
    <BoardsPage
      onSelectBoard={handleSelectBoard}
      onOpenProfile={handleOpenProfile}
    />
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

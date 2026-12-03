import { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import BoardsPage from './pages/BoardsPage';
import Whiteboard from './pages/Whiteboard';
import './App.css';

function AppRoutes() {
  const { isAuthenticated, loading } = useAuth();
  const [authView, setAuthView] = useState('login'); // 'login' | 'register'
  const [activeBoardId, setActiveBoardId] = useState(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setActiveBoardId(null);
    }
  }, [isAuthenticated]);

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
      onBackToBoards={() => setActiveBoardId(null)}
    />
  ) : (
    <BoardsPage onSelectBoard={(id) => setActiveBoardId(id)} />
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

import { useState } from 'react';
import BoardsPage from './pages/BoardsPage';
import Whiteboard from './pages/Whiteboard';
import './App.css';

function App() {
  const [activeBoardId, setActiveBoardId] = useState(null);

  return (
    <div className="app-root">
      {activeBoardId ? (
        <Whiteboard
          boardId={activeBoardId}
          onBackToBoards={() => setActiveBoardId(null)}
        />
      ) : (
        <BoardsPage onSelectBoard={(id) => setActiveBoardId(id)} />
      )}
    </div>
  );
}

export default App;

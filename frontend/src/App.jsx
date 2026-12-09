import { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route, useNavigate } from 'react-router-dom'
import { io } from 'socket.io-client'
import Lobby from './components/Lobby'
import Game from './components/Game'
import Home from './components/Home'
import CPUGame from './components/CPUGame'
import Tournament from './components/Tournament'
import Admin from './components/Admin'
import { setCustomWords } from './words'
import { JOB_TYPES } from './jobTypes'
import './App.css'

function MainGame() {
  const [socket, setSocket] = useState(null)
  const [roomState, setRoomState] = useState(null)
  const [lobbies, setLobbies] = useState([])
  const [myId, setMyId] = useState(null)
  const [gameMode, setGameMode] = useState('home') // 'home', 'online', 'cpu'
  const [cpuHiddenCategories, setCpuHiddenCategories] = useState([])
  const [jobTypes, setJobTypes] = useState(JOB_TYPES) // 職種の選択肢（管理画面で変更すると届き直す）

  useEffect(() => {
    // Viteのプロキシを経由するため、ホスト名やポートの指定をなくします
    const newSocket = io()
    setSocket(newSocket)

    newSocket.on('connect', () => {
      setMyId(newSocket.id)
    })

    newSocket.on('lobbiesState', (states) => {
      setLobbies(states)
    })

    newSocket.on('roomState', (state) => {
      setRoomState(state)
    })

    // 管理画面で追加された出題文を、CPU 対戦とイベントの問題に足す
    newSocket.on('customWords', (list) => {
      if (Array.isArray(list)) setCustomWords(list)
    })

    // 管理画面でオフにされたカテゴリは CPU 対戦の選択肢から外す
    newSocket.on('cpuHiddenCategories', (list) => {
      if (Array.isArray(list)) setCpuHiddenCategories(list)
    })

    // 管理画面で追加・変更された職種の一覧（各モードの職種の選択肢）
    newSocket.on('jobTypes', (list) => {
      if (Array.isArray(list) && list.length > 0) setJobTypes(list.map(j => j.name))
    })

    newSocket.on('error', (msg) => {
      alert(msg)
    })

    return () => newSocket.close()
  }, [])

  const handleSelectMode = (mode) => {
    setGameMode(mode)
  }

  const handleJoinRoom = (roomId, playerName, jobType) => {
    if (socket) {
      socket.emit('joinRoom', { roomId, playerName, jobType })
    }
  }

  const handleLeaveRoom = () => {
    if (socket) {
      socket.emit('leaveRoom')
      setRoomState(null)
    }
  }

  return (
    <div className="app-main">
      <h1 className="game-title" style={{ cursor: gameMode !== 'home' ? 'pointer' : 'default' }} onClick={() => setGameMode('home')}>TYPING BATTLE . IO</h1>

      {gameMode === 'home' && (
        <Home onSelectMode={handleSelectMode} />
      )}

      {gameMode === 'cpu' && (
        <CPUGame hiddenCategories={cpuHiddenCategories} jobTypes={jobTypes} onBackToHome={() => setGameMode('home')} />
      )}

      {gameMode === 'tournament' && (
        <Tournament socket={socket} jobTypes={jobTypes} onBackToHome={() => setGameMode('home')} />
      )}

      {gameMode === 'online' && (
        !roomState ? (
          <div>
            <button className="action-btn" onClick={() => setGameMode('home')} style={{ marginBottom: '20px', background: '#e0e0e0', color: '#2c3e50' }}>
              {'< Back to Mode Select'}
            </button>
            <Lobby socket={socket} lobbies={lobbies} jobTypes={jobTypes} onJoinRoom={handleJoinRoom} />
          </div>
        ) : (
          <Game socket={socket} roomState={roomState} myId={myId} onLeaveRoom={handleLeaveRoom} />
        )
      )}
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<MainGame />} />
        <Route path="/admin" element={<Admin />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App

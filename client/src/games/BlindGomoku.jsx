import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { useAuthStore } from '../authStore.js';
import './blindGomoku.css';
import './gomokuCountdown.css';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (import.meta.env.PROD ? window.location.origin : 'http://localhost:4000');
const COLORS = ['red', 'blue', 'gold', 'violet'];
const COLOR_NAMES = { red: 'Crimson', blue: 'Azure', gold: 'Gold', violet: 'Violet' };
const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:4000/api');

function Board({ match, userId, onMove, disabled }) {
  const winning = useMemo(() => new Set((match?.winningLine || []).map(([r, c]) => `${r}:${c}`)), [match?.winningLine]);
  return <div className="bg-board-container"><div className="bg-board" style={{ '--bg-size': match.boardSize }}>
    {match.board.flatMap((row, r) => row.map((stone, c) => {
      const last = stone?.moveNumber === match.moveCount;
      const ownerColor = match.status === 'completed' ? (stone?.ownerId === userId ? 'owned-by-you' : 'owned-by-opponent') : '';
      return <button key={`${r}-${c}`} className={`bg-cell ${stone ? `occupied stone-${stone.visibleColor}` : ''} ${last ? 'last-stone' : ''} ${winning.has(`${r}:${c}`) ? 'winning-stone' : ''} ${ownerColor}`} disabled={disabled || Boolean(stone)} aria-label={stone ? `${COLOR_NAMES[stone.visibleColor]} stone, move ${stone.moveNumber}${stone.ownerName ? `, by ${stone.ownerName}` : ''}` : `Empty intersection, row ${r + 1}, column ${c + 1}`} onClick={() => onMove(r, c)}>
        <span className="bg-star"/>{stone&&<><i className="bg-stone"/><small>{stone.moveNumber}</small>{match.status==='completed'&&<b className="bg-owner">{stone.ownerName?.slice(0,1)}</b>}</>}
      </button>;
    }))}
  </div>{match.status==='completed'&&<div className="bg-reveal-legend"><span><i className="bg-own-piece"/> Your stones</span><span><i className="bg-rival-piece"/> Opponent’s stones</span></div>}</div>;
}

export default function BlindGomoku() {
  const { token, user } = useAuthStore(); const navigate = useNavigate(); const allowBackRef = useRef(false);
  const [socket, setSocket] = useState(null), [match, setMatch] = useState(null), [boardSize, setBoardSize] = useState(13), [timeControl, setTimeControl] = useState('casual'), [difficulty, setDifficulty] = useState('intermediate');
  const [phase, setPhase] = useState('intro'), [mode, setMode] = useState('bot'), [joinCode, setJoinCode] = useState(''), [color, setColor] = useState('red'), [error, setError] = useState(''), [notice, setNotice] = useState(''), [remaining, setRemaining] = useState(0), [countdown, setCountdown] = useState(0), [rankingSize, setRankingSize] = useState(13), [ranking, setRanking] = useState([]);
  useEffect(() => {
    if (phase !== 'ranking') return;
    let cancelled = false;
    fetch(`${API_URL}/games/leaderboard/blind-gomoku?boardSize=${rankingSize}&limit=50`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).then(r => r.json()).then(res => { if (!cancelled) setRanking(res.data?.players || []); }).catch(() => { if (!cancelled) setRanking([]); });
    return () => { cancelled = true; };
  }, [phase, rankingSize, token]);
  useEffect(() => {
    if (!token) return;
    const client = io(SOCKET_URL, { auth: { token }, transports: ['websocket'], reconnection: true }); setSocket(client);
    const update = state => { setMatch(state); setRemaining(state.remainingSeconds || 0); setPhase(state.status === 'waiting' ? 'waiting' : 'game'); if (state.status === 'playing' || state.status === 'waiting') sessionStorage.setItem('gameverseGomokuRoom', state.code); else sessionStorage.removeItem('gameverseGomokuRoom'); setError(''); };
    client.on('connect', () => { const code = sessionStorage.getItem('gameverseGomokuRoom'); if (code) client.emit('gomoku:room:rejoin', { code }, response => { if (response?.ok) update(response.match); else sessionStorage.removeItem('gameverseGomokuRoom'); }); });
    client.on('gomoku:game:started', state => { const rival = state.players?.find(player => player.id !== user?.id); if (state.mode !== 'bot') setNotice(`${rival?.username || 'Your rival'} joined. Match starts in 3…`); update(state); }); client.on('gomoku:game:ready', update); client.on('gomoku:game:updated', update); client.on('gomoku:move:accepted', update); client.on('gomoku:game:ended', update);
    client.on('gomoku:room:created', data => { if (data.ok) { sessionStorage.setItem('gameverseGomokuRoom', data.room.code); setMatch(data.room); setPhase('waiting'); setNotice('Room created. Share this code with a friend.'); } });
    client.on('gomoku:queue:status', data => { if (data.status === 'searching') { setPhase('searching'); setNotice('Searching for a rival…'); } });
    client.on('gomoku:opponent:disconnected', data => setNotice(`${data.username || 'Opponent'} disconnected. Waiting for reconnection…`));
    client.on('gomoku:opponent:reconnected', data => setNotice(`${data.username || 'Opponent'} reconnected.`));
    client.on('gomoku:rematch:requested', () => setNotice('Rematch requested. Waiting for the other player.'));
    client.on('gomoku:room:expired', () => { sessionStorage.removeItem('gameverseGomokuRoom'); setPhase('intro'); setError('The private room expired. Create another room to continue.'); });
    client.on('gomoku:error', data => setError(data.error || 'Game action failed.'));
    client.on('connect_error', () => setError('Could not connect to the GameVerse game server.'));
    return () => { client.disconnect(); setSocket(null); };
  }, [token]);
  useEffect(() => { if (phase !== 'game' || !match?.countdownUntil) { setCountdown(0); return; } const tick = () => setCountdown(Math.max(0, Math.ceil((match.countdownUntil - Date.now()) / 1000))); tick(); const timer = setInterval(tick, 100); return () => clearInterval(timer); }, [phase, match?.countdownUntil]);
  useEffect(() => {
    if (!match || match.status !== 'playing' || !match.remainingSeconds) return;
    setRemaining(match.remainingSeconds);
    const current = match.currentPlayerId;
    const timer = setInterval(() => setRemaining(v => current === match.currentPlayerId ? Math.max(0, v - 1) : v), 1000);
    return () => clearInterval(timer);
  }, [match?.moveCount, match?.currentPlayerId, match?.remainingSeconds, match?.status]);
  useEffect(() => {
    const activeMatch = phase === 'game' && match?.status === 'playing';
    const waitingRoom = phase === 'waiting' && match?.status === 'waiting';
    const searching = phase === 'searching';
    if (!activeMatch && !waitingRoom && !searching) return;
    const guardedUrl = window.location.href;
    window.history.pushState({ gomokuMatchGuard: true }, '', guardedUrl);
    const beforeUnload = event => { event.preventDefault(); event.returnValue = ''; };
    const leave = async destination => {
      if (activeMatch && !window.confirm('Leave this active match? The game will be recorded as a forfeit and your opponent will win.')) return;
      const result = await settleSession();
      if (!result.ok) return;
      sessionStorage.removeItem('gameverseGomokuRoom');
      if (destination === 'back') { allowBackRef.current = true; window.history.back(); }
      else if (destination) navigate(destination);
    };
    const onBack = () => {
      if (allowBackRef.current) { allowBackRef.current = false; return; }
      if (window.location.href !== guardedUrl) window.history.pushState({ gomokuMatchGuard: true }, '', guardedUrl);
      void leave('back');
    };
    const onLink = event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const target = new URL(anchor.href, window.location.href);
      if (target.href === window.location.href) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation?.();
      if (activeMatch && !window.confirm('Leave this active match? The game will be recorded as a forfeit and your opponent will win.')) return;
      void (async () => { const result = await settleSession(); if (result.ok) { sessionStorage.removeItem('gameverseGomokuRoom'); target.origin === window.location.origin ? navigate(`${target.pathname}${target.search}${target.hash}`) : window.location.assign(target.href); } })();
    };
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('popstate', onBack);
    document.addEventListener('click', onLink, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); window.removeEventListener('popstate', onBack); document.removeEventListener('click', onLink, true); };
  }, [phase, match?.status, match?.code, navigate]);
  const me = match?.players?.find(p => p.id === user?.id); const opponent = match?.players?.find(p => p.id !== user?.id);
  const myTurn = match?.yourTurn ?? (match?.currentPlayerId === user?.id);
  const myClock = match?.currentPlayerId === user?.id ? remaining : (match?.clocks?.[user?.id] ?? 0);
  const opponentClock = opponent && (match?.currentPlayerId === opponent.id ? remaining : match?.clocks?.[opponent.id]);
  const call = (event, payload = {}) => new Promise(resolve => socket?.emit(event, payload, response => { if (!response?.ok) setError(response?.error || 'Game action failed.'); else setError(''); resolve(response || {}); }));
  async function settleSession() {
    if (phase === 'game' && match?.status === 'playing') return call('gomoku:resign');
    if (phase === 'waiting' && match?.status === 'waiting') return call('gomoku:room:leave', { code: match.code });
    if (phase === 'searching') return call('gomoku:queue:leave');
    return { ok: true };
  }
  async function start(event, payload) { if (!socket?.connected) return setError('Connecting to the game server. Try again in a moment.'); setError(''); setNotice(''); await call(event, payload); }
  async function playMove(r, c) {
    if (!myTurn) return;
    if (me?.id === match.players?.[0]?.id && match.moveCount === 0) await call('gomoku:move', { row: r, col: c, visibleColor: color, moveNumber: match.moveCount + 1 });
    else await call('gomoku:move', { row: r, col: c, visibleColor: match.previousVisibleColor, moveNumber: match.moveCount + 1 });
  }
  async function exitGame() {
    if (match?.status === 'playing' && !window.confirm('Leave this active match? Your opponent will win by forfeit.')) return;
    const result = await settleSession(); if (!result.ok) return;
    sessionStorage.removeItem('gameverseGomokuRoom'); setMatch(null); setPhase('intro'); setNotice(''); setError('');
  }
  const time = n => `${String(Math.floor((n || 0) / 60)).padStart(2, '0')}:${String((n || 0) % 60).padStart(2, '0')}`;
  const elapsed = match?.endedAt && match?.startedAt ? Math.max(0, Math.floor((match.endedAt - match.startedAt) / 1000)) : 0;
  const title = match?.status === 'completed' ? (match.result === 'draw' ? 'A full board. A balanced battle.' : match.winnerId === user?.id ? 'You own the board.' : 'The board went to your rival.') : null;

  return <main className="bg-page"><header className="bg-nav"><Link className="bg-brand" to="/games">GAME<span>VERSE</span></Link><nav><Link to="/games">All games</Link><button className="bg-nav-rank" onClick={() => setPhase('ranking')}>Rankings ↗</button><Link to="/games/blind-gomoku/guide">How to play</Link><span>{user?.username}</span></nav></header>
    {phase === 'intro' && <section className="bg-intro"><div className="bg-kicker"><i/> WORLD 03 · SOCIAL STRATEGY</div><div className="bg-intro-grid"><div><h1>Blind<br/><em>Gomoku.</em></h1><p>Five in a row is only half the game. Choose a visible colour once. Every stone uses that colour, so remember your placements to keep track of who owns what.</p><button className="bg-primary" onClick={() => setPhase('setup')}>Enter the arena <b>↗</b></button><button className="bg-text-button" onClick={() => setPhase('ranking')}>View player rankings</button></div><div className="bg-preview"><span className="bg-preview-label">HIDDEN OWNERSHIP / OPEN STRATEGY</span><div className="bg-preview-grid">{Array.from({length:49},(_,i)=><i key={i} className={([10,11,17,18,24,25,31,32,33].includes(i)?`pv-${['red','blue','gold','violet'][i%4]}`:'')}/> )}</div><span className="bg-preview-piece">●</span></div></div></section>}
    {phase === 'setup' && <section className="bg-setup"><div className="bg-kicker">BEFORE THE FIRST STONE</div><h1>Choose your arena<span>.</span></h1><div className="bg-setup-grid"><article className="bg-panel bg-settings"><h2>Match settings</h2><label>BOARD SIZE<div className="bg-choice-row">{[9,13,15].map(n=><button key={n} className={boardSize===n?'selected':''} onClick={()=>setBoardSize(n)}>{n}×{n}<small>{n===9?'Fast':'Classic'}</small></button>)}</div></label><label>TIME CONTROL<div className="bg-choice-row">{[['casual','Untimed'],['bullet','1 min'],['blitz','3 min'],['rapid','5 min']].map(([id,name])=><button key={id} className={timeControl===id?'selected':''} onClick={()=>setTimeControl(id)}>{name}</button>)}</div></label><div className="bg-rule-note">The opening player chooses a visible colour once. Every stone in the match uses that colour, while actual ownership stays hidden.</div></article><article className="bg-panel bg-mode-panel"><h2>How do you want to play?</h2>{[['bot','Play the engine','Learn the hidden-colour strategy against an adaptive bot.'],['quick','Find a rival','Match with another player using the same board and clock.'],['private','Invite a friend','Create or join a private room with a code.']].map(([id,name,desc])=><button key={id} className={`bg-mode-card ${mode===id?'selected':''}`} onClick={()=>setMode(id)}><span>{id==='bot'?'♞':id==='quick'?'⇄':'⌂'}</span><div><b>{name}</b><small>{desc}</small></div><i>{mode===id?'●':'○'}</i></button>)}{mode==='bot'&&<label>ENGINE LEVEL<select value={difficulty} onChange={e=>setDifficulty(e.target.value)}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="expert">Expert</option></select></label>}{mode==='private'&&<label>ROOM CODE<input value={joinCode} onChange={e=>setJoinCode(e.target.value.toUpperCase())} maxLength={8} placeholder="ENTER A FRIEND’S CODE"/></label>}{error&&<p className="bg-error">{error}</p>}<div className="bg-actions"><button className="bg-secondary" onClick={()=>setPhase('intro')}>Back</button>{mode==='bot'?<button className="bg-primary" onClick={()=>start('gomoku:bot:start',{boardSize,timeControl,difficulty})}>Start challenge ↗</button>:mode==='quick'?<button className="bg-primary" onClick={()=>start('gomoku:queue:join',{boardSize,timeControl})}>Find opponent ↗</button>:<><button className="bg-secondary" onClick={()=>start('gomoku:room:create',{boardSize,timeControl})}>Create room</button><button className="bg-primary" disabled={joinCode.trim().length<6} onClick={()=>start('gomoku:room:join',{code:joinCode})}>Join room ↗</button></>}</div></article></div></section>}
    {(phase==='searching'||phase==='waiting')&&<section className="bg-wait"><div className="bg-orbit"><i/><i/><i/><b>●</b></div><div className="bg-kicker">{phase==='waiting'?'PRIVATE TABLE':'MATCHMAKING'}</div><h1>{phase==='waiting'?'Your room is ready.':'Finding your rival…'}</h1><p>{phase==='waiting'?<>Share code <strong className="bg-code">{match?.code}</strong> with a friend, or wait for them to join.</>:'Pairing you with a player on the same board size and time control.'}</p>{notice&&<div>{notice}</div>}{error&&<div className="bg-error">{error}</div>}<button className="bg-secondary" onClick={exitGame}>Cancel search / return</button></section>}
    {phase==='game'&&match&&<section className="bg-game"><div className="bg-game-head"><div><div className="bg-kicker">BLIND GOMOKU · {match.boardSize}×{match.boardSize}</div><h1>{match.status==='completed'?title:'Read the pattern.'}</h1></div><button className="bg-secondary" onClick={exitGame}>Exit match</button></div>{notice&&<div className="bg-notice">{notice}</div>}<div className="bg-game-grid"><div className="bg-board-wrap"><div className="bg-player-strip"><div><span>●</span><b>{me?.username||user?.username} <small>(you)</small></b></div><strong className={myTurn&&match.status==='playing'?'turn':''}>{match.timeControl==='casual'?'UNTIMED':time(myClock)}</strong></div><div className="bg-board-stage"><Board match={match} userId={user?.id} onMove={playMove} disabled={!myTurn||countdown>0||match.status!=='playing'}/>{countdown>0&&<div className="bg-countdown-cover" role="status" aria-live="assertive"><div><span>{countdown}</span><b>{mode==='bot'?'ENGINE READY':'RIVAL CONNECTED'}</b><small>THE MATCH BEGINS</small></div></div>}</div><div className="bg-player-strip"><div><span>●</span><b>{opponent?.username||'Waiting for rival'}</b></div><strong>{match.timeControl==='casual'?'UNTIMED':time(opponentClock ?? remaining)}</strong></div><div className="bg-legend"><span><i className="stone-red"/> Red</span><span><i className="stone-blue"/> Blue</span><span><i className="stone-gold"/> Gold</span><span><i className="stone-violet"/> Violet</span></div></div><aside className="bg-side"><article className="bg-panel"><div className="bg-kicker">TABLE STATUS</div><h2>{match.status==='completed'?title:myTurn?'Your move':'Opponent’s move'}</h2><p>{match.status==='completed'?(match.result==='draw'?'No open intersections remain.':`Ownership revealed: ${match.players.find(p=>p.id===match.winnerId)?.username} wins.`):`Move ${match.moveCount+1} · ${match.boardSize*match.boardSize-match.moveCount} intersections open`}</p>{match.status==='playing'&&myTurn&&me?.id===match.players?.[0]?.id&&match.moveCount===0&&<><h3>Choose your stone colour once</h3><div className="bg-colors">{COLORS.map(c=><button key={c} aria-label={`Choose ${COLOR_NAMES[c]}`} title={COLOR_NAMES[c]} className={`stone-${c} ${color===c?'picked':''}`} onClick={()=>setColor(c)}/>)}</div></>}{match.status==='playing'&&match.moveCount>0&&<div className="bg-copy-color">All stones use <b className={`stone-dot stone-${match.previousVisibleColor}`}/><strong>{COLOR_NAMES[match.previousVisibleColor]}</strong></div>}{match.status==='completed'&&<div className="bg-actions bg-result-actions"><button className="bg-secondary" onClick={async()=>{const res=await call('gomoku:rematch',{code:match.code});if(res.waiting)setNotice('Rematch requested. Waiting for the other player.');}}>Rematch</button><button className="bg-primary" onClick={()=>{setMatch(null);setPhase('setup');}}>New game ↗</button></div>}</article><article className="bg-panel"><div className="bg-kicker">HIDDEN BOARD</div><h2>{match.moveCount} stones played</h2><p>Ownership stays secret during play. Placement and visible colour are public. The identities behind the pattern appear after the result.</p><div className="bg-progress"><i style={{width:`${match.moveCount/(match.boardSize*match.boardSize)*100}%`}}/></div></article>{match.status==='playing'&&<button className="bg-danger" onClick={async()=>{if(window.confirm('Resign this match? Your opponent will be declared the winner.'))await call('gomoku:resign');}}>Resign match</button>}</aside></div></section>}
    {phase==='ranking'&&<section className="bg-ranking"><div className="bg-kicker">WORLD 03 · BLIND GOMOKU</div><h1>Hidden stones.<br/><em>Visible wins.</em></h1><p>Players ranked by completed wins on each board size.</p><div className="bg-size-tabs">{[9,13,15].map(n=><button className={rankingSize===n?'selected':''} key={n} onClick={()=>setRankingSize(n)}>{n}×{n}</button>)}</div><div className="bg-panel bg-leaderboard"><div className="bg-leader-head"><span>RANK / PLAYER</span><span>WINS</span></div>{ranking.length?ranking.map(p=><div className={`bg-leader-row ${p.id===user?.id?'current':''}`} key={p.id}><span><b>{String(p.rank).padStart(2,'0')}</b><i>{p.username?.slice(0,1).toUpperCase()}</i><strong>{p.username}{p.id===user?.id?' · You':''}</strong></span><strong>{p.wins}</strong></div>):<p className="bg-empty">No ranked wins on {rankingSize}×{rankingSize} yet. Complete a match to claim the first spot.</p>}</div><button className="bg-secondary" onClick={()=>setPhase('intro')}>← Back to Blind Gomoku</button></section>}
  </main>;
}

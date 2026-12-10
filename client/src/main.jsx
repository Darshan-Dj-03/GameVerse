import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { io } from 'socket.io-client';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import { useAuthStore } from './authStore.js';
import KnightTour, { KnightTourLeaderboard } from './games/KnightTour.jsx';
import BlindGomoku from './games/BlindGomoku.jsx';
import Montage from './games/Montage.jsx';
import { portraits } from './games/montage/portraits.js';
import developerPortrait from './assets/developer-darshan.webp';
import './developerCard.css';
import './games/chessCountdown.css';
import GameGuide, { GameGuideLink } from './games/GameGuide.jsx';
import './styles.css';
import './app.css';
import './redesign.css';

const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:4000/api');
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (import.meta.env.PROD ? window.location.origin : 'http://localhost:4000');
async function api(path, token, options = {}) {
  let response;
  try { response = await fetch(`${API_URL}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } }); }
  catch { throw new Error('Could not connect to GameVerse. Check that the server is running.'); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || 'Request failed.');
  return result.data;
}

function AuthPage({ mode }) {
  const navigate = useNavigate();
  const { signInWithGoogle, loading, error, user } = useAuthStore();
  if (user) return <Navigate to="/games" replace />;
  async function signIn() { if (await signInWithGoogle()) navigate(new URLSearchParams(window.location.search).get('return') || '/games'); }
  return <main className="auth-layout"><aside className="brand-panel"><Link className="brand" to="/">GAME<span>VERSE</span></Link><div className="brand-copy"><div className="eyebrow">A NEW KIND OF PLAY</div><h1>Think.<br />Strategize.<br /><span>Survive.</span></h1><p>Find your next challenge in a universe built for players.</p></div><div className="brand-foot">CHESS IS JUST THE BEGINNING <span>✳</span></div></aside><section className="form-panel"><div className="form-wrap"><div className="mobile-brand">GAME<span>VERSE</span></div><div className="eyebrow">PLAYER ACCESS</div><h2>Play starts here</h2><p className="muted">Use your Google account to join GameVerse. Your chess profile and match record will be created automatically.</p>{error&&<div className="error" role="alert">{error}</div>}<button className="google-button" onClick={signIn} disabled={loading}><span className="google-mark">G</span>{loading?'Connecting…':'Continue with Google'}<span className="google-arrow">↗</span></button><p className="auth-privacy">Your Google sign-in verifies your identity. GameVerse stores your player name, rating, and game history separately.</p></div></section></main>;
}

function Header() {
  const { user, logout } = useAuthStore();
  const [menuOpen, setMenuOpen] = useState(false);
  return <header className="site-nav"><Link className="brand" to="/">GAME<span>VERSE</span></Link><nav><Link to="/games">Explore games</Link><a href="/#about">Our universe</a></nav><div className="nav-actions">{user?<div className="player-menu"><button className="player-menu-trigger" aria-label="Open player menu" aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}><span className="nav-avatar">{user.avatar?<img src={user.avatar} alt=""/>:user.username?.slice(0,1).toUpperCase()}</span><span className="nav-player">{user.username}</span><span className="menu-chevron">⌄</span></button>{menuOpen&&<div className="player-menu-popover"><Link to="/profile" onClick={()=>setMenuOpen(false)}>Player card <span>↗</span></Link><button onClick={logout}>Sign out <span>↗</span></button></div>}</div>:<Link className="nav-login" to="/login?return=%2Fgames">Player sign in</Link>}</div></header>;
}

function Shell({ children, className = '' }) { return <main className={`app-shell ${className}`}><Header />{children}</main>; }

function DeveloperCard() {
  return <motion.section className="developer-card" initial={{opacity:0,y:34}} whileInView={{opacity:1,y:0}} viewport={{once:true,amount:.28}} transition={{duration:.65,ease:[.22,1,.36,1]}}>
    <div className="developer-orbit" aria-hidden="true"><i/><i/><i/></div>
    <div className="developer-portrait-wrap"><img src={developerPortrait} alt="Darshan Janganure"/><span>CREATOR / GAMEVERSE</span></div>
    <div className="developer-copy"><div className="eyebrow">THE BUILDER BEHIND THE VERSE</div><h2>Meet the developer<span>.</span></h2><p>GameVerse is built by Darshan Janganure — crafting thoughtful games where strategy brings people together.</p><div className="developer-links"><a href="https://github.com/Darshan-Dj-03" target="_blank" rel="noreferrer">GitHub <b>↗</b></a><a href="https://www.linkedin.com/in/darshan-janganure-8ba493214/" target="_blank" rel="noreferrer">LinkedIn <b>↗</b></a></div></div>
    <span className="developer-index">GV / BUILDER 001</span>
  </motion.section>;
}

const gameCatalog = [
  { id:'chess', name:'Chess', genre:'TACTICAL STRATEGY', description:'Read the board. Outsmart your rival. Make every move count.', status:'LIVE', art:'chess-art', icon:'♞', to:'/games/chess' },
  { id:'knights-tour', name:'Knight’s Tour', genre:'PUZZLE / STRATEGY', description:'Master the knight. Explore every square. Complete the tour.', status:'LIVE', art:'knight-tour-art', icon:'♘', to:'/games/knights-tour' },
  { id:'blind-gomoku', name:'Blind Gomoku', genre:'PUZZLE / SOCIAL STRATEGY', description:'Five in a row is only half the game. Hide your colour. Read the pattern.', status:'LIVE', art:'blind-gomoku-art', icon:'●', to:'/games/blind-gomoku' },
  { id:'montage', name:'Montage Memory', genre:'PUZZLE / VISUAL MEMORY', description:'Remember the faces. Call out the repeats. Trust your memory under pressure.', status:'LIVE', art:'montage-art', icon:'◉', to:'/games/montage' },
  { id:'ludo', name:'Ludo', genre:'SOCIAL STRATEGY', description:'A little luck. A lot of rivalry. Race your crew to the finish.', status:'IN DEVELOPMENT', art:'ludo-art', icon:'◉' },
  { id:'mindgrid', name:'Mindgrid', genre:'LOGIC & MEMORY', description:'Spot the pattern before the clock spots you.', status:'IN DEVELOPMENT', art:'mind-art', icon:'⌘' },
  { id:'shadow-table', name:'Shadow Table', genre:'SOCIAL DEDUCTION', description:'Trust is a move. Deception is a strategy.', status:'IN DEVELOPMENT', art:'shadow-art', icon:'◈' },
];

function Landing() {
  const [word, setWord] = useState(0);
  const words=['think ahead','read the room','outplay the odds','make your move'];
  useEffect(()=>{const timer=setInterval(()=>setWord(n=>(n+1)%words.length),2350);return()=>clearInterval(timer);},[]);
  return <Shell className="landing-page"><section className="landing-hero"><div className="hero-copy"><div className="hero-kicker"><span className="live-spark"/> A UNIVERSE BUILT FOR PLAYERS</div><h1>Not just games.<br/>Worlds to <span className="word-slot"><AnimatePresence mode="wait"><motion.span key={words[word]} initial={{opacity:0,y:22,filter:'blur(8px)'}} animate={{opacity:1,y:0,filter:'blur(0px)'}} exit={{opacity:0,y:-18,filter:'blur(6px)'}} transition={{duration:.38}}>{words[word]}</motion.span></AnimatePresence></span></h1><p>Enter worlds shaped by strategy, nerve, and the people across the table. Pick a game. Find your way to play.</p><Link className="launch-button" to="/games"><span>Explore the universe</span><b>↗</b></Link><div className="hero-footnote"><span>01</span> STRATEGY · COMPETITION · CONNECTION</div></div><div className="hero-visual" aria-label="Floating chess pieces over a neon strategy board"><div className="visual-grid"/><div className="visual-ring ring-one"/><div className="visual-ring ring-two"/><span className="hero-piece piece-one">♞</span><span className="hero-piece piece-two">♜</span><span className="hero-piece piece-three">♛</span><span className="visual-coordinate">G V / 001</span><div className="visual-caption"><span>THE FIRST WORLD</span><strong>CHESS // ONLINE</strong></div></div><div className="hero-index">GV—001 <span>YOUR MOVE</span></div></section><section className="landing-marquee" aria-hidden="true"><div>THINK <i>✳</i> STRATEGIZE <i>✳</i> SURVIVE <i>✳</i> REPEAT <i>✳</i> THINK <i>✳</i> STRATEGIZE <i>✳</i> SURVIVE <i>✳</i></div></section><section id="about" className="universe-intro"><div><div className="eyebrow">WELCOME TO GAMEVERSE</div><h2>Different worlds.<br/><span>One place to play.</span></h2></div><div><p>GameVerse is a home for multiplayer games that reward a sharp mind and a little courage. Challenge an adaptive rival, test your instincts against real players, or bring your own crew.</p><Link className="underlined-link" to="/games">See what’s playable <span>↗</span></Link></div></section><section className="landing-feature-strip"><span>BUILT FOR THE NEXT MOVE</span><div><b>01</b> Strategy first</div><div><b>02</b> Human rivals</div><div><b>03</b> More worlds ahead</div></section><DeveloperCard/></Shell>;
}

function Catalog() {
  const { user }=useAuthStore(); const [online,setOnline]=useState([]);
  useEffect(()=>{api('/games/online',useAuthStore.getState().token).then(data=>setOnline(data.players)).catch(()=>{});},[]);
  return <Shell className="catalog-page"><div className="catalog-head"><div><div className="eyebrow">THE GAMEVERSE ARCADE</div><h1>Choose your world<span className="accent">.</span></h1><p className="muted">One click from the lobby. A whole new game on the other side.</p></div>{user&&<div className="player-brief"><div className="avatar mini-profile-avatar">{user.avatar?<img src={user.avatar} alt=""/>:user.username.slice(0,1).toUpperCase()}</div><div><span>PLAYER PROFILE</span><strong>{user.username}</strong><small>{user.gamesPlayed||0} games · {online.length} online</small></div><Link to="/profile" aria-label="Open player profile" title="Open player profile">↗</Link></div>}</div><div className="catalog-filter"><span><i className="online-dot"/> {online.length} PLAYERS AROUND THE VERSE</span><span>GAMES / 0{gameCatalog.length}</span></div><section className="game-catalog">{gameCatalog.map((game,index)=><motion.article className={`game-tile ${game.status==='LIVE'?'game-tile-live':'game-tile-soon'}`} key={game.id} initial={{opacity:0,y:22}} animate={{opacity:1,y:0}} transition={{duration:.45,delay:index*.08}} whileHover={game.status==='LIVE'?{y:-6,scale:1.01}:undefined}><div className={`tile-art ${game.art}`}><span className="tile-index">GV / 0{index+1}</span>{game.id==='chess'?<div className="tile-chess-pieces"><span>♜</span><span>♞</span><span>♛</span><span>♟</span><span>♚</span></div>:game.id==='knights-tour'?<span className="tile-knight-piece" aria-hidden="true">♞</span>:game.id==='blind-gomoku'?<div className="tile-gomoku-stones" aria-hidden="true"><i/><i/></div>:game.id==='montage'?<div className="tile-montage-faces" aria-hidden="true">{portraits.slice(0,5).map(p=><img src={p.src} key={p.id} alt=""/>)}</div>:<span className="tile-abstract-icon">{game.icon}</span>}<span className="tile-status">{game.status==='LIVE'?<><i/> LIVE NOW</>:'COMING SOON'}</span></div><div className="tile-info"><div className="eyebrow">{game.genre}</div><h2>{game.name}</h2><p>{game.description}</p>{game.status==='LIVE'?<Link to={user?game.to:`/login?return=${encodeURIComponent(game.to)}`} className="tile-cta">{user?'Play now':'Sign in to play'} <span>↗</span></Link>:<button className="tile-cta disabled-cta" disabled>World in progress <span>⌁</span></button>}<GameGuideLink gameId={game.id}/></div></motion.article>)}</section><footer className="catalog-footer"><span>GAMEVERSE / STRATEGY IS A STATE OF MIND</span><Link to="/">Back to the beginning ↑</Link></footer></Shell>;
}

function GameHub() {
  const {user}=useAuthStore();
  const withAuth=(to)=>user?to:`/login?return=${encodeURIComponent(to)}`;
  const modes=[
    {id:'bot',icon:'♟',title:'Train against the engine',desc:'Set the difficulty. Take your time. Find your edge.',meta:'SOLO · FOUR LEVELS',to:withAuth('/play?mode=bot')},
    {id:'quick',icon:'⇄',title:'Find a worthy rival',desc:'Match with a real player near your current level.',meta:'ONLINE · RATED',to:withAuth('/play?mode=quick')},
    {id:'friends',icon:'⌂',title:'Bring a friend',desc:'Create a private table and send them your room code.',meta:'PRIVATE · INVITE ONLY',to:withAuth('/lobby')},
    {id:'rankings',icon:'♛',title:'See who’s on top',desc:'Track competitive Chess results and player rankings.',meta:'CHESS · LEADERBOARD',to:withAuth('/games/chess/rankings')},
  ];
  return <Shell className="gamehub-page"><div className="game-page-top"><Link className="back-link" to="/games">← ALL WORLDS</Link><Link className="kt-ranking-link" to="/games/chess/rankings">Chess rankings ↗</Link><GameGuideLink gameId="chess"/></div><section className="chess-hero"><div className="chess-hero-copy"><div className="eyebrow"><i className="live-spark"/> WORLD 01 · TACTICAL STRATEGY</div><h1>Chess<span>.</span></h1><p>Quiet board. Loud decisions. Step into the original strategy arena and decide how you want to play.</p><div className="chess-hero-meta"><span>♜ TWO PLAYERS</span><span>◈ PURE STRATEGY</span><span>⌁ LIVE MATCHES</span></div></div><div className="chess-hero-art"><div className="mini-board-art">{Array.from({length:64},(_,i)=><span key={i}/>)}</div><div className="hero-art-knight">♞</div><div className="art-scanline"/></div></section><div className="hub-heading"><div><div className="eyebrow">CHOOSE YOUR CHESS EXPERIENCE</div><h2>How do you want to play?</h2></div><span className="hub-online"><i className="online-dot"/> {user?'YOUR RECORD':'SIGN IN TO SAVE YOUR RECORD'}</span></div><section className="hub-mode-grid">{modes.map((mode,i)=><motion.div key={mode.id} className={`hub-mode hub-mode-${mode.id}`} initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} transition={{duration:.4,delay:i*.07}}><Link to={mode.to}><span className="hub-mode-count">0{i+1} / CHESS</span><span className="hub-mode-icon">{mode.icon}</span><span className="hub-mode-meta">{mode.meta}</span><h3>{mode.title}</h3><p>{mode.desc}</p><span className="hub-mode-cta">{user?'Choose mode':'Sign in to play'} <b>↗</b></span></Link></motion.div>)}</section></Shell>;
}

const GLYPHS = { wk:'♔', wq:'♕', wr:'♖', wb:'♗', wn:'♘', wp:'♙', bk:'♚', bq:'♛', br:'♜', bb:'♝', bn:'♞', bp:'♟' };
const botThinkDelay = { beginner:1300, intermediate:1800, advanced:2400, expert:3000 };
function Board({ fen, orientation = 'w', disabled, onMove }) {
  const chess = useMemo(() => new Chess(fen), [fen]); const [selected, setSelected] = useState(null);
  const legalTargets = selected ? chess.moves({ square: selected, verbose: true }) : [];
  const targets = legalTargets.map(m => m.to);
  const captureTargets = new Set(legalTargets.filter(m => m.captured).map(m => m.to));
  async function clickSquare(square) {
    if (disabled) return;
    const piece = chess.get(square);
    if (selected && targets.includes(square)) { let promotion = 'q'; const moving = chess.get(selected); if (moving?.type === 'p' && (square.endsWith('8') || square.endsWith('1'))) promotion = window.prompt('Promote to q, r, b, or n:', 'q')?.toLowerCase() || 'q'; await onMove(selected, square, ['q','r','b','n'].includes(promotion) ? promotion : 'q'); setSelected(null); return; }
    setSelected(piece?.color === orientation ? square : null);
  }
  const last = chess.history({ verbose: true }).at(-1);
  const customSquareStyles = {};
  if (selected) customSquareStyles[selected] = { background: 'rgba(222, 205, 74, .65)' };
  for (const square of targets) customSquareStyles[square] = { ...(customSquareStyles[square] || {}), background: captureTargets.has(square) ? 'radial-gradient(circle, rgba(255,80,103,.96) 0 24%, rgba(255,80,103,.48) 27% 35%, transparent 38%), rgba(255,67,91,.2)' : `radial-gradient(circle, rgba(28,28,32,.32) 28%, transparent 30%), ${'rgba(0,0,0,.02)'}` };
  if (last) for (const square of [last.from,last.to]) customSquareStyles[square] = { ...(customSquareStyles[square] || {}), boxShadow: 'inset 0 0 0 100px rgba(224,211,81,.25)' };
  const king = chess.board().flat().find(p => p?.type === 'k' && p.color === chess.turn());
  if (king && chess.isCheck()) { const square=chess.board().flatMap((row,r)=>row.map((p,c)=>p===king?`${'abcdefgh'[c]}${8-r}`:null)).find(Boolean); if(square) customSquareStyles[square]={background:'rgba(213,86,101,.75)'}; }
  function drop(from,to) { if(disabled)return false;const probe=new Chess(fen);try{const move=probe.move({from,to,promotion:'q'});if(!move)return false;onMove(from,to,'q');return true;}catch{return false;} }
  function promotionCheck(from,to,piece) { return (piece==='wP'&&from[1]==='7'&&to[1]==='8'||piece==='bP'&&from[1]==='2'&&to[1]==='1')&&Math.abs(from.charCodeAt(0)-to.charCodeAt(0))<=1; }
  function selectPromotion(piece,from,to) { const promotion=piece?.slice(1).toLowerCase()||'q';onMove(from,to,promotion);return true; }
  return <div className="board-wrap" aria-label="Chess board"><Chessboard id="gameverse-chessboard" position={fen} boardOrientation={orientation==='w'?'white':'black'} arePiecesDraggable={!disabled} onPieceDrop={drop} onSquareClick={square=>clickSquare(square)} onPromotionCheck={promotionCheck} onPromotionPieceSelect={selectPromotion} showPromotionDialog showBoardNotation customSquareStyles={customSquareStyles} customBoardStyle={{borderRadius:'5px',boxShadow:'0 12px 50px rgba(0,0,0,.3)'}} customDarkSquareStyle={{backgroundColor:'#73677b'}} customLightSquareStyle={{backgroundColor:'#ded8ce'}} animationDuration={180}/></div>;
}

function GamePage() {
  const { token, user } = useAuthStore(); const [params] = useSearchParams(); const mode = params.get('mode') || 'bot';
  const inviteCode = params.get('code'); const createRoom = params.get('create') === '1'; const navigate = useNavigate();
  const [socket, setSocket] = useState(null); const [game, setGame] = useState(null); const [queueCode, setQueueCode] = useState(''); const [fen, setFen] = useState(new Chess().fen()); const [countdownUntil, setCountdownUntil] = useState(null); const [countdown, setCountdown] = useState(0); const [opponentNotice, setOpponentNotice] = useState(''); const syncRequestedRef=useRef(new Set());
  const [difficulty, setDifficulty] = useState('intermediate'); const [status, setStatus] = useState(''); const [busy, setBusy] = useState(false); const [orientation, setOrientation] = useState('w'); const [undoReady, setUndoReady] = useState(false); const [sound, setSound] = useState(true); const [drawOffered, setDrawOffered] = useState(false); const [waitSeconds, setWaitSeconds] = useState(0); const [resultDismissed, setResultDismissed] = useState(false); const [restartKey,setRestartKey]=useState(0); const [leavePrompt,setLeavePrompt]=useState(false); const leaveTargetRef=useRef(null); const leavePromptRef=useRef(false); const allowUnloadRef=useRef(false); const allowBrowserBackRef=useRef(false); const guardedUrlRef=useRef('');
  const online = mode === 'private' || mode === 'quick';
  useEffect(() => {
    if (!online) {
      setStatus('Starting your game…'); api('/games/chess/bot',token,{method:'POST',body:JSON.stringify({difficulty})}).then(({game:started})=>{setGame(started);setFen(started.currentFen);setCountdownUntil(Date.now()+3000);setStatus('Game starts in 3…');}).catch(e=>setStatus(e.message));
      return undefined;
    }
    const client = io(SOCKET_URL,{auth:{token},transports:['websocket'],reconnection:false}); setSocket(client);
    client.on('connect_error',e=>setStatus(e.message||'Could not connect.'));
    const updateRoom=room=>{setGame(room);setFen(room.fen);setCountdownUntil(room.countdownUntil||null);};
    client.on('chess:room:created',({room,code})=>{updateRoom({...room,code});setStatus(`Room ${code} created. Share the code and wait for your friend.`);});
    client.on('chess:opponent:joined',data=>{setOpponentNotice(`${data.username} joined your table.`);window.setTimeout(()=>setOpponentNotice(''),4500);});
    client.on('chess:game:start',room=>{updateRoom(room);setStatus('Opponent connected. Match starts in 3…');});
    client.on('chess:game:ready',room=>{updateRoom(room);setStatus('Game in progress');});
    client.on('chess:game:update',room=>{updateRoom(room);setStatus(room.status==='completed'?`Game ended · ${room.result}`:'Game in progress');});
    client.on('chess:move:accepted',room=>{updateRoom(room);setStatus(room.gameOver?`Game ended · ${room.result}`:'Game in progress');});
    client.on('chess:game:ended',room=>{updateRoom(room);setStatus(`Game ended · ${room.result}`);useAuthStore.getState().restore();});
    client.on('chess:draw:offered',()=>setDrawOffered(true));
    client.on('chess:queue:status',data=>setStatus(`Searching for an opponent · ${data.waitingSeconds||0}s`));
    client.on('chess:error',e=>setStatus(e.error));
    client.on('connect',()=>{
      if(mode==='quick') client.emit('chess:queue:join',{rating:user?.chessRating},response=>{if(response?.queueCode)setQueueCode(response.queueCode);if(response?.room){updateRoom(response.room);setStatus('Opponent found. Match starts in 3…');}else setStatus(response?.status==='searching'?'Searching for an opponent…':response?.error||'Searching for an opponent…');});
      else if(inviteCode) client.emit('chess:room:join',{code:inviteCode},response=>{if(response?.ok){updateRoom(response.room);setStatus(response.room.status==='playing'?'Opponent connected. Match starts in 3…':'Joined the room. Waiting for your opponent.');}else setStatus(response?.error||'Could not join the room.');});
      else if(createRoom) client.emit('chess:room:create',{},response=>{if(!response?.ok)setStatus(response?.error||'Could not create a room.');});
    });
    return ()=>{client.disconnect();setSocket(null);};
  },[mode,token,inviteCode,createRoom,restartKey]);
  useEffect(()=>{
    if(!online||game?.status==='completed')return;
    const poll=async()=>{
      const code=mode==='quick'?(game?.code||queueCode):(game?.code||inviteCode);
      if(!code)return;
      try{
        const state=await api(`/games/chess/room/${encodeURIComponent(code)}`,token);
        if(state.status==='searching'||state.status==='matching'){if(state.queueCode)setQueueCode(state.queueCode);return;}
        if(state.players?.length>1&&!game?.players?.some(player=>player.id!==user?.id)&&state.status==='waiting')setOpponentNotice(`${state.players.find(player=>player.id!==user?.id)?.username||'Your opponent'} joined your table.`);
        if(state.room){updateRoom(state.room);if(state.room.status==='playing'&&socket?.connected&&!syncRequestedRef.current.has(state.room.code)){syncRequestedRef.current.add(state.room.code);socket.emit('chess:room:sync',{code:state.room.code,queueCode:mode==='quick'?code:undefined},response=>{if(response?.room)updateRoom(response.room);});}if(state.room.status==='completed')useAuthStore.getState().restore();}
      }catch{}
    };
    poll();const timer=setInterval(poll,1000);return()=>clearInterval(timer);
  },[online,mode,game?.code,game?.status,game?.players?.length,queueCode,inviteCode,token,socket,user?.id]);
  useEffect(()=>{if(!countdownUntil){setCountdown(0);return;}const tick=()=>setCountdown(Math.max(0,Math.ceil((countdownUntil-Date.now())/1000)));tick();const timer=setInterval(tick,100);return()=>clearInterval(timer);},[countdownUntil]);
  useEffect(()=>{
    if(game?.status!=='playing')return;
    const matchUrl=window.location.href;
    guardedUrlRef.current=matchUrl;
    window.history.pushState({gameverseMatchGuard:true},'',matchUrl);
    const beforeUnload=(event)=>{if(allowUnloadRef.current)return;event.preventDefault();event.returnValue='';};
    const interceptBack=()=>{
      if(allowBrowserBackRef.current){allowBrowserBackRef.current=false;return;}
      if(window.location.href!==matchUrl)window.history.pushState({gameverseMatchGuard:true},'',matchUrl);
      if(!leavePromptRef.current){leavePromptRef.current=true;leaveTargetRef.current={browserBack:true};setLeavePrompt(true);}
    };
    const interceptNavigation=(event)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const anchor=event.target instanceof Element?event.target.closest('a[href]'):null;
      if(!anchor||anchor.target==='_blank'||anchor.hasAttribute('download'))return;
      const destination=new URL(anchor.href,window.location.href);
      if(destination.href===window.location.href)return;
      event.preventDefault();event.stopPropagation();event.stopImmediatePropagation?.();
      leaveTargetRef.current={href:destination.href,external:destination.origin!==window.location.origin};
      leavePromptRef.current=true;setLeavePrompt(true);
    };
    window.addEventListener('beforeunload',beforeUnload);
    window.addEventListener('popstate',interceptBack);
    document.addEventListener('click',interceptNavigation,true);
    return()=>{window.removeEventListener('beforeunload',beforeUnload);window.removeEventListener('popstate',interceptBack);document.removeEventListener('click',interceptNavigation,true);};
  },[online,game?.status]);
  useEffect(()=>{if(mode==='quick'&&!game){const id=setInterval(()=>setWaitSeconds(s=>s+1),1000);return()=>clearInterval(id);}},[mode,game]);
  const statusText=useMemo(()=>{try{const chess=new Chess(fen);if(chess.isCheckmate())return `${chess.turn()==='w'?'White':'Black'} is checkmated`;if(chess.isStalemate())return 'Stalemate';if(chess.isCheck())return `${chess.turn()==='w'?'White':'Black'} is in check`;if(chess.isDraw())return 'Draw';return null;}catch{return null;}},[fen]);
  async function move(from,to,promotion='q') {
    if(busy||!game||game.status==='completed')return;
    if(sound){try{const audio=new AudioContext();const oscillator=audio.createOscillator();const gain=audio.createGain();oscillator.frequency.value=520;gain.gain.setValueAtTime(.04,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.08);oscillator.connect(gain);gain.connect(audio.destination);oscillator.start();oscillator.stop(audio.currentTime+.08);oscillator.onended=()=>audio.close();}catch{}}
    if(online){setBusy(true);socket.emit('chess:move',{from,to,promotion,ply:game.moves?.length||0},response=>{setBusy(false);if(response?.ok){setGame(response.room);setFen(response.room.fen);setStatus(response.room.status==='completed'?`Game ended · ${response.room.result}`:'Game in progress');if(response.room.status==='completed')useAuthStore.getState().restore();}else if(response?.error)setStatus(response.error);});return;}
    const previousGame=game, previousFen=fen;
    const preview=new Chess(fen);
    let previewMove;
    try{previewMove=preview.move({from,to,promotion});}catch{previewMove=null;}
    if(!previewMove){setStatus('That move is not legal.');return;}
    const optimisticMove={from:previewMove.from,to:previewMove.to,san:previewMove.san,promotion:previewMove.promotion,captured:previewMove.captured,fen:preview.fen(),at:new Date().toISOString()};
    setGame({...game,currentFen:preview.fen(),moveHistory:[...(game.moveHistory||[]),optimisticMove]});
    setFen(preview.fen());setBusy(true);setStatus('The engine is reading the board…');
    try{const [result]=await Promise.all([api(`/games/chess/bot/${game.id}/move`,token,{method:'POST',body:JSON.stringify({from,to,promotion,difficulty,ply:game.moveHistory?.length||0})}),new Promise(resolve=>setTimeout(resolve,botThinkDelay[difficulty]+Math.floor(Math.random()*800)))]);setGame(result.game);setFen(result.game.currentFen);setStatus(result.gameOver?`Game ended · ${result.result}`:'Your move');setUndoReady(!result.gameOver&&result.game.moveHistory.length>=2);if(result.gameOver)useAuthStore.getState().restore();}
    catch(e){setGame(previousGame);setFen(previousFen);setStatus(e.message);}finally{setBusy(false);}
  }
  async function undo(){setBusy(true);try{const data=await api(`/games/chess/bot/${game.id}/undo`,token,{method:'POST'});setGame(data.game);setFen(data.game.currentFen);setStatus('Last turn undone');setUndoReady(data.game.moveHistory.length>=2);}catch(e){setStatus(e.message);}finally{setBusy(false);}}
  async function resign(){if(!game)return;if(online){leaveTargetRef.current=null;leavePromptRef.current=true;setLeavePrompt(true);}else{try{await api(`/games/chess/bot/${game.id}/resign`,token,{method:'POST'});setGame({...game,status:'completed',result:'0-1'});setStatus('You resigned');useAuthStore.getState().restore();}catch(e){setStatus(e.message);}}}
  function fallbackBot(){socket?.emit('chess:queue:leave');navigate('/play?mode=bot');}
  function playAgain(){if(mode==='private'){navigate('/lobby');return;}setResultDismissed(false);setGame(null);setFen(new Chess().fen());setStatus('');setWaitSeconds(0);setRestartKey(key=>key+1);}
  function confirmLeaveMatch(){
    const destination=leaveTargetRef.current;
    let completed=false;
    const leave=()=>{if(completed)return;completed=true;leavePromptRef.current=false;setLeavePrompt(false);if(destination?.browserBack){allowUnloadRef.current=true;allowBrowserBackRef.current=true;window.history.back();}else if(destination){allowUnloadRef.current=true;if(destination.external)window.location.assign(destination.href);else{const url=new URL(destination.href);navigate(`${url.pathname}${url.search}${url.hash}`);}}};
    if(online&&socket?.connected&&game?.status==='playing'){socket.emit('chess:resign',{},leave);window.setTimeout(leave,1500);}else if(!online&&game?.status==='playing'){api(`/games/chess/bot/${game.id}/resign`,token,{method:'POST'}).then(()=>{useAuthStore.getState().restore();leave();}).catch(error=>setStatus(error.message));}else leave();
  }
  const playerColor=online?game?.players?.find(p=>p.id===user?.id)?.color||'w':'w';
  const capturedMoves=online?(game?.moves||[]):(()=>{if(!game?.moveHistory)return[];try{const replay=new Chess(game.initialFen);return game.moveHistory.map(item=>replay.move({from:item.from,to:item.to,...(item.promotion?{promotion:item.promotion}:{})}));}catch{return[];}})();
  const capturedBy=(color)=>capturedMoves.filter(m=>m.color===color&&m.captured).map(m=>GLYPHS[(color==='w'?'b':'w')+m.captured]);
  const moves=online?(game?.moves||[]).map(move=>move.san):(game?.moveHistory||[]).map(move=>move.san);
  const grouped=moves.reduce((list,move,i)=>{if(i%2===0)list.push([move]);else list[list.length-1].push(move);return list;},[]);
  const finished=game?.status==='completed';
  const isDraw=game?.result==='1/2-1/2';
  const userWon=online?game?.result===(playerColor==='w'?'1-0':'0-1'):game?.result==='1-0';
  const resultType=isDraw?'draw':userWon?'win':'loss';
  const resultTitle=isDraw?'A worthy draw':userWon?'Victory is yours':'This round goes to your rival';
  return <Shell><div className="game-toolbar"><div><Link className="back-link" to="/games/chess">← Chess modes</Link><h1>{mode==='bot'?'Engine room':mode==='quick'?'Quick match':'Private table'}</h1></div>{!online&&<label className="difficulty">ENGINE LEVEL<select value={difficulty} disabled={Boolean(game)} onChange={e=>setDifficulty(e.target.value)}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option><option value="expert">Expert</option></select></label>}<Link className="kt-ranking-link chess-ranking-link" to="/games/chess/rankings">Chess rankings ↗</Link></div>
    {opponentNotice&&<div className="chess-join-notice" role="status">✦ {opponentNotice}</div>}
    {game?.code&&<div className="queue-banner"><span>Room code <strong className="room-code">{game.code}</strong></span><button className="quiet-button" onClick={()=>navigator.clipboard?.writeText(game.code)}>Copy invite code</button></div>}
    {mode==='quick'&&!game?<section className="search-arena"><div className="search-arena-top"><span className="eyebrow">GAMEVERSE MATCHMAKING</span><span className="search-live"><i/> LIVE SEARCH</span></div><div className="search-orbit" aria-hidden="true"><div className="orbit orbit-outer"/><div className="orbit orbit-inner"/><span className="orbit-marker marker-one">♟</span><span className="orbit-marker marker-two">✦</span><span className="orbit-marker marker-three">♞</span><div className="search-core"><span>♛</span></div><div className="search-pulse"/></div><div className="search-copy"><div className="eyebrow">CHESS · QUICK MATCH</div><h2>{status.startsWith('Searching')?'Finding your next rival':'Connecting to matchmaking'}</h2><p>{status.startsWith('Searching')?'Scanning the arena for a player near your level.':'Keeping your seat warm while GameVerse reconnects.'}</p><div className="search-timer"><span className="search-spinner"/>{Math.floor(waitSeconds/60).toString().padStart(2,'0')}:{(waitSeconds%60).toString().padStart(2,'0')} <small>SEARCH TIME</small></div>{!status.startsWith('Searching')&&status&&!status.includes('connect')&&<p className="search-error">{status}</p>}<div className="search-actions">{waitSeconds>=15&&<button className="quiet-button" onClick={fallbackBot}>Play the engine instead</button>}<button className="quiet-button danger-button" onClick={()=>{socket?.emit('chess:queue:leave');navigate('/games/chess');}}>Cancel search</button></div></div><div className="search-arena-foot"><span>YOUR NEXT GAME STARTS WITH A GOOD MATCH</span><span>GV / ARENA 01</span></div></section>:<div className="game-layout"><section className="board-panel"><div className="player-strip"><div className="mini-avatar">{online?game?.players?.find(p=>p.color!==playerColor)?.username?.slice(0,1)||'?' :'♟'}</div><div><strong>{online?game?.players?.find(p=>p.color!==playerColor)?.username||'Opponent':`GameVerse engine`}</strong><span>{online?'Opponent':`${difficulty.toUpperCase()} · ENGINE`}</span></div><div className="captured-pieces">{capturedBy(playerColor==='w'?'b':'w').map((piece,i)=><span key={i}>{piece}</span>)}</div><div className="timer">UNTIMED</div></div><div className="chess-board-stage"><Board fen={fen} orientation={playerColor} disabled={busy||countdown>0||!game||game.status==='completed'||(online&&game.status!=='playing')} onMove={move}/>{countdown>0&&<div className="chess-start-overlay" role="status" aria-live="assertive"><div className="chess-countdown-card"><span>GAMEVERSE · {online?'RIVAL CONNECTED':'ENGINE READY'}</span><strong>{countdown}</strong><b>THE MATCH BEGINS</b></div></div>}</div><div className="player-strip bottom-player"><div className="mini-avatar own">{user?.username?.slice(0,1).toUpperCase()}</div><div><strong>{user?.username}</strong><span>{online?`${playerColor==='w'?'White':'Black'} · Your side`:'White · You'}</span></div><div className="captured-pieces">{capturedBy(playerColor).map((piece,i)=><span key={i}>{piece}</span>)}</div><div className="timer">{online?(new Chess(fen).turn()===playerColor?'YOUR TURN':'WAITING'):'YOUR SIDE'}</div></div></section><aside className="game-side"><div className="panel game-status"><div className="eyebrow">TABLE STATUS</div><h3 className={status.includes('reading')?'thinking-copy':''}>{statusText||status||'Ready'}</h3><p className="muted">{new Chess(fen).turn()==='w'?'White':'Black'} to move</p><div className="control-row"><button className="quiet-button" onClick={()=>setOrientation(o=>o==='w'?'b':'w')}>↻ Flip board</button>{!online&&<button className="quiet-button" disabled={!undoReady||busy} onClick={undo}>↶ Undo</button>}</div><div className="control-row"><button className="quiet-button" onClick={()=>setSound(s=>!s)}>{sound?'♫ Sound on':'♫ Sound off'}</button>{online&&<button className="quiet-button" disabled={!game||game.status!=='playing'} onClick={()=>socket?.emit('chess:draw:offer',{},()=>setStatus('Draw offer sent'))}>Offer draw</button>}<button className="quiet-button danger-button" disabled={!game||game.status==='completed'} onClick={resign}>Resign</button></div>{drawOffered&&<div className="draw-offer">Opponent offers a draw.<div className="control-row"><button className="quiet-button" onClick={()=>socket?.emit('chess:draw:respond',{accept:false},()=>setDrawOffered(false))}>Decline</button><button className="quiet-button" onClick={()=>socket?.emit('chess:draw:respond',{accept:true},()=>{setDrawOffered(false);setStatus('Draw agreed');useAuthStore.getState().restore();})}>Accept draw</button></div></div>}{game?.status==='completed'&&<Link className="primary-button link-button rematch-link" to={mode==='private'?'/lobby':mode==='quick'?'/play?mode=quick':'/play?mode=bot'}>Play again ↗</Link>}</div><div className="panel move-panel"><div className="section-heading compact"><div><div className="eyebrow">NOTATION</div><h3>Move history</h3></div><span className="muted">{moves.length} ply</span></div><div className="move-list">{grouped.length?grouped.map((pair,i)=><div className="move-row" key={i}><span>{i+1}.</span><b>{pair[0]}</b><b>{pair[1]||'·'}</b></div>):<p className="muted empty-note">Moves will appear here.</p>}</div></div><div className="panel rules-note"><span>♙</span><p>Every move is checked against the official chess rules. {online?'The server validates every move.':'Take your time and think ahead.'}</p></div></aside></div>}
    <AnimatePresence>{leavePrompt&&<motion.div className="match-result-overlay leave-confirm-overlay" role="dialog" aria-modal="true" aria-labelledby="leave-match-title" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}><div className="result-backdrop"/><motion.section className="result-card leave-confirm-card" initial={{opacity:0,y:18,scale:.96}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:10,scale:.97}}><span className="result-emblem leave-emblem">↗</span><div className="eyebrow">ACTIVE CHESS MATCH</div><h2 id="leave-match-title">Leave this game?</h2><p>Leaving now forfeits the match. Your opponent will be declared the winner and the game will be recorded as complete.</p><div className="result-actions"><button className="quiet-button" onClick={()=>{const target=leaveTargetRef.current;leavePromptRef.current=false;leaveTargetRef.current=null;setLeavePrompt(false);if(target?.browserBack)window.history.pushState({gameverseMatchGuard:true},'',guardedUrlRef.current);}}>Stay in game</button><button className="primary-button danger-confirm" onClick={confirmLeaveMatch}>Leave and forfeit</button></div></motion.section></motion.div>}</AnimatePresence>
    <AnimatePresence>{finished&&!resultDismissed&&<motion.div className={`match-result-overlay result-${resultType}`} role="dialog" aria-modal="true" aria-labelledby="match-result-title" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:.28}}><div className="result-backdrop"/><div className="result-sparks" aria-hidden="true">{resultType==='win'&&Array.from({length:30},(_,i)=><i key={i} style={{left:`${(i*37)%100}%`,animationDelay:`${(i%9)*.13}s`,animationDuration:`${2.5+(i%5)*.35}s`,background:['#b6ffdb','#a788ff','#ffe27a','#ffffff'][i%4]}}/> )}</div><motion.section className="result-card" initial={{opacity:0,y:30,scale:.88,rotateX:8}} animate={{opacity:1,y:0,scale:1,rotateX:0}} transition={{type:'spring',stiffness:180,damping:17,delay:.08}}><span className="result-emblem">{resultType==='win'?'♛':resultType==='loss'?'♟':'◇'}</span><div className="eyebrow">MATCH COMPLETE · CHESS</div><h2 id="match-result-title">{resultTitle}<span>{resultType==='win'?'.':resultType==='loss'?'.':'!'}</span></h2><p>{isDraw?'Neither strategist gave ground.':userWon?'Every move brought you here. Take the win.':'Every match is another move toward your next win.'}</p><div className="result-actions"><button className="primary-button" onClick={playAgain}>Play again <b>↗</b></button><button className="quiet-button" onClick={()=>setResultDismissed(true)}>Review the board</button></div></motion.section></motion.div>}</AnimatePresence>
    </Shell>;
}

function Lobby() {
  const [code,setCode]=useState('');const navigate=useNavigate();
  return <Shell className="lobby-page"><Link className="back-link" to="/games/chess">← CHESS MODES</Link><div className="page-heading"><div className="eyebrow">PRIVATE TABLE · CHESS</div><h1>Play your people.</h1><p className="muted">Set up a private table, then send your friend the room code.</p></div><div className="lobby-grid"><Link className="lobby-card" to="/play?mode=private&create=1"><span className="mode-icon">＋</span><h2>Host a match</h2><p>Start a private game. You’ll get an invite code to share.</p><span className="primary-button link-button">Create private table <b>↗</b></span></Link><div className="lobby-card"><span className="mode-icon">⌕</span><h2>Join a match</h2><p>Enter the invitation code your friend sent.</p><form className="join-form" onSubmit={e=>{e.preventDefault();if(code.trim())navigate(`/play?mode=private&code=${encodeURIComponent(code.trim().toUpperCase())}`);}}><input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} maxLength="8" placeholder="ROOM CODE" aria-label="Room code" required/><button className="primary-button">Join table <b>↗</b></button></form></div></div></Shell>;
}

function Profile() {
  const{user,token}=useAuthStore();const[history,setHistory]=useState([]);const[error,setError]=useState('');const[username,setUsername]=useState(user?.username||'');const[avatar,setAvatar]=useState(user?.avatar||'');const[saved,setSaved]=useState('');const[saving,setSaving]=useState(false);
  useEffect(()=>{api('/games/history?limit=20',token).then(d=>setHistory(d.games)).catch(e=>setError(e.message));},[token]);
  async function updateProfile(e){e.preventDefault();setSaving(true);setSaved('');setError('');try{const data=await api('/profile/me',token,{method:'PATCH',body:JSON.stringify({username,avatar})});useAuthStore.setState({user:{...user,...data.user}});setSaved('Profile settings saved.');}catch(e){setError(e.message);}finally{setSaving(false);}}
  const rate=user?.gamesPlayed?Math.round(user.wins/user.gamesPlayed*100):0;
  const ranked=user?.ratedGamesPlayed>0&&user?.chessRating!=null;
  return <Shell className="profile-page"><div className="profile-hero"><div className="avatar">{user?.avatar?<img src={user.avatar} alt=""/>:user?.username?.slice(0,1).toUpperCase()}</div><div><div className="eyebrow">PLAYER CARD</div><h1>{user?.username}</h1><p className="muted">{user?.email}</p></div><div className="rating-chip"><span>CHESS LADDER</span><strong>{ranked?user.chessRating:'UNRANKED'}</strong><small>{ranked?`${user.ratedGamesPlayed} rated games`:'Play a rated match to earn a rating'}</small></div></div><section className="profile-stats"><div><span>GAMES PLAYED</span><strong>{user?.gamesPlayed}</strong></div><div><span>WINS</span><strong>{user?.wins}</strong></div><div><span>LOSSES</span><strong>{user?.losses}</strong></div><div><span>DRAWS</span><strong>{user?.draws}</strong></div><div><span>WIN RATE</span><strong>{rate}%</strong></div></section><section className="panel settings-panel"><div className="section-heading"><div><div className="eyebrow">PLAYER IDENTITY</div><h2>Make this card yours</h2></div></div><form className="settings-form" onSubmit={updateProfile}><label>Display name<input value={username} onChange={e=>setUsername(e.target.value)} minLength="3" maxLength="24" pattern="[A-Za-z0-9_]+" required/></label><label>Avatar image URL<input type="url" value={avatar} onChange={e=>setAvatar(e.target.value)} placeholder="https://… (optional)"/></label><button className="primary-button" disabled={saving}>{saving?'Saving…':'Save player card'}</button>{saved&&<span className="success-note">{saved}</span>}</form></section><section className="panel history-panel"><div className="section-heading"><div><div className="eyebrow">ACHIEVEMENTS</div><h2>Your milestones</h2></div></div><div className="achievement-list">{user?.achievements?.length?user.achievements.map(a=><div className="achievement" key={a.achievementType}><span>✦</span><div><strong>{a.title}</strong><p>{a.description}</p></div></div>):<p className="muted empty-note">Play your first match to unlock achievements.</p>}</div></section><section className="panel history-panel"><div className="section-heading"><div><div className="eyebrow">MATCH LOG</div><h2>Recent matches</h2></div></div>{error&&<div className="error">{error}</div>}<div className="history-list">{history.length?history.map(g=><div className="history-row" key={g.id}><span className={`result-dot ${g.result==='1/2-1/2'?'draw':g.winner===user.id?'win':'loss'}`}></span><div><strong>{g.gameType==='chess'?(g.gameMode==='bot'?'Chess vs Engine':g.gameMode==='private'?'Private Chess':'Quick Match'):g.gameType==='knights-tour'?`Knight’s Tour · ${g.gameData?.difficulty||'Solo'}`:g.gameType==='montage'?`Montage Memory · ${g.gameData?.difficulty||'Match'}`:g.gameType==='blind-gomoku'?'Blind Gomoku':'Game match'}</strong><span>{g.gameType==='knights-tour'?`${g.gameData?.boardSize}×${g.gameData?.boardSize} · ${g.gameData?.totalMoves} moves · ${g.gameData?.score} pts · `:g.gameType==='montage'?`${g.gameData?.totalRounds} portraits · ${g.gameData?.results?.[user.id]?.correct||0} correct · ${g.gameData?.results?.[user.id]?.score||0} pts · `:''}{new Date(g.endedAt).toLocaleString()}</span></div><b>{g.gameType==='knights-tour'?(g.gameData?.completed?'COMPLETE':'FAILED'):g.result}</b></div>):<p className="muted empty-note">No completed games yet.</p>}</div></section></Shell>;
}

function Leaderboard() {
  const {token,user}=useAuthStore();const[page,setPage]=useState(1);const[data,setData]=useState({players:[],pages:1});const[sort,setSort]=useState('chessRating');
  useEffect(()=>{api(`/games/leaderboard/chess?page=${page}&limit=20&sort=${sort}`,token).then(setData).catch(()=>{});},[page,sort,token]);
  return <Shell className="rankings-page"><Link className="back-link" to="/games/chess">← CHESS MODES</Link><div className="page-heading"><div className="eyebrow">WORLD 01 · CHESS LADDER</div><h1>Climb the board<span className="accent">.</span></h1><p className="muted">Quick matches and private friend matches count toward this Chess ladder.</p></div><section className="panel leaderboard-panel"><div className="section-heading"><div><div className="eyebrow">CHESS · RATED MATCHES</div><h2>Top strategists</h2></div><select className="sort-select" value={sort} onChange={e=>{setSort(e.target.value);setPage(1);}}><option value="chessRating">Rating</option><option value="wins">Wins</option><option value="gamesPlayed">Games played</option></select></div><div className="leader-head"><span>RANK / PLAYER</span><span>GAMES</span><span>WIN RATE</span><span>RATING</span></div>{data.players.map(p=><div className={`leader-row ${p.id===user?.id?'current-player':''}`} key={p.id}><div className="rank-player"><span className="rank-number">{String(p.rank).padStart(2,'0')}</span><div className="mini-avatar">{p.username.slice(0,1).toUpperCase()}</div><strong>{p.username}{p.id===user?.id?' · You':''}</strong></div><span>{p.gamesPlayed}</span><span>{p.winRate}%</span><strong>{p.chessRating}</strong></div>)}{!data.players.length&&<p className="muted empty-note">The ladder is waiting for its first rated match. Play one to earn a rating.</p>}<div className="pager"><button className="quiet-button" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>← Previous</button><span>Page {page} of {data.pages||1}</span><button className="quiet-button" disabled={page>=data.pages} onClick={()=>setPage(p=>p+1)}>Next →</button></div></section></Shell>;
}

function PrivateRoute({token,children}){const location=useLocation();return token?children:<Navigate to={`/login?return=${encodeURIComponent(location.pathname+location.search)}`} replace/>;}
function AnimatedRoutes({token}){const location=useLocation();return <AnimatePresence mode="wait" initial={false}><motion.div className="route-stage" key={location.pathname+location.search} initial={{opacity:0,y:16,filter:'blur(6px)'}} animate={{opacity:1,y:0,filter:'blur(0px)'}} exit={{opacity:0,y:-10,filter:'blur(4px)'}} transition={{duration:.36,ease:[.22,1,.36,1]}}><Routes location={location}><Route path="/" element={<Landing/>}/><Route path="/games" element={<Catalog/>}/><Route path="/games/chess" element={<GameHub/>}/><Route path="/games/:gameId/guide" element={<GameGuide/>}/><Route path="/games/knights-tour" element={<PrivateRoute token={token}><KnightTour/></PrivateRoute>}/><Route path="/games/blind-gomoku" element={<PrivateRoute token={token}><BlindGomoku/></PrivateRoute>}/><Route path="/games/montage" element={<PrivateRoute token={token}><Montage/></PrivateRoute>}/><Route path="/games/montage/rankings" element={<PrivateRoute token={token}><Montage/></PrivateRoute>}/><Route path="/games/knights-tour/rankings" element={<KnightTourLeaderboard/>}/><Route path="/games/chess/rankings" element={<PrivateRoute token={token}><Leaderboard/></PrivateRoute>}/><Route path="/login" element={<AuthPage mode="login"/>}/><Route path="/register" element={<AuthPage mode="register"/>}/><Route path="/dashboard" element={<Navigate to="/games" replace/>}/><Route path="/leaderboard" element={<Navigate to="/games/chess/rankings" replace/>}/><Route path="/profile" element={<PrivateRoute token={token}><Profile/></PrivateRoute>}/><Route path="/play" element={<PrivateRoute token={token}><GamePage/></PrivateRoute>}/><Route path="/lobby" element={<PrivateRoute token={token}><Lobby/></PrivateRoute>}/><Route path="*" element={<Navigate to="/" replace/>}/></Routes></motion.div></AnimatePresence>;}
function App(){const{token,authReady,initialize}=useAuthStore();useEffect(()=>initialize(),[initialize]);if(!authReady)return <main className="auth-wait"><div className="eyebrow">GAMEVERSE</div><p>Restoring your player session…</p></main>;return <AnimatedRoutes token={token}/>;}

createRoot(document.getElementById('root')).render(<BrowserRouter><App/></BrowserRouter>);


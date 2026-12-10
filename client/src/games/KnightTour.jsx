import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuthStore } from '../authStore.js';
import { getAvailableTourMoves, getKnightMoves, generatePuzzle, findHint, isLegalTourMove, isTourComplete, isTourExpired, undoTourPath, validateTourPath } from './knightsTourEngine.js';
import './knightsTour.css';

const LEVELS = [
  { id: 'beginner', label: 'Beginner', size: 4, objective: 'Visit 8 marked target squares. A partial tour to get your bearings.', time: '10 min' },
  { id: 'intermediate', label: 'Intermediate', size: 5, objective: 'Visit all 25 squares exactly once. Complete the full tour.', time: '15 min' },
  { id: 'advanced', label: 'Advanced', size: 6, objective: 'Visit all 36 squares exactly once. Plan every jump.', time: '20 min' },
];
const TUTORIAL = [
  ['Meet the knight', 'The knight moves in an L: two squares in one direction, then one square sideways. It can jump over pieces and squares. Tap any blue square to try a legal move.'],
  ['Legal L-shaped moves', 'From each square, the knight has up to eight destinations. The blue dots show the legal moves from your current square. Edges of the board limit your options.'],
  ['Track your trail', 'Every landing is numbered. Green squares are already visited, and you cannot land on them again. Look ahead before choosing a path.'],
  ['Targets and open squares', 'In the beginner challenge, gold marks the eight target squares. In a full tour, every square must be visited exactly once.'],
  ['Complete the tour', 'Visit every required square without repeating one. A tour is a sequence of valid L-shaped moves that covers the objective. Ready to begin?'],
];

function TourBoard({ size, path, targets, hint, invalid, disabled, showLegal = false, onSelect, tutorial = false }) {
  const current = path.at(-1);
  const legal = useMemo(() => new Set(disabled && !showLegal ? [] : getKnightMoves(current, size).filter(s => !path.includes(s))), [current, disabled, path, showLegal, size]);
  return <div className="kt-board" style={{ '--kt-size': size }} role="grid" aria-label={`${size} by ${size} Knight's Tour board`}>
    {Array.from({ length: size * size }, (_, square) => {
      const row = Math.floor(square / size), col = square % size, order = path.indexOf(square), visited = order >= 0;
      const classes = ['kt-square', (row + col) % 2 ? 'dark' : 'light'];
      if (targets?.has(square)) classes.push('target');
      if (visited) classes.push('visited');
      if (square === path[0]) classes.push('start');
      if (square === current) classes.push('current');
      if (legal.has(square)) classes.push('legal');
      if (square === hint) classes.push('hinted');
      if (square === invalid) classes.push('invalid');
      return <button key={square} type="button" role="gridcell" aria-label={`Row ${size-row}, column ${String.fromCharCode(65+col)}${visited ? `, move ${order+1}` : ''}${legal.has(square) ? ', legal move' : ''}${targets?.has(square) ? ', target' : ''}`} className={classes.join(' ')} onClick={() => onSelect(square)} disabled={disabled}>
        {visited && <span className="kt-number">{order + 1}</span>}
        {targets?.has(square) && !visited && <span className="kt-target-mark">✦</span>}
        {legal.has(square) && <span className="kt-legal-dot"/>}
        {square === current && <span className="kt-knight">♞</span>}
      </button>;
    })}
  </div>;
}

function StartBoard({ size, selected, onSelect }) {
  return <div className="kt-start-board" style={{ '--kt-size': size }} role="grid" aria-label={`Choose a starting square on the ${size} by ${size} board`}>
    {Array.from({ length: size * size }, (_, square) => {
      const row = Math.floor(square / size), col = square % size;
      const coordinate = `${String.fromCharCode(65 + col)}${size - row}`;
      return <button key={square} type="button" role="gridcell" aria-label={`Start at ${coordinate}`} className={`${(row + col) % 2 ? 'dark' : 'light'}${selected === square ? ' selected' : ''}`} onMouseEnter={() => onSelect(square, false)} onFocus={() => onSelect(square, false)} onClick={() => onSelect(square, true)}>
        <small>{coordinate}</small>{selected === square && <span aria-hidden="true">♞</span>}
      </button>;
    })}
  </div>;
}

function TourResultCard({ screen, level, seconds, path, puzzle, hints, score, difficulty, startChallenge, setScreen }) {
  const victory = screen === 'result';
  return <motion.section className={`kt-result-card ${victory ? 'victory' : 'defeat'} ${victory ? '' : 'kt-inline-result'}`} initial={{opacity:0,y:18,scale:.98}} animate={{opacity:1,y:0,scale:1}}>
    <span className="kt-result-icon">{victory?'♞':'↻'}</span>
    <div className="kt-eyebrow">{victory?'TOUR COMPLETE':'RUN ENDED'} · {level.label.toUpperCase()}</div>
    <h2>{victory?'Every square. Your path.':'The route runs out.'}</h2>
    <p>{victory?'A sharp tour, planned one jump at a time.':'Your final board position is still shown beside this result.'}</p>
    {victory&&<div className="kt-result-stats"><div><span>TIME</span><b>{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</b></div><div><span>MOVES</span><b>{Math.max(0,path.length-1)}</b></div><div><span>HINTS</span><b>{hints}</b></div><div><span>SCORE</span><b>{score}</b></div></div>}
    <div className="kt-final-path"><span>FINAL NUMBERED PATH</span><div>{path.map((square,i)=><b key={square}>{i+1}. {String.fromCharCode(65+square%puzzle.size)}{puzzle.size-Math.floor(square/puzzle.size)}</b>)}</div></div>
    <div className="kt-result-actions"><button className="kt-quiet" onClick={()=>setScreen('levels')}>Difficulty selection</button><button className="kt-primary" onClick={()=>setScreen('levels')}>Replay · choose starting square ↗</button></div>
  </motion.section>;
}

export default function KnightTour() {
  const { user, token } = useAuthStore(); const navigate = useNavigate();
  const allowTourBackRef = useRef(false);
  const [screen, setScreen] = useState('intro'); const [tutorialStep, setTutorialStep] = useState(0); const [practicePath, setPracticePath] = useState([12]);
  const [difficulty, setDifficulty] = useState('beginner'); const [puzzle, setPuzzle] = useState(null); const [path, setPath] = useState([]);
  const [selectedStart, setSelectedStart] = useState(null); const [startError, setStartError] = useState('');
  const [seconds, setSeconds] = useState(0); const [paused, setPaused] = useState(false); const [hints, setHints] = useState(0); const [hint, setHint] = useState(null); const [invalid, setInvalid] = useState(null); const [saved, setSaved] = useState(false);
  const level = LEVELS.find(item => item.id === difficulty); const targetSet = useMemo(() => puzzle?.targets ? new Set(puzzle.targets) : null, [puzzle]);
  const goalCount = level?.id === 'beginner' ? 8 : level?.size ** 2;
  const targetVisited = targetSet ? path.filter(square => targetSet.has(square)).length : path.length;
  const completed = Boolean(path.length && puzzle && isTourComplete(puzzle.size, path, targetSet));
  const legalMoves = puzzle && path.length ? getAvailableTourMoves(puzzle.size, path.at(-1), path) : [];
  const duration = level?.id === 'beginner' ? 600 : level?.id === 'intermediate' ? 900 : 1200;
  const score = Math.max(0, Math.round((goalCount * 100 + Math.max(0, duration - seconds) * 2) / (1 + hints * .18)));

  useEffect(() => {
    if (screen !== 'challenge' || paused || completed) return;
    const timer = window.setInterval(() => setSeconds(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [screen, paused, completed]);
  useEffect(() => { if (screen === 'challenge' && !completed && isTourExpired(seconds, duration)) setScreen('failed'); }, [screen, seconds, duration, completed]);
  useEffect(() => {
    if (screen !== 'challenge' || !path.length) return;
    if (completed) setScreen('result');
    else if (getAvailableTourMoves(puzzle.size, path.at(-1), path).length === 0) setScreen('failed');
  }, [path, puzzle, targetSet, completed, screen]);
  useEffect(() => {
    if (!['result', 'failed'].includes(screen) || saved || !token || !puzzle || !validateTourPath(puzzle.size, path)) return;
    setSaved(true);
    fetch(`${import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:4000/api')}/games/knights-tour/result`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ difficulty, boardSize: puzzle.size, completed: screen === 'result', completionTime: seconds, totalMoves: Math.max(0, path.length - 1), hintsUsed: hints, score, path, targetSquares: puzzle.targets || [] }) }).catch(() => setSaved(false));
  }, [screen, saved, token, difficulty, puzzle, seconds, path, hints, score]);

  function startChallenge(selected = difficulty, startSquare = null) {
    const generated = generatePuzzle(selected, startSquare);
    if (!generated) { setSelectedStart(startSquare); setStartError('That square cannot start a complete tour on this board. Choose another square.'); return; }
    setDifficulty(selected); setPuzzle(generated); setPath([generated.start]); setSeconds(0); setHints(0); setHint(null); setInvalid(null); setPaused(false); setSaved(false); setStartError(''); setScreen('challenge');
  }
  function chooseStart(square, launch) { setSelectedStart(square); if (launch) { setStartError(''); startChallenge(difficulty, square); } }
  function move(square) {
    if (paused || screen !== 'challenge' || completed) return;
    if (!isLegalTourMove(puzzle.size, path.at(-1), square, new Set(path))) {
      setInvalid(square); window.setTimeout(() => setInvalid(null), 650); return;
    }
    setPath(value => [...value, square]); setHint(null); setInvalid(null);
  }
  function undo() { if (path.length > 1 && !paused) { setPath(undoTourPath(path)); setHint(null); setScreen('challenge'); } }
  function useHint() { if (!paused) { const suggested = findHint(puzzle.size, path.at(-1), new Set(path), targetSet); if (suggested !== null) { setHint(suggested); setHints(value => value + 1); } } }
  function exit() { if (window.confirm('Exit this tour? Your current run will be lost.')) { setScreen('intro'); setPuzzle(null); setPath([]); } }
  function backToIntro() { setScreen('intro'); setPuzzle(null); setPath([]); }

  useEffect(() => {
    if (screen !== 'challenge') return;
    const guardedUrl = window.location.href;
    window.history.pushState({ gameverseTourGuard: true }, '', guardedUrl);
    const message = 'Leave this active Knight’s Tour? Your current run will be lost.';
    const beforeUnload = event => { event.preventDefault(); event.returnValue = ''; };
    const onBack = () => {
      if (allowTourBackRef.current) { allowTourBackRef.current = false; return; }
      if (window.location.href !== guardedUrl) window.history.pushState({ gameverseTourGuard: true }, '', guardedUrl);
      if (window.confirm(message)) { allowTourBackRef.current = true; window.history.back(); }
    };
    const onLink = event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const target = new URL(anchor.href, window.location.href);
      if (target.href === window.location.href) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation?.();
      if (window.confirm(message)) navigate(`${target.pathname}${target.search}${target.hash}`);
    };
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('popstate', onBack);
    document.addEventListener('click', onLink, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); window.removeEventListener('popstate', onBack); document.removeEventListener('click', onLink, true); };
  }, [screen, navigate]);

  return <main className="kt-page">
    <header className="kt-nav"><Link className="kt-brand" to="/games">GAME<span>VERSE</span></Link><Link className="kt-ranking-link" to="/games/knights-tour/rankings">Knight’s Tour rankings ↗</Link><Link className="kt-ranking-link" to="/games/knights-tour/guide">How to play ↗</Link><div><span className="kt-player">{user?.username}</span><button className="kt-quiet" onClick={() => screen === 'challenge' ? exit() : navigate('/games')}>← {screen === 'challenge' ? 'Exit tour' : 'All games'}</button></div></header>
    <AnimatePresence mode="wait">
      {screen === 'intro' && <motion.section key="intro" className="kt-intro" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-12}}>
        <div className="kt-eyebrow"><i/> SOLO STRATEGY · WORLD 02</div><h1>Knight’s <em>Tour</em></h1><p className="kt-lead">Master the knight. Explore every square. Complete the tour.</p>
        <div className="kt-preview"><div className="kt-preview-board">{Array.from({length:36},(_,i)=><i key={i} className={(Math.floor(i/6)+i%6)%2?'':'pale'}/>)}</div><span className="kt-preview-piece">♞</span><span className="kt-preview-orbit orbit-a"/><span className="kt-preview-orbit orbit-b"/><div className="kt-preview-stats"><b>ONE KNIGHT</b><b>NO REPEATS</b><b>EVERY MOVE COUNTS</b></div></div>
        <div className="kt-mode-grid"><button className="kt-mode-card tutorial-card" onClick={() => {setTutorialStep(0);setPracticePath([12]);setScreen('tutorial');}}><span className="kt-mode-number">01 / LEARN</span><span className="kt-mode-icon">⌘</span><h2>Guided tour</h2><p>Learn the L-shaped jump, practice legal moves, and map your route.</p><span className="kt-card-link">Start learning ↗</span></button><button className="kt-mode-card challenge-card" onClick={() => setScreen('levels')}><span className="kt-mode-number">02 / CHALLENGE</span><span className="kt-mode-icon">♞</span><h2>Start challenge</h2><p>Choose your board size and see how far your strategy can take you.</p><span className="kt-card-link">Choose difficulty ↗</span></button></div>
        <div className="kt-solo-note"><span>✦</span> SOLO MODE <i/> YOUR RUNS ARE SAVED TO YOUR PLAYER HISTORY</div>
      </motion.section>}
      {screen === 'levels' && <motion.section key="levels" className="kt-levels" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-12}}><button className="kt-back" onClick={backToIntro}>← Back to Knight’s Tour</button><div className="kt-eyebrow"><i/> SELECT YOUR ARENA</div><h1>Pick a <em>challenge.</em></h1><p className="kt-lead">Choose a difficulty, then place the knight on your preferred starting square.</p><div className="kt-level-grid">{LEVELS.map((item,index)=><button className={`kt-level-card kt-level-${item.id}`} key={item.id} onClick={() => {setDifficulty(item.id);setSelectedStart(null);setStartError('');setScreen('start');}}><span className="kt-mode-number">0{index+1} / {item.size}×{item.size}</span><div className="kt-level-art">{item.size}×{item.size}<span>♞</span></div><span className="kt-eyebrow">{item.id==='beginner'?'PARTIAL TOUR':'COMPLETE TOUR'} · {item.time.toUpperCase()}</span><h2>{item.label}</h2><p>{item.objective}</p><span className="kt-card-link">Choose starting square ↗</span></button>)}</div></motion.section>}
      {screen === 'start' && <motion.section key="start" className="kt-start-screen" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-12}}><button className="kt-back" onClick={()=>{setStartError('');setScreen('levels');}}>← Back to difficulty</button><div className="kt-eyebrow"><i/> {level.label.toUpperCase()} · {level.size}×{level.size}</div><h1>Place your <em>knight.</em></h1><p className="kt-lead">Choose any square to begin. We’ll check that your chosen start has a valid route before the challenge begins.</p><div className="kt-start-layout"><div className="kt-board-column"><StartBoard size={level.size} selected={selectedStart} onSelect={chooseStart}/><div className="kt-board-legend"><span><i className="target-key"/> Selected starting square</span></div></div><aside className="kt-info-card kt-start-info"><div className="kt-eyebrow">YOUR STARTING POSITION</div><h2>{selectedStart===null?'Choose a square':`${String.fromCharCode(65+selectedStart%level.size)}${level.size-Math.floor(selectedStart/level.size)}`}</h2><p>Click a square to place the knight and start your run. Some squares may not support a complete tour on every board size.</p>{startError&&<p className="kt-start-error" role="alert">{startError}</p>}<button className="kt-primary" disabled={selectedStart===null} onClick={()=>startChallenge(difficulty,selectedStart)}>Start from this square ↗</button></aside></div></motion.section>}
      {screen === 'tutorial' && <motion.section key="tutorial" className="kt-tutorial" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-12}}><div className="kt-eyebrow"><i/> GUIDED TOUR · STEP 0{tutorialStep+1} OF 05</div><div className="kt-tutorial-layout"><div className="kt-tutorial-copy"><h1>{TUTORIAL[tutorialStep][0]}</h1><p>{TUTORIAL[tutorialStep][1]}</p><div className="kt-tutorial-progress">{TUTORIAL.map((_,i)=><i key={i} className={i<=tutorialStep?'active':''}/>)}</div><div className="kt-tutorial-actions"><button className="kt-quiet" onClick={backToIntro}>Exit tutorial</button><button className="kt-quiet" disabled={!tutorialStep} onClick={()=>setTutorialStep(i=>i-1)}>← Back</button><button className="kt-primary" onClick={()=>tutorialStep===TUTORIAL.length-1?setScreen('levels'):setTutorialStep(i=>i+1)}>{tutorialStep===TUTORIAL.length-1?'Choose a challenge':'Continue →'}</button></div><button className="kt-skip" onClick={()=>setScreen('levels')}>Skip tutorial</button></div><div className="kt-practice"><TourBoard size={5} path={practicePath} disabled={false} tutorial onSelect={square=>{if(isLegalTourMove(5,practicePath.at(-1),square,new Set(practicePath)))setPracticePath(p=>[...p,square]);else {setPracticePath([12]);}}}/><p>Tap a blue square to practice. <button onClick={()=>setPracticePath([12])}>Reset board</button></p></div></div></motion.section>}
      {(screen === 'challenge' || screen === 'result' || screen === 'failed') && puzzle && <motion.section key="game" className="kt-game" initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-12}}>
        <div className="kt-game-head"><div><div className="kt-eyebrow"><i/> SOLO ARENA · {level.label.toUpperCase()}</div><h1>Knight’s <em>Tour</em></h1></div><button className="kt-quiet" onClick={exit}>Exit challenge</button></div>
        <div className="kt-play-layout"><div className="kt-board-column"><div className="kt-board-top"><span><b>{level.label}</b> · {puzzle.size}×{puzzle.size}</span><span>{targetSet?'PARTIAL TOUR':'COMPLETE TOUR'}</span></div><TourBoard size={puzzle.size} path={path} targets={targetSet} hint={hint} invalid={invalid} disabled={screen!=='challenge'||paused} showLegal={screen==='failed'} onSelect={move}/><div className="kt-board-legend"><span><i className="visited-key"/> Visited</span><span><i className="legal-key"/> Legal moves</span>{targetSet&&<span><i className="target-key"/> Targets</span>}</div></div>
          <aside className="kt-side">{screen==='failed'&&<AnimatePresence><TourResultCard screen={screen} level={level} seconds={seconds} path={path} puzzle={puzzle} hints={hints} score={score} difficulty={difficulty} startChallenge={startChallenge} setScreen={setScreen}/></AnimatePresence>}<section className="kt-info-card"><div className="kt-eyebrow">YOUR RUN</div><div className="kt-timer"><span>TIME</span><b>{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</b><small>{String(Math.floor(Math.max(0,duration-seconds)/60)).padStart(2,'0')}:{String(Math.max(0,duration-seconds)%60).padStart(2,'0')} remaining</small></div><div className="kt-metrics"><div><span>MOVES</span><b>{Math.max(0,path.length-1)}</b></div><div><span>VISITED</span><b>{targetVisited}<small> / {goalCount}</small></b></div><div><span>REMAINING</span><b>{Math.max(0,goalCount-targetVisited)}</b></div></div><div className="kt-progress-label"><span>TOUR PROGRESS</span><b>{Math.round(targetVisited/goalCount*100)}%</b></div><div className="kt-progress"><i style={{width:`${targetVisited/goalCount*100}%`}}/></div></section>
            <section className="kt-info-card kt-objective"><div className="kt-eyebrow">OBJECTIVE</div><h3>{level.objective}</h3><p>{legalMoves.length} legal move{legalMoves.length===1?'':'s'} from here</p>{hint!==null&&<div className="kt-hint-copy">Hint: try {String.fromCharCode(65+hint%puzzle.size)}{puzzle.size-Math.floor(hint/puzzle.size)} next.</div>}</section>
            <section className="kt-controls"><button onClick={undo} disabled={path.length<2||paused||screen!=='challenge'}>↶ <span>Undo</span></button><button onClick={useHint} disabled={paused||screen!=='challenge'}>✦ <span>Hint · {hints}</span></button><button onClick={()=>setPaused(value=>!value)} disabled={screen!=='challenge'}>{paused?'▶':'Ⅱ'} <span>{paused?'Resume':'Pause'}</span></button><button onClick={()=>startChallenge(difficulty,puzzle.start)}>↻ <span>Restart</span></button></section>
          </aside>
        </div>
        {paused&&screen==='challenge'&&<div className="kt-pause-overlay"><div><span>Ⅱ</span><h2>Tour paused</h2><p>Your timer is on hold. Ready for the next move?</p><button className="kt-primary" onClick={()=>setPaused(false)}>Resume tour</button></div></div>}
        <AnimatePresence>{screen==='result'&&<motion.div className="kt-result-overlay" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}><TourResultCard screen={screen} level={level} seconds={seconds} path={path} puzzle={puzzle} hints={hints} score={score} difficulty={difficulty} startChallenge={startChallenge} setScreen={setScreen}/></motion.div>}</AnimatePresence>
      </motion.section>}
    </AnimatePresence>
  </main>;
}

export function KnightTourLeaderboard() {
  const { user } = useAuthStore();
  const [difficulty, setDifficulty] = useState('beginner');
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    const apiBase = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:4000/api');
    fetch(`${apiBase}/games/leaderboard/knights-tour?difficulty=${difficulty}`)
      .then(async response => { const result = await response.json().catch(() => ({})); if (!response.ok) throw new Error(result.message || 'Could not load rankings.'); return result.data; })
      .then(data => { if (active) setPlayers(data.players || []); })
      .catch(reason => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [difficulty]);
  return <main className="kt-page"><header className="kt-nav"><Link className="kt-brand" to="/games">GAME<span>VERSE</span></Link><Link className="kt-ranking-link" to="/games/knights-tour">← Knight’s Tour</Link><span className="kt-player">{user?.username}</span></header>
    <section className="kt-rank-page"><div className="kt-eyebrow"><i/> SOLO ARENA · PLAYER RANKINGS</div><h1>Climb the <em>tour.</em></h1><p className="kt-lead">Rankings count completed wins separately for each difficulty.</p>
      <div className="kt-rank-tabs" role="tablist" aria-label="Knight’s Tour difficulty rankings">{LEVELS.map(level=><button key={level.id} role="tab" aria-selected={difficulty===level.id} className={difficulty===level.id?'active':''} onClick={()=>setDifficulty(level.id)}>{level.label}<small>{level.size}×{level.size}</small></button>)}</div>
      <section className="kt-rank-card"><div className="kt-rank-heading"><span>RANK / PLAYER</span><span>WINS · {difficulty.toUpperCase()}</span></div>
        {loading?<p className="kt-rank-message">Loading rankings…</p>:error?<p className="kt-rank-message error" role="alert">{error}</p>:players.length?players.map(player=><div className={`kt-rank-row ${player.id===user?.id?'current-player':''}`} key={player.id}><div><b className="kt-rank-number">{String(player.rank).padStart(2,'0')}</b><span className="kt-rank-avatar">{player.avatar?<img src={player.avatar} alt=""/>:player.username.slice(0,1).toUpperCase()}</span><strong>{player.username}{player.id===user?.id?' · You':''}</strong></div><b className="kt-rank-wins">{player.wins}</b></div>):<p className="kt-rank-message">No {difficulty} wins yet. Be the first to claim the top spot.</p>}
      </section>
      <Link className="kt-back" to="/games/knights-tour">← Back to Knight’s Tour</Link>
    </section>
  </main>;
}

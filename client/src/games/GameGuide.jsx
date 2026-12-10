import { Link, useParams } from 'react-router-dom';
import { useAuthStore } from '../authStore.js';
import './gameGuide.css';

const guides = {
  chess: {
    number: '01', name: 'Chess', category: 'TACTICAL STRATEGY', status: 'PLAYABLE',
    intro: 'Outmaneuver your rival. Protect your king. Make the position yours.',
    goal: 'Checkmate the opposing king: attack it so it is in check and has no legal escape.',
    steps: [
      ['Take turns', 'White moves first. Players alternate one move at a time. You cannot leave your own king in check.'],
      ['Know your pieces', 'Pawns move forward and capture diagonally. Rooks travel in straight lines, bishops diagonally, and queens combine both. Knights jump in an L shape. Kings move one square.'],
      ['Use special moves', 'Castle to protect your king when the path is clear and neither the king nor rook has moved. Pawns may capture en passant in the right position and promote on the far rank.'],
      ['Win or draw', 'Checkmate wins. Stalemate, repetition, insufficient material, and other official draw conditions can end the game level.'],
    ],
    tips: ['Develop pieces toward useful squares.', 'Keep your king safe and look for checks, captures, and threats before moving.', 'Use the game controls to flip the board, undo a bot turn, offer a draw, or resign.'],
    action: { label: 'Open Chess', to: '/games/chess' },
  },
  'knights-tour': {
    number: '02', name: 'Knight’s Tour', category: 'PUZZLE / SOLO STRATEGY', status: 'PLAYABLE',
    intro: 'Guide one knight across the board. Cover the objective without revisiting a square.',
    goal: 'Begin by choosing your starting square. Beginner asks for eight marked targets on a 4×4 board; Intermediate covers all 25 squares on 5×5; Advanced covers all 36 on 6×6.',
    steps: [
      ['Move in an L', 'A knight travels two squares along one axis and one along the other. It jumps over intervening squares.'],
      ['Choose any starting square', 'Select a square on the start board. GameVerse checks that your selected start has a valid route before the challenge begins.'],
      ['Plan your route', 'Tap a highlighted legal destination. Each square can be visited only once. Number labels show the order of your path; green marks visited squares and blue dots show legal moves.'],
      ['Finish the tour', 'Reach all eight target squares on Beginner, or visit every square once on Intermediate and Advanced. A run ends if no legal move remains or its timer expires.'],
    ],
    tips: ['Look for squares with few exits before you move.', 'Use Undo to step back, Hint to reveal a suggested next square, and Pause when needed.', 'Your result records time, moves, hints, and score.'],
    action: { label: 'Start Knight’s Tour', to: '/games/knights-tour' },
  },
  'blind-gomoku': {
    number: '03', name: 'Blind Gomoku', category: 'HIDDEN-OWNERSHIP STRATEGY', status: 'PLAYABLE',
    intro: 'Build five in a row while remembering which stones are yours.',
    goal: 'Connect five or more stones you own horizontally, vertically, or diagonally. Ownership stays hidden on both screens until the match ends.',
    steps: [
      ['Pick a board and mode', 'Choose 9×9, 13×13, or 15×15; select a bot, quick match, or private room; then choose a timer or casual untimed play.'],
      ['Choose a colour once', 'The opening player selects the visible stone colour for the match. Every stone after that uses that same colour, so appearance never tells you who placed it.'],
      ['Place and remember', 'On your turn, place a stone on any empty intersection. Players alternate turns; occupied points cannot be used again. Keep track of your own placements.'],
      ['Claim the line', 'The server checks the hidden owners for five or more connected stones. If the board fills without a line, the match is a draw. Ownership is revealed after the result.'],
    ],
    tips: ['Remember positions rather than trying to infer ownership from stone appearance.', 'Watch both open-ended lines and immediate threats.', 'In a private match, share the room code with your friend.'],
    action: { label: 'Enter Blind Gomoku', to: '/games/blind-gomoku' },
  },
  montage: {
    number: '04', name: 'Montage Memory', category: 'VISUAL MEMORY / MULTIPLAYER', status: 'PLAYABLE',
    intro: 'A face appears, then disappears. Decide whether you have seen that exact portrait before.',
    goal: 'Score more correct answers than your rival by identifying each portrait as New or Repeated. Repeated means the same portrait appeared earlier in the current match.',
    steps: [
      ['Choose a challenge', 'Beginner uses 10 distinct adult portraits and 5 repeats (15 rounds). Intermediate uses all 13 available portraits with 10 repeats (23 rounds). Advanced uses all 13 with 13 repeats (26 rounds). Intermediate and Advanced also offer shorter match lengths.'],
      ['Watch the portrait', 'Each portrait flashes for 3 seconds on Beginner, 2 seconds on Intermediate, or 1 second on Advanced. The same portrait image is reused whenever it returns.'],
      ['Answer New or Repeated', 'Choose while the portrait is visible or during the short response window afterward. A New portrait has not appeared earlier in this match; a Repeated portrait has. You may answer only once per round.'],
      ['Earn points and win', 'Correct answers earn points, with extra points for quick responses and streaks. Missed or incorrect answers do not score. The player with the higher final score wins; equal scores are a draw.'],
      ['Choose an arena', 'Play against the memory engine, find an online rival with the same settings, or create a private room and share its invite code. Both private-room players must mark themselves ready.'],
    ],
    tips: ['Focus on distinguishing details such as hair, clothing, and face shape.', 'Say the portrait’s identity to yourself as it flashes to help anchor it in memory.', 'Your completed match and per-difficulty win are saved to your GameVerse record.'],
    action: { label: 'Play Montage Memory', to: '/games/montage' },
  },
  ludo: {
    number: '05', name: 'Ludo', category: 'SOCIAL STRATEGY', status: 'IN DEVELOPMENT',
    intro: 'A little luck. A lot of rivalry. Race your crew to the finish.',
    goal: 'The GameVerse Ludo rules and controls are still being developed, so this guide does not present unimplemented rules as playable.',
    steps: [['What to expect', 'Ludo is planned as a social race game. The exact turn flow, player count, dice rules, and win conditions will be published when the GameVerse version is ready.']],
    tips: ['Check back when Ludo is marked Live for the complete, game-specific rules.'],
  },
  mindgrid: {
    number: '06', name: 'Mindgrid', category: 'LOGIC & MEMORY', status: 'IN DEVELOPMENT',
    intro: 'Spot the pattern before the clock spots you.',
    goal: 'The puzzle rules, scoring, and controls for Mindgrid have not been implemented yet.',
    steps: [['What to expect', 'Mindgrid is planned as a timed pattern-recognition challenge. GameVerse will publish its exact objective and controls before launch.']],
    tips: ['This world is still in development; its guide will grow with the game.'],
  },
  'shadow-table': {
    number: '07', name: 'Shadow Table', category: 'SOCIAL DEDUCTION', status: 'IN DEVELOPMENT',
    intro: 'Trust is a move. Deception is a strategy.',
    goal: 'Shadow Table’s roles, round structure, and win conditions are still being designed.',
    steps: [['What to expect', 'This is planned as a social deduction game. The exact rules will be documented here once the playable version is defined.']],
    tips: ['The current description is a theme preview, not a complete ruleset.'],
  },
};

export function GameGuideLink({ gameId, className = '' }) {
  return <Link className={`game-guide-link ${className}`} to={`/games/${gameId}/guide`}>How to play <span>↗</span></Link>;
}

export default function GameGuide() {
  const { gameId } = useParams(); const { user } = useAuthStore(); const guide = guides[gameId];
  if (!guide) return <main className="game-guide-page"><Link to="/games">← All games</Link><h1>Guide not found.</h1></main>;
  return <main className="game-guide-page"><header className="gg-nav"><Link className="gg-brand" to="/games">GAME<span>VERSE</span></Link><nav><Link to="/games">All games</Link>{user&&<span>{user.username}</span>}</nav></header><article className="gg-content"><Link className="gg-back" to={guide.action?.to||'/games'}>← {guide.action?'Back to the game':'All games'}</Link><div className="gg-kicker">WORLD {guide.number} · {guide.category}</div><div className={`gg-status ${guide.status==='PLAYABLE'?'live':''}`}>{guide.status}</div><h1>How to play<br/><em>{guide.name}.</em></h1><p className="gg-lead">{guide.intro}</p><section className="gg-objective"><div className="gg-kicker">THE OBJECTIVE</div><p>{guide.goal}</p></section><section className="gg-rules"><div className="gg-kicker">THE RULES, STEP BY STEP</div>{guide.steps.map(([title,body],index)=><article key={title}><span>{String(index+1).padStart(2,'0')}</span><div><h2>{title}</h2><p>{body}</p></div></article>)}</section><section className="gg-tips"><div className="gg-kicker">QUICK TIPS</div><ul>{guide.tips.map(tip=><li key={tip}>{tip}</li>)}</ul></section><div className="gg-footer">{guide.action?<Link className="gg-play" to={guide.action.to}>{guide.action.label} <b>↗</b></Link>:<Link className="gg-play gg-disabled" to="/games">Explore playable games <b>↗</b></Link>}<Link className="gg-all-games" to="/games">All worlds ↑</Link></div></article></main>;
}

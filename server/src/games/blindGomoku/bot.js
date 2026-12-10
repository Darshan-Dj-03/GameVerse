import { findWinningLine, STONE_COLORS } from './engine.js';

function candidates(match) {
  const moves = new Map();
  const center = Math.floor(match.boardSize / 2);
  if (!match.moveHistory.length) return [{ row: center, col: center }];
  for (const stone of match.moveHistory) {
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      const row = stone.row + dr, col = stone.col + dc;
      if (row >= 0 && col >= 0 && row < match.boardSize && col < match.boardSize && !match.board[row][col]) moves.set(`${row}:${col}`, { row, col });
    }
  }
  return [...moves.values()];
}

function threatScore(board, row, col, playerId) {
  const directions = [[0,1],[1,0],[1,1],[1,-1]];
  let total = 0;
  for (const [dr, dc] of directions) {
    let count = 1, open = 0;
    for (const sign of [-1, 1]) {
      let r = row + dr * sign, c = col + dc * sign;
      while (r >= 0 && c >= 0 && r < board.length && c < board.length && board[r][c]?.ownerId === playerId) { count++; r += dr * sign; c += dc * sign; }
      if (r >= 0 && c >= 0 && r < board.length && c < board.length && !board[r][c]) open++;
    }
    if (count >= 5) total += 1_000_000;
    else if (count === 4) total += open === 2 ? 90_000 : open === 1 ? 14_000 : 0;
    else if (count === 3) total += open === 2 ? 7_000 : open === 1 ? 850 : 0;
    else if (count === 2) total += open === 2 ? 520 : open === 1 ? 70 : 0;
    else total += open * 4;
  }
  return total;
}

function rankMoves(match, playerId) {
  const opponentId = match.players.find(player => player.id !== playerId).id;
  return candidates(match).map(move => {
    match.board[move.row][move.col] = { ...move, ownerId: playerId };
    const attack = findWinningLine(match.board, move.row, move.col, playerId) ? 1_000_000 : threatScore(match.board, move.row, move.col, playerId);
    match.board[move.row][move.col] = { ...move, ownerId: opponentId };
    const block = findWinningLine(match.board, move.row, move.col, opponentId) ? 900_000 : threatScore(match.board, move.row, move.col, opponentId);
    match.board[move.row][move.col] = null;
    return { ...move, score: attack * 1.12 + block * 1.08 + Math.random() * 0.5 };
  }).sort((a, b) => b.score - a.score);
}

function minimax(match, playerId, depth, maximizing) {
  const opponentId = match.players.find(player => player.id !== playerId).id;
  const currentId = maximizing ? playerId : opponentId;
  const moves = rankMoves(match, currentId).slice(0, depth > 1 ? 9 : 12);
  if (!depth || !moves.length) return { score: 0, move: null };
  let best = { score: maximizing ? -Infinity : Infinity, move: null };
  for (const move of moves) {
    match.board[move.row][move.col] = { ...move, ownerId: currentId };
    const won = Boolean(findWinningLine(match.board, move.row, move.col, currentId));
    const score = won ? (maximizing ? 1_000_000 + depth : -1_000_000 - depth) : depth === 1 ? threatScore(match.board, move.row, move.col, playerId) - threatScore(match.board, move.row, move.col, opponentId) : minimax(match, playerId, depth - 1, !maximizing).score;
    match.board[move.row][move.col] = null;
    if ((maximizing && score > best.score) || (!maximizing && score < best.score)) best = { score, move };
  }
  return best;
}

export function chooseGomokuBotMove(match, botId, difficulty = 'intermediate') {
  const ranked = rankMoves(match, botId);
  if (!ranked.length) return null;
  let move;
  if (difficulty === 'beginner') {
    const wins = ranked.filter(candidate => {
      match.board[candidate.row][candidate.col] = { ...candidate, ownerId: botId };
      const won = Boolean(findWinningLine(match.board, candidate.row, candidate.col, botId));
      match.board[candidate.row][candidate.col] = null;
      return won;
    });
    if (wins.length) move = wins[0];
    else {
      const opponentId = match.players.find(player => player.id !== botId).id;
      const blocks = ranked.filter(candidate => {
        match.board[candidate.row][candidate.col] = { ...candidate, ownerId: opponentId };
        const won = Boolean(findWinningLine(match.board, candidate.row, candidate.col, opponentId));
        match.board[candidate.row][candidate.col] = null;
        return won;
      });
      move = blocks[0] || ranked[Math.floor(Math.random() * Math.min(8, ranked.length))];
    }
  } else if (difficulty === 'expert') move = minimax(match, botId, 2, true).move || ranked[0];
  else move = ranked[0];
  const visibleColor = match.previousVisibleColor || STONE_COLORS[0];
  return { row: move.row, col: move.col, visibleColor };
}


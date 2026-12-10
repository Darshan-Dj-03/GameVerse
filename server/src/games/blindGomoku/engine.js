import { randomUUID } from 'node:crypto';

export const BOARD_SIZES = Object.freeze([9, 13, 15]);
export const STONE_COLORS = Object.freeze(['red', 'blue', 'gold', 'violet']);
export const TIME_CONTROLS = Object.freeze({ bullet: 60, blitz: 180, rapid: 300, casual: 0 });
const DIRECTIONS = [[0, 1, 'horizontal'], [1, 0, 'vertical'], [1, 1, 'diagonal-down'], [1, -1, 'diagonal-up']];

export function createMatch({ players, boardSize = 13, mode = 'private', timeControl = 'casual', id = randomUUID() }) {
  if (!BOARD_SIZES.includes(boardSize)) throw new RangeError('Choose a supported Gomoku board size.');
  if (!Array.isArray(players) || players.length !== 2 || players[0].id === players[1].id) throw new TypeError('Blind Gomoku requires two distinct players.');
  if (!Object.hasOwn(TIME_CONTROLS, timeControl)) throw new RangeError('Choose a supported time control.');
  const now = Date.now();
  return {
    id, boardSize, mode, timeControl, status: 'playing', players: players.map(player => ({ ...player })),
    board: Array.from({ length: boardSize }, () => Array(boardSize).fill(null)),
    currentPlayerId: players[0].id, colorChooserId: players[0].id, previousVisibleColor: null,
    moveHistory: [], winnerId: null, winningLine: [], winningDirection: null, result: null,
    startedAt: now, endedAt: null,
    remainingByPlayer: Object.fromEntries(players.map(player => [player.id, TIME_CONTROLS[timeControl]])), turnStartedAt: now,
  };
}

function countLine(board, row, col, ownerId, dr, dc) {
  const points = [[row, col]];
  for (const sign of [-1, 1]) {
    let r = row + dr * sign, c = col + dc * sign;
    while (r >= 0 && c >= 0 && r < board.length && c < board.length && board[r][c]?.ownerId === ownerId) {
      points.push([r, c]); r += dr * sign; c += dc * sign;
    }
  }
  return points;
}

export function findWinningLine(board, row, col, ownerId) {
  for (const [dr, dc, direction] of DIRECTIONS) {
    const line = countLine(board, row, col, ownerId, dr, dc);
    if (line.length >= 5) return { line, direction };
  }
  return null;
}

export function applyMove(match, { playerId, row, col, visibleColor, now = Date.now() }) {
  if (match.status !== 'playing') return { ok: false, error: 'This match has ended.' };
  if (!match.players.some(player => player.id === playerId)) return { ok: false, error: 'You are not a player in this match.' };
  if (playerId !== match.currentPlayerId) return { ok: false, error: 'Wait for your turn.' };
  let elapsedSeconds = 0;
  if (match.remainingByPlayer[playerId] > 0) {
    elapsedSeconds = Math.floor(Math.max(0, now - match.turnStartedAt) / 1000);
    if (elapsedSeconds >= match.remainingByPlayer[playerId]) {
      endByTimeout(match, now);
      return { ok: false, error: 'Your clock ran out.', ended: true };
    }
    match.remainingByPlayer[playerId] -= elapsed;
    match.turnStartedAt = now;
  }
  if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0 || row >= match.boardSize || col >= match.boardSize) return { ok: false, error: 'Choose an intersection on the board.' };
  if (match.board[row][col]) return { ok: false, error: 'That intersection is already occupied.' };
  if (playerId === match.colorChooserId) {
    if (!match.moveHistory.length) {
      if (!STONE_COLORS.includes(visibleColor)) return { ok: false, error: 'Choose a visible stone colour.' };
      match.chosenVisibleColor = visibleColor;
    } else if (visibleColor !== match.chosenVisibleColor) {
      return { ok: false, error: 'Your chosen colour is locked for this match.' };
    }
  } else if (visibleColor !== match.previousVisibleColor) {
    return { ok: false, error: 'Copy the visible colour from the previous move.' };
  }

  if (match.remainingByPlayer[playerId] > 0) match.remainingByPlayer[playerId] -= elapsedSeconds;

  const stone = { row, col, ownerId: playerId, visibleColor, moveNumber: match.moveHistory.length + 1 };
  match.board[row][col] = stone;
  match.moveHistory.push({ row, col, ownerId: playerId, visibleColor, moveNumber: stone.moveNumber, at: new Date(now) });
  match.previousVisibleColor = visibleColor;
  const winning = findWinningLine(match.board, row, col, playerId);
  if (winning) {
    match.status = 'completed'; match.winnerId = playerId; match.result = 'win';
    match.winningLine = winning.line; match.winningDirection = winning.direction; match.endedAt = now;
  } else if (match.moveHistory.length === match.boardSize ** 2) {
    match.status = 'completed'; match.result = 'draw'; match.endedAt = now;
  } else {
    const next = match.players.find(player => player.id !== playerId);
    match.currentPlayerId = next.id;
    match.turnStartedAt = now;
  }
  return { ok: true, stone, status: match.status, result: match.result };
}

export function getPublicState(match, viewerId = null) {
  const reveal = match.status === 'completed';
  return {
    id: match.id, code: match.code, mode: match.mode, status: match.status,
    boardSize: match.boardSize, timeControl: match.timeControl,
    board: match.board.map(row => row.map(stone => stone && ({
      row: stone.row, col: stone.col, visibleColor: stone.visibleColor, moveNumber: stone.moveNumber,
      ...(reveal ? { ownerId: stone.ownerId, ownerName: match.players.find(player => player.id === stone.ownerId)?.username || 'Player' } : {}),
    }))),
    players: match.players.map(player => ({ id: player.id, username: player.username, connected: player.connected !== false })),
    currentPlayerId: match.currentPlayerId, yourTurn: viewerId ? viewerId === match.currentPlayerId : undefined,
    moveCount: match.moveHistory.length, previousVisibleColor: match.previousVisibleColor,
    clocks: Object.fromEntries(match.players.map(player => [player.id, getRemainingSeconds(match, Date.now(), player.id)])),
    remainingSeconds: getRemainingSeconds(match), winnerId: match.winnerId, result: match.result,
    winningLine: reveal ? match.winningLine : [], winningDirection: reveal ? match.winningDirection : null,
    startedAt: match.startedAt, endedAt: match.endedAt,
  };
}

export function getRemainingSeconds(match, now = Date.now(), playerId = match.currentPlayerId) {
  const remaining = match.remainingByPlayer?.[playerId] || 0;
  if (!remaining || match.status !== 'playing' || playerId !== match.currentPlayerId) return remaining;
  return Math.max(0, remaining - Math.floor(Math.max(0, now - match.turnStartedAt) / 1000));
}

export function endByTimeout(match, now = Date.now()) {
  if (match.status !== 'playing' || !match.remainingByPlayer[match.currentPlayerId] || getRemainingSeconds(match, now) > 0) return false;
  const loserId = match.currentPlayerId;
  match.winnerId = match.players.find(player => player.id !== loserId)?.id || null;
  match.status = 'completed'; match.result = 'timeout'; match.endedAt = now;
  return true;
}

export function finishByResignation(match, playerId, now = Date.now()) {
  if (match.status !== 'playing' || !match.players.some(player => player.id === playerId)) return false;
  match.winnerId = match.players.find(player => player.id !== playerId)?.id || null;
  match.status = 'completed'; match.result = 'resignation'; match.endedAt = now;
  return true;
}


import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMove, createMatch, endByTimeout, findWinningLine, finishByResignation, getPublicState } from '../src/games/blindGomoku/engine.js';
import { chooseGomokuBotMove } from '../src/games/blindGomoku/bot.js';

const players = [{ id: 'p1', username: 'Player One' }, { id: 'p2', username: 'Player Two' }];

test('supports the three board sizes and validates moves and turn order', () => {
  for (const size of [9, 13, 15]) {
    const match = createMatch({ players, boardSize: size, id: `size-${size}` });
    assert.equal(match.board.length, size);
    assert.equal(match.board[0].length, size);
  }
  const match = createMatch({ players, boardSize: 9 });
  assert.equal(applyMove(match, { playerId: 'p1', row: -1, col: 1, visibleColor: 'red' }).ok, false);
  assert.equal(applyMove(match, { playerId: 'p2', row: 0, col: 0, visibleColor: 'red' }).ok, false);
  assert.equal(applyMove(match, { playerId: 'p1', row: 0, col: 0, visibleColor: 'red' }).ok, true);
  assert.equal(applyMove(match, { playerId: 'p2', row: 0, col: 0, visibleColor: 'red' }).ok, false);
});

test('locks the opener-selected colour for the whole match', () => {
  const match = createMatch({ players, boardSize: 9 });
  assert.equal(applyMove(match, { playerId: 'p1', row: 0, col: 0, visibleColor: 'blue' }).ok, true);
  assert.equal(applyMove(match, { playerId: 'p2', row: 0, col: 1, visibleColor: 'red' }).ok, false);
  assert.equal(applyMove(match, { playerId: 'p2', row: 0, col: 1, visibleColor: 'blue' }).ok, true);
  assert.equal(applyMove(match, { playerId: 'p1', row: 0, col: 2, visibleColor: 'gold' }).ok, false);
  assert.equal(applyMove(match, { playerId: 'p1', row: 0, col: 2, visibleColor: 'blue' }).ok, true);
  assert.equal(applyMove(match, { playerId: 'p2', row: 0, col: 3, visibleColor: 'blue' }).ok, true);
});

test('does not expose ownership during a game and reveals it after completion', () => {
  const match = createMatch({ players, boardSize: 9 });
  applyMove(match, { playerId: 'p1', row: 4, col: 4, visibleColor: 'red' });
  for (const playerId of ['p1', 'p2']) {
    const response = getPublicState(match, playerId);
    assert.equal(JSON.stringify(response).includes('ownerId'), false);
    assert.equal(JSON.stringify(response).includes('ownerName'), false);
    assert.equal(response.board[4][4].visibleColor, 'red');
  }
  finishByResignation(match, 'p2');
  const revealed = getPublicState(match, 'p1');
  assert.equal(revealed.board[4][4].ownerId, 'p1');
  assert.equal(revealed.board[4][4].ownerName, 'Player One');
});

test('detects horizontal, vertical, both diagonals, and overlines using actual ownership', () => {
  const cases = [
    { start: [4, 1], step: [0, 1], direction: 'horizontal' },
    { start: [1, 4], step: [1, 0], direction: 'vertical' },
    { start: [1, 1], step: [1, 1], direction: 'diagonal-down' },
    { start: [1, 7], step: [1, -1], direction: 'diagonal-up' },
  ];
  for (const { start, step, direction } of cases) {
    const board = Array.from({ length: 9 }, () => Array(9).fill(null));
    for (let index = 0; index < 6; index++) {
      const row = start[0] + step[0] * index, col = start[1] + step[1] * index;
      board[row][col] = { ownerId: 'p1', visibleColor: index % 2 ? 'red' : 'blue' };
    }
    const winning = findWinningLine(board, start[0] + step[0] * 2, start[1] + step[1] * 2, 'p1');
    assert.equal(winning.direction, direction);
    assert.equal(winning.line.length, 6);
  }
  const board = Array.from({ length: 9 }, () => Array(9).fill(null));
  for (let col = 0; col < 5; col++) board[0][col] = { ownerId: col === 2 ? 'p2' : 'p1', visibleColor: 'blue' };
  assert.equal(findWinningLine(board, 0, 0, 'p1'), null);
});

test('finishes a full board as a draw when there is no ownership line', () => {
  const match = createMatch({ players, boardSize: 9 });
  for (let row = 0; row < 9; row++) for (let col = 0; col < 9; col++) {
    if (row === 8 && col === 8) continue;
    const ownerId = ((row * 7 + col * 11) % 5) < 2 ? 'p1' : 'p2';
    match.board[row][col] = { row, col, ownerId, visibleColor: 'red', moveNumber: match.moveHistory.length + 1 };
    match.moveHistory.push({ row, col, ownerId, visibleColor: 'red', moveNumber: match.moveHistory.length + 1 });
  }
  match.currentPlayerId = 'p1'; match.previousVisibleColor = 'red'; match.chosenVisibleColor = 'red'; match.turnStartedAt = Date.now();
  assert.equal(findWinningLine(match.board, 8, 8, 'p1'), null);
  const result = applyMove(match, { playerId: 'p1', row: 8, col: 8, visibleColor: 'red' });
  assert.equal(result.ok, true);
  assert.equal(match.result, 'draw');
});

test('uses player-specific clocks and ends on timeout or resignation', () => {
  const match = createMatch({ players, boardSize: 9, timeControl: 'bullet' });
  match.turnStartedAt = 1_000;
  assert.equal(endByTimeout(match, 61_000), true);
  assert.equal(match.winnerId, 'p2');
  const second = createMatch({ players, boardSize: 9 });
  assert.equal(finishByResignation(second, 'p1'), true);
  assert.equal(second.winnerId, 'p2');
});

test('all bot levels return a valid move and use the match colour', () => {
  for (const difficulty of ['beginner', 'intermediate', 'expert']) {
    const match = createMatch({ players: [players[0], { id: 'bot:test', username: 'Engine' }], boardSize: 9, mode: 'bot' });
    applyMove(match, { playerId: 'p1', row: 4, col: 4, visibleColor: 'violet' });
    const move = chooseGomokuBotMove(match, 'bot:test', difficulty);
    assert.ok(move);
    assert.equal(move.visibleColor, 'violet');
    assert.equal(match.board[move.row][move.col], null);
  }
});

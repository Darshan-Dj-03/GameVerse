import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { getBotMove } from '../src/games/chess/chessBot.js';

test('chess starts in the standard position and rejects illegal moves', () => {
  const chess = new Chess();
  assert.equal(chess.moves().length, 20);
  assert.throws(() => chess.move({ from: 'e2', to: 'e5' }));
});

test('castling is generated and applied after the path is clear', () => {
  const chess = new Chess();
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6']) chess.move(san);
  assert(chess.moves().includes('O-O'));
  chess.move('O-O');
  assert.equal(chess.get('g1').type, 'k');
  assert.equal(chess.get('f1').type, 'r');
});

test('en passant captures the pawn behind the destination square', () => {
  const chess = new Chess();
  for (const san of ['e4', 'a6', 'e5', 'd5']) chess.move(san);
  const move = chess.move({ from: 'e5', to: 'd6' });
  assert.equal(move.flags.includes('e'), true);
  assert.equal(chess.get('d5'), undefined);
  assert.equal(chess.get('d6').type, 'p');
});

test('promotion accepts a selected piece type', () => {
  const chess = new Chess('8/P7/8/8/8/8/8/k6K w - - 0 1');
  chess.move({ from: 'a7', to: 'a8', promotion: 'n' });
  assert.equal(chess.get('a8').type, 'n');
});

test('checkmate and stalemate are distinguished', () => {
  const mate = new Chess();
  for (const san of ['f3', 'e5', 'g4', 'Qh4#']) mate.move(san);
  assert.equal(mate.isCheckmate(), true);
  const stale = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(stale.isStalemate(), true);
});

test('threefold repetition, fifty-move rule, and insufficient material draws work', () => {
  const repeat = new Chess();
  for (let i=0;i<2;i++) for (const san of ['Nf3','Nf6','Ng1','Ng8']) repeat.move(san);
  assert.equal(repeat.isThreefoldRepetition(), true);
  const fifty = new Chess('8/8/8/8/8/6k1/8/K6R w - - 100 1');
  assert.equal(fifty.isDrawByFiftyMoves(), true);
  const material = new Chess('8/8/8/8/8/6k1/8/K5B1 w - - 0 1');
  assert.equal(material.isInsufficientMaterial(), true);
});

test('bot selects a legal move for each requested difficulty', () => {
  for (const difficulty of ['beginner','intermediate','advanced','expert']) {
    const chess = new Chess();
    const move = getBotMove(chess, difficulty);
    assert(move);
    chess.move(move);
    assert.equal(chess.history().length, 1);
  }
});

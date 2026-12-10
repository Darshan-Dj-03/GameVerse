import test from 'node:test';
import assert from 'node:assert/strict';
import { findHint, generatePuzzle, getAvailableTourMoves, getKnightMoves, isLegalTourMove, isTourComplete, isTourExpired, undoTourPath, validateTourPath } from './knightsTourEngine.js';

test('generates validated routes for all difficulty levels', () => {
  for (const [difficulty, size, visits] of [['beginner', 4, 8], ['intermediate', 5, 25], ['advanced', 6, 36]]) {
    for (let run = 0; run < 3; run++) {
      const puzzle = generatePuzzle(difficulty);
      assert.equal(puzzle.size, size);
      assert.equal(puzzle.validatedRoute.length, visits);
      assert.ok(validateTourPath(size, puzzle.validatedRoute, { targetSquares: puzzle.targets, complete: difficulty !== 'beginner' }));
      if (difficulty === 'beginner') assert.equal(puzzle.targets.length, 8);
    }
  }
});

test('knight movement rejects non L-shaped, off-board, and previously visited destinations', () => {
  assert.deepEqual(new Set(getKnightMoves(0, 5)), new Set([7, 11]));
  assert.equal(isLegalTourMove(5, 0, 7, new Set([0])), true);
  assert.equal(isLegalTourMove(5, 0, 6, new Set([0])), false);
  assert.equal(isLegalTourMove(5, 0, 7, new Set([0, 7])), false);
});

test('hints return an unvisited legal continuation and route validation catches repeats', () => {
  const puzzle = generatePuzzle('intermediate');
  const current = puzzle.validatedRoute[0];
  const hint = findHint(puzzle.size, current, new Set([current]));
  assert.ok(hint !== null);
  assert.ok(isLegalTourMove(puzzle.size, current, hint, new Set([current])));
  assert.equal(validateTourPath(5, [0, 7, 0]), false);
  assert.equal(validateTourPath(5, [0, 6]), false);
});

test('completion, no-move failure, timer expiry, and undo state are tracked correctly', () => {
  assert.equal(isTourComplete(4, [0, 6, 12], new Set([0, 6, 12])), true);
  assert.equal(isTourComplete(4, [0, 6], new Set([0, 6, 12])), false);
  assert.equal(isTourComplete(2, [0, 3]), false);
  assert.deepEqual(getAvailableTourMoves(2, 0, [0]), []);
  assert.equal(isTourExpired(599, 600), false);
  assert.equal(isTourExpired(600, 600), true);
  const path = [0, 7, 11];
  assert.deepEqual(undoTourPath(path), [0, 7]);
  assert.deepEqual(undoTourPath([0]), [0]);
});

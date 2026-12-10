import test from 'node:test';
import assert from 'node:assert/strict';
import { createSequence } from '../src/games/montage/sequence.js';
import { createMontageMatch, beginRound, submitAnswer, resolveRound, publicMatch } from '../src/games/montage/engine.js';
import { createBotMemory, predictBotAnswer, observeFace } from '../src/games/montage/bot.js';
import { createScoreState, scoreAnswer, summarizeScore, compareResults } from '../src/games/montage/scoring.js';
import { DIFFICULTIES, FACE_IDS } from '../src/games/montage/config.js';

test('difficulty sequence counts include the intended unique and repeated faces', () => {
  const expected = { beginner: [10, 5], intermediate: [13, 10], advanced: [13, 13] };
  for (const [difficulty, [unique, repeats]] of Object.entries(expected)) {
    const rounds = createSequence(difficulty);
    assert.equal(rounds.length, unique + repeats);
    assert.equal(new Set(rounds.map(round => round.faceId)).size, unique);
    assert.equal(rounds.filter(round => round.isRepeat).length, repeats);
  }
});

test('every repeated face follows its first appearance and only reuses an existing face', () => {
  const rounds = createSequence('advanced');
  const seen = new Set();
  for (const round of rounds) {
    assert.equal(round.isRepeat, seen.has(round.faceId));
    seen.add(round.faceId);
  }
  assert.equal(seen.size, 13);
});

test('custom match length keeps all unique faces and changes only repeat count', () => {
  const rounds = createSequence('intermediate', { totalRounds: 19 });
  assert.equal(rounds.length, 19);
  assert.equal(new Set(rounds.map(round => round.faceId)).size, 13);
  assert.equal(rounds.filter(round => round.isRepeat).length, 6);
});

test('answer engine rejects invalid, stale, duplicate and late answers', () => {
  const match = createMontageMatch({ players: [{ id: 'a' }, { id: 'b' }], difficulty: 'beginner', faceIds: FACE_IDS.slice(0, 2), totalRounds: 3, now: 100 });
  match.status = 'playing';
  const round = beginRound(match, 1000);
  assert.equal(submitAnswer(match, { playerId: 'a', roundNumber: 2, answer: 'new', now: 1100 }).ok, false);
  assert.equal(submitAnswer(match, { playerId: 'a', roundNumber: 1, answer: 'unknown', now: 1100 }).ok, false);
  assert.equal(submitAnswer(match, { playerId: 'a', roundNumber: 1, answer: 'new', now: 1100 }).ok, true);
  assert.equal(submitAnswer(match, { playerId: 'a', roundNumber: 1, answer: 'new', now: 1200 }).ok, false);
  assert.equal(submitAnswer(match, { playerId: 'b', roundNumber: 1, answer: 'new', now: round.deadlineAt + 1 }).ok, false);
  assert.equal(resolveRound(match, round.deadlineAt - 1), null);
});

test('public state never includes future answers or sequence data', () => {
  const match = createMontageMatch({ players: [{ id: 'a' }, { id: 'b' }], faceIds: FACE_IDS.slice(0, 2), totalRounds: 3 });
  match.status = 'playing'; beginRound(match);
  const state = publicMatch(match, 'a');
  assert.equal(Object.hasOwn(state, 'sequence'), false);
  assert.equal(Object.hasOwn(state.currentFace, 'isRepeat'), false);
  assert.deepEqual(Object.keys(state.currentFace).sort(), ['faceId', 'roundNumber']);
});

test('a completed sequence exposes final results and selects the higher-scoring player', () => {
  const match = createMontageMatch({ players: [{ id: 'a', username: 'A' }, { id: 'b', username: 'B' }], faceIds: FACE_IDS.slice(0, 2), totalRounds: 3, now: 0 });
  match.status = 'playing';
  let now = 1000;
  while (match.status !== 'completed') {
    const round = beginRound(match, now);
    const expected = match.current.isRepeat ? 'repeated' : 'new';
    assert.equal(submitAnswer(match, { playerId: 'a', roundNumber: round.roundNumber, answer: expected, now: now + 100 }).ok, true);
    assert.equal(submitAnswer(match, { playerId: 'b', roundNumber: round.roundNumber, answer: expected === 'new' ? 'repeated' : 'new', now: now + 100 }).ok, true);
    resolveRound(match, round.deadlineAt);
    now = round.deadlineAt + 1500;
  }
  assert.equal(match.winnerId, 'a');
  assert.equal(match.results.a.correct, 3);
  assert.equal(match.results.b.correct, 0);
});

test('scoring handles correct reads, misses, streak bonuses, and final accuracy', () => {
  const score = createScoreState({ id: 'p', username: 'Player' });
  assert.equal(scoreAnswer(score, { answer: 'new', expected: 'new', reactionMs: 500 }).points, 125);
  scoreAnswer(score, { answer: 'new', expected: 'new', reactionMs: 1500 });
  assert.equal(scoreAnswer(score, { answer: 'repeated', expected: 'repeated', reactionMs: 1800 }).streakBonus, 25);
  scoreAnswer(score, { answer: null, expected: 'new', reactionMs: null });
  const summary = summarizeScore(score, 4);
  assert.equal(summary.correct, 3);
  assert.equal(summary.missed, 1);
  assert.equal(summary.accuracy, 75);
});

test('match resolution chooses a winner and treats equal tiebreak stats as a draw', () => {
  assert.equal(compareResults({ score: 100, accuracy: 80, averageReactionMs: 800 }, { score: 90, accuracy: 100, averageReactionMs: 500 }), 1);
  assert.equal(compareResults({ score: 100, accuracy: 80, averageReactionMs: 500 }, { score: 100, accuracy: 80, averageReactionMs: 800 }), 1);
  assert.equal(compareResults({ score: 100, accuracy: 80, averageReactionMs: null }, { score: 100, accuracy: 80, averageReactionMs: null }), 0);
});

test('bot memory is bounded and difficulty presets map to timing and memory capacity', () => {
  for (const [difficulty, config] of Object.entries(DIFFICULTIES)) {
    const memory = createBotMemory(difficulty);
    assert.equal(memory.capacity, config.botCapacity);
    assert.ok(config.displayMs > 0 && config.responseMs > 0);
    for (let i = 0; i < FACE_IDS.length; i++) observeFace(memory, FACE_IDS[i], i + 1, () => 1);
    assert.ok(memory.entries.size <= config.botCapacity);
  }
  const memory = createBotMemory('advanced');
  observeFace(memory, 'face-01', 1, () => 1);
  assert.equal(predictBotAnswer(memory, 'face-01', () => 0), 'repeated');
  assert.equal(predictBotAnswer(memory, 'face-02', () => 1), 'new');
});

import { ANSWERS, configFor } from './config.js';
import { createSequence } from './sequence.js';
import { createScoreState, scoreAnswer, summarizeScore, compareResults } from './scoring.js';

export function createMontageMatch({ players, difficulty = 'beginner', mode = 'quick', totalRounds, faceIds, random = Math.random, now = Date.now(), calloutMode = false }) {
  if (!Array.isArray(players) || players.length !== 2 || players[0].id === players[1].id) throw new TypeError('Montage requires two distinct players.');
  const config = configFor(difficulty, faceIds);
  const sequence = createSequence(difficulty, { faceIds, random, totalRounds });
  return {
    players: players.map(player => ({ ...player })), difficulty, mode, totalRounds: sequence.length,
    config, sequence, calloutMode, status: 'countdown', roundIndex: -1, current: null, shownAt: null, deadlineAt: null, countdownUntil: null,
    scores: Object.fromEntries(players.map(player => [player.id, createScoreState(player)])),
    answers: new Map(), answerHistory: [], winnerId: null, result: null, results: null,
    startedAt: now, endedAt: null, timers: [], botMemory: null,
  };
}

export function beginRound(match, now = Date.now()) {
  if (match.status !== 'playing' || match.roundIndex + 1 >= match.sequence.length) return null;
  match.roundIndex++;
  match.current = match.sequence[match.roundIndex];
  match.shownAt = now;
  match.deadlineAt = now + match.config.displayMs + (match.calloutMode ? 0 : match.config.responseMs);
  match.answers = new Map();
  return { faceId: match.current.faceId, roundNumber: match.roundIndex + 1, totalRounds: match.totalRounds, displayMs: match.config.displayMs, responseMs: match.config.responseMs, shownAt: match.shownAt, hideAt: now + match.config.displayMs, deadlineAt: match.deadlineAt };
}

export function submitAnswer(match, { playerId, roundNumber, answer, now = Date.now() }) {
  if (match.status !== 'playing' || !match.current) return { ok: false, error: 'No active portrait is awaiting an answer.' };
  if (!match.players.some(player => player.id === playerId)) return { ok: false, error: 'You are not in this Montage match.' };
  if (roundNumber !== match.roundIndex + 1) return { ok: false, error: 'That portrait round is no longer active.' };
  if (match.calloutMode) {
    if (answer !== 'duplicate') return { ok: false, error: 'Press the duplicate button only when a familiar portrait appears.' };
    if (now > match.shownAt + match.config.displayMs) return { ok: false, error: 'That portrait is no longer visible.' };
    if (match.answers.has(playerId)) return { ok: false, error: 'You already called this portrait.' };
    const reactionMs = Math.max(0, now - match.shownAt);
    const correct = match.current.isRepeat;
    const score = scoreAnswer(match.scores[playerId], { answer: 'duplicate', expected: correct ? 'duplicate' : 'wait', reactionMs });
    match.answers.set(playerId, { answer: 'duplicate', reactionMs, submittedAt: now });
    match.answerHistory.push({ playerId, roundNumber: match.roundIndex + 1, answer: 'duplicate', expected: correct ? 'duplicate' : 'wait', reactionMs, ...score });
    match.status = 'completed'; match.endedAt = now;
    match.winnerId = correct ? playerId : match.players.find(player => player.id !== playerId)?.id || null;
    match.result = match.winnerId ? (correct ? 'win' : 'false-call') : 'draw';
    match.results = Object.fromEntries(match.players.map(player => [player.id, summarizeScore(match.scores[player.id], match.roundIndex + 1)]));
    return { ok: true, reactionMs, outcome: correct ? 'correct-duplicate' : 'false-call', roundNumber: match.roundIndex + 1, results: Object.fromEntries(match.players.map(player => [player.id, { correct: player.id === playerId && correct, missed: false, points: player.id === playerId ? score.points : 0, score: match.scores[player.id].score }])) };
  }
  if (!ANSWERS.includes(answer)) return { ok: false, error: 'Choose New or Repeated.' };
  if (now > match.deadlineAt) return { ok: false, error: 'The response window has closed.' };
  if (match.answers.has(playerId)) return { ok: false, error: 'You already answered this portrait.' };
  const reactionMs = Math.max(0, now - match.shownAt);
  match.answers.set(playerId, { answer, reactionMs, submittedAt: now });
  return { ok: true, reactionMs };
}

export function resolveRound(match, now = Date.now()) {
  if (match.status !== 'playing' || !match.current || now < match.deadlineAt) return null;
  if (match.calloutMode) {
    const missed = match.current.isRepeat ? match.players.filter(player => !player.id.startsWith('bot:') && !match.answers.has(player.id)) : [];
    if (missed.length) {
      const survivors = match.players.filter(player => !missed.includes(player));
      match.status = 'completed'; match.endedAt = now;
      match.winnerId = survivors.length === 1 ? survivors[0].id : null;
      match.result = match.winnerId ? 'missed-duplicate' : 'draw';
      for (const player of missed) {
        const score = scoreAnswer(match.scores[player.id], { answer: null, expected: 'duplicate', reactionMs: null });
        match.answerHistory.push({ playerId: player.id, roundNumber: match.roundIndex + 1, answer: null, expected: 'duplicate', reactionMs: null, ...score });
      }
      match.results = Object.fromEntries(match.players.map(player => [player.id, summarizeScore(match.scores[player.id], match.roundIndex + 1)]));
      return { roundNumber: match.roundIndex + 1, outcome: 'missed-duplicate', results: Object.fromEntries(match.players.map(player => [player.id, { correct: false, missed: missed.includes(player), points: 0, score: match.scores[player.id].score }])) };
    }
    const result = { roundNumber: match.roundIndex + 1, outcome: 'clear', results: {} };
    if (match.roundIndex + 1 === match.totalRounds) {
      match.status = 'completed'; match.endedAt = now; match.results = Object.fromEntries(match.players.map(player => [player.id, summarizeScore(match.scores[player.id], match.totalRounds)]));
      const [a, b] = match.players.map(player => match.results[player.id]); const comparison = compareResults(a, b);
      match.winnerId = comparison === 0 ? null : match.players[comparison > 0 ? 0 : 1].id; match.result = comparison === 0 ? 'draw' : 'win';
    }
    return result;
  }
  const expected = match.current.isRepeat ? 'repeated' : 'new';
  const roundResults = {};
  for (const player of match.players) {
    const response = match.answers.get(player.id);
    const score = scoreAnswer(match.scores[player.id], { answer: response?.answer || null, expected, reactionMs: response?.reactionMs });
    roundResults[player.id] = { ...score, answer: response?.answer || null, reactionMs: response?.reactionMs ?? null, score: match.scores[player.id].score };
    match.answerHistory.push({ playerId: player.id, roundNumber: match.roundIndex + 1, answer: response?.answer || null, expected, reactionMs: response?.reactionMs ?? null, ...score });
  }
  const result = { roundNumber: match.roundIndex + 1, correctAnswer: expected, results: roundResults, scores: Object.fromEntries(match.players.map(player => [player.id, match.scores[player.id].score])) };
  if (match.roundIndex + 1 === match.totalRounds) {
    match.status = 'completed'; match.endedAt = now;
    match.results = Object.fromEntries(match.players.map(player => [player.id, summarizeScore(match.scores[player.id], match.totalRounds)]));
    const [a, b] = match.players.map(player => match.results[player.id]);
    const comparison = compareResults(a, b);
    match.winnerId = comparison === 0 ? null : match.players[comparison > 0 ? 0 : 1].id;
    match.result = comparison === 0 ? 'draw' : 'win';
  }
  return result;
}

export function publicMatch(match, viewerId) {
  const player = match.players.find(item => item.id === viewerId);
  return {
    status: match.status, mode: match.mode, difficulty: match.difficulty, totalRounds: match.totalRounds, countdownUntil: match.countdownUntil, calloutMode: match.calloutMode,
    roundNumber: match.current ? match.roundIndex + 1 : 0, players: match.players.map(item => ({ id: item.id, username: item.username, avatar: item.avatar || null, connected: item.connected !== false, ready: Boolean(item.ready), responseReceived: match.answers.has(item.id) })),
    scores: Object.fromEntries(match.players.map(item => [item.id, match.scores[item.id].score])), yourScore: match.scores[viewerId]?.score || 0,
    currentFace: match.status === 'playing' && match.current ? { faceId: match.current.faceId, roundNumber: match.roundIndex + 1 } : null,
    hideAt: match.status === 'playing' ? match.shownAt + match.config.displayMs : null,
    deadlineAt: match.status === 'playing' ? match.deadlineAt : null,
    youAnswered: match.answers.has(viewerId), result: match.result, winnerId: match.winnerId,
    yourResult: match.status === 'completed' ? match.results?.[viewerId] || null : null,
    opponentResult: match.status === 'completed' ? match.results?.[match.players.find(item => item.id !== viewerId)?.id] || null : null,
  };
}

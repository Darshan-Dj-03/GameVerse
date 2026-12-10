import { configFor, FACE_IDS } from './config.js';

function shuffle(values, random = Math.random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createSequence(difficulty, { faceIds = FACE_IDS, random = Math.random, totalRounds } = {}) {
  const config = configFor(difficulty, faceIds);
  const uniqueCount = config.uniqueFaces;
  const maxRounds = uniqueCount * 2;
  const requestedRounds = Math.max(uniqueCount, Math.min(maxRounds, totalRounds || config.totalRounds));
  const repeats = requestedRounds - uniqueCount;
  const faces = shuffle(faceIds, random).slice(0, uniqueCount);
  const repeatIds = shuffle(faces, random).slice(0, repeats);
  const remainingRepeats = new Map();
  for (const id of repeatIds) remainingRepeats.set(id, (remainingRepeats.get(id) || 0) + 1);
  const seen = new Set(), sequence = [];
  while (sequence.length < requestedRounds) {
    const availableNew = faces.filter(id => !seen.has(id));
    const availableRepeat = [...remainingRepeats.keys()].filter(id => seen.has(id) && remainingRepeats.get(id) > 0);
    const canRepeat = availableRepeat.length > 0 && (availableNew.length === 0 || random() < 0.42);
    let faceId;
    if (canRepeat) {
      const candidates = availableRepeat.filter(id => sequence.at(-1) !== id);
      const choices = candidates.length ? candidates : availableRepeat;
      faceId = choices[Math.floor(random() * choices.length)];
      remainingRepeats.set(faceId, remainingRepeats.get(faceId) - 1);
    } else if (availableNew.length) {
      const candidates = availableNew.filter(id => sequence.at(-1) !== id);
      const choices = candidates.length ? candidates : availableNew;
      faceId = choices[Math.floor(random() * choices.length)];
      seen.add(faceId);
    } else {
      const choices = availableRepeat.filter(id => sequence.at(-1) !== id);
      const pool = choices.length ? choices : availableRepeat;
      faceId = pool[Math.floor(random() * pool.length)];
      remainingRepeats.set(faceId, remainingRepeats.get(faceId) - 1);
    }
    sequence.push({ faceId, isRepeat: sequence.some(round => round.faceId === faceId) });
  }
  return sequence;
}

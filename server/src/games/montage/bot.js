import { DIFFICULTIES } from './config.js';

export function createBotMemory(difficulty) {
  const config = DIFFICULTIES[difficulty];
  if (!config) throw new RangeError('Choose a valid Montage bot difficulty.');
  return { capacity: config.botCapacity, entries: new Map(), config };
}

export function predictBotAnswer(memory, faceId, random = Math.random) {
  const recalled = memory.entries.has(faceId);
  if (recalled && random() <= memory.config.recallChance) return 'repeated';
  if (!recalled && random() < memory.config.falseAlarmChance) return 'repeated';
  return 'new';
}

export function observeFace(memory, faceId, round, random = Math.random) {
  for (const [id, entry] of memory.entries) {
    entry.strength *= 0.985;
    if (random() < 0.008) memory.entries.delete(id);
  }
  const prior = memory.entries.get(faceId);
  memory.entries.set(faceId, { faceId, firstSeenRound: prior?.firstSeenRound ?? round, appearances: (prior?.appearances || 0) + 1, strength: Math.min(1, (prior?.strength || 0.5) + 0.25) });
  while (memory.entries.size > memory.capacity) {
    const weakest = [...memory.entries.entries()].sort((a, b) => a[1].strength - b[1].strength)[0];
    if (weakest) memory.entries.delete(weakest[0]); else break;
  }
}

export function botReactionTime(difficulty, random = Math.random) {
  const [min, max] = DIFFICULTIES[difficulty].botReactionMs;
  return Math.round(min + random() * (max - min));
}

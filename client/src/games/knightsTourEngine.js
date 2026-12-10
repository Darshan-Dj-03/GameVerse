const KNIGHT_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];

export function getKnightMoves(square, size) {
  const row = Math.floor(square / size), col = square % size;
  return KNIGHT_STEPS.map(([dr, dc]) => [row + dr, col + dc])
    .filter(([r, c]) => r >= 0 && r < size && c >= 0 && c < size)
    .map(([r, c]) => r * size + c);
}

export function getAvailableTourMoves(size, current, path) {
  const visited = new Set(path);
  return getKnightMoves(current, size).filter(square => !visited.has(square));
}

export function isTourComplete(size, path, targetSquares = null) {
  return targetSquares
    ? [...targetSquares].every(square => path.includes(square))
    : path.length === size * size;
}

export function isTourExpired(seconds, timeLimit) {
  return seconds >= timeLimit;
}

export function undoTourPath(path) {
  return path.length > 1 ? path.slice(0, -1) : path;
}

export function validateTourPath(size, path, { targetSquares = null, complete = false } = {}) {
  if (!Number.isInteger(size) || size < 1 || !Array.isArray(path) || !path.length) return false;
  if (path.some(square => !Number.isInteger(square) || square < 0 || square >= size * size)) return false;
  if (new Set(path).size !== path.length) return false;
  for (let index = 1; index < path.length; index++) {
    if (!getKnightMoves(path[index - 1], size).includes(path[index])) return false;
  }
  if (complete && path.length !== size * size) return false;
  if (targetSquares && [...targetSquares].some(square => !path.includes(square))) return false;
  return true;
}

function solveFrom(size, start, initialVisited = new Set(), targetMask = null, goalLength = size * size) {
  const visited = new Set(initialVisited);
  visited.add(start);
  const path = [start];
  const targetsVisited = () => targetMask === null || [...targetMask].every(square => visited.has(square));
  function search(current) {
    if (targetsVisited() && (targetMask !== null || path.length === goalLength)) return true;
    const options = getKnightMoves(current, size).filter(square => !visited.has(square));
    const tieBreak = new Map(options.map(square => [square, Math.random()]));
    options.sort((a, b) => {
      const degreeA = getKnightMoves(a, size).filter(next => !visited.has(next)).length;
      const degreeB = getKnightMoves(b, size).filter(next => !visited.has(next)).length;
      return degreeA - degreeB || tieBreak.get(a) - tieBreak.get(b);
    });
    for (const next of options) {
      visited.add(next); path.push(next);
      if (search(next)) return true;
      path.pop(); visited.delete(next);
    }
    return false;
  }
  return search(start) ? path : null;
}

export function generatePuzzle(difficulty, preferredStart = null) {
  const config = { beginner: { size: 4, targetCount: 8 }, intermediate: { size: 5 }, advanced: { size: 6 } }[difficulty];
  if (!config) throw new Error('Unknown Knight’s Tour difficulty.');
  if (preferredStart !== null && (!Number.isInteger(preferredStart) || preferredStart < 0 || preferredStart >= config.size ** 2)) return null;
  let starts = preferredStart === null ? Array.from({ length: config.size ** 2 }, (_, i) => i) : [preferredStart];
  if (difficulty === 'intermediate') {
    // A 5×5 board has one extra square of one checkerboard color. A complete
    // open tour must start and end on that majority color.
    starts = starts.filter(square => ((Math.floor(square / config.size) + square % config.size) % 2) === 0);
  }
  // A validated route is selected before the challenge is shown; never start in a dead end.
  for (let i = starts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [starts[i], starts[j]] = [starts[j], starts[i]]; }
  for (const start of starts) {
    const route = solveFrom(config.size, start, new Set(), null, difficulty === 'beginner' ? 8 : config.size * config.size);
    if (!route || !validateTourPath(config.size, route, { complete: difficulty !== 'beginner' })) continue;
    const targets = difficulty === 'beginner' ? route.slice(0, 8) : null;
    if (targets && !validateTourPath(config.size, route, { targetSquares: targets })) continue;
    return { size: config.size, start, targets, validatedRoute: route };
  }
  if (preferredStart !== null) return null;
  throw new Error('Could not generate a solvable tour. Please try again.');
}

export function findHint(size, current, visited, targets = null) {
  const route = solveFrom(size, current, visited, targets);
  return route?.[1] ?? null;
}

export function isLegalTourMove(size, from, to, visited) {
  return Number.isInteger(to) && !visited.has(to) && getKnightMoves(from, size).includes(to);
}

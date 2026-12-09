const games = new Map();

export function registerGame(game) {
  if (!game?.id || typeof game.createState !== 'function' || typeof game.validateMove !== 'function') {
    throw new TypeError('A game module needs an id, createState, and validateMove.');
  }
  games.set(game.id, game);
}

export function getGame(id) { return games.get(id); }
export function listGames() { return [...games.values()].map(({ id, name, description, modes, players }) => ({ id, name, description, modes, players })); }

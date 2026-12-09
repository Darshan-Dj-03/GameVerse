const VALUES = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 20000 };

export function evaluatePosition(chess, perspective) {
  if (chess.isCheckmate()) return chess.turn() === perspective ? -100000 : 100000;
  if (chess.isDraw()) return 0;
  const board = chess.board();
  let score = 0;
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const piece = board[r][c];
    if (!piece) continue;
    const sign = piece.color === perspective ? 1 : -1;
    const center = 3.5 - (Math.abs(3.5-r) + Math.abs(3.5-c)) / 2;
    score += sign * (VALUES[piece.type] + (piece.type === 'n' || piece.type === 'b' ? center * 9 : piece.type === 'p' ? (piece.color === 'w' ? 6-r : r-1) * 5 + center * 2 : 0));
  }
  const turn = chess.turn();
  score += (turn === perspective ? 1 : -1) * chess.moves().length * 2;
  if (chess.isCheck()) score += turn === perspective ? -25 : 25;
  return score;
}

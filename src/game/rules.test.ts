import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getRecommendedRoleCounts,
  validateRoleCounts,
  assignPlayerRoles,
  checkMrWhiteGuess,
  evaluateGameStatus,
  calculateMatchPoints,
  updateLeaderboard,
  getRankedLeaderboard,
} from './rules';

test('getRecommendedRoleCounts scales properly from 3 to 15 players', () => {
  const c3 = getRecommendedRoleCounts(3, true);
  assert.deepEqual(c3, { civilians: 2, undercovers: 1, mrWhites: 0 });
  assert.equal(validateRoleCounts(3, c3), true);

  const c4 = getRecommendedRoleCounts(4, true);
  assert.deepEqual(c4, { civilians: 3, undercovers: 1, mrWhites: 0 });
  assert.equal(validateRoleCounts(4, c4), true);

  const c6 = getRecommendedRoleCounts(6, true);
  assert.deepEqual(c6, { civilians: 4, undercovers: 1, mrWhites: 1 });
  assert.equal(validateRoleCounts(6, c6), true);

  const c12 = getRecommendedRoleCounts(12, true);
  assert.deepEqual(c12, { civilians: 7, undercovers: 3, mrWhites: 2 });
  assert.equal(validateRoleCounts(12, c12), true);
});

test('assignPlayerRoles assigns words accurately, randomizes speaking order, and keeps first speaker non-Mr. White without making slot #1 immune', () => {
  const names = ['Budi', 'Siti', 'Agus', 'Dewi', 'Rudi'];
  const counts = { civilians: 3, undercovers: 1, mrWhites: 1 };
  const pair = { civilian: 'Martabak Manis', undercover: 'Martabak Telur', category: 'Kuliner' };
  const players = assignPlayerRoles(names, counts, pair, () => 0);

  assert.equal(players.length, 5);
  assert.equal(players.filter((p) => p.role === 'CIVILIAN').length, 3);
  assert.equal(players.filter((p) => p.role === 'UNDERCOVER').length, 1);
  assert.equal(players.filter((p) => p.role === 'MR_WHITE').length, 1);

  const orders = players.map((p) => p.order).sort((a, b) => a - b);
  assert.deepEqual(orders, [1, 2, 3, 4, 5]);

  const firstSpeaker = players.find((p) => p.order === 1)!;
  assert.notEqual(firstSpeaker.role, 'MR_WHITE');

  const mrWhite = players.find((p) => p.role === 'MR_WHITE')!;
  assert.equal(mrWhite.word, null);
  assert.ok(mrWhite.order >= 2);

  // Confirm roster slot #1 (players[0]) can genuinely receive Mr. White
  let slotZeroWasMrWhite = false;
  for (let seed = 0; seed < 100; seed++) {
    let s = seed + 1;
    const seededRng = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    const p = assignPlayerRoles(names, counts, pair, seededRng);
    assert.notEqual(p.find((pl) => pl.order === 1)!.role, 'MR_WHITE');
    if (p[0].role === 'MR_WHITE') slotZeroWasMrWhite = true;
  }
  assert.equal(slotZeroWasMrWhite, true);
});

test('checkMrWhiteGuess matches ignoring case, spaces, hyphens, and minor spelling typos', () => {
  assert.equal(checkMrWhiteGuess('gado gado', 'Gado-gado'), true);
  assert.equal(checkMrWhiteGuess('  KETOPRAK ', 'Ketoprak'), true);
  assert.equal(checkMrWhiteGuess('mi ayam', 'Mie Ayam'), true);
  assert.equal(checkMrWhiteGuess('martabk manis', 'Martabak Manis'), true);
  assert.equal(checkMrWhiteGuess('Bakso', 'Ketoprak'), false);
  assert.equal(checkMrWhiteGuess('teh', 'tes'), false);
});

test('evaluateGameStatus detects Civilian and Infiltrator wins', () => {
  const pair = { civilian: 'Martabak Manis', undercover: 'Martabak Telur', category: 'Kuliner' };
  const players = assignPlayerRoles(
    ['A', 'B', 'C', 'D'],
    { civilians: 3, undercovers: 1, mrWhites: 0 },
    pair
  );

  // Initially not over
  assert.equal(evaluateGameStatus(players).isGameOver, false);

  // Eliminate the undercover -> Civilians win
  const uc = players.find((p) => p.role === 'UNDERCOVER')!;
  uc.eliminated = true;
  const winCiv = evaluateGameStatus(players);
  assert.equal(winCiv.isGameOver, true);
  assert.equal(winCiv.winner, 'CIVILIANS');

  // Revive undercover and eliminate 2 civilians -> 1 civilian left -> Infiltrators win
  uc.eliminated = false;
  const civs = players.filter((p) => p.role === 'CIVILIAN');
  civs[0].eliminated = true;
  civs[1].eliminated = true;
  const winInf = evaluateGameStatus(players);
  assert.equal(winInf.isGameOver, true);
  assert.equal(winInf.winner, 'INFILTRATORS');
});

test('calculateMatchPoints awards 2 for Civilians, 6 for Mr. White, and 10 for surviving Undercovers', () => {
  const samplePlayers = [
    { id: '1', name: 'Budi', role: 'CIVILIAN' as const, eliminated: false },
    { id: '2', name: 'Siti', role: 'CIVILIAN' as const, eliminated: true },
    { id: '3', name: 'Agus', role: 'UNDERCOVER' as const, eliminated: true },
    { id: '4', name: 'Dewi', role: 'MR_WHITE' as const, eliminated: true },
  ];

  const civWin = calculateMatchPoints(samplePlayers, 'CIVILIANS');
  assert.deepEqual(
    civWin.map((r) => r.pointsEarned),
    [2, 2, 0, 0]
  );

  const infPlayers = [
    { id: '1', name: 'Budi', role: 'CIVILIAN' as const, eliminated: false },
    { id: '2', name: 'Siti', role: 'CIVILIAN' as const, eliminated: true },
    { id: '3', name: 'Agus', role: 'UNDERCOVER' as const, eliminated: false },
    { id: '4', name: 'Dewi', role: 'MR_WHITE' as const, eliminated: false },
    { id: '5', name: 'Rudi', role: 'UNDERCOVER' as const, eliminated: true },
  ];
  const infWin = calculateMatchPoints(infPlayers, 'INFILTRATORS');
  assert.deepEqual(
    infWin.map((r) => r.pointsEarned),
    [0, 0, 10, 6, 0]
  );

  const mwWin = calculateMatchPoints(samplePlayers, 'MR_WHITE', '4');
  assert.deepEqual(
    mwWin.map((r) => r.pointsEarned),
    [0, 0, 0, 6]
  );
});

test('updateLeaderboard and getRankedLeaderboard accumulate and sort points accurately', () => {
  const round1 = calculateMatchPoints(
    [
      { id: '1', name: 'Budi', role: 'CIVILIAN', eliminated: false },
      { id: '2', name: 'Agus', role: 'UNDERCOVER', eliminated: true },
      { id: '3', name: 'Dewi', role: 'MR_WHITE', eliminated: true },
    ],
    'CIVILIANS'
  );
  let board = updateLeaderboard({}, round1);

  const round2 = calculateMatchPoints(
    [
      { id: '1', name: 'Budi', role: 'CIVILIAN', eliminated: false },
      { id: '2', name: 'Agus', role: 'UNDERCOVER', eliminated: false },
      { id: '3', name: 'Dewi', role: 'MR_WHITE', eliminated: true },
    ],
    'INFILTRATORS'
  );
  board = updateLeaderboard(board, round2);

  const ranked = getRankedLeaderboard(board);
  assert.equal(ranked[0].name, 'Agus');
  assert.equal(ranked[0].totalPoints, 10);
  assert.equal(ranked[0].rank, 1);

  assert.equal(ranked[1].name, 'Budi');
  assert.equal(ranked[1].totalPoints, 2);
  assert.equal(ranked[1].rank, 2);

  assert.equal(ranked[2].name, 'Dewi');
  assert.equal(ranked[2].totalPoints, 0);
  assert.equal(ranked[2].rank, 3);
});

export type RoleType = 'CIVILIAN' | 'UNDERCOVER' | 'MR_WHITE';

export interface WordPair {
  civilian: string;
  undercover: string;
  category: string;
}

export interface Player {
  id: string;
  order: number;
  name: string;
  role: RoleType;
  word: string | null;
  eliminated: boolean;
  eliminatedRound: number | null;
  clueHistory: string[];
}

export interface RoleCounts {
  civilians: number;
  undercovers: number;
  mrWhites: number;
}

export interface WinEvaluation {
  isGameOver: boolean;
  winner: 'CIVILIANS' | 'INFILTRATORS' | 'MR_WHITE' | null;
  reason: string;
}

export const ROLE_WIN_POINTS: Record<RoleType, number> = {
  CIVILIAN: 2,
  MR_WHITE: 6,
  UNDERCOVER: 10,
};

export interface MatchPointResult {
  playerId: string;
  name: string;
  role: RoleType;
  eliminated: boolean;
  pointsEarned: number;
  won: boolean;
}

export interface LeaderboardEntry {
  key: string;
  name: string;
  totalPoints: number;
  wins: number;
  gamesPlayed: number;
}

export interface RankedLeaderboardEntry extends LeaderboardEntry {
  rank: number;
}

export function getRecommendedRoleCounts(totalPlayers: number, includeMrWhite = true): RoleCounts {
  const clamped = Math.max(3, Math.min(15, Math.floor(totalPlayers)));
  if (clamped === 3) {
    return { civilians: 2, undercovers: 1, mrWhites: 0 };
  }
  if (clamped === 4) {
    return { civilians: 3, undercovers: 1, mrWhites: 0 };
  }
  if (clamped <= 6) {
    const mrWhites = includeMrWhite ? 1 : 0;
    const undercovers = 1;
    return {
      civilians: clamped - undercovers - mrWhites,
      undercovers,
      mrWhites,
    };
  }
  if (clamped <= 10) {
    const mrWhites = includeMrWhite ? 1 : 0;
    const undercovers = 2;
    return {
      civilians: clamped - undercovers - mrWhites,
      undercovers,
      mrWhites,
    };
  }
  const mrWhites = includeMrWhite ? 2 : 0;
  const undercovers = 3;
  return {
    civilians: clamped - undercovers - mrWhites,
    undercovers,
    mrWhites,
  };
}

export function validateRoleCounts(totalPlayers: number, counts: RoleCounts): boolean {
  if (totalPlayers < 3 || totalPlayers > 15) return false;
  const sum = counts.civilians + counts.undercovers + counts.mrWhites;
  if (sum !== totalPlayers) return false;
  const infiltrators = counts.undercovers + counts.mrWhites;
  if (infiltrators < 1) return false;
  if (counts.civilians <= infiltrators && totalPlayers > 3) return false;
  if (counts.civilians < 2) return false;
  return true;
}

export function assignPlayerRoles(
  playerNames: string[],
  counts: RoleCounts,
  wordPair: WordPair,
  rng: () => number = Math.random
): Player[] {
  const roles: RoleType[] = [
    ...Array(counts.civilians).fill('CIVILIAN'),
    ...Array(counts.undercovers).fill('UNDERCOVER'),
    ...Array(counts.mrWhites).fill('MR_WHITE'),
  ];

  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = roles[i];
    roles[i] = roles[j];
    roles[j] = tmp;
  }

  // Randomize speaking order independently from roster/reveal order
  const speakingIndices = playerNames.map((_, idx) => idx);
  for (let i = speakingIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = speakingIndices[i];
    speakingIndices[i] = speakingIndices[j];
    speakingIndices[j] = tmp;
  }

  // Ensure Mr. White is not the very first speaker if possible,
  // while keeping every player (including slot #1) equally eligible for Mr. White
  if (speakingIndices.length > 1 && roles[speakingIndices[0]] === 'MR_WHITE') {
    const nonWhitePositions: number[] = [];
    for (let pos = 1; pos < speakingIndices.length; pos++) {
      if (roles[speakingIndices[pos]] !== 'MR_WHITE') {
        nonWhitePositions.push(pos);
      }
    }
    if (nonWhitePositions.length > 0) {
      const pickPos = nonWhitePositions[Math.floor(rng() * nonWhitePositions.length)];
      const tmp = speakingIndices[0];
      speakingIndices[0] = speakingIndices[pickPos];
      speakingIndices[pickPos] = tmp;
    }
  }

  const orderByRosterIdx = new Array<number>(speakingIndices.length);
  speakingIndices.forEach((rosterIdx, pos) => {
    orderByRosterIdx[rosterIdx] = pos + 1;
  });

  return playerNames.map((name, idx) => {
    const role = roles[idx] ?? 'CIVILIAN';
    let word: string | null = wordPair.civilian;
    if (role === 'UNDERCOVER') word = wordPair.undercover;
    if (role === 'MR_WHITE') word = null;

    return {
      id: `p-${idx + 1}`,
      order: orderByRosterIdx[idx] ?? idx + 1,
      name: name.trim() || `AGEN ${idx + 1}`,
      role,
      word,
      eliminated: false,
      eliminatedRound: null,
      clueHistory: [],
    };
  });
}

export function normalizeGuess(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

export function checkMrWhiteGuess(guess: string, civilianWord: string): boolean {
  const normGuess = normalizeGuess(guess);
  const normTarget = normalizeGuess(civilianWord);
  if (!normGuess || !normTarget) return false;
  if (normGuess === normTarget) return true;
  const maxLen = Math.max(normGuess.length, normTarget.length);
  const minLen = Math.min(normGuess.length, normTarget.length);
  if (minLen < 4) return false;
  const maxAllowedDistance = maxLen >= 10 ? 2 : maxLen >= 5 ? 1 : 0;
  if (maxAllowedDistance === 0) return false;
  return levenshteinDistance(normGuess, normTarget) <= maxAllowedDistance;
}

export function evaluateGameStatus(players: Player[]): WinEvaluation {
  const active = players.filter((p) => !p.eliminated);
  const activeCivilians = active.filter((p) => p.role === 'CIVILIAN').length;
  const activeUndercovers = active.filter((p) => p.role === 'UNDERCOVER').length;
  const activeMrWhites = active.filter((p) => p.role === 'MR_WHITE').length;
  const activeInfiltrators = activeUndercovers + activeMrWhites;

  if (activeInfiltrators === 0) {
    return {
      isGameOver: true,
      winner: 'CIVILIANS',
      reason: 'Semua penyusup (Undercover & Mr. White) berhasil dieliminasi!',
    };
  }

  if (activeCivilians <= 1) {
    return {
      isGameOver: true,
      winner: 'INFILTRATORS',
      reason: 'Jumlah Civilian tersisa 1 orang. Penyusup berhasil menguasai permainan!',
    };
  }

  return {
    isGameOver: false,
    winner: null,
    reason: 'Permainan masih berlangsung.',
  };
}

export function calculateMatchPoints(
  players: Pick<Player, 'id' | 'name' | 'role' | 'eliminated'>[],
  winner: 'CIVILIANS' | 'INFILTRATORS' | 'MR_WHITE',
  winningMrWhiteId: string | null = null
): MatchPointResult[] {
  return players.map((player) => {
    let pointsEarned = 0;

    if (winner === 'CIVILIANS') {
      if (player.role === 'CIVILIAN') {
        pointsEarned = ROLE_WIN_POINTS.CIVILIAN;
      }
    } else if (winner === 'MR_WHITE') {
      if (player.role === 'MR_WHITE' && player.id === winningMrWhiteId) {
        pointsEarned = ROLE_WIN_POINTS.MR_WHITE;
      }
    } else if (winner === 'INFILTRATORS') {
      if (!player.eliminated && player.role === 'UNDERCOVER') {
        pointsEarned = ROLE_WIN_POINTS.UNDERCOVER;
      } else if (!player.eliminated && player.role === 'MR_WHITE') {
        pointsEarned = ROLE_WIN_POINTS.MR_WHITE;
      }
    }

    return {
      playerId: player.id,
      name: player.name,
      role: player.role,
      eliminated: player.eliminated,
      pointsEarned,
      won: pointsEarned > 0,
    };
  });
}

export function updateLeaderboard(
  current: Record<string, LeaderboardEntry>,
  matchResults: MatchPointResult[]
): Record<string, LeaderboardEntry> {
  const next: Record<string, LeaderboardEntry> = { ...current };

  for (const res of matchResults) {
    const cleanName = res.name.trim() || res.playerId;
    const key = cleanName.toLowerCase();
    const existing = next[key];

    if (existing) {
      next[key] = {
        key,
        name: cleanName,
        totalPoints: existing.totalPoints + res.pointsEarned,
        wins: existing.wins + (res.won ? 1 : 0),
        gamesPlayed: existing.gamesPlayed + 1,
      };
    } else {
      next[key] = {
        key,
        name: cleanName,
        totalPoints: res.pointsEarned,
        wins: res.won ? 1 : 0,
        gamesPlayed: 1,
      };
    }
  }

  return next;
}

export function getRankedLeaderboard(
  board: Record<string, LeaderboardEntry>
): RankedLeaderboardEntry[] {
  const sorted = Object.values(board).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.name.localeCompare(b.name, 'id');
  });

  return sorted.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

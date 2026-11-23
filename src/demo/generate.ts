// Made-up example data for the public demo. Nothing here is read from or derived from the
// licensed hackathon match data: the teams are invented and every draft and result is simulated
// from the hand-written preferences below with a seeded random number generator.
import { applyAction, newGameDraft, type GameDraft } from '../draft/game';
import type { Side } from '../draft/sequence';
import { DRAFT_SEQUENCE } from '../draft/sequence';
import type { GameRecord, SeriesRecord, TeamRef } from '../ingest/parse-feed';

export const DEMO_SEED = 2026;

const ROLES = {
  top: ['Aatrox', 'Ambessa', 'Camille', 'Gnar', 'Gwen', 'Jax', 'Jayce', "K'Sante", 'Kennen', 'Ornn', 'Renekton', 'Rumble', 'Sion', 'Yorick'],
  jungle: ['Lee Sin', 'Maokai', 'Nidalee', 'Nocturne', 'Pantheon', 'Poppy', 'Sejuani', 'Skarner', 'Trundle', 'Vi', 'Viego', 'Wukong', 'Xin Zhao', 'Zyra'],
  mid: ['Ahri', 'Akali', 'Aurora', 'Azir', 'Corki', 'Galio', 'Hwei', 'LeBlanc', 'Orianna', 'Sylas', 'Syndra', 'Taliyah', 'Viktor', 'Yone'],
  bot: ['Aphelios', 'Ashe', 'Caitlyn', 'Draven', 'Ezreal', 'Jhin', 'Jinx', "Kai'Sa", 'Kalista', 'Lucian', 'Miss Fortune', 'Varus', 'Xayah', 'Zeri'],
  support: ['Alistar', 'Bard', 'Braum', 'Karma', 'Leona', 'Lulu', 'Nami', 'Nautilus', 'Neeko', 'Rakan', 'Rell', 'Renata Glasc', 'Tahm Kench', 'Thresh'],
} as const;
type Role = keyof typeof ROLES;
const ROLE_NAMES = Object.keys(ROLES) as Role[];
const ALL_CHAMPIONS: readonly string[] = ROLE_NAMES.flatMap((r) => [...ROLES[r]]);

interface DemoTeam extends TeamRef {
  /** The champion the team wins more with. */
  ace: string;
  /** Comfort picks and how strongly the team leans on them (anything else weighs 1). */
  comfort: Record<string, number>;
  /** A ban the team saves for games 3 and later. */
  lateBan: string;
}

const TEAMS: readonly DemoTeam[] = [
  { id: 'demo-1', name: 'Harbor Kites', ace: 'Azir', comfort: { Azir: 14, Taliyah: 5, Sejuani: 6, Gnar: 4, Ezreal: 4 }, lateBan: 'Kalista' },
  { id: 'demo-2', name: 'Northgate Owls', ace: 'Vi', comfort: { Vi: 12, "Kai'Sa": 7, Orianna: 5, Ornn: 4, Lulu: 4 }, lateBan: 'Yone' },
  { id: 'demo-3', name: 'Copper Foxes', ace: 'Rumble', comfort: { Rumble: 12, Rakan: 7, Xayah: 6, Ahri: 4, Viego: 4 }, lateBan: 'Maokai' },
  { id: 'demo-4', name: 'Tidewall Rams', ace: 'Jinx', comfort: { Jinx: 12, Nautilus: 7, Aatrox: 5, Sylas: 5, 'Lee Sin': 4 }, lateBan: 'Renata Glasc' },
];

export const DEMO_TEAMS: readonly TeamRef[] = TEAMS.map(({ id, name }) => ({ id, name }));

const ROUNDS = 6;
/** Chance to ban the opponent's strongest open comfort pick, and to use the saved late ban. */
const TARGET_BAN = 0.3;
const LATE_BAN = 0.7;
const ACE_EDGE = 0.22;

type Rng = () => number;

// mulberry32
const rng = (seed: number): Rng => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const weighted = (rand: Rng, options: readonly string[], weight: (c: string) => number): string => {
  let roll = rand() * options.reduce((sum, c) => sum + weight(c), 0);
  for (const c of options) {
    roll -= weight(c);
    if (roll < 0) return c;
  }
  return options.at(-1) as string;
};

const simulateGame = (
  rand: Rng,
  gameNumber: number,
  blue: DemoTeam,
  red: DemoTeam,
  locked: readonly string[],
): GameRecord => {
  let draft: GameDraft = newGameDraft(locked);
  const open = (): string[] =>
    ALL_CHAMPIONS.filter((c) => !locked.includes(c) && !draft.actions.some((a) => a.champion === c));
  const rolesLeft: Record<Side, Role[]> = { blue: [...ROLE_NAMES], red: [...ROLE_NAMES] };

  const choose = (side: Side, type: 'ban' | 'pick'): string => {
    const team = side === 'blue' ? blue : red;
    const rival = side === 'blue' ? red : blue;
    const available = open();
    if (type === 'ban') {
      if (gameNumber >= 3 && available.includes(team.lateBan) && rand() < LATE_BAN) return team.lateBan;
      const targets = Object.entries(rival.comfort)
        .sort((a, b) => b[1] - a[1])
        .map(([c]) => c)
        .filter((c) => available.includes(c));
      if (targets[0] && rand() < TARGET_BAN) return targets[0];
      return weighted(rand, available, () => 1);
    }
    const roles = rolesLeft[side];
    const role = roles[Math.floor(rand() * roles.length)] as Role;
    roles.splice(roles.indexOf(role), 1);
    const inRole = available.filter((c) => (ROLES[role] as readonly string[]).includes(c));
    return weighted(rand, inRole.length ? inRole : available, (c) => team.comfort[c] ?? 1);
  };

  for (const step of DRAFT_SEQUENCE) {
    const result = applyAction(draft, choose(step.side, step.type));
    if (!result.ok) throw new Error(`demo draft rejected: ${result.reason}`);
    draft = result.draft;
  }

  const has = (side: Side, champion: string): boolean =>
    draft.actions.some((a) => a.step.side === side && a.step.type === 'pick' && a.champion === champion);
  const blueWins = rand() < 0.5 + (has('blue', blue.ace) ? ACE_EDGE : 0) - (has('red', red.ace) ? ACE_EDGE : 0);
  const ref = ({ id, name }: DemoTeam): TeamRef => ({ id, name });
  return {
    gameNumber,
    blue: ref(blue),
    red: ref(red),
    winnerId: blueWins ? blue.id : red.id,
    actions: draft.actions.map((a, i) => ({
      seq: i + 1,
      type: a.step.type,
      teamId: a.step.side === 'blue' ? blue.id : red.id,
      champion: a.champion as string,
    })),
  };
};

/** Round robin of best-of-5 hard Fearless series between the made-up teams. */
export const generateDemoSeries = (seed: number = DEMO_SEED): SeriesRecord[] => {
  const rand = rng(seed);
  const out: SeriesRecord[] = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    for (let i = 0; i < TEAMS.length; i += 1) {
      for (let j = i + 1; j < TEAMS.length; j += 1) {
        const a = TEAMS[i] as DemoTeam;
        const b = TEAMS[j] as DemoTeam;
        const games: GameRecord[] = [];
        const locked: string[] = [];
        const wins = { [a.id]: 0, [b.id]: 0 };
        // First game: sides swap every round. After that the loser of the last game takes blue.
        let blue = round % 2 === 0 ? a : b;
        while (Math.max(wins[a.id] as number, wins[b.id] as number) < 3) {
          const red = blue === a ? b : a;
          const game = simulateGame(rand, games.length + 1, blue, red, locked);
          games.push(game);
          locked.push(...game.actions.filter((x) => x.type === 'pick').map((x) => x.champion));
          wins[game.winnerId as string] = (wins[game.winnerId as string] as number) + 1;
          blue = game.winnerId === a.id ? b : a;
        }
        const day = new Date(Date.UTC(2026, 1, 1 + out.length));
        out.push({
          seriesId: `demo-${String(out.length + 1).padStart(3, '0')}`,
          bestOf: 5,
          startedAt: day.toISOString(),
          valid: true,
          teams: [
            { id: a.id, name: a.name },
            { id: b.id, name: b.name },
          ],
          games,
        });
      }
    }
  }
  return out;
};

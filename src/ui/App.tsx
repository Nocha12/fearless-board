import { useEffect, useMemo, useRef, useState } from 'react';
import {
  availability,
  createBoard,
  finishGame,
  gameNumber,
  nextBanView,
  pick,
  rolePools,
  stepLabel,
  undo,
  undoGame,
  type Board,
  type BoardSetup,
} from '../board/board';
import { bestMatch, championList, parseRecordsFile, teamsByGames } from '../board/data-source';
import { prepSheet } from '../board/prep-sheet';
import { opponentReport } from '../board/report';
import { mainRoleOf, ROLE_NAMES } from '../data/champion-roles';
import { currentStep, isComplete, type GameDraft } from '../draft/game';
import { DRAFT_SEQUENCE, type Side } from '../draft/sequence';
import type { FearlessMode } from '../draft/series';
import type { SeriesRecord, TeamRef } from '../ingest/parse-feed';

interface Source {
  label: string;
  records: SeriesRecord[];
  demo: boolean;
}

interface SetupForm {
  ourId: string;
  oppId: string;
  bestOf: 3 | 5;
  mode: FearlessMode;
  firstBlueId: string;
}

const MODE_LABEL: Record<FearlessMode, string> = {
  hard: 'Hard Fearless (a picked champion is gone for both teams)',
  soft: 'Soft Fearless (gone only for the team that picked it)',
  none: 'Standard draft (no Fearless locks)',
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

const defaultForm = (teams: { team: TeamRef }[]): SetupForm => {
  const ourId = teams[0]?.team.id ?? '';
  const oppId = teams[1]?.team.id ?? ourId;
  return { ourId, oppId, bestOf: 5, mode: 'hard', firstBlueId: ourId };
};

const boardFrom = (form: SetupForm, teams: { team: TeamRef }[]): Board | null => {
  const a = teams.find((t) => t.team.id === form.ourId)?.team;
  const b = teams.find((t) => t.team.id === form.oppId)?.team;
  if (!a || !b || a.id === b.id) return null;
  const setup: BoardSetup = { teamA: a, teamB: b, bestOf: form.bestOf, mode: form.mode };
  return createBoard(setup, { blueTeamId: form.firstBlueId === b.id ? b.id : a.id });
};

export function App({ demoRecords }: { demoRecords: SeriesRecord[] }) {
  const [source, setSource] = useState<Source>({
    label: 'Example data: four invented teams, 156 simulated games. Not real match data.',
    records: demoRecords,
    demo: true,
  });
  const teams = useMemo(() => teamsByGames(source.records), [source]);
  const champions = useMemo(() => championList(source.records), [source]);
  const [form, setForm] = useState<SetupForm>(() => defaultForm(teams));
  const [board, setBoard] = useState<Board | null>(() => boardFrom(form, teams));
  const [notice, setNotice] = useState<string | null>(null);
  // Bumped on every start and file load so the series view always restarts from the new board.
  const [seriesId, setSeriesId] = useState(0);

  const loadFile = async (file: File) => {
    const parsed = parseRecordsFile(await file.text());
    if (!parsed.ok) {
      setNotice(parsed.error);
      return;
    }
    const next: Source = {
      label: `Local file ${file.name}: ${parsed.records.length} series. Read in this browser only, nothing is uploaded.`,
      records: parsed.records,
      demo: false,
    };
    const nextTeams = teamsByGames(next.records);
    const nextForm = defaultForm(nextTeams);
    setSource(next);
    setForm(nextForm);
    const nextBoard = boardFrom(nextForm, nextTeams);
    setBoard(nextBoard);
    setSeriesId((n) => n + 1);
    setNotice(nextBoard ? null : 'This file has fewer than two teams with valid games.');
  };

  const startSeries = () => {
    const b = boardFrom(form, teams);
    setSeriesId((n) => n + 1);
    if (!b) {
      setBoard(null);
      setNotice('Pick two different teams.');
    } else {
      setBoard(b);
      setNotice(null);
    }
  };

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Fearless Board</h1>
          <p className="tagline">Plan a Fearless Draft series on one board. Every number comes with the games behind it.</p>
        </div>
        <div className="source">
          <span className={source.demo ? 'badge demo' : 'badge local'}>{source.demo ? 'Demo data' : 'Local data'}</span>
          <span>{source.label}</span>
          <label className="file">
            Open local extract
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void loadFile(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </header>

      <SetupBar form={form} setForm={setForm} teams={teams} onStart={startSeries} />
      {notice && <p className="notice" role="alert">{notice}</p>}

      {board && (
        <SeriesView
          key={seriesId}
          initial={board}
          records={source.records}
          champions={champions}
        />
      )}
      <footer>
        Champion names are text only. League of Legends is a trademark of Riot Games, Inc. Not endorsed by Riot Games, Cloud9,
        JetBrains or GRID.
      </footer>
    </div>
  );
}

function SetupBar({
  form,
  setForm,
  teams,
  onStart,
}: {
  form: SetupForm;
  setForm: (f: SetupForm) => void;
  teams: { team: TeamRef; games: number }[];
  onStart: () => void;
}) {
  const options = teams.map(({ team, games }) => (
    <option key={team.id} value={team.id}>
      {team.name} ({games} games)
    </option>
  ));
  return (
    <section className="setup" aria-label="Series setup">
      <label>
        Our team
        <select value={form.ourId} onChange={(e) => setForm({ ...form, ourId: e.target.value, firstBlueId: e.target.value })}>
          {options}
        </select>
      </label>
      <label>
        Opponent
        <select value={form.oppId} onChange={(e) => setForm({ ...form, oppId: e.target.value })}>
          {options}
        </select>
      </label>
      <label>
        Series
        <select value={form.bestOf} onChange={(e) => setForm({ ...form, bestOf: Number(e.target.value) as 3 | 5 })}>
          <option value={3}>Best of 3</option>
          <option value={5}>Best of 5</option>
        </select>
      </label>
      <label>
        Rules
        <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as FearlessMode })}>
          {(['hard', 'soft', 'none'] as const).map((m) => (
            <option key={m} value={m}>
              {MODE_LABEL[m]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Game 1 blue side
        <select value={form.firstBlueId} onChange={(e) => setForm({ ...form, firstBlueId: e.target.value })}>
          {teams
            .filter(({ team }) => team.id === form.ourId || team.id === form.oppId)
            .map(({ team }) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
        </select>
      </label>
      <button type="button" className="primary" onClick={onStart}>
        Start new series
      </button>
    </section>
  );
}

function SeriesView({ initial, records, champions }: { initial: Board; records: SeriesRecord[]; champions: string[] }) {
  const [board, setBoard] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [scoutedId, setScoutedId] = useState(initial.setup.teamB.id);
  const [copied, setCopied] = useState(false);
  const [copyFallback, setCopyFallback] = useState<string | null>(null);
  const copyRequest = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { teamA, teamB } = board.setup;
  const scouted = scoutedId === teamA.id ? teamA : teamB;

  useEffect(() => {
    setCopyFallback(null);
    return () => {
      copyRequest.current += 1;
    };
  }, [records, board, scoutedId]);

  useEffect(() => () => {
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
  }, []);

  const copyPrepSheet = async () => {
    const request = ++copyRequest.current;
    const text = prepSheet(records, board, scoutedId);
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    setCopied(false);
    setCopyFallback(null);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      if (request !== copyRequest.current) return;
      setCopied(true);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      if (request === copyRequest.current) setCopyFallback(text);
    }
  };

  const change = (next: Board) => {
    setBoard(next);
    setError(null);
  };

  const apply = (champion: string | null) => {
    const r = pick(board, champion);
    if (r.ok) {
      setBoard(r.board);
      setError(null);
    } else setError(`Not allowed: ${r.reason.replace(/-/g, ' ')}.`);
  };

  const view = useMemo(
    () => (board.series.winner ? null : nextBanView(records, board, { scoutedTeamId: scoutedId })),
    [records, board, scoutedId],
  );
  const report = useMemo(() => opponentReport(records, scoutedId), [records, scoutedId]);

  return (
    <main className="grid">
      <section className="panel draft" aria-label="Draft">
        <div className="panel-head">
          <h2 data-testid="step">{stepLabel(board)}</h2>
          <Score board={board} />
        </div>
        <DraftColumns board={board} />
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        {!board.series.winner && !isComplete(board.draft) && (
          <Picker board={board} champions={champions} onPick={apply} onUndo={() => change(undo(board))} />
        )}
        {!board.series.winner && isComplete(board.draft) && (
          <RecordGame board={board} onRecord={(winnerId, nextBlueTeamId) => change(finishGame(board, { winnerId, nextBlueTeamId }))} onUndo={() => change(undo(board))} />
        )}
        {board.series.games.length > 0 && (board.series.winner || board.draft.actions.length === 0) && (
          <button type="button" className="undo-game" onClick={() => change(undoGame(board))}>
            Undo recorded game
          </button>
        )}
        <SeriesHistory board={board} />
      </section>

      <section className="panel bans" aria-label="Ban planner">
        <div className="panel-head">
          <h2>Bans against</h2>
          <select aria-label="Scouted team" value={scoutedId} onChange={(e) => setScoutedId(e.target.value)}>
            <option value={teamB.id}>{teamB.name}</option>
            <option value={teamA.id}>{teamA.name} (what they will ban against us)</option>
          </select>
          <button type="button" aria-live="polite" onClick={() => void copyPrepSheet()}>
            {copied ? 'Copied' : 'Copy prep sheet'}
          </button>
        </div>
        {copyFallback !== null && (
          <div>
            <p role="alert">Could not copy. Select the text below and copy it.</p>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{copyFallback}</pre>
          </div>
        )}
        {view ? <BanList view={view} team={scouted.name} /> : <p>The series is over.</p>}
        <Pools records={records} board={board} />
      </section>

      <section className="panel report" aria-label="Scouting report">
        <h2>{scouted.name}: draft habits</h2>
        <p className="muted">{report.games} past games in the loaded data.</p>
        <ReportList title="Most picked" lines={report.picks.map((l) => l.text)} />
        <ReportList title="Banned against them" lines={report.bansAgainst.map((l) => l.text)} />
        <ReportList title="Blue side first pick" lines={report.firstPicks.map((l) => l.text)} />
        <ReportList title="Macro & objectives" lines={report.macro.lines} empty="No macro objective data for this team." />
        <ReportList
          title="Games 1-2 vs games 3-5"
          lines={report.lateShift.lines}
          note={report.lateShift.caveat ?? undefined}
          empty="No pick or ban changes by 20 points or more."
        />
        <ReportList
          title="When their champion is denied"
          lines={report.banEffects.flatMap((e) => [e.text, ...(e.lockText ? [e.lockText] : [])])}
        />
      </section>
    </main>
  );
}

function Score({ board }: { board: Board }) {
  const { teamA, teamB, bestOf } = board.setup;
  const wins = (id: string) => board.series.games.filter((g) => g.winner === id).length;
  return (
    <span className="score" aria-label="Series score">
      {teamA.name} {wins(teamA.id)} - {wins(teamB.id)} {teamB.name} · Bo{bestOf}
    </span>
  );
}

const sideTeam = (board: Board, side: Side): TeamRef => {
  const { teamA, teamB } = board.setup;
  const blue = board.blueTeamId === teamA.id ? teamA : teamB;
  return side === 'blue' ? blue : blue === teamA ? teamB : teamA;
};

function DraftColumns({ board }: { board: Board }) {
  const current = currentStep(board.draft)?.index;
  const column = (side: Side) => {
    const steps = DRAFT_SEQUENCE.filter((s) => s.side === side);
    const cell = (type: 'ban' | 'pick') =>
      steps
        .filter((s) => s.type === type)
        .map((s) => {
          const action = board.draft.actions[s.index];
          const cls = ['slot', type, s.index === current ? 'current' : '', action && action.champion === null ? 'missed' : ''].join(' ');
          return (
            <li key={s.slot} className={cls} data-testid={`slot-${s.slot}`}>
              <span className="slot-name">{s.slot.replace('-ban', ' ban ')}</span>
              <span className="slot-champ">{action ? (action.champion ?? 'no ban') : ''}</span>
            </li>
          );
        });
    return (
      <div className={`side ${side}`}>
        <h3>
          {side === 'blue' ? 'Blue' : 'Red'} · {sideTeam(board, side).name}
        </h3>
        <ol className="bans-row">{cell('ban')}</ol>
        <ol className="picks-col">{cell('pick')}</ol>
      </div>
    );
  };
  return (
    <div className="columns">
      {column('blue')}
      {column('red')}
    </div>
  );
}

const reasonText = (board: Board, c: string): string | null => {
  const a = availability(board, c);
  if (a.ok) return null;
  if (a.reason === 'fearless-locked') return `locked · G${a.game}`;
  if (a.reason === 'already-used-this-game') return 'in this game';
  return a.reason === 'series-over' ? 'series over' : 'draft complete';
};

function Picker({
  board,
  champions,
  onPick,
  onUndo,
}: {
  board: Board;
  champions: string[];
  onPick: (c: string | null) => void;
  onUndo: () => void;
}) {
  const [query, setQuery] = useState('');
  const step = currentStep(board.draft);
  const q = query.trim().toLowerCase();
  const shown = champions.filter((c) => !q || c.toLowerCase().includes(q));
  const firstOpen = bestMatch(champions, query, (c) => availability(board, c).ok);
  const choose = (c: string | null) => {
    onPick(c);
    setQuery('');
  };
  return (
    <div className="picker">
      <div className="picker-bar">
        <input
          aria-label="Search champion"
          placeholder={`Type a champion for ${step?.type ?? ''}, Enter to lock in`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && firstOpen) choose(firstOpen);
          }}
        />
        {step?.type === 'ban' && (
          <button type="button" onClick={() => choose(null)}>
            No ban
          </button>
        )}
        <button type="button" onClick={onUndo} disabled={board.draft.actions.length === 0}>
          Undo
        </button>
      </div>
      <ul className="champs" aria-label="Champions">
        {shown.map((c) => {
          const why = reasonText(board, c);
          return (
            <li key={c}>
              <button type="button" disabled={why !== null} onClick={() => choose(c)} title={why ?? mainRoleOf(c) ?? 'position unknown'}>
                <span>{c}</span>
                {why && <small className="why">{why}</small>}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RecordGame({ board, onRecord, onUndo }: { board: Board; onRecord: (w: string, nextBlue: string) => void; onUndo: () => void }) {
  const { teamA, teamB } = board.setup;
  const [winner, setWinner] = useState<string | null>(null);
  // Common practice: the loser of a game chooses the side for the next one. Default to the loser on blue.
  const [nextBlue, setNextBlue] = useState<string | null>(null);
  const loser = winner === teamA.id ? teamB.id : winner === teamB.id ? teamA.id : null;
  const blue = nextBlue ?? loser ?? teamA.id;
  return (
    <div className="record">
      <p>Draft complete. Who won game {gameNumber(board)}?</p>
      <div className="row">
        {[teamA, teamB].map((t) => (
          <button key={t.id} type="button" className={winner === t.id ? 'primary' : ''} onClick={() => setWinner(t.id)}>
            {t.name} won
          </button>
        ))}
        <label>
          Next game blue side
          <select value={blue} onChange={(e) => setNextBlue(e.target.value)}>
            <option value={teamA.id}>{teamA.name}</option>
            <option value={teamB.id}>{teamB.name}</option>
          </select>
        </label>
        <button type="button" className="primary" disabled={!winner} onClick={() => winner && onRecord(winner, blue)}>
          Record game
        </button>
        <button type="button" onClick={onUndo}>
          Undo last
        </button>
      </div>
    </div>
  );
}

const picksBySide = (draft: GameDraft, side: Side) =>
  draft.actions.filter((a) => a.step.side === side && a.step.type === 'pick').map((a) => a.champion);

function SeriesHistory({ board }: { board: Board }) {
  const { series, setup } = board;
  if (series.games.length === 0)
    return <p className="muted">No games recorded yet. {series.mode === 'none' ? '' : 'Picks lock from game 2 on.'}</p>;
  const name = (id: string) => (id === setup.teamA.id ? setup.teamA.name : setup.teamB.name);
  return (
    <div className="history">
      <h3>Series so far</h3>
      <table>
        <thead>
          <tr>
            <th>Game</th>
            <th>Blue picks</th>
            <th>Red picks</th>
            <th>Winner</th>
          </tr>
        </thead>
        <tbody>
          {series.games.map((g) => (
            <tr key={g.gameNumber}>
              <td>G{g.gameNumber}</td>
              <td>
                <b>{name(g.blueTeam)}</b> {picksBySide(g.draft, 'blue').join(', ')}
              </td>
              <td>
                <b>{name(g.redTeam)}</b> {picksBySide(g.draft, 'red').join(', ')}
              </td>
              <td>{name(g.winner)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {series.mode !== 'none' && (
        <p className="muted">
          {series.mode === 'hard'
            ? `${series.games.length * 10} champions locked for both teams.`
            : 'Each team has lost the champions it picked.'}
        </p>
      )}
    </div>
  );
}

function BanList({ view, team }: { view: ReturnType<typeof nextBanView>; team: string }) {
  if (view.candidates.length === 0) return <p>No candidates: {team} has no past games in the loaded data.</p>;
  return (
    <>
      <p className="muted">
        Game {view.gameNumber}, {team} on {view.side} side. Champions already locked or banned are left out. Ordered by how often they take it when
        it is there on their turn, times the low end of their win range.
      </p>
      <ol className="candidates">
        {view.candidates.map((c) => (
          <li key={c.champion} className={c.enoughSample ? '' : 'thin'}>
            <div className="cand-head">
              <b>{c.champion}</b>
              <span className="role">{c.role ?? 'position unknown'}</span>
              <span className="sample">{c.enoughSample ? `${c.openGames} games` : 'few games'}</span>
            </div>
            {/* Below the sample threshold the board gives counts only, so no percentage bars. */}
            {c.enoughSample && (
              <div className="bars" aria-hidden="true">
                <Bar label="pick rate" value={c.weightedPickRate} />
                {c.weightedWinRange ? (
                  <RangeBar low={c.weightedWinRange.low} high={c.weightedWinRange.high} />
                ) : (
                  <span className="bar-label">no picked games</span>
                )}
              </div>
            )}
            <p>{c.text}</p>
          </li>
        ))}
      </ol>
    </>
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div className="bar">
      <span className="bar-label">
        {label} {pct(value)}
      </span>
      <span className="bar-track">
        <span className="bar-fill" style={{ width: pct(value) }} />
      </span>
    </div>
  );
}

function RangeBar({ low, high }: { low: number; high: number }) {
  return (
    <div className="bar">
      <span className="bar-label">
        win range {pct(low)}-{pct(high)}
      </span>
      <span className="bar-track">
        <span className="bar-range" style={{ left: pct(low), width: pct(Math.max(0, high - low)) }} />
        <span className="bar-mid" />
      </span>
    </div>
  );
}

function Pools({ records, board }: { records: SeriesRecord[]; board: Board }) {
  const teams = [board.setup.teamA, board.setup.teamB];
  return (
    <div className="pools">
      <h3>Champions left by position</h3>
      <p className="muted">Champions each team has picked in the loaded data that can play the position, and how many are still open.</p>
      <table>
        <thead>
          <tr>
            <th />
            {ROLE_NAMES.map((r) => (
              <th key={r}>{r}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => {
            const pools = rolePools(records, board, t.id);
            return (
              <tr key={t.id}>
                <th>{t.name}</th>
                {ROLE_NAMES.map((r) => (
                  <td key={r} title={pools[r].left.join(', ')} className={pools[r].left.length <= 2 ? 'low' : ''}>
                    {pools[r].left.length}/{pools[r].total}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ReportList({ title, lines, note, empty }: { title: string; lines: string[]; note?: string; empty?: string }) {
  return (
    <div className="report-block">
      <h3>{title}</h3>
      {note && <p className="muted">{note}</p>}
      {lines.length === 0 ? (
        <p className="muted">{empty ?? 'Nothing to show.'}</p>
      ) : (
        <ul>
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

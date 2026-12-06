// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import demoSeries from '../data/demo/demo-series.json';
import * as prepSheetModule from '../src/board/prep-sheet';
import type { SeriesRecord } from '../src/ingest/parse-feed';
import { App } from '../src/ui/App';
import { A, B, game, series } from './helpers/records';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const records = demoSeries as SeriesRecord[];
const search = () => screen.getByLabelText('Search champion') as HTMLInputElement;
const lockIn = (name: string) => {
  fireEvent.change(search(), { target: { value: name } });
  fireEvent.keyDown(search(), { key: 'Enter' });
};

// 20 champions in tournament order; picks are positions 7-12 and 17-20.
const GAME_ONE = [
  'Ashe', 'Vi', 'Azir', 'Yone', 'Rell', 'Lulu',
  'Ahri', 'Gnar', 'Sejuani', 'Jinx', 'Nami', 'Corki',
  'Kalista', 'Maokai', 'Poppy', 'Ornn',
  'Rakan', 'Xayah', 'Varus', 'Viego',
];

describe('App', () => {
  it('explains when the scouting report has no macro observations', () => {
    render(<App demoRecords={[series('1', [game(1, { won: true })])]} />);
    const report = screen.getByLabelText('Scouting report');
    expect(within(report).getByRole('heading', { name: 'Macro & objectives' })).toBeTruthy();
    expect(within(report).getByText('No macro objective data for this team.')).toBeTruthy();
  });

  it('updates macro observations when the scouted team changes', () => {
    // Alpha takes first blood; Beta takes first tower and first void grub in one game.
    const empty = { firstBlood: false, firstTower: false, firstVoidGrub: false, dragons: 0, voidGrubs: 0, heralds: 0, barons: 0, towers: 0 };
    const history = [series('1', [{ ...game(1, { won: true }), macro: {
      durationSec: 1200, blue: { ...empty, firstBlood: true }, red: { ...empty, firstTower: true, firstVoidGrub: true, voidGrubs: 1 },
    } }])];
    render(<App demoRecords={history} />);
    const report = screen.getByLabelText('Scouting report');
    fireEvent.change(screen.getByLabelText('Scouted team'), { target: { value: A.id } });
    expect(within(report).getByText('First blood: 1 of 1; first tower: 0 of 1; first void grub: 0 of 1 (fewer than 5 games, no rate).')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Scouted team'), { target: { value: B.id } });
    expect(within(report).getByText('First blood: 0 of 1; first tower: 1 of 1; first void grub: 1 of 1 (fewer than 5 games, no rate).')).toBeTruthy();
  });

  it('offers to copy a prep sheet in the ban planner', () => {
    render(<App demoRecords={records} />);
    expect(within(screen.getByLabelText('Ban planner')).getByRole('button', { name: 'Copy prep sheet' })).toBeTruthy();
  });

  it('copies the current board and scouted team and shows success for two seconds', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const sheet = vi.spyOn(prepSheetModule, 'prepSheet');
    render(<App demoRecords={records} />);
    const scouted = screen.getByLabelText('Scouted team') as HTMLSelectElement;
    fireEvent.change(scouted, { target: { value: scouted.options[1]!.value } });
    lockIn('Ashe');

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy prep sheet' })));
    expect(sheet).toHaveBeenCalledWith(records, expect.objectContaining({
      draft: expect.objectContaining({ actions: expect.arrayContaining([expect.objectContaining({ champion: 'Ashe' })]) }),
    }), scouted.value);
    expect(writeText).toHaveBeenCalledWith(sheet.mock.results[0]!.value);
    expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy();
    fireEvent.change(scouted, { target: { value: scouted.options[0]!.value } });
    act(() => vi.advanceTimersByTime(1999));
    expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('button', { name: 'Copy prep sheet' })).toBeTruthy();
  });

  it.each(['unavailable', 'rejected'])('shows the sheet for manual copying when clipboard is %s', async (reason) => {
    const writeText = vi.fn().mockRejectedValue(new Error('Permission denied'));
    vi.stubGlobal('navigator', reason === 'unavailable' ? {} : { clipboard: { writeText } });
    const sheet = vi.spyOn(prepSheetModule, 'prepSheet');
    const { container } = render(<App demoRecords={records} />);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy prep sheet' })));
    expect(screen.getByRole('alert').textContent).toBe('Could not copy. Select the text below and copy it.');
    expect(container.querySelector('pre')?.textContent).toBe(sheet.mock.results[0]!.value);
    expect(screen.getByRole('button', { name: 'Copy prep sheet' })).toBeTruthy();

    const scouted = screen.getByLabelText('Scouted team') as HTMLSelectElement;
    fireEvent.change(scouted, { target: { value: scouted.options[1]!.value } });
    expect(container.querySelector('pre')).toBeNull();
  });

  it('ignores a copy result from before the scouted team changed', async () => {
    let finishCopy!: () => void;
    const writeText = vi.fn(() => new Promise<void>((resolve) => { finishCopy = resolve; }));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<App demoRecords={records} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy prep sheet' }));
    const scouted = screen.getByLabelText('Scouted team') as HTMLSelectElement;
    fireEvent.change(scouted, { target: { value: scouted.options[1]!.value } });
    await act(async () => finishCopy());
    expect(screen.getByRole('button', { name: 'Copy prep sheet' })).toBeTruthy();
  });

  it('says the demo data is invented and starts a Bo5 between the two teams with the most games', () => {
    render(<App demoRecords={records} />);
    expect(screen.getByText(/four invented teams/)).toBeTruthy();
    expect(screen.getByTestId('step').textContent).toMatch(/^Game 1 · .+ \(blue\) ban 1$/);
    expect(screen.getByLabelText('Series score').textContent).toMatch(/0 - 0 .* Bo5/);
  });

  it('locks in the exact name on Enter even when another champion contains it', () => {
    render(<App demoRecords={records} />);
    lockIn('Vi');
    expect(screen.getByTestId('slot-B-ban1').textContent).toContain('Vi');
    expect(screen.getByTestId('slot-B-ban1').textContent).not.toContain('Anivia');
    lockIn('lee');
    expect(screen.getByTestId('slot-R-ban1').textContent).toContain('Lee Sin');
  });

  it('runs a game through the board and locks its picks in game 2', () => {
    render(<App demoRecords={records} />);
    for (const c of GAME_ONE) lockIn(c);
    expect(screen.getByTestId('slot-B1').textContent).toContain('Ahri');
    expect(screen.getByText(/Draft complete/)).toBeTruthy();
    const record = screen.getByText(/Draft complete/).closest('.record') as HTMLElement;
    fireEvent.click(within(record).getAllByRole('button', { name: /won$/ })[0]!);
    fireEvent.click(within(record).getByRole('button', { name: 'Record game' }));

    expect(screen.getByTestId('step').textContent).toMatch(/^Game 2 · /);
    expect(screen.getByLabelText('Series score').textContent).toMatch(/1 - 0/);
    // Ahri was picked in game 1: the picker shows it as locked and will not take it.
    fireEvent.change(search(), { target: { value: 'Ahri' } });
    const ahri = within(screen.getByLabelText('Champions')).getByRole('button', { name: /Ahri/ }) as HTMLButtonElement;
    expect(ahri.disabled).toBe(true);
    expect(ahri.textContent).toContain('locked · G1');
    // Ashe was only banned, so it is free again.
    fireEvent.change(search(), { target: { value: 'Ashe' } });
    const ashe = within(screen.getByLabelText('Champions')).getByRole('button', { name: /Ashe/ }) as HTMLButtonElement;
    expect(ashe.disabled).toBe(false);
  });

  it('lists ban candidates against the opponent with the games behind each one', () => {
    render(<App demoRecords={records} />);
    const planner = screen.getByLabelText('Ban planner');
    const items = within(planner).getAllByRole('listitem');
    expect(items.length).toBeGreaterThan(0);
    expect(items[0]!.textContent).toMatch(/picked in \d+ of \d+ games? where it was still there on their turn/);
  });

  it('drops a candidate from the list once it is banned in the current draft', () => {
    render(<App demoRecords={records} />);
    const planner = screen.getByLabelText('Ban planner');
    const top = within(planner).getAllByRole('listitem')[0]!.querySelector('b')!.textContent!;
    lockIn(top);
    const names = within(planner)
      .getAllByRole('listitem')
      .map((li) => li.querySelector('b')?.textContent);
    expect(names).not.toContain(top);
  });

  it('starts over on "Start new series" with the same settings and when only the blue side changes', () => {
    render(<App demoRecords={records} />);
    lockIn('Ashe');
    expect(screen.getByTestId('slot-B-ban1').textContent).toContain('Ashe');
    fireEvent.click(screen.getByRole('button', { name: 'Start new series' }));
    expect(screen.getByTestId('slot-B-ban1').textContent).not.toContain('Ashe');
    const blueBefore = screen.getByTestId('step').textContent;
    const blueSelect = screen.getByLabelText('Game 1 blue side') as HTMLSelectElement;
    const other = [...blueSelect.options].find((o) => o.value !== blueSelect.value)!;
    fireEvent.change(blueSelect, { target: { value: other.value } });
    fireEvent.click(screen.getByRole('button', { name: 'Start new series' }));
    expect(screen.getByTestId('step').textContent).not.toBe(blueBefore);
    expect(screen.getByTestId('step').textContent).toContain(other.textContent!);
  });

  it('takes back a game recorded with the wrong winner', () => {
    render(<App demoRecords={records} />);
    for (const c of GAME_ONE) lockIn(c);
    const record = screen.getByText(/Draft complete/).closest('.record') as HTMLElement;
    fireEvent.click(within(record).getAllByRole('button', { name: /won$/ })[0]!);
    fireEvent.click(within(record).getByRole('button', { name: 'Record game' }));
    expect(screen.getByLabelText('Series score').textContent).toMatch(/1 - 0/);
    fireEvent.click(screen.getByRole('button', { name: 'Undo recorded game' }));
    expect(screen.getByLabelText('Series score').textContent).toMatch(/0 - 0/);
    expect(screen.getByText(/Draft complete/)).toBeTruthy();
  });

  it('shows counts but no percentage bars for candidates with few games', () => {
    render(<App demoRecords={records} />);
    const items = [...document.querySelectorAll('.candidates li')];
    for (const li of items) {
      const thin = li.classList.contains('thin');
      expect(li.querySelector('.bars') === null).toBe(thin);
    }
    expect(document.body.textContent).not.toMatch(/win range 0%-0%/);
  });

  it('shows an error instead of a blank page for a game without sides', async () => {
    render(<App demoRecords={records} />);
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    const bad = [{ ...records[0]!, games: [{ ...records[0]!.games[0]!, blue: undefined }] }];
    fireEvent.change(input, { target: { files: [new File([JSON.stringify(bad)], 'x.json')] } });
    expect((await screen.findByRole('alert')).textContent).toMatch(/missing a side/);
    expect(screen.getByLabelText('Draft')).toBeTruthy();
  });

  it('rejects a file that is not a series extract', async () => {
    render(<App demoRecords={records} />);
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File(['{"not":"a list"}'], 'x.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/Expected a list of series/);
  });

  it('filters champions and ban candidates by position and supports quick-ban on ban turns', () => {
    render(<App demoRecords={records} />);
    // Filter champion picker to support only
    const champFilter = screen.getByRole('group', { name: 'Filter champions by position' });
    fireEvent.click(within(champFilter).getByRole('button', { name: 'support' }));
    const champList = screen.getByLabelText('Champions');
    expect(within(champList).queryByRole('button', { name: 'Thresh' })).toBeTruthy();
    expect(within(champList).queryByRole('button', { name: 'Rumble' })).toBeNull();

    // Quick-ban top candidate straight from Ban planner
    const planner = screen.getByLabelText('Ban planner');
    const topName = within(planner).getAllByRole('listitem')[0]!.querySelector('b')!.textContent!;
    fireEvent.click(within(planner).getByRole('button', { name: `Ban ${topName}` }));
    expect(screen.getByTestId('slot-B-ban1').textContent).toContain(topName);
    // Next turn is Red ban 1 (Copper Foxes' own ban turn): quick-ban against Copper Foxes is hidden
    expect(within(planner).queryByRole('button', { name: /^Ban / })).toBeNull();
  });

  it('marks and optionally hides ban candidates whose main role is already picked by the scouted team', () => {
    render(<App demoRecords={records} />);
    // 6 bans + B1 pick + R1 pick (Copper Foxes picks Rumble -> top)
    for (const c of ['Ashe', 'Bard', 'Corki', 'Draven', 'Ezreal', 'Fiora', 'Orianna', 'Rumble']) {
      lockIn(c);
    }
    const planner = screen.getByLabelText('Ban planner');
    // During a pick turn quick-ban buttons must not render
    expect(within(planner).queryByRole('button', { name: /^Ban / })).toBeNull();
    // Hide filled roles toggle appears because Copper Foxes filled top
    const toggle = within(planner).getByLabelText(/Hide filled \(top\)/) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    // Unconditionally assert Role filled tag appears and Hide filled removes all filled-role cards
    expect(within(planner).getAllByText('Role filled').length).toBeGreaterThan(0);
    fireEvent.click(toggle);
    expect(within(planner).queryByText('Role filled')).toBeNull();
  });

  it('renders the head-to-head macro comparison table for both teams', () => {
    render(<App demoRecords={records} />);
    const cmp = screen.getByLabelText('Head-to-head macro comparison');
    expect(cmp.textContent).toContain('Harbor Kites');
    expect(cmp.textContent).toContain('Copper Foxes');
    expect(cmp.textContent).toContain('First blood');
    expect(cmp.textContent).toContain('Avg game length');
  });
});

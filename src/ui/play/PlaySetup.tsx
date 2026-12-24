import { useState } from 'react';
import { rostersStore, saveGame, settingsStore, useStore } from '../../store';
import { navigate, queryParam } from '../../router';
import { getIndex } from '../../useCatalogue';
import { Evaluator } from '../../bsdata/engine';
import { describeUnit } from '../../roster/summary';
import { makeUnitState, newGame, newPlayer, type PlayerState } from '../../play/game';
import { resolveSource } from '../../bsdata/loader';
import type { Roster } from '../../roster/model';
import { ErrorBox, Loading } from '../common';
import { DISCLAIMER, PLAY_STYLES, RULES_EDITION, type PlayStyle } from '../../play/rules';
import { type DrillLevel, drillOf } from '../../play/drills';
import { Rich } from '../common';

async function buildPlayer(name: string, roster: Roster | undefined, onProgress: (m: string) => void): Promise<PlayerState> {
  const p = newPlayer(name);
  if (!roster) return p;
  const source = resolveSource(roster.source, settingsStore.get().customSources);
  const index = await getIndex(source, roster.catalogueFile, onProgress);
  const ev = new Evaluator(index, roster);
  p.rosterUid = roster.uid;
  p.armyName = roster.name;
  p.faction = roster.catalogueName;
  const bySel = new Map<string, ReturnType<typeof makeUnitState>>();
  for (const r of ev.roots) {
    if (r.node.type !== 'unit' && r.node.type !== 'model') continue;
    const u = makeUnitState(describeUnit(ev, r));
    u.entryId = r.node.id;
    u.selUid = r.sel.uid;
    bySel.set(r.sel.uid, u);
    p.units.push(u);
  }
  // Leader / Support attachments made in the army list.
  for (const a of ev.attachments()) {
    const from = bySel.get(a.from.sel.uid);
    const to = a.to && bySel.get(a.to.sel.uid);
    if (from && to) {
      from.attachedTo = to.uid;
      from.attachedAs = a.label;
    }
  }
  // Keep attached units next to their bodyguard.
  const pos = new Map(p.units.map((u, i) => [u.uid, i]));
  const rank = (u: (typeof p.units)[number]) => (pos.get(u.attachedTo ?? u.uid) ?? 0) * 2 + (u.attachedTo ? 1 : 0);
  p.units.sort((x, y) => rank(x) - rank(y));
  return p;
}

export default function PlaySetup() {
  const rosters = useStore(rostersStore);
  const preselect = queryParam('roster') ?? '';
  // Learning drill from /learn (?drill=1 to 4); anything else means a full game.
  const drillParam = Number(queryParam('drill'));
  const drill = ([1, 2, 3, 4] as const).find((d) => d === drillParam) as DrillLevel | undefined;
  const d = drill ? drillOf(drill) : undefined;
  const [names, setNames] = useState(['Player 1', 'Player 2']);
  const [lists, setLists] = useState<string[]>([preselect, '']);
  const [style, setStyle] = useState<PlayStyle>('casual');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const start = async () => {
    setError('');
    try {
      const players = await Promise.all(
        [0, 1].map((i) =>
          buildPlayer(
            names[i] || `Player ${i + 1}`,
            rosters.find((r) => r.uid === lists[i]),
            setBusy,
          ),
        ),
      );
      const g = newGame(players[0], players[1]);
      g.style = drill ? 'casual' : style;
      g.drill = drill;
      saveGame(g);
      navigate(`/play/${g.uid}`);
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setBusy('');
    }
  };

  return (
    <>
      <div className="topbar">
        <button className="icon ghost" onClick={() => navigate('/')} aria-label="Back">
          ←
        </button>
        <div className="title">{d ? `Drill ${d.level} · ${d.name}` : 'New game'}</div>
      </div>
      <div className="page stack">
        {d && (
          <div className="card drill-card">
            <h2 style={{ margin: 0 }}>
              <span className="gold">Drill {d.level}</span> · {d.name}
            </h2>
            <div className="small muted">
              {d.sub} · {d.time} · {d.rounds} battle rounds
            </div>
            <p className="small">
              <b>Units:</b> {d.units} Any units work, and you can also play with no list.
            </p>
            <p className="small">
              <b>Scoring:</b> <Rich text={d.scoring} />
            </p>
            <a className="small" href="#/learn">
              Choose a different drill
            </a>
          </div>
        )}
        <div className="grid2">
          {[0, 1].map((i) => (
            <div key={i} className="card">
              <h3>Player {i + 1}</h3>
              <label className="field">
                <span>Name</span>
                <input value={names[i]} onChange={(e) => setNames(names.map((n, k) => (k === i ? e.target.value : n)))} />
              </label>
              <label className="field">
                <span>Army list</span>
                <select value={lists[i]} onChange={(e) => setLists(lists.map((l, k) => (k === i ? e.target.value : l)))}>
                  <option value="">No list: guided game (rules, dice, scoring)</option>
                  {rosters.map((r) => (
                    <option key={r.uid} value={r.uid}>
                      {r.name} — {r.catalogueName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ))}
        </div>
        {!drill && (
          <div className="card">
            <h3>Type of game</h3>
            {PLAY_STYLES.map((ps) => (
              <label key={ps.style} className="opt" style={{ alignItems: 'flex-start' }}>
                <input type="radio" name="style" checked={style === ps.style} onChange={() => setStyle(ps.style)} style={{ marginTop: 3 }} />
                <span className="name">
                  <b>{ps.title}</b>
                  <span className="small muted" style={{ display: 'block' }}>
                    {ps.blurb}
                  </span>
                </span>
              </label>
            ))}
            <p className="tiny muted" style={{ marginBottom: 0 }}>
              You can switch during the game. The Glossary tab explains the differences.
            </p>
          </div>
        )}
        <div className="card small">
          <b>No army lists? No problem.</b> Every step of the game gets a checklist of what to do, check and think about, plus dice rollers, score tracking and an attack
          calculator where you type in the stats. Army lists add unit tracking and fill in stats for you.
        </div>
        <p className="small muted">
          Tip: add your opponent’s list too. The attack helper then fills in their Toughness, saves and wounds automatically and tracks casualties.
        </p>
        {busy && <Loading text={busy} />}
        {error && <ErrorBox error={error} />}
        <button className="primary big" onClick={start} disabled={!!busy} style={{ width: '100%' }}>
          {d ? `Start Drill ${d.level}` : 'Start game'}
        </button>
        <p className="banner">
          Rules reminders follow the {RULES_EDITION} turn structure. {DISCLAIMER}
        </p>
      </div>
    </>
  );
}

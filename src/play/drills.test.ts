import { describe, expect, it } from 'vitest';
import { DRILLS, ITEM_LEVEL, ITEM_TEXT, STEP_LEVEL, drillAdvice, guideStep, type DrillLevel } from './drills';
import { type GameState, addUnit, currentStep, jumpTo, makeUnitState, newGame, newPlayer, nextStep, prevStep, rematch, removeUnit, setDrill } from './game';
import { quickSheet } from './quickUnit';
import { PRE_BATTLE, TURN } from './rules';

const steps = [...PRE_BATTLE, ...TURN.flatMap((p) => p.steps)];
const start = (drill?: DrillLevel) => {
  const g = newGame(newPlayer('A'), newPlayer('B'));
  g.drill = drill;
  return g;
};
const toBattle = (g: GameState) => {
  while (g.stage === 'prebattle') g = nextStep(g);
  return g;
};
const turnPhases = (g: GameState) => {
  const seen: string[] = [];
  const who = g.activePlayer;
  while (g.stage === 'battle' && g.activePlayer === who) {
    const id = currentStep(g).phase!.id;
    if (seen[seen.length - 1] !== id) seen.push(id);
    g = nextStep(g);
  }
  return seen;
};
const gun = { name: 'Rifle', kind: 'ranged' as const, range: '24"', attacks: '2', skill: '3+', strength: '4', ap: '0', damage: '1' };
const unit = (name: string, armed = true) => makeUnitState(quickSheet({ name, models: 5, W: '2', weapons: armed ? [gun] : [] }));

describe('drill content', () => {
  it('only refers to steps and checklist items that exist', () => {
    const ids = new Set(steps.map((s) => s.id));
    const items = new Set(steps.flatMap((s) => s.checklist.map((i) => `${s.id}:${i.id}`)));
    for (const k of Object.keys(STEP_LEVEL)) expect(ids.has(k), k).toBe(true);
    for (const k of [...Object.keys(ITEM_LEVEL), ...Object.keys(ITEM_TEXT)]) expect(items.has(k), k).toBe(true);
  });

  it('leaves the full game untouched', () => {
    for (const s of steps) expect(guideStep(s, undefined)).toBe(s);
  });

  it('shows something to do in every step, with unique ids', () => {
    for (const d of DRILLS)
      for (const s of steps.filter((x) => (STEP_LEVEL[x.id] ?? 1) <= d.level)) {
        const list = guideStep(s, d.level).checklist.filter((i) => i.play !== 'matched');
        expect(list.length, `${d.level} ${s.id}`).toBeGreaterThan(0);
        expect(new Set(list.map((i) => i.id)).size).toBe(list.length);
      }
  });

  it('keeps Stratagem reactions for Drill 4, including Fire Overwatch', () => {
    const move = steps.find((s) => s.id === 'move-units')!;
    expect(guideStep(move, 3).reactions).toBeUndefined();
    expect(guideStep(move, 4).reactions?.join()).toContain('Fire Overwatch');
  });
});

describe('drill flow', () => {
  it('uses only the phases each drill teaches', () => {
    expect(turnPhases(toBattle(start(1)))).toEqual(['movement', 'shooting', 'end']);
    expect(turnPhases(toBattle(start(2)))).toEqual(['command', 'movement', 'shooting', 'charge', 'fight', 'end']);
    expect(turnPhases(toBattle(start(4)))).toEqual(TURN.map((p) => p.id));
    expect(turnPhases(toBattle(start()))).toEqual(TURN.map((p) => p.id));
  });

  it('ends after the drill’s number of rounds', () => {
    for (const d of DRILLS) {
      let g = toBattle(start(d.level));
      let last = 0;
      while (g.stage === 'battle') {
        last = g.round;
        g = nextStep(g);
      }
      expect(last).toBe(d.rounds);
    }
  });

  it('goes back through exactly the steps it came from', () => {
    for (const level of [1, 2, 3, 4, undefined] as const) {
      let g = start(level);
      const path: string[] = [];
      const at = (x: GameState) => `${x.stage} ${x.round} ${x.activePlayer} ${currentStep(x).step.id}`;
      for (let i = 0; i < 40 && g.stage !== 'ended'; i++) {
        path.push(at(g));
        g = nextStep(g);
      }
      while (path.length) {
        g = prevStep(g);
        expect(at(g)).toBe(path.pop());
      }
    }
  });

  it('adds the next layer without losing the game', () => {
    let g = jumpTo(toBattle(start(1)), 3, 1); // resolving shooting
    addUnit(g, 0, unit('Squad'));
    g.players[0].vpPrimary = 2;
    g = setDrill(g, 2);
    expect(currentStep(g).step.id).toBe('shoot-resolve');
    expect(g.players[0].vpPrimary).toBe(2);
    expect(g.players[0].units).toHaveLength(1);
    expect(currentStep(nextStep(g)).phase!.id).toBe('charge');
  });

  it('moves on when the current step is not in the new drill', () => {
    const g = jumpTo(toBattle(start()), 4); // Charge phase
    expect(currentStep(setDrill(g, 1)).step.id).toBe('end-turn');
  });

  it('ignores jumps to a phase the drill leaves out', () => {
    const g = toBattle(start(1));
    expect(currentStep(jumpTo(g, 5)).step.id).toBe(currentStep(g).step.id);
  });
});

describe('units in drills', () => {
  it('adds and removes units at any time', () => {
    const g = toBattle(start(1));
    const squad = unit('Squad');
    const captain = unit('Captain');
    captain.attachedTo = squad.uid;
    addUnit(g, 0, squad);
    addUnit(g, 0, captain);
    removeUnit(g, 0, squad.uid);
    expect(g.players[0].units.map((u) => u.sheet.name)).toEqual(['Captain']);
    expect(g.players[0].units[0].attachedTo).toBeUndefined();
  });

  it('starts the next drill with the same units at full strength', () => {
    const g = toBattle(start(1));
    addUnit(g, 0, unit('Squad'));
    g.players[0].units[0].modelsRemaining = 1;
    g.players[0].vpPrimary = 3;
    const n = rematch(g, 2);
    expect(n.uid).not.toBe(g.uid);
    expect([n.drill, n.stage, n.players[0].vpPrimary, n.players[0].units[0].modelsRemaining]).toEqual([2, 'prebattle', 0, 5]);
  });

  it('gives advice but never needs units', () => {
    const a = newPlayer('A');
    expect(drillAdvice(1, [a, newPlayer('B')])).toEqual([]);
    a.units.push(unit('Brawlers', false));
    const advice = drillAdvice(1, [a, newPlayer('B')]).join(' ');
    expect(advice).toContain('suggests 2–3');
    expect(advice).toContain('no ranged weapons');
  });
});

describe('drill wording', () => {
  it('simplifies phase intros and describes the next layer', async () => {
    const { phaseIntro, nextLayer } = await import('./drills');
    const cmd = TURN.find((p) => p.id === 'command')!;
    expect(phaseIntro('command', cmd.intro, 2)).not.toMatch(/Command Points/);
    expect(phaseIntro('command', cmd.intro, 4)).toBe(cmd.intro);
    expect(phaseIntro('command', cmd.intro, undefined)).toBe(cmd.intro);
    expect(nextLayer(1).level).toBe(2);
    expect(nextLayer(4).level).toBeUndefined();
  });
});

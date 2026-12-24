import { describe, expect, it } from 'vitest';
import { adjustWounds, formationLeadership, formations, isFormationHalfStrength, isHalfStrength, makeUnitState, newGame, newPlayer, nextStep } from './game';
import { PRE_BATTLE, TURN, applies } from './rules';
import type { UnitSheet } from '../roster/summary';

const sheet: UnitSheet = {
  name: 'Squad', points: 100, models: 10, composition: [], stats: [{ name: 'Squad', M: '6"', T: '4', Sv: '3+', W: '2', Ld: '6+', OC: '2', extra: {} }],
  weapons: [], abilities: [], rules: [], otherProfiles: [], keywords: [], factionKeywords: [], upgrades: [],
};

describe('game flow', () => {
  it('walks pre-battle, turns and rounds', () => {
    let g = newGame(newPlayer('A'), newPlayer('B'));
    const casualSteps = PRE_BATTLE.filter((st) => applies(st, 'casual')).length;
    for (let i = 0; i < casualSteps; i++) g = nextStep(g);
    expect(g.stage).toBe('battle');
    expect(g.round).toBe(1);
    const stepsPerTurn = TURN.reduce((s, p) => s + p.steps.length, 0);
    for (let i = 0; i < stepsPerTurn; i++) g = nextStep(g);
    expect(g.activePlayer).toBe(1);
    expect(g.round).toBe(1);
    for (let i = 0; i < stepsPerTurn; i++) g = nextStep(g);
    expect(g.activePlayer).toBe(0);
    expect(g.round).toBe(2);
    for (let i = 0; i < stepsPerTurn * 8; i++) g = nextStep(g);
    expect(g.stage).toBe('ended');
  });

  it('tracks wounds and half strength', () => {
    const u = makeUnitState(sheet);
    adjustWounds(u, 9);
    expect(u.modelsRemaining).toBe(6);
    expect(u.woundsLost).toBe(1);
    expect(isHalfStrength(u)).toBe(false);
    adjustWounds(u, 1);
    expect(u.modelsRemaining).toBe(5);
    expect(u.woundsLost).toBe(0);
    expect(isHalfStrength(u)).toBe(true);
    adjustWounds(u, -1);
    expect(u.modelsRemaining).toBe(6);
    expect(u.woundsLost).toBe(1);
  });
});

describe('attached units', () => {
  it('groups leaders with their bodyguard until it is destroyed', () => {
    const p = newPlayer('A');
    const squad = makeUnitState(sheet);
    const leader = makeUnitState({ ...sheet, name: 'Captain', models: 1, stats: [{ ...sheet.stats[0], name: 'Captain', W: '5', Ld: '5+' }] });
    const other = makeUnitState({ ...sheet, name: 'Other' });
    leader.attachedTo = squad.uid;
    p.units.push(squad, leader, other);

    let f = formations(p);
    expect(f.map((x) => x.members.map((m) => m.sheet.name))).toEqual([['Squad', 'Captain'], ['Other']]);
    expect(formationLeadership(f[0])).toBe(5);

    adjustWounds(squad, 12); // 6 of 10 squad models destroyed → 5 of 11 models left
    expect(isFormationHalfStrength(f[0])).toBe(true);

    squad.modelsRemaining = 0;
    f = formations(p);
    expect(f.map((x) => x.members.map((m) => m.sheet.name))).toEqual([['Squad'], ['Captain'], ['Other']]);
  });
});

describe('play styles', () => {
  const titles = (style: 'casual' | 'matched') => {
    let g = newGame(newPlayer('A'), newPlayer('B'));
    g.style = style;
    const seen: string[] = [];
    while (g.stage === 'prebattle') {
      seen.push(PRE_BATTLE[g.preStep].id);
      g = nextStep(g);
    }
    return seen;
  };
  it('skips event-only pre-battle steps in casual games', () => {
    expect(titles('casual')).not.toContain('layout');
    expect(titles('matched')).toContain('layout');
    expect(titles('matched')).toEqual(['muster', 'mission', 'layout', 'battlefield', 'zones', 'secondaries', 'formations', 'deploy', 'redeploy', 'first', 'prebattle']);
  });
});

describe('per-turn markers', () => {
  it('clears both players’ fought/charged/moved markers when a new turn starts', () => {
    let g = newGame(newPlayer('A'), newPlayer('B'));
    g.players[0].units.push(makeUnitState(sheet));
    g.players[1].units.push(makeUnitState(sheet));
    while (g.stage === 'prebattle') g = nextStep(g);
    expect(g.activePlayer).toBe(0);
    // During A's turn, both units fight; A's unit charged and Advanced earlier.
    g.players[0].units[0].fought = true;
    g.players[0].units[0].charged = true;
    g.players[0].units[0].moved = 'advance';
    g.players[1].units[0].fought = true;
    g.players[1].units[0].shot = true; // e.g. Fire Overwatch
    const turnSteps = TURN.reduce((n, p) => n + p.steps.length, 0);
    for (let i = 0; i < turnSteps; i++) g = nextStep(g);
    expect(g.activePlayer).toBe(1);
    for (const p of g.players) {
      const u = p.units[0];
      expect([u.fought, u.charged, u.shot, u.moved]).toEqual([false, false, false, 'none']);
    }
  });
});

/** Game (Play mode) state. Plain JSON so it can be saved and resumed. */
import type { UnitSheet } from '../roster/summary';
import { parseNum } from './dice';
import { PRE_BATTLE, TURN, type PlayStyle, type Step, applies } from './rules';
import { type DrillLevel, roundsFor, stepInDrill } from './drills';
import { uid } from '../roster/model';

export type MoveKind = 'none' | 'stationary' | 'normal' | 'advance' | 'fallback' | 'ingress';

export interface UnitState {
  uid: string;
  sheet: UnitSheet;
  startingModels: number;
  modelsRemaining: number;
  /** Wounds per model (from the first stat line). */
  woundsPerModel: number;
  /** Wounds already lost on the currently damaged model. */
  woundsLost: number;
  battleShocked: boolean;
  inReserves: boolean;
  /** Per-turn flags; reset at the start of the owning player's turn. */
  moved: MoveKind;
  advanceRoll?: number;
  shot: boolean;
  charged: boolean;
  chargeRoll?: number;
  fought: boolean;
  usedOneShot: string[];
  notes?: string;
  /** Uid of the bodyguard unit this Leader / Support unit is attached to. */
  attachedTo?: string;
  /** How it is attached, e.g. "Leader" or "Supported by". */
  attachedAs?: string;
  /** Datasheet entry id and roster selection uid (used to find unit photos). */
  entryId?: string;
  selUid?: string;
}

export interface PlayerState {
  name: string;
  rosterUid?: string;
  armyName: string;
  faction: string;
  cp: number;
  vpPrimary: number;
  vpSecondary: number;
  /** Army painted to a Battle Ready standard (+10VP in matched play). */
  battleReady?: boolean;
  units: UnitState[];
}

export interface LogEntry {
  at: number;
  round: number;
  player: number;
  text: string;
}

export interface GameState {
  uid: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  players: [PlayerState, PlayerState];
  stage: 'prebattle' | 'battle' | 'ended';
  preStep: number;
  round: number;
  firstPlayer: 0 | 1;
  activePlayer: 0 | 1;
  phase: number;
  step: number;
  /** Round + player for which CP was already granted, to avoid double-adding. */
  cpGrantedFor?: string;
  /** Ticked checklist items, keyed by checklistKey(). */
  checks?: Record<string, boolean>;
  /** How much guidance Play mode shows. */
  guidance?: 'full' | 'compact';
  /** Casual game or matched play (event rules). */
  style?: PlayStyle;
  /** Learning drill being played; undefined for a full game. */
  drill?: DrillLevel;
  log: LogEntry[];
}

export function makeUnitState(sheet: UnitSheet): UnitState {
  const w = Math.max(1, parseNum(sheet.stats[0]?.W ?? '1'));
  return {
    uid: uid(),
    sheet,
    startingModels: sheet.models,
    modelsRemaining: sheet.models,
    woundsPerModel: w,
    woundsLost: 0,
    battleShocked: false,
    inReserves: false,
    moved: 'none',
    shot: false,
    charged: false,
    fought: false,
    usedOneShot: [],
  };
}

export function newPlayer(name: string): PlayerState {
  return { name, armyName: '', faction: '', cp: 0, vpPrimary: 0, vpSecondary: 0, units: [] };
}

export function newGame(p1: PlayerState, p2: PlayerState): GameState {
  const now = Date.now();
  return {
    uid: uid(),
    name: `${p1.name} vs ${p2.name}`,
    createdAt: now,
    updatedAt: now,
    players: [p1, p2],
    stage: 'prebattle',
    preStep: 0,
    round: 1,
    firstPlayer: 0,
    activePlayer: 0,
    phase: 0,
    step: 0,
    log: [],
  };
}

export function isDestroyed(u: UnitState) {
  return u.modelsRemaining <= 0;
}

/**
 * An attached unit: a bodyguard plus the Leader / Support units attached to it,
 * or a unit on its own. Once the bodyguard is destroyed, its leaders carry on
 * as separate units.
 */
export interface Formation {
  lead: UnitState;
  /** The lead unit first, then attached units. */
  members: UnitState[];
}

/** The bodyguard a unit is currently attached to (if it is still alive). */
export function bodyguardOf(p: PlayerState, u: UnitState): UnitState | undefined {
  if (!u.attachedTo) return undefined;
  const bg = p.units.find((x) => x.uid === u.attachedTo);
  return bg && !isDestroyed(bg) && bg !== u ? bg : undefined;
}

export function formations(p: PlayerState): Formation[] {
  const out: Formation[] = [];
  for (const u of p.units) {
    if (bodyguardOf(p, u)) continue;
    const members = [u, ...(isDestroyed(u) ? [] : p.units.filter((x) => x !== u && bodyguardOf(p, x) === u))];
    out.push({ lead: u, members });
  }
  return out;
}

export function formationOf(p: PlayerState, u: UnitState): Formation {
  const lead = bodyguardOf(p, u) ?? u;
  return formations(p).find((f) => f.lead === lead) ?? { lead: u, members: [u] };
}

export function formationName(f: Formation, label: (u: UnitState) => string = (u) => u.sheet.customName || u.sheet.name) {
  return f.members.map(label).join(' + ');
}

export function isFormationDestroyed(f: Formation) {
  return f.members.every(isDestroyed);
}

/** Half-strength check for an attached unit, counting every model in it. */
export function isFormationHalfStrength(f: Formation) {
  const alive = f.members.filter((u) => !isDestroyed(u));
  if (!alive.length) return false;
  if (f.members.length === 1) return isHalfStrength(f.lead);
  const start = f.members.reduce((s, u) => s + u.startingModels, 0);
  const left = f.members.reduce((s, u) => s + u.modelsRemaining, 0);
  return left * 2 <= start;
}

/** Best (lowest) Leadership among the living models of a formation. */
export function formationLeadership(f: Formation) {
  const alive = f.members.filter((u) => !isDestroyed(u));
  return Math.min(...(alive.length ? alive : f.members).map(leadership));
}

export function totalWoundsRemaining(u: UnitState) {
  return Math.max(0, u.modelsRemaining * u.woundsPerModel - u.woundsLost);
}

/** At or below half strength (see rules note). */
export function isHalfStrength(u: UnitState) {
  if (isDestroyed(u)) return false;
  if (u.startingModels <= 1) return totalWoundsRemaining(u) * 2 <= u.woundsPerModel;
  return u.modelsRemaining * 2 <= u.startingModels;
}

export function leadership(u: UnitState) {
  return parseNum(u.sheet.stats[0]?.Ld ?? '7');
}

export const BATTLE_READY_VP = 10;

export function vp(p: PlayerState) {
  return p.vpPrimary + p.vpSecondary + (p.battleReady ? BATTLE_READY_VP : 0);
}

export function styleOf(g: GameState): PlayStyle {
  return g.style ?? 'casual';
}

/** Whether a step is part of this game (its play style and learning drill). */
export function stepShown(g: GameState, step: Step): boolean {
  return applies(step, styleOf(g)) && stepInDrill(step, g.drill);
}

export function maxRounds(g: GameState): number {
  return roundsFor(g.drill);
}

/** Next/previous step of the current turn that is part of this game. */
function turnStepFrom(g: GameState, phase: number, step: number, dir: 1 | -1): { phase: number; step: number } | undefined {
  const all = TURN.flatMap((p, pi) => p.steps.map((s, si) => ({ phase: pi, step: si, shown: stepShown(g, s) })));
  // Position relative to the whole turn; step -1 / steps.length mean "before" / "after" the phase.
  const at = TURN.slice(0, phase).reduce((n, p) => n + p.steps.length, 0) + step;
  for (let i = at + dir; i >= 0 && i < all.length; i += dir) if (all[i].shown) return { phase: all[i].phase, step: all[i].step };
  return undefined;
}

function goToTurnStart(g: GameState) {
  const first = turnStepFrom(g, 0, -1, 1)!;
  g.phase = first.phase;
  g.step = first.step;
}

function goToTurnEnd(g: GameState) {
  const last = turnStepFrom(g, TURN.length, 0, -1)!;
  g.phase = last.phase;
  g.step = last.step;
}

/** Index of the next/previous pre-battle step that applies to the game's play style. */
function preStepFrom(g: GameState, from: number, dir: 1 | -1): number | undefined {
  for (let i = from + dir; i >= 0 && i < PRE_BATTLE.length; i += dir) if (stepShown(g, PRE_BATTLE[i])) return i;
  return undefined;
}

/** Make sure the current pre-battle step applies (e.g. after switching play style). */
export function normalisePreStep(g: GameState) {
  if (g.stage === 'prebattle' && !stepShown(g, PRE_BATTLE[g.preStep])) g.preStep = preStepFrom(g, g.preStep, 1) ?? preStepFrom(g, g.preStep, -1) ?? 0;
}

/** Pre-battle position for display: [number, total] counting only steps that apply. */
export function preBattleProgress(g: GameState): [number, number] {
  const list = PRE_BATTLE.filter((s) => stepShown(g, s));
  return [list.indexOf(PRE_BATTLE[g.preStep]) + 1, list.length];
}

// ---- navigation -----------------------------------------------------------

export function currentStep(g: GameState) {
  if (g.stage === 'prebattle') return { phase: undefined, step: PRE_BATTLE[g.preStep] };
  const phase = TURN[g.phase];
  return { phase, step: phase.steps[g.step] };
}

/**
 * Clear the per-turn markers (moved, shot, charged, fought) at the start of a
 * turn. Both players' units are cleared: the opponent's units also fight (and
 * can shoot with Fire Overwatch) during your turn, and a unit's "charged" state
 * only lasts until the end of the turn it charged in.
 */
function resetTurnFlags(g: GameState) {
  for (const u of g.players.flatMap((p) => p.units)) {
    u.moved = 'none';
    u.advanceRoll = undefined;
    u.shot = false;
    u.charged = false;
    u.chargeRoll = undefined;
    u.fought = false;
  }
}

export function log(g: GameState, text: string, player: number = g.activePlayer) {
  g.log.unshift({ at: Date.now(), round: g.round, player, text });
  if (g.log.length > 500) g.log.length = 500;
}

/** Advance to the next step. Mutates a draft copy and returns it. */
export function nextStep(prev: GameState): GameState {
  const g = structuredClone(prev);
  if (g.stage === 'prebattle') {
    const next = preStepFrom(g, g.preStep, 1);
    if (next !== undefined) g.preStep = next;
    else {
      g.stage = 'battle';
      g.round = 1;
      g.activePlayer = g.firstPlayer;
      goToTurnStart(g);
      resetTurnFlags(g);
      log(g, `Battle round 1 begins. ${g.players[g.activePlayer].name} takes the first turn.`);
    }
    return g;
  }
  if (g.stage === 'ended') return g;
  const next = turnStepFrom(g, g.phase, g.step, 1);
  if (next) {
    g.phase = next.phase;
    g.step = next.step;
  } else {
    // End of this player's turn.
    const second = g.activePlayer !== g.firstPlayer;
    if (second) {
      if (g.round >= maxRounds(g)) {
        g.stage = 'ended';
        log(g, 'The battle is over.');
        return g;
      }
      g.round++;
      log(g, `Battle round ${g.round} begins.`);
    }
    g.activePlayer = (g.activePlayer === 0 ? 1 : 0) as 0 | 1;
    goToTurnStart(g);
    resetTurnFlags(g);
    log(g, `${g.players[g.activePlayer].name}'s turn.`);
  }
  return g;
}

export function prevStep(prev: GameState): GameState {
  const g = structuredClone(prev);
  if (g.stage === 'prebattle') {
    g.preStep = preStepFrom(g, g.preStep, -1) ?? g.preStep;
    return g;
  }
  if (g.stage === 'ended') {
    g.stage = 'battle';
    return g;
  }
  const prevInTurn = turnStepFrom(g, g.phase, g.step, -1);
  if (prevInTurn) {
    g.phase = prevInTurn.phase;
    g.step = prevInTurn.step;
  } else if (!(g.round === 1 && g.activePlayer === g.firstPlayer)) {
    // Back into the previous player's End of turn (flags are not restored).
    const wasSecond = g.activePlayer !== g.firstPlayer;
    if (!wasSecond) g.round--;
    g.activePlayer = (g.activePlayer === 0 ? 1 : 0) as 0 | 1;
    goToTurnEnd(g);
  } else {
    g.stage = 'prebattle';
    g.preStep = preStepFrom(g, PRE_BATTLE.length, -1) ?? PRE_BATTLE.length - 1;
  }
  return g;
}

/** Key for a checklist tick: pre-battle ticks are per game, battle ticks per turn. */
export function checklistKey(g: GameState, stepId: string, itemId: string) {
  return g.stage === 'prebattle' ? `pre:${stepId}:${itemId}` : `${g.round}:${g.activePlayer}:${stepId}:${itemId}`;
}

export function jumpTo(prev: GameState, phase: number, step = 0): GameState {
  const g = structuredClone(prev);
  g.phase = phase;
  g.step = step;
  // Land on the first step of the phase that is part of this game.
  const steps = TURN[phase].steps;
  if (!stepShown(g, steps[step])) {
    const i = steps.findIndex((s) => stepShown(g, s));
    if (i < 0) return structuredClone(prev);
    g.step = i;
  }
  return g;
}

/** Apply damage to a unit's tracked state. */
export function applyDamage(u: UnitState, modelsDestroyed: number, woundsLostOnCurrent: number) {
  u.modelsRemaining = Math.max(0, u.modelsRemaining - modelsDestroyed);
  u.woundsLost = u.modelsRemaining > 0 ? woundsLostOnCurrent : 0;
}

/** Damage one wound at a time (for manual adjustments). */
export function adjustWounds(u: UnitState, delta: number) {
  if (delta > 0) {
    for (let i = 0; i < delta && u.modelsRemaining > 0; i++) {
      u.woundsLost++;
      if (u.woundsLost >= u.woundsPerModel) {
        u.modelsRemaining--;
        u.woundsLost = 0;
      }
    }
  } else {
    for (let i = 0; i < -delta; i++) {
      if (u.woundsLost > 0) u.woundsLost--;
      else if (u.modelsRemaining < u.startingModels) {
        u.modelsRemaining++;
        u.woundsLost = u.woundsPerModel - 1;
      }
    }
  }
}

// ---- learning drills --------------------------------------------------------

/**
 * Switch drill (or to the full game with undefined) without losing the game.
 * Units, scores, round and turn are kept. If the current step isn't part of the
 * new drill, play moves on to the next one in the turn that is.
 */
export function setDrill(prev: GameState, drill: DrillLevel | undefined): GameState {
  const g = structuredClone(prev);
  g.drill = drill;
  if (drill) g.style = 'casual';
  normalisePreStep(g);
  if (g.stage === 'battle' && !stepShown(g, TURN[g.phase].steps[g.step])) {
    const next = turnStepFrom(g, g.phase, g.step, 1);
    if (next) {
      g.phase = next.phase;
      g.step = next.step;
    } else goToTurnEnd(g);
  }
  return g;
}

/** A new game with the same players and units, back at full strength (e.g. for the next drill). */
export function rematch(prev: GameState, drill: DrillLevel | undefined = prev.drill): GameState {
  const players = structuredClone(prev.players).map((p) => ({
    ...p,
    cp: 0,
    vpPrimary: 0,
    vpSecondary: 0,
    units: p.units.map((u) => ({
      ...makeUnitState(u.sheet),
      uid: u.uid,
      startingModels: u.startingModels,
      modelsRemaining: u.startingModels,
      attachedTo: u.attachedTo,
      attachedAs: u.attachedAs,
      entryId: u.entryId,
      selUid: u.selUid,
    })),
  })) as [PlayerState, PlayerState];
  const g = newGame(players[0], players[1]);
  g.guidance = prev.guidance;
  g.style = drill ? 'casual' : prev.style;
  g.drill = drill;
  return g;
}

// ---- adding units to a game ---------------------------------------------------

/** Add a unit before or during a game. Mutates the draft. */
export function addUnit(g: GameState, side: 0 | 1, unit: UnitState) {
  g.players[side].units.push(unit);
  if (g.stage === 'battle') log(g, `${unit.sheet.customName || unit.sheet.name} added to the game.`, side);
}

/** Take a unit out of the game entirely, detaching anything attached to it. Mutates the draft. */
export function removeUnit(g: GameState, side: 0 | 1, unitUid: string) {
  const p = g.players[side];
  p.units = p.units.filter((u) => u.uid !== unitUid);
  for (const u of p.units) {
    if (u.attachedTo === unitUid) {
      u.attachedTo = undefined;
      u.attachedAs = undefined;
    }
  }
}

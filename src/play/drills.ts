/**
 * Learning drills: short practice games that add the rules a layer at a time.
 *
 * Drills are practice scenarios written for this app, not official missions.
 * A drill is a filter over the normal game flow in rules.ts: steps, checklist
 * items and rules detail above the drill's level are hidden. Nothing here
 * changes PRE_BATTLE or TURN, so saved phase and step indexes stay valid.
 */
import type { PlayerState } from './game';
import { type ChecklistItem, type Step, TURN, MAX_ROUNDS } from './rules';

export type DrillLevel = 1 | 2 | 3 | 4;

/** Level of the full game. Anything at this level never appears in a drill. */
const FULL = 5;

export interface Drill {
  level: DrillLevel;
  name: string;
  sub: string;
  time: string;
  rounds: number;
  learn: string[];
  /** Suggested armies. Advice only: players can use any units. */
  units: string;
  /** Suggested number of units per player. */
  unitRange: [number, number];
  field: string;
  scoring: string;
  tips: string[];
}

export const DRILLS: Drill[] = [
  {
    level: 1,
    name: 'First contact',
    sub: 'Moving and shooting',
    time: '30–45 min',
    rounds: 3,
    learn: ['Reading datasheets', 'Measuring and coherency', 'Stay still, Normal move and Advance', 'The full attack sequence', 'Allocating damage'],
    units: '2–3 units each with ranged weapons. Keep the sides roughly even.',
    unitRange: [2, 3],
    field: 'Use a table about **44" × 30"**. Each deployment zone is the strip within **6"** of a long edge. Put 3–4 pieces of terrain in the middle. Treat them as solid blocks: walk around them, and look from behind the model to see what it can see.',
    scoring: 'At the end of each of your turns, score **1VP for each enemy unit you destroyed** that turn.',
    tips: ['The defender picks which of their models are removed.', 'Advancing gives an extra D6" but stops normal shooting this turn.', 'Count hits before rolling to wound, and wounds before the saves.'],
  },
  {
    level: 2,
    name: 'Into the fray',
    sub: 'Charges, combat and morale',
    time: '45–60 min',
    rounds: 4,
    learn: ['Charge rolls', 'Pile in, fight and consolidate', 'Fights First and taking turns to fight', 'Falling back, and shooting while engaged', 'Battle-shock', 'Optional: attaching a Leader'],
    units: '3–4 units each, including at least one that is good in melee.',
    unitRange: [3, 4],
    field: 'Use a table about **44" × 30"**. Deployment zones are **9"** deep along the long edges, so only 12" separates the armies. Put 3–4 pieces of terrain in the middle and treat them as solid blocks.',
    scoring: 'At the end of each of your turns, score **1VP for each enemy unit you destroyed** that turn, plus **1VP if at least one of your units completed a charge**.',
    tips: ['Your opponent’s units fight back in your Fight phase.', 'A unit that Advanced or Fell back can’t charge.', 'Units that charge have Fights First for the rest of the turn.'],
  },
  {
    level: 3,
    name: 'Hold the line',
    sub: 'Terrain and objectives',
    time: '60–75 min',
    rounds: 5,
    learn: ['Exposed, light and dense terrain', 'Cover, Hidden and Obscuring', 'Plunging fire', 'Objective Control (OC)', 'Consolidating onto objectives'],
    units: '4–6 units each. A Combat Patrol box works well.',
    unitRange: [4, 6],
    field: 'Use a table about **44" × 30"**, with deployment zones **9"** deep along the long edges. Set up 5–6 terrain areas. Put **3 objectives on the centre line**: one in the middle and one 14" either side, each on a terrain area. If you can’t, use a 40mm marker (3" range).',
    scoring: '**From battle round 2**, at the end of each of your turns, score **2VP for each objective you control**, plus **1VP for each enemy unit you destroyed** that turn.',
    tips: ['Battle-shocked units have OC “–”, so shocking a unit can win you an objective.', 'Check who controls each objective at the end of every phase.'],
  },
  {
    level: 4,
    name: 'Command and control',
    sub: 'Command Points and Stratagems',
    time: '60–90 min',
    rounds: 5,
    learn: ['Gaining and spending Command Points', 'The core Stratagems', 'Reacting in your opponent’s turn', 'Command phase abilities'],
    units: '4–6 units each. The armies from Drill 3 are ideal.',
    unitRange: [4, 6],
    field: 'Set up as in Drill 3: a table about **44" × 30"**, deployment zones **9"** deep, 5–6 terrain areas and **3 objectives on the centre line** (one in the middle and one 14" either side).',
    scoring: '**From battle round 2**, at the end of each of your turns, score **2VP for each objective you control**, plus **1VP for each enemy unit you destroyed** that turn.',
    tips: ['Start with Command Re-roll, Insane Bravery, Fire Overwatch, Heroic Intervention and Counteroffensive.', 'Try to keep 1CP in hand for your opponent’s turn.'],
  },
];

export function drillOf(level: DrillLevel): Drill {
  return DRILLS[level - 1];
}

/** Drill at which each step first appears. Steps not listed are always shown. */
export const STEP_LEVEL: Record<string, number> = {
  // Before the battle
  layout: FULL,
  secondaries: FULL,
  formations: FULL,
  redeploy: FULL,
  prebattle: FULL,
  // Turn
  'start-turn': 3,
  'cmd-start': 4,
  'cmd-cp': 4,
  'cmd-shock': 2,
  'cmd-abilities': 4,
  'move-reserves': FULL,
  'charge-declare': 2,
  'fight-pilein': 2,
  'fight-fight': 2,
  'fight-consolidate': 2,
};

/** Drill at which each checklist item first appears, as "step:item". */
export const ITEM_LEVEL: Record<string, number> = {
  'muster:size': FULL,
  'muster:small': FULL,
  'muster:lists': FULL,
  'muster:warlord': FULL,
  'muster:attach': 2,
  'muster:leader': 2,
  'muster:roles': 3,
  'mission:agree': FULL,
  'mission:cards': FULL,
  'mission:when': FULL,
  'mission:plan': 3,
  'battlefield:table-casual': FULL,
  'battlefield:terrain': FULL,
  'battlefield:objectives': FULL,
  'battlefield:areas-casual': 3,
  'battlefield:agree': 3,
  'deploy:titanic': FULL,
  'deploy:screen': FULL,
  'cmd-start:draw': FULL,
  'cmd-shock:bravery': 4,
  'cmd-abilities:end': FULL,
  'cmd-abilities:swap': FULL,
  'move-units:fallback': 2,
  'move-units:terrain': 3,
  'move-units:fly': 3,
  'move-units:mv': 3,
  'move-units:objectives': 3,
  'move-units:gaps': FULL,
  'shoot-select:type': 2,
  'shoot-select:visible': 3,
  'shoot-resolve:groups': 2,
  'shoot-resolve:cover': 3,
  'shoot-resolve:plunging': 3,
  'charge-declare:reroll': 4,
  'charge-declare:crush': 4,
  'charge-declare:contest': 3,
  'fight-consolidate:lock': 3,
  'end-turn:control': 3,
  'end-turn:primary': FULL,
  'end-turn:secondary': FULL,
  'end-turn:discard': FULL,
  'end-turn:roundend': FULL,
  'end-turn:shocked': 3,
  'end-turn:end': FULL,
  'end-turn:cp': 4,
};

/** Simpler wording, up to and including a drill, for items whose normal text mentions rules it leaves out. */
export const ITEM_TEXT: Record<string, { upTo: DrillLevel; text: string }> = {
  'zones:edges': { upTo: 4, text: 'Agree which **long table edge** belongs to the Attacker and which to the Defender.' },
  'deploy:alternate': { upTo: 4, text: 'Take turns setting up **one unit at a time**, starting with the **Defender**.' },
  'deploy:wholly': { upTo: 4, text: 'Every model is **wholly within** your deployment zone.' },
  'move-units:every': { upTo: 4, text: 'Select **every unit** in your army, one at a time, even to stay still.' },
  'move-units:choose': { upTo: 1, text: 'Choose a move type: **Remain stationary**, **Normal move** (up to M) or **Advance** (M + D6).' },
  'move-units:advance': { upTo: 1, text: 'After an **Advance** the unit can only shoot with **[ASSAULT]** weapons this turn.' },
  'shoot-select:pick': { upTo: 1, text: 'Pick **one unit** that hasn’t shot yet.' },
  'shoot-select:target': { upTo: 1, text: 'Each target must be **visible** to the firing model and **within range**.' },
  'shoot-select:threat': { upTo: 2, text: 'Shoot the **most dangerous** enemy, or one you can finish off.' },
};

/** Rules detail that belongs to a later layer, matched by its text. */
const SUMMARY_LEVEL: [RegExp, number][] = [
  [/^\*\*Infiltrators/, FULL],
  [/battle lasts 5/, FULL],
  [/^The map shows/, FULL],
  [/^Victory points decide/, 3],
  [/^Settling terrain/, 3],
  [/^\*\*Close-quarters/, 2],
  [/^\*\*Indirect/, 3],
  [/start an \*\*action\*\*/, FULL],
  [/attached unit/i, 2],
  [/^Normally a bodyguard/, 2],
  [/^Objective control|^An objective is|^A \*\*secured/, 3],
  [/Stratagem/, 4],
  [/^Missions differ/, FULL],
];

export function stepInDrill(step: Step, drill: DrillLevel | undefined): boolean {
  return !drill || (STEP_LEVEL[step.id] ?? 1) <= drill;
}

export function roundsFor(drill: DrillLevel | undefined): number {
  return drill ? drillOf(drill).rounds : MAX_ROUNDS;
}

/** The step as it should be shown: unchanged in a full game, trimmed in a drill. */
export function guideStep(step: Step, drill: DrillLevel | undefined): Step {
  if (!drill) return step;
  const d = drillOf(drill);
  const checklist = step.checklist
    .filter((i) => (ITEM_LEVEL[`${step.id}:${i.id}`] ?? 1) <= drill)
    .map((i) => {
      const simple = ITEM_TEXT[`${step.id}:${i.id}`];
      return simple && drill <= simple.upTo ? { ...i, text: simple.text } : i;
    });
  const extra: Record<string, ChecklistItem> = {
    muster: { id: 'drill-units', kind: 'do', text: `Choose your units. Suggested: ${d.units}` },
    mission: { id: 'drill-rules', kind: 'do', text: `This drill lasts **${d.rounds} battle rounds**. ${d.scoring}` },
    battlefield: { id: 'drill-field', kind: 'do', text: d.field },
    'end-turn': { id: 'drill-score', kind: 'do', text: d.scoring },
  };
  if (extra[step.id]) {
    if (step.id === 'end-turn') checklist.push(extra[step.id]);
    else checklist.unshift(extra[step.id]);
  }

  let reactions = drill >= 4 ? step.reactions : undefined;
  // Fire Overwatch is listed on the reserves step, which drills skip.
  if (drill >= 4 && step.id === 'move-units') {
    reactions = TURN.flatMap((p) => p.steps)
      .find((s) => s.id === 'move-reserves')
      ?.reactions?.filter((r) => r.includes('Fire Overwatch'));
  }

  return {
    ...step,
    checklist,
    reactions,
    summary: step.summary.filter((t) => !SUMMARY_LEVEL.some(([re, level]) => level > drill && re.test(t))),
    dice: step.dice?.filter((x) => drill >= 2 || x.label !== 'Hazard roll'),
    mistakes: drill >= 3 ? step.mistakes : undefined,
  };
}

/**
 * Friendly notes about the chosen units. These never block a game: players may
 * use whatever they like. Sides without units (guided play) are ignored.
 */
export function drillAdvice(drill: DrillLevel, players: PlayerState[]): string[] {
  const out: string[] = [];
  const d = drillOf(drill);
  const [min, max] = d.unitRange;
  for (const p of players) {
    const n = p.units.length;
    if (!n) continue;
    if (n < min || n > max) out.push(`${p.name} has ${n} unit${n === 1 ? '' : 's'}. This drill suggests ${min}–${max}.`);
    if (drill === 1) {
      for (const u of p.units) {
        if (!u.sheet.weapons.some((w) => w.kind === 'ranged')) out.push(`${u.sheet.customName || u.sheet.name} has no ranged weapons, so it can’t attack in Drill 1.`);
      }
    }
  }
  const points = players.map((p) => (p.units.every((u) => u.sheet.points > 0) ? p.units.reduce((s, u) => s + u.sheet.points, 0) : 0));
  if (points.length === 2 && points[0] && points[1]) {
    const [low, high] = [...points].sort((a, b) => a - b);
    if (high > low * 1.25) out.push(`The sides are uneven: ${points[0]} points against ${points[1]}.`);
  }
  return out;
}

/** Phase introductions that would mention rules a drill leaves out. */
const PHASE_INTRO: Record<string, { upTo: DrillLevel; text: string }> = {
  command: { upTo: 3, text: 'Check your units’ nerve: any unit below half strength takes a Battle-shock test.' },
  end: { upTo: 2, text: 'Tidy up and score your victory points for this turn.' },
};

export function phaseIntro(phaseId: string, intro: string, drill: DrillLevel | undefined): string {
  const o = PHASE_INTRO[phaseId];
  return drill && o && drill <= o.upTo ? o.text : intro;
}

/** What "Add the next layer" switches to, and the rules it brings in. */
export function nextLayer(drill: DrillLevel): { level: DrillLevel | undefined; title: string; adds: string[] } {
  if (drill < 4) {
    const d = drillOf((drill + 1) as DrillLevel);
    return { level: d.level, title: `Drill ${d.level} · ${d.name}`, adds: d.learn };
  }
  return {
    level: undefined,
    title: 'The full game',
    adds: ['Missions with primary and secondary objectives', 'Reserves and Deep Strike', 'Extra deployment rules', `${MAX_ROUNDS} battle rounds`, 'Matched play (event rules), if you want them'],
  };
}

/**
 * The attack sequence (hit → wound → save → damage) with common weapon
 * abilities, usable both step-by-step (each stage rolled separately and shown
 * to the players) and as a Monte-Carlo estimate.
 */
import type { WeaponProfile } from '../roster/summary';
import { type Rng, defaultRng, expectedValue, parseDice, parseNum, parseTarget, rollDie, rollExpr } from './dice';

export interface TargetProfile {
  name: string;
  toughness: number;
  save: number; // 3 for "3+"; 7 means no save
  invuln?: number;
  wounds: number; // wounds per model
  models: number;
  /** Wounds already lost on the model currently being damaged. */
  woundsLostOnCurrent?: number;
  feelNoPain?: number;
  keywords: string[];
  /** Has the Stealth ability (benefit of cover against ranged attacks). */
  stealth?: boolean;
}

export type Reroll = 'none' | 'ones' | 'fails';

/**
 * One-off changes from abilities, stratagems or enhancements, e.g. "triple the
 * Attacks and Strength of this weapon" or "every successful wound roll scores
 * a Critical Wound". Entered by the player; the app can't read ability text.
 */
export interface AbilityEffects {
  attacksMult: number;
  attacksAdd: number;
  strengthMult: number;
  strengthAdd: number;
  /** Improve AP by this much (e.g. 1 turns AP -1 into AP -2). */
  apImprove: number;
  damageAdd: number;
  /** Unmodified hit rolls of this or more are Critical Hits (normally 6). */
  critHitOn: number;
  /** Unmodified wound rolls of this or more are Critical Wounds (normally 6). */
  critWoundOn: number;
  /** Every successful wound roll scores a Critical Wound. */
  allWoundsCritical: boolean;
  /** Extra weapon abilities, e.g. "Lethal Hits", "Sustained Hits 1". */
  addKeywords: string[];
}

export const noEffects = (): AbilityEffects => ({
  attacksMult: 1,
  attacksAdd: 0,
  strengthMult: 1,
  strengthAdd: 0,
  apImprove: 0,
  damageAdd: 0,
  critHitOn: 6,
  critWoundOn: 6,
  allWoundsCritical: false,
  addKeywords: [],
});

/** How many effects differ from the defaults (for a summary badge). */
export function countEffects(e: AbilityEffects): number {
  const d = noEffects();
  return (
    Number(e.attacksMult !== d.attacksMult || e.attacksAdd !== d.attacksAdd) +
    Number(e.strengthMult !== d.strengthMult || e.strengthAdd !== d.strengthAdd) +
    Number(e.apImprove !== 0) +
    Number(e.damageAdd !== 0) +
    Number(e.critHitOn !== 6) +
    Number(e.critWoundOn !== 6 || e.allWoundsCritical) +
    e.addKeywords.length
  );
}

/** The weapon profile after ability effects (Strength, AP, extra abilities). */
export function applyEffects(weapon: WeaponProfile, e: AbilityEffects): WeaponProfile {
  if (!countEffects(e)) return weapon;
  const S = parseNum(weapon.strength) * e.strengthMult + e.strengthAdd;
  const ap = parseNum(weapon.ap) - e.apImprove;
  const keywords = [...weapon.keywords, ...e.addKeywords.filter((k) => !weapon.keywords.some((w) => w.toLowerCase() === k.toLowerCase()))];
  return { ...weapon, strength: String(S), ap: String(ap), keywords };
}

export interface AttackOptions {
  attackers: number; // number of models making attacks with this weapon
  halfRange: boolean;
  remainedStationary: boolean;
  charged: boolean;
  targetInCover: boolean;
  hitMod: number;
  woundMod: number;
  saveMod: number;
  /** Indirect shooting at a target that isn't visible: 'blind' (1–5 fail) or 'spotted' (stationary + target visible to a friendly unit: 1–3 fail). */
  indirect: 'none' | 'blind' | 'spotted';
  /** Target is an engaged MONSTER/VEHICLE (−1 to hit for ranged attacks). */
  targetEngagedMonster: boolean;
  /** Plunging fire: +1 BS. */
  plunging: boolean;
  rerollHits: Reroll;
  rerollWounds: Reroll;
  /** Extra damage per attack (e.g. from an ability). */
  damageBonus: number;
  /** Changes from abilities, stratagems and enhancements. */
  effects?: AbilityEffects;
}

export const defaultOptions = (attackers = 1): AttackOptions => ({
  attackers,
  halfRange: false,
  remainedStationary: false,
  charged: false,
  targetInCover: false,
  hitMod: 0,
  woundMod: 0,
  saveMod: 0,
  indirect: 'none',
  targetEngagedMonster: false,
  plunging: false,
  rerollHits: 'none',
  rerollWounds: 'none',
  damageBonus: 0,
});

export interface WeaponAbilities {
  torrent: boolean;
  lethalHits: boolean;
  sustainedHits: string | null; // "1", "D3"...
  devastatingWounds: boolean;
  twinLinked: boolean;
  anti: { keyword: string; on: number }[];
  blast: boolean;
  /** Extra attack dice per 5 target models ([BLAST] = 1, [BLAST X] = X). */
  blastX: number;
  /** [CLEAVE X]: extra attack dice per 5 target models when attacking a single target. */
  cleaveX: number;
  indirectFire: boolean;
  rapidFire: string | null;
  melta: string | null;
  heavy: boolean;
  lance: boolean;
  ignoresCover: boolean;
  hazardous: boolean;
  precision: boolean;
  psychic: boolean;
  extraAttacks: boolean;
  oneShot: boolean;
}

export function parseAbilities(keywords: string[]): WeaponAbilities {
  const kw = keywords.map((k) => k.trim());
  const find = (re: RegExp) => kw.map((k) => re.exec(k)).find(Boolean) ?? null;
  const has = (re: RegExp) => kw.some((k) => re.test(k));
  return {
    torrent: has(/^torrent$/i),
    lethalHits: has(/^lethal hits$/i),
    sustainedHits: find(/^sustained hits\s*(\S+)?$/i)?.[1] ?? (has(/^sustained hits/i) ? '1' : null),
    devastatingWounds: has(/^devastating wounds$/i),
    twinLinked: has(/^twin[- ]linked$/i),
    anti: kw
      .map((k) => /^anti-(.+?)\s+(\d)\+$/i.exec(k))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => ({ keyword: m[1].trim(), on: Number(m[2]) })),
    blast: has(/^blast(\s*\d+)?$/i),
    blastX: Number(find(/^blast\s*(\d+)$/i)?.[1] ?? (has(/^blast$/i) ? 1 : 0)),
    cleaveX: Number(find(/^cleave\s*(\d+)$/i)?.[1] ?? 0),
    indirectFire: has(/^indirect fire$/i),
    rapidFire: find(/^rapid fire\s*(\S+)$/i)?.[1] ?? null,
    melta: find(/^melta\s*(\S+)$/i)?.[1] ?? null,
    heavy: has(/^heavy$/i),
    lance: has(/^lance$/i),
    ignoresCover: has(/^ignores cover$/i),
    hazardous: has(/^hazardous$/i),
    precision: has(/^precision$/i),
    psychic: has(/^psychic$/i),
    extraAttacks: has(/^extra attacks$/i),
    oneShot: has(/^one shot$/i),
  };
}

/** Wound roll needed for Strength vs Toughness. */
export function woundTarget(strength: number, toughness: number): number {
  if (strength >= toughness * 2) return 2;
  if (strength > toughness) return 3;
  if (strength === toughness) return 4;
  if (strength * 2 <= toughness) return 6;
  return 5;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Everything needed to resolve the attacks, plus human-readable notes. */
export interface AttackPlan {
  weapon: WeaponProfile;
  abilities: WeaponAbilities;
  attacksExpr: string; // per model, e.g. "2" or "D6"
  /** Ability effects on the Attacks characteristic: (A × mult) + add per model. */
  attacksMult: number;
  attacksAdd: number;
  extraAttacksPerModel: number; // blast, rapid fire (fixed part)
  rapidFireExpr: string | null;
  autoHit: boolean;
  hitOn: number; // 2..7 (7 = impossible)
  critHitOn: number;
  woundOn: number;
  critWoundOn: number;
  saveOn: number; // 2..7 (7 = no save possible)
  saveIsInvuln: boolean;
  damageExpr: string;
  meltaExpr: string | null;
  damageBonus: number;
  fnp?: number;
  notes: string[];
}

export function planAttack(baseWeapon: WeaponProfile, target: TargetProfile, o: AttackOptions): AttackPlan {
  const fx = o.effects ?? noEffects();
  const weapon = applyEffects(baseWeapon, fx);
  const ab = parseAbilities(weapon.keywords);
  const notes: string[] = [];
  const melee = weapon.kind === 'melee';

  // Ability effects entered by the player
  if (fx.attacksMult !== 1 || fx.attacksAdd) {
    notes.push(`Ability: Attacks ${fx.attacksMult !== 1 ? `×${fx.attacksMult}` : ''}${fx.attacksAdd ? ` ${fx.attacksAdd > 0 ? '+' : ''}${fx.attacksAdd}` : ''} (A${baseWeapon.attacks}).`);
  }
  if (fx.strengthMult !== 1 || fx.strengthAdd) notes.push(`Ability: Strength ${baseWeapon.strength} → ${weapon.strength}.`);
  if (fx.apImprove) notes.push(`Ability: AP ${baseWeapon.ap} → ${weapon.ap}.`);
  if (fx.damageAdd) notes.push(`Ability: +${fx.damageAdd} Damage.`);
  if (fx.addKeywords.length) notes.push(`Ability: gains ${fx.addKeywords.map((k) => `[${k.toUpperCase()}]`).join(', ')}.`);

  // Attacks
  let extra = 0;
  if (ab.blastX) {
    const b = Math.floor(target.models / 5) * ab.blastX;
    if (b) notes.push(`Blast: +${b} attack${b > 1 ? 's' : ''} per weapon (${target.models} models in the target).`);
    extra += b;
  }
  if (ab.cleaveX) {
    const b = Math.floor(target.models / 5) * ab.cleaveX;
    if (b) notes.push(`Cleave ${ab.cleaveX}: +${b} attack${b > 1 ? 's' : ''} per weapon against a single target of ${target.models} models.`);
    extra += b;
  }
  let rapidFireExpr: string | null = null;
  if (ab.rapidFire && o.halfRange && !melee) {
    rapidFireExpr = ab.rapidFire;
    notes.push(`Rapid Fire ${ab.rapidFire}: extra attacks at half range.`);
  }

  // Hit roll
  let skill = parseTarget(weapon.skill) ?? 7;
  let hitMod = 0;
  const indirect = !melee && ab.indirectFire && o.indirect !== 'none';
  const inCover = !melee && (o.targetInCover || indirect);
  if (inCover && !ab.ignoresCover) {
    if (ab.psychic) notes.push('Psychic: the cover penalty to BS is ignored.');
    else {
      skill += 1;
      notes.push(`Target has the benefit of cover${indirect && !o.targetInCover ? ' (indirect shooting)' : ''}: BS is worse by 1.`);
    }
  } else if (inCover && ab.ignoresCover) {
    notes.push('Ignores Cover: the target gets no benefit of cover.');
  }
  if (o.plunging && !melee) {
    skill -= 1;
    notes.push('Plunging fire: BS is improved by 1.');
  }
  if (ab.heavy && o.remainedStationary && !melee) {
    hitMod += 1;
    notes.push('Heavy: +1 to hit (no model moved more than 3" this turn).');
  }
  if (o.targetEngagedMonster && !melee) {
    hitMod -= 1;
    notes.push('Shooting at an engaged MONSTER/VEHICLE: −1 to hit.');
  }
  hitMod += o.hitMod;
  if (ab.psychic && hitMod < 0) {
    notes.push('Psychic: negative hit modifiers are ignored.');
    hitMod = 0;
  }
  hitMod = clamp(hitMod, -1, 1);
  const autoHit = ab.torrent;
  if (autoHit) notes.push('Torrent: attacks hit automatically (no hit roll).');
  let hitOn = clamp(skill - hitMod, 2, 7);
  if (indirect && !autoHit) {
    // Unmodified 1–5 (or 1–3 when spotted) fail regardless of BS.
    hitOn = Math.max(hitOn, o.indirect === 'spotted' ? 4 : 6);
    notes.push(o.indirect === 'spotted' ? 'Indirect shooting: unmodified hit rolls of 1–3 fail. Hits can’t be re-rolled.' : 'Indirect shooting: unmodified hit rolls of 1–5 fail. Hits can’t be re-rolled.');
  }

  // Wound roll
  const S = parseNum(weapon.strength);
  let woundMod = o.woundMod;
  if (ab.lance && o.charged) {
    woundMod += 1;
    notes.push('Lance: +1 to wound (unit charged this turn).');
  }
  woundMod = clamp(woundMod, -1, 1);
  const baseWound = woundTarget(S, target.toughness);
  const woundOn = clamp(baseWound - woundMod, 2, 6);
  let critWoundOn = clamp(fx.critWoundOn, 2, 6);
  if (fx.critWoundOn < 6) notes.push(`Ability: wound rolls of ${critWoundOn}+ are Critical Wounds.`);
  if (fx.allWoundsCritical) {
    critWoundOn = Math.min(critWoundOn, woundOn);
    notes.push('Ability: every successful wound roll scores a Critical Wound.');
  }
  for (const a of ab.anti) {
    if (target.keywords.some((k) => k.toLowerCase() === a.keyword.toLowerCase())) {
      critWoundOn = Math.min(critWoundOn, a.on);
      notes.push(`Anti-${a.keyword} ${a.on}+: wound rolls of ${a.on}+ are critical wounds.`);
    }
  }
  if (ab.lethalHits) notes.push('Lethal Hits: critical hits (unmodified 6s) wound automatically.');
  if (ab.sustainedHits) notes.push(`Sustained Hits ${ab.sustainedHits}: critical hits score ${ab.sustainedHits} extra hit(s).`);
  if (ab.twinLinked) notes.push('Twin-linked: re-roll the wound roll.');
  if (ab.devastatingWounds) notes.push('Devastating Wounds: each critical wound inflicts mortal wounds equal to D (no save), which can only damage one model.');

  // Save
  const ap = Math.abs(parseNum(weapon.ap));
  const armour = clamp(target.save + ap - o.saveMod, 2, 7);
  let saveOn = armour;
  let saveIsInvuln = false;
  if (target.invuln && target.invuln < armour) {
    saveOn = target.invuln;
    saveIsInvuln = true;
    notes.push(`Use the ${target.invuln}+ invulnerable save (better than ${armour >= 7 ? 'no' : `${armour}+`} armour save).`);
  }

  // Damage
  const damageBonus = o.damageBonus + fx.damageAdd;
  if (fx.critHitOn < 6) notes.push(`Ability: hit rolls of ${clamp(fx.critHitOn, 2, 6)}+ are Critical Hits.`);
  let meltaExpr: string | null = null;
  if (ab.melta && o.halfRange && !melee) {
    meltaExpr = ab.melta;
    notes.push(`Melta ${ab.melta}: +${ab.melta} damage at half range.`);
  }
  if (target.feelNoPain) notes.push(`Target has Feel No Pain ${target.feelNoPain}+: roll for each wound lost.`);
  if (ab.hazardous) notes.push('Hazardous: after attacking, make hazard rolls for this weapon.');

  return {
    weapon,
    abilities: ab,
    attacksExpr: weapon.attacks || '1',
    attacksMult: fx.attacksMult,
    attacksAdd: fx.attacksAdd,
    extraAttacksPerModel: extra,
    rapidFireExpr,
    autoHit,
    hitOn,
    critHitOn: clamp(fx.critHitOn, 2, 6),
    woundOn,
    critWoundOn,
    saveOn,
    saveIsInvuln,
    damageExpr: weapon.damage || '1',
    meltaExpr,
    damageBonus,
    fnp: target.feelNoPain,
    notes,
  };
}

// ---- staged resolution ----------------------------------------------------

export type DieOutcome = 'crit' | 'success' | 'fail';
export interface DieResult {
  value: number;
  outcome: DieOutcome;
  rerolledFrom?: number;
}

export interface AttackCountStage {
  attacks: number;
  rolls: number[]; // dice rolled for variable attacks
}

export function rollAttackCount(plan: AttackPlan, o: AttackOptions, rng: Rng = defaultRng): AttackCountStage {
  let attacks = 0;
  const rolls: number[] = [];
  for (let m = 0; m < o.attackers; m++) {
    const a = rollExpr(plan.attacksExpr, rng);
    rolls.push(...a.rolls);
    attacks += Math.max(0, a.total * plan.attacksMult + plan.attacksAdd) + plan.extraAttacksPerModel;
    if (plan.rapidFireExpr) {
      const rf = rollExpr(plan.rapidFireExpr, rng);
      rolls.push(...rf.rolls);
      attacks += rf.total;
    }
  }
  return { attacks, rolls };
}

function judge(value: number, need: number, critOn: number): DieOutcome {
  if (value >= critOn) return 'crit';
  if (value === 1) return 'fail';
  return value >= need ? 'success' : 'fail';
}

function rollWithReroll(n: number, need: number, critOn: number, reroll: Reroll, rng: Rng): DieResult[] {
  const out: DieResult[] = [];
  for (let i = 0; i < n; i++) {
    const v = rollDie(6, rng);
    let r: DieResult = { value: v, outcome: judge(v, need, critOn) };
    if ((reroll === 'ones' && v === 1) || (reroll === 'fails' && r.outcome === 'fail')) {
      const v2 = rollDie(6, rng);
      r = { value: v2, outcome: judge(v2, need, critOn), rerolledFrom: v };
    }
    out.push(r);
  }
  return out;
}

export interface HitStage {
  dice: DieResult[];
  hits: number; // hits that need a wound roll (incl. sustained extra hits)
  autoWounds: number; // lethal hits
  crits: number;
  sustainedExtra: number;
}

export function rollHits(plan: AttackPlan, attacks: number, o: AttackOptions, rng: Rng = defaultRng): HitStage {
  if (plan.autoHit) return { dice: [], hits: attacks, autoWounds: 0, crits: 0, sustainedExtra: 0 };
  const noReroll = plan.abilities.indirectFire && o.indirect !== 'none' && plan.weapon.kind === 'ranged';
  const dice = rollWithReroll(attacks, plan.hitOn, plan.critHitOn, noReroll ? 'none' : o.rerollHits, rng);
  let hits = 0;
  let autoWounds = 0;
  let crits = 0;
  let sustainedExtra = 0;
  for (const d of dice) {
    if (d.outcome === 'fail') continue;
    if (d.outcome === 'crit') {
      crits++;
      if (plan.abilities.sustainedHits) sustainedExtra += rollExpr(plan.abilities.sustainedHits, rng).total;
      if (plan.abilities.lethalHits) {
        autoWounds++;
        continue;
      }
    }
    hits++;
  }
  return { dice, hits: hits + sustainedExtra, autoWounds, crits, sustainedExtra };
}

export interface WoundStage {
  dice: DieResult[];
  wounds: number; // normal wounds needing a save (incl. lethal auto-wounds)
  mortal: number; // devastating wounds
}

export function rollWounds(plan: AttackPlan, hit: HitStage, o: AttackOptions, rng: Rng = defaultRng): WoundStage {
  const reroll: Reroll = plan.abilities.twinLinked ? 'fails' : o.rerollWounds;
  const dice = rollWithReroll(hit.hits, plan.woundOn, plan.critWoundOn, reroll, rng);
  let wounds = hit.autoWounds;
  let mortal = 0;
  for (const d of dice) {
    if (d.outcome === 'fail') continue;
    if (d.outcome === 'crit' && plan.abilities.devastatingWounds) mortal++;
    else wounds++;
  }
  return { dice, wounds, mortal };
}

export interface SaveStage {
  dice: DieResult[];
  unsaved: number;
}

export function rollSaves(plan: AttackPlan, wound: WoundStage, rng: Rng = defaultRng): SaveStage {
  const dice: DieResult[] = [];
  let unsaved = 0;
  for (let i = 0; i < wound.wounds; i++) {
    const v = rollDie(6, rng);
    const saved = v !== 1 && plan.saveOn <= 6 && v >= plan.saveOn;
    // From the defender's point of view a successful save is the "success".
    dice.push({ value: v, outcome: saved ? 'success' : 'fail' });
    if (!saved) unsaved++;
  }
  return { dice, unsaved };
}

function rollOneDamage(plan: AttackPlan, rng: Rng) {
  const melta = plan.meltaExpr ? rollExpr(plan.meltaExpr, rng).total : 0;
  return Math.max(0, rollExpr(plan.damageExpr, rng).total + melta + plan.damageBonus);
}

/** Average damage of one unsaved attack, before Feel No Pain. */
export function averageDamage(plan: AttackPlan) {
  return expectedValue(plan.damageExpr) + (plan.meltaExpr ? expectedValue(plan.meltaExpr) : 0) + plan.damageBonus;
}

export interface DamageStage {
  perAttack: number[]; // damage rolled for each unsaved attack / mortal wound source
  fnpDice: DieResult[];
  damageDealt: number; // after FNP, including wasted damage
  modelsDestroyed: number;
  woundsLostOnCurrent: number; // remaining state of the damaged model
  wasted: number;
}

export function rollDamage(plan: AttackPlan, save: SaveStage, wound: WoundStage, target: TargetProfile, rng: Rng = defaultRng): DamageStage {
  const perAttack: number[] = [];
  const fnpDice: DieResult[] = [];
  let modelsLeft = target.models;
  let lost = target.woundsLostOnCurrent ?? 0;
  let destroyed = 0;
  let dealt = 0;
  let wasted = 0;
  const W = Math.max(1, target.wounds);

  const applyFnp = (dmg: number) => {
    if (!plan.fnp) return dmg;
    let through = 0;
    for (let i = 0; i < dmg; i++) {
      const v = rollDie(6, rng);
      const ignored = v >= plan.fnp;
      fnpDice.push({ value: v, outcome: ignored ? 'success' : 'fail' });
      if (!ignored) through++;
    }
    return through;
  };

  const allocate = (dmg: number, spill: boolean) => {
    while (dmg > 0 && modelsLeft > 0) {
      const room = W - lost;
      const take = Math.min(room, dmg);
      lost += take;
      dealt += take;
      dmg -= take;
      if (lost >= W) {
        destroyed++;
        modelsLeft--;
        lost = 0;
        if (!spill) {
          wasted += dmg;
          return;
        }
      }
    }
    wasted += dmg;
  };

  for (let i = 0; i < save.unsaved; i++) {
    const d = rollOneDamage(plan, rng);
    perAttack.push(d);
    allocate(applyFnp(d), false);
  }
  // Devastating Wounds: mortal wounds from each critical wound can only damage one model.
  for (let i = 0; i < wound.mortal; i++) {
    const d = rollOneDamage(plan, rng);
    perAttack.push(d);
    allocate(applyFnp(d), false);
  }
  return { perAttack, fnpDice, damageDealt: dealt, modelsDestroyed: destroyed, woundsLostOnCurrent: lost, wasted };
}

export interface Estimate {
  attacks: number;
  hits: number;
  wounds: number;
  unsaved: number;
  damage: number;
  modelsDestroyed: number;
  /** Probability of destroying the whole target unit. */
  wipeChance: number;
}

/** Monte-Carlo estimate of the average outcome. */
export function estimate(plan: AttackPlan, target: TargetProfile, o: AttackOptions, trials = 2000, rng: Rng = Math.random): Estimate {
  const sum = { attacks: 0, hits: 0, wounds: 0, unsaved: 0, damage: 0, modelsDestroyed: 0, wipes: 0 };
  for (let t = 0; t < trials; t++) {
    const a = rollAttackCount(plan, o, rng);
    const h = rollHits(plan, a.attacks, o, rng);
    const w = rollWounds(plan, h, o, rng);
    const s = rollSaves(plan, w, rng);
    const d = rollDamage(plan, s, w, target, rng);
    sum.attacks += a.attacks;
    sum.hits += h.hits + h.autoWounds;
    sum.wounds += w.wounds + w.mortal;
    sum.unsaved += s.unsaved + w.mortal;
    sum.damage += d.damageDealt;
    sum.modelsDestroyed += d.modelsDestroyed;
    if (d.modelsDestroyed >= target.models) sum.wipes++;
  }
  return {
    attacks: sum.attacks / trials,
    hits: sum.hits / trials,
    wounds: sum.wounds / trials,
    unsaved: sum.unsaved / trials,
    damage: sum.damage / trials,
    modelsDestroyed: sum.modelsDestroyed / trials,
    wipeChance: sum.wipes / trials,
  };
}

/** Summarise the number of attacks as an expression for display, e.g. "10×2" or "3×D6+1". */
export function describeAttacks(plan: AttackPlan, o: AttackOptions): string {
  const per = parseDice(plan.attacksExpr);
  const changed = plan.attacksMult !== 1 || plan.attacksAdd !== 0;
  const a = changed
    ? `(${plan.attacksExpr}${plan.attacksMult !== 1 ? ` × ${plan.attacksMult}` : ''}${plan.attacksAdd ? ` ${plan.attacksAdd > 0 ? '+' : '−'} ${Math.abs(plan.attacksAdd)}` : ''})`
    : plan.attacksExpr;
  const parts = [`${o.attackers} × ${a}`];
  if (plan.extraAttacksPerModel) parts.push(`+${plan.extraAttacksPerModel} each (Blast/Cleave)`);
  if (plan.rapidFireExpr) parts.push(`+${plan.rapidFireExpr} each (Rapid Fire)`);
  const fixed = per.count === 0 && (!plan.rapidFireExpr || parseDice(plan.rapidFireExpr).count === 0);
  const perModel = Math.max(0, per.bonus * plan.attacksMult + plan.attacksAdd);
  const total = fixed ? o.attackers * (perModel + plan.extraAttacksPerModel + (plan.rapidFireExpr ? parseNum(plan.rapidFireExpr) : 0)) : undefined;
  return parts.join(' ') + (total !== undefined ? ` = ${total}` : '');
}

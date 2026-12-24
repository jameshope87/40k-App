import { useMemo, useState } from 'react';
import { DiceFaces, Modal, Rich } from '../common';
import {
  type AttackCountStage,
  type AttackOptions,
  type DamageStage,
  type HitStage,
  type Reroll,
  type SaveStage,
  type TargetProfile,
  type WoundStage,
  averageDamage,
  defaultOptions,
  describeAttacks,
  estimate,
  parseAbilities,
  planAttack,
  rollAttackCount,
  rollDamage,
  rollHits,
  rollSaves,
  rollWounds,
  woundTarget,
  noEffects,
} from '../../play/attack';
import { parseNum, parseTarget } from '../../play/dice';
import type { GameState, UnitState } from '../../play/game';
import { applyDamage, formationName, formationOf, formations, log } from '../../play/game';
import type { WeaponProfile } from '../../roster/summary';
import { parseFnp, unitLabel } from './abilities';
import EffectsPanel from './EffectsPanel';

interface Props {
  game: GameState;
  attackerSide: 0 | 1;
  attackerUid: string;
  kind: 'ranged' | 'melee';
  onClose: () => void;
  onApply: (next: GameState) => void;
}

function targetFromUnit(u: UnitState): TargetProfile {
  const s = u.sheet.stats[0];
  return {
    name: unitLabel(u),
    toughness: parseNum(s?.T ?? '4'),
    save: parseTarget(s?.Sv) ?? 7,
    invuln: parseTarget(s?.InSv),
    wounds: u.woundsPerModel,
    models: u.modelsRemaining,
    woundsLostOnCurrent: u.woundsLost,
    feelNoPain: parseFnp(u),
    keywords: [...u.sheet.keywords, ...u.sheet.factionKeywords],
    stealth: [...u.sheet.rules, ...u.sheet.abilities].some((a) => /^stealth$/i.test(a.name.trim())),
  };
}

const CUSTOM: TargetProfile = { name: 'Custom target', toughness: 4, save: 3, wounds: 2, models: 5, keywords: ['Infantry'] };

function NumField({ label, value, onChange, suffix }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; suffix?: string }) {
  return (
    <label className="field" style={{ width: 84 }}>
      <span>{label}</span>
      <input
        type="number"
        value={value ?? ''}
        placeholder="–"
        onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
        aria-label={`${label}${suffix ?? ''}`}
      />
    </label>
  );
}

function ModSelect({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        <option value={-1}>−1</option>
        <option value={0}>0</option>
        <option value={1}>+1</option>
      </select>
    </label>
  );
}

function RerollSelect({ label, value, onChange }: { label: string; value: Reroll; onChange: (v: Reroll) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as Reroll)}>
        <option value="none">No re-roll</option>
        <option value="ones">Re-roll 1s</option>
        <option value="fails">Re-roll fails</option>
      </select>
    </label>
  );
}

export default function AttackHelper({ game, attackerSide, attackerUid, kind, onClose, onApply }: Props) {
  const attackerPlayer = game.players[attackerSide];
  const defenderSide = attackerSide === 0 ? 1 : 0;
  const defender = game.players[defenderSide];
  // No attacker unit means a hand-entered attack (no army lists needed).
  const attacker = attackerUid ? attackerPlayer.units.find((u) => u.uid === attackerUid) : undefined;
  // An attached unit (bodyguard + leaders) attacks together.
  const formation = attacker ? formationOf(attackerPlayer, attacker) : undefined;
  const attackerName = formation ? formationName(formation, unitLabel) : 'Attack calculator';
  const weapons: { w: WeaponProfile; m: UnitState }[] = (formation?.members ?? [])
    .filter((m) => m.modelsRemaining > 0)
    .flatMap((m) => m.sheet.weapons.filter((w) => w.kind === kind).map((w) => ({ w, m })));
  const advanced = attacker?.moved === 'advance';

  // -1 = weapon entered by hand
  const [wIdx, setWIdx] = useState(() =>
    weapons.length ? Math.max(0, weapons.findIndex(({ w }) => !advanced || parseAbilities(w.keywords).torrent || w.keywords.some((k) => /assault/i.test(k)))) : -1,
  );
  const [manual, setManual] = useState<WeaponProfile>({
    name: kind === 'ranged' ? 'Ranged weapon' : 'Melee weapon',
    kind,
    count: 1,
    range: '',
    attacks: '2',
    skill: '3+',
    strength: '4',
    ap: '0',
    damage: '1',
    keywords: [],
  });
  const weapon: WeaponProfile | undefined = wIdx < 0 ? manual : weapons[wIdx]?.w;
  const scaled = (o?: { w: WeaponProfile; m: UnitState }) => (o ? Math.max(1, Math.round((o.w.count * o.m.modelsRemaining) / Math.max(1, o.m.startingModels))) : 1);
  const defenderGroups = formations(defender).filter((f) => f.members.some((u) => u.modelsRemaining > 0));
  const [targetUid, setTargetUid] = useState<string>(() => defenderGroups.find((f) => f.lead.modelsRemaining > 0)?.lead.uid ?? 'custom');
  const [custom, setCustom] = useState<TargetProfile>(CUSTOM);
  const [opts, setOpts] = useState<AttackOptions>(() => ({
    ...defaultOptions(weapons.length ? scaled(weapons[0]) : 5),
    charged: !!attacker?.charged,
    remainedStationary: attacker?.moved === 'stationary',
    targetInCover: (() => {
      const first = defender.units.find((u) => u.uid === targetUid);
      return first ? !!targetFromUnit(first).stealth : false;
    })(),
  }));
  const [stages, setStages] = useState<{ a?: AttackCountStage; h?: HitStage; w?: WoundStage; s?: SaveStage; d?: DamageStage }>({});
  const [applied, setApplied] = useState(false);

  const targetUnit = defender.units.find((u) => u.uid === targetUid);
  const target: TargetProfile = useMemo(() => (targetUnit ? targetFromUnit(targetUnit) : custom), [targetUnit, custom]);
  const plan = useMemo(() => (weapon ? planAttack(weapon, target, opts) : undefined), [weapon, target, opts]);
  const est = useMemo(() => (plan ? estimate(plan, target, opts, 1500) : undefined), [plan, target, opts]);

  const set = (patch: Partial<AttackOptions>) => {
    setOpts({ ...opts, ...patch });
    setStages({});
    setApplied(false);
  };

  const next = () => {
    if (!plan) return;
    if (!stages.a) return setStages({ a: rollAttackCount(plan, opts) });
    if (!stages.h) return setStages({ ...stages, h: rollHits(plan, stages.a.attacks, opts) });
    if (!stages.w) return setStages({ ...stages, w: rollWounds(plan, stages.h, opts) });
    if (!stages.s) return setStages({ ...stages, s: rollSaves(plan, stages.w) });
    if (!stages.d) return setStages({ ...stages, d: rollDamage(plan, stages.s, stages.w, target) });
  };
  const rollAll = () => {
    if (!plan) return;
    const a = rollAttackCount(plan, opts);
    const h = rollHits(plan, a.attacks, opts);
    const w = rollWounds(plan, h, opts);
    const s = rollSaves(plan, w);
    const d = rollDamage(plan, s, w, target);
    setStages({ a, h, w, s, d });
  };

  const apply = () => {
    if (!stages.d || !weapon) return;
    const g = structuredClone(game);
    for (const m of formation?.members ?? []) {
      const atk = g.players[attackerSide].units.find((u) => u.uid === m.uid)!;
      if (kind === 'ranged') atk.shot = true;
      else atk.fought = true;
    }
    let msg = `${attackerName} attacked ${target.name} with ${weapon.name}: ${stages.d.damageDealt} damage`;
    if (targetUnit) {
      const tu = g.players[defenderSide].units.find((u) => u.uid === targetUnit.uid)!;
      applyDamage(tu, stages.d.modelsDestroyed, stages.d.woundsLostOnCurrent);
      msg += `, ${stages.d.modelsDestroyed} model(s) destroyed${tu.modelsRemaining <= 0 ? ' — unit destroyed!' : ''}`;
      const leftovers = formationOf(g.players[defenderSide], tu).members.filter((u) => u !== tu && u.modelsRemaining > 0);
      if (tu.modelsRemaining <= 0 && leftovers.length) msg += ` ${leftovers.map(unitLabel).join(' and ')} now act on their own.`;
    }
    log(g, msg + '.', attackerSide);
    onApply(g);
    setApplied(true);
  };

  const stageNames = ['Attacks', 'Hit rolls', 'Wound rolls', 'Saving throws', 'Damage'];
  const done = [stages.a, stages.h, stages.w, stages.s, stages.d].filter(Boolean).length;
  const ab = weapon ? parseAbilities(weapon.keywords) : undefined;
  const wt = plan ? woundTarget(parseNum(plan.weapon.strength), target.toughness) : 4;

  return (
    <Modal onClose={onClose} title={attacker ? `${kind === 'ranged' ? 'Shoot' : 'Fight'}: ${attackerName}` : `${attackerName} (${kind === 'ranged' ? 'shooting' : 'melee'})`}>
      {advanced && kind === 'ranged' && <p className="small gold">This unit Advanced: only [ASSAULT] weapons can shoot (assault shooting).</p>}
      {attacker?.moved === 'fallback' && <p className="small red">This unit Fell Back this turn and normally cannot shoot or charge.</p>}
      {targetUnit && formationOf(defender, targetUnit).members.length > 1 && formationOf(defender, targetUnit).lead === targetUnit && (
        <p className="tiny muted">
          Attached unit: attacks are resolved against the bodyguard’s profile. Pick the attached character on its own for attacks that can be allocated to it (e.g. [PRECISION]).
        </p>
      )}

      {!attacker && (
        <p className="small muted" style={{ marginTop: 0 }}>
          Enter the attacking weapon’s profile from its datasheet, and the target’s stats. The calculator tells you what to roll at each step.
        </p>
      )}
      <label className="field">
        <span>Weapon</span>
        <select
          value={wIdx}
          onChange={(e) => {
            const i = Number(e.target.value);
            setWIdx(i);
            if (i >= 0) set({ attackers: scaled(weapons[i]) });
            else setStages({});
          }}
        >
          {weapons.map(({ w, m }, i) => (
            <option key={`${m.uid}:${w.name}`} value={i}>
              {(formation?.members.length ?? 0) > 1 ? `${unitLabel(m)}: ` : ''}
              {w.count}× {w.name} — A{w.attacks} {w.skill} S{w.strength} AP{w.ap} D{w.damage}
              {w.keywords.length ? ` [${w.keywords.join(', ')}]` : ''}
            </option>
          ))}
          <option value={-1}>Enter weapon stats by hand…</option>
        </select>
      </label>
      {wIdx < 0 && (
        <div className="row">
          {(
            [
              ['attacks', 'A', 'e.g. 2 or D6'],
              ['skill', kind === 'ranged' ? 'BS' : 'WS', 'e.g. 3+'],
              ['strength', 'S', 'e.g. 4'],
              ['ap', 'AP', 'e.g. -1'],
              ['damage', 'D', 'e.g. 1 or D3'],
            ] as const
          ).map(([field, label, ph]) => (
            <label key={field} className="field" style={{ width: 70 }}>
              <span>{label}</span>
              <input value={manual[field]} placeholder={ph} onChange={(e) => (setManual({ ...manual, [field]: e.target.value }), setStages({}))} aria-label={label} />
            </label>
          ))}
          <label className="field grow">
            <span>Weapon abilities (comma separated)</span>
            <input
              value={manual.keywords.join(', ')}
              placeholder="e.g. Lethal Hits, Rapid Fire 1"
              onChange={(e) => (setManual({ ...manual, keywords: e.target.value.split(',').map((k) => k.trim()).filter(Boolean) }), setStages({}))}
            />
          </label>
        </div>
      )}

      <div className="row">
        <NumField label="Models" value={opts.attackers} onChange={(v) => set({ attackers: Math.max(0, v ?? 0) })} />
        <label className="field grow">
          <span>Target</span>
          <select
            value={targetUid}
            onChange={(e) => {
              const tu = defender.units.find((u) => u.uid === e.target.value);
              setTargetUid(e.target.value);
              if (tu && targetFromUnit(tu).stealth) set({ targetInCover: true });
              else {
                setStages({});
                setApplied(false);
              }
            }}
          >
            {defenderGroups.flatMap((f) => {
              const living = f.members.filter((u) => u.modelsRemaining > 0);
              const describe = (u: UnitState) => `${u.modelsRemaining} models, T${u.sheet.stats[0]?.T} Sv${u.sheet.stats[0]?.Sv}`;
              return living.map((u, i) => (
                <option key={u.uid} value={u.uid}>
                  {i === 0
                    ? `${formationName(f, unitLabel)} (${describe(u)})`
                    : `  ↳ ${unitLabel(u)} only — e.g. Precision (${describe(u)})`}
                </option>
              ));
            })}
            <option value="custom">Custom target…</option>
          </select>
        </label>
      </div>

      {!targetUnit && (
        <div className="row">
          <NumField label="T" value={custom.toughness} onChange={(v) => setCustom({ ...custom, toughness: v ?? 4 })} />
          <NumField label="Sv (+)" value={custom.save} onChange={(v) => setCustom({ ...custom, save: v ?? 7 })} />
          <NumField label="Inv (+)" value={custom.invuln} onChange={(v) => setCustom({ ...custom, invuln: v })} />
          <NumField label="W" value={custom.wounds} onChange={(v) => setCustom({ ...custom, wounds: v ?? 1 })} />
          <NumField label="Models" value={custom.models} onChange={(v) => setCustom({ ...custom, models: v ?? 1 })} />
          <NumField label="FNP (+)" value={custom.feelNoPain} onChange={(v) => setCustom({ ...custom, feelNoPain: v })} />
          <label className="field grow">
            <span>Keywords</span>
            <input value={custom.keywords.join(', ')} onChange={(e) => setCustom({ ...custom, keywords: e.target.value.split(',').map((s) => s.trim()) })} />
          </label>
        </div>
      )}

      <EffectsPanel
        effects={opts.effects ?? noEffects()}
        onChange={(fx) => set({ effects: fx })}
        abilities={(formation?.members ?? []).map((m) => ({ unit: unitLabel(m), items: m.sheet.abilities }))}
      />

      <details>
        <summary className="small">Situation and modifiers</summary>
        <div className="row small" style={{ margin: '6px 0' }}>
          {kind === 'ranged' && (
            <>
              <label className="row nowrap">
                <input type="checkbox" checked={opts.halfRange} onChange={(e) => set({ halfRange: e.target.checked })} /> Half range
              </label>
              <label className="row nowrap">
                <input type="checkbox" checked={opts.remainedStationary} onChange={(e) => set({ remainedStationary: e.target.checked })} /> Moved 3" or less (Heavy)
              </label>
              <label className="row nowrap">
                <input type="checkbox" checked={opts.targetInCover} onChange={(e) => set({ targetInCover: e.target.checked })} /> Target has cover
              </label>
              <label className="row nowrap">
                <input type="checkbox" checked={opts.plunging} onChange={(e) => set({ plunging: e.target.checked })} /> Plunging fire
              </label>
              <label className="row nowrap">
                <input type="checkbox" checked={opts.targetEngagedMonster} onChange={(e) => set({ targetEngagedMonster: e.target.checked })} /> Target is an engaged MONSTER/VEHICLE
              </label>
              {weapon && parseAbilities(weapon.keywords).indirectFire && (
                <label className="row nowrap">
                  Indirect:
                  <select value={opts.indirect} onChange={(e) => set({ indirect: e.target.value as AttackOptions['indirect'] })} style={{ minHeight: 30 }}>
                    <option value="none">Target is visible</option>
                    <option value="blind">Not visible (1–5 fail)</option>
                    <option value="spotted">Not visible, stood still + friendly can see it (1–3 fail)</option>
                  </select>
                </label>
              )}
            </>
          )}
          <label className="row nowrap">
            <input type="checkbox" checked={opts.charged} onChange={(e) => set({ charged: e.target.checked })} /> Charged this turn
          </label>
        </div>
        <div className="row">
          <ModSelect label="Hit mod" value={opts.hitMod} onChange={(v) => set({ hitMod: v })} />
          <ModSelect label="Wound mod" value={opts.woundMod} onChange={(v) => set({ woundMod: v })} />
          <ModSelect label="Save mod" value={opts.saveMod} onChange={(v) => set({ saveMod: v })} />
          <RerollSelect label="Hits" value={opts.rerollHits} onChange={(v) => set({ rerollHits: v })} />
          <RerollSelect label="Wounds" value={opts.rerollWounds} onChange={(v) => set({ rerollWounds: v })} />
        </div>
      </details>

      {plan && weapon && (
        <div className="card" style={{ marginTop: 10 }}>
          <dl className="kv">
            <dt>Attacks</dt>
            <dd>{describeAttacks(plan, opts)}</dd>
            <dt>Hit</dt>
            <dd>{plan.autoHit ? 'Automatic (Torrent)' : `${plan.hitOn > 6 ? 'only on 6s' : `${plan.hitOn}+`} · critical on ${plan.critHitOn === 6 ? '6' : `${plan.critHitOn}+`}`}</dd>
            <dt>Wound</dt>
            <dd>
              {plan.woundOn}+ (S{plan.weapon.strength} vs T{target.toughness}: base {wt}+){plan.critWoundOn < 6 ? ` · critical on ${plan.critWoundOn}+` : ''}
            </dd>
            <dt>Save</dt>
            <dd>{plan.saveOn > 6 ? 'No save possible' : `${plan.saveOn}+ ${plan.saveIsInvuln ? '(invulnerable)' : `(Sv ${target.save}+, AP ${plan.weapon.ap})`}`}</dd>
            <dt>Damage</dt>
            <dd>
              {plan.damageExpr}
              {plan.meltaExpr ? ` + ${plan.meltaExpr} (Melta)` : ''}
              {plan.damageBonus ? ` + ${plan.damageBonus}` : ''} per failed save (avg {averageDamage(plan).toFixed(1)}){plan.fnp ? ` · FNP ${plan.fnp}+` : ''}
            </dd>
          </dl>
          {!!plan.notes.length && (
            <ul className="small muted summary-list">
              {plan.notes.map((n) => (
                <li key={n}>
                  <Rich text={n} />
                </li>
              ))}
            </ul>
          )}
          {est && (
            <p className="small" style={{ marginBottom: 0 }}>
              <b>Expected:</b> {est.hits.toFixed(1)} hits → {est.wounds.toFixed(1)} wounds → {est.unsaved.toFixed(1)} unsaved → <b>{est.damage.toFixed(1)} damage</b>, ~
              {est.modelsDestroyed.toFixed(1)} models destroyed ({Math.round(est.wipeChance * 100)}% to destroy the unit)
            </p>
          )}
          {ab?.hazardous && <p className="small gold">Remember: hazard rolls for [HAZARDOUS] after this unit has attacked.</p>}
        </div>
      )}

      <h3 style={{ marginTop: 14 }}>Roll it step by step</h3>
      <div>
        {stageNames.map((name, i) => {
          const visible = i <= done;
          if (!visible) return null;
          return (
            <div key={name} className={`stage ${i === done ? 'current' : ''}`}>
              <div className="spread small">
                <b>
                  {i + 1}. {name}
                </b>
                <span className="muted">{stageHint(i, plan, opts, target)}</span>
              </div>
              <div className="explain">{stageExplain(i, plan, target)}</div>
              {i === 0 && stages.a && (
                <>
                  <DiceFaces dice={stages.a.rolls} />
                  <div className="small">
                    <b>{stages.a.attacks}</b> attacks
                  </div>
                </>
              )}
              {i === 1 && stages.h && (
                <>
                  <DiceFaces dice={stages.h.dice} />
                  <div className="small">
                    <b>{stages.h.hits + stages.h.autoWounds}</b> hits
                    {stages.h.crits ? ` (${stages.h.crits} critical)` : ''}
                    {stages.h.sustainedExtra ? ` incl. ${stages.h.sustainedExtra} from Sustained Hits` : ''}
                    {stages.h.autoWounds ? ` · ${stages.h.autoWounds} auto-wound (Lethal Hits)` : ''}
                  </div>
                </>
              )}
              {i === 2 && stages.w && (
                <>
                  <DiceFaces dice={stages.w.dice} />
                  <div className="small">
                    <b>{stages.w.wounds}</b> wounds{stages.w.mortal ? ` + ${stages.w.mortal} Devastating Wounds (mortal)` : ''}
                  </div>
                </>
              )}
              {i === 3 && stages.s && (
                <>
                  <p className="tiny muted" style={{ margin: 0 }}>
                    Defender rolls. Green = saved.
                  </p>
                  <DiceFaces dice={stages.s.dice} />
                  <div className="small">
                    <b>{stages.s.unsaved}</b> failed saves
                  </div>
                </>
              )}
              {i === 4 && stages.d && (
                <>
                  <DiceFaces dice={stages.d.perAttack} />
                  {!!stages.d.fnpDice.length && (
                    <>
                      <span className="tiny muted">Feel No Pain:</span>
                      <DiceFaces dice={stages.d.fnpDice} />
                    </>
                  )}
                  <div className="small">
                    <b>{stages.d.damageDealt}</b> damage dealt, <b>{stages.d.modelsDestroyed}</b> model(s) destroyed
                    {stages.d.wasted ? ` (${stages.d.wasted} damage lost to overkill)` : ''}
                  </div>
                </>
              )}
              {i === done && done < 5 && (
                <button className="primary small" onClick={next} style={{ marginTop: 6 }}>
                  Roll {name.toLowerCase()}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <button onClick={rollAll}>Roll everything at once</button>
        <button onClick={() => (setStages({}), setApplied(false))}>Reset</button>
        {stages.d && (
          <button className="primary" onClick={apply} disabled={applied}>
            {applied ? '✓ Applied' : targetUnit ? `Apply to ${target.name}` : 'Log result'}
          </button>
        )}
      </div>
    </Modal>
  );
}

/** Plain-English description of what happens in each stage of the attack sequence. */
function stageExplain(i: number, plan: ReturnType<typeof planAttack> | undefined, t: TargetProfile) {
  if (!plan) return '';
  switch (i) {
    case 0:
      return 'Work out how many attacks: number of models × the weapon’s A (roll any dice in A), plus extras such as Blast or Rapid Fire.';
    case 1:
      return plan.autoHit
        ? 'Torrent: every attack hits automatically, so no hit roll is needed.'
        : `Roll one D6 per attack. Each roll of ${plan.hitOn > 6 ? '6' : `${plan.hitOn}+`} hits. ${plan.critHitOn < 6 ? `${plan.critHitOn}+ is` : 'A 6 is'} a Critical Hit (always hits); a 1 always misses.`;
    case 2:
      return `Roll one D6 per hit. Each roll of ${plan.woundOn}+ wounds (S${plan.weapon.strength} against T${t.toughness}). ${plan.critWoundOn < 6 ? `${plan.critWoundOn}+` : 'A 6'} is a Critical Wound.`;
    case 3:
      return plan.saveOn > 6
        ? 'The target has no save that can stop these attacks.'
        : `The defender rolls all the save dice together, then works through them from the lowest result up. Each roll of ${plan.saveOn}+ stops an attack${plan.saveIsInvuln ? ' (invulnerable save)' : ` (Sv${t.save}+ after AP)`}. A 1 always fails.`;
    case 4:
      return `Each failed save deals ${plan.damageExpr} damage to one model (${t.wounds}W each), starting with a model that is already wounded. Damage left over when a model dies is lost${plan.abilities.devastatingWounds ? '. Devastating Wounds mortal wounds are dealt after normal damage, and each can only damage one model' : ''}${plan.fnp ? `. Feel No Pain ${plan.fnp}+ can ignore wounds` : ''}.`;
  }
  return '';
}

function stageHint(i: number, plan: ReturnType<typeof planAttack> | undefined, o: AttackOptions, t: TargetProfile) {
  if (!plan) return '';
  switch (i) {
    case 0:
      return describeAttacks(plan, o);
    case 1:
      return plan.autoHit ? 'auto-hit' : `need ${plan.hitOn}+${o.rerollHits !== 'none' ? `, re-roll ${o.rerollHits}` : ''}`;
    case 2:
      return `need ${plan.woundOn}+${plan.abilities.twinLinked ? ', twin-linked' : o.rerollWounds !== 'none' ? `, re-roll ${o.rerollWounds}` : ''}`;
    case 3:
      return plan.saveOn > 6 ? 'no save' : `save on ${plan.saveOn}+`;
    case 4:
      return `damage ${plan.damageExpr}${plan.fnp ? `, FNP ${plan.fnp}+` : ''} vs W${t.wounds}`;
  }
  return '';
}

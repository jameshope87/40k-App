import { type AbilityEffects, countEffects, noEffects } from '../../play/attack';
import type { NamedText } from '../../roster/summary';
import { Rich } from '../common';

const COMMON_KEYWORDS = ['Lethal Hits', 'Sustained Hits 1', 'Sustained Hits 2', 'Devastating Wounds', 'Twin-linked', 'Ignores Cover', 'Lance', 'Precision'];

function Num({ label, value, onChange, min = -20, max = 50 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <label className="field" style={{ width: 78 }}>
      <span>{label}</span>
      <input type="number" value={value} min={min} max={max} onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))} aria-label={label} />
    </label>
  );
}

function Mult({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="field" style={{ width: 78 }}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label}>
        <option value={1}>×1</option>
        <option value={2}>×2</option>
        <option value={3}>×3</option>
        <option value={4}>×4</option>
      </select>
    </label>
  );
}

function Crit({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="field" style={{ width: 96 }}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label}>
        {[6, 5, 4, 3, 2].map((v) => (
          <option key={v} value={v}>
            {v}+{v === 6 ? ' (normal)' : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Lets the player apply what an ability, stratagem or enhancement does to this
 * attack (e.g. "triple the Attacks and Strength", "every successful wound roll
 * scores a Critical Wound"). The unit's own abilities are listed for reference.
 */
export default function EffectsPanel({
  effects,
  onChange,
  abilities,
}: {
  effects: AbilityEffects;
  onChange: (e: AbilityEffects) => void;
  abilities: { unit: string; items: NamedText[] }[];
}) {
  const n = countEffects(effects);
  const set = (patch: Partial<AbilityEffects>) => onChange({ ...effects, ...patch });
  const toggleKw = (k: string, on: boolean) => set({ addKeywords: on ? [...effects.addKeywords, k] : effects.addKeywords.filter((x) => x !== k) });
  const custom = effects.addKeywords.filter((k) => !COMMON_KEYWORDS.includes(k));

  return (
    <details className="effects" open={n > 0}>
      <summary className="small">
        Ability effects {n > 0 && <span className="pill gold">{n} active</span>}
        <span className="tiny muted"> (from abilities, stratagems or enhancements)</span>
      </summary>
      <p className="tiny muted" style={{ margin: '4px 0' }}>
        Read the ability, then set what it changes for this attack. Effects reset when you close this window.
      </p>
      <div className="row">
        <Mult label="Attacks ×" value={effects.attacksMult} onChange={(v) => set({ attacksMult: v })} />
        <Num label="Attacks +" value={effects.attacksAdd} onChange={(v) => set({ attacksAdd: v })} />
        <Mult label="Strength ×" value={effects.strengthMult} onChange={(v) => set({ strengthMult: v })} />
        <Num label="Strength +" value={effects.strengthAdd} onChange={(v) => set({ strengthAdd: v })} />
        <Num label="Improve AP" value={effects.apImprove} min={0} max={6} onChange={(v) => set({ apImprove: v })} />
        <Num label="Damage +" value={effects.damageAdd} min={0} max={10} onChange={(v) => set({ damageAdd: v })} />
      </div>
      <div className="row">
        <Crit label="Critical hits on" value={effects.critHitOn} onChange={(v) => set({ critHitOn: v })} />
        <Crit label="Critical wounds on" value={effects.critWoundOn} onChange={(v) => set({ critWoundOn: v })} />
        <label className="row nowrap small">
          <input type="checkbox" checked={effects.allWoundsCritical} onChange={(e) => set({ allWoundsCritical: e.target.checked })} /> Every successful wound roll is a Critical Wound
        </label>
      </div>
      <div className="small" style={{ marginTop: 4 }}>
        Weapon gains:
        <div className="row" style={{ gap: 4, marginTop: 4 }}>
          {COMMON_KEYWORDS.map((k) => (
            <label key={k} className="pill" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={effects.addKeywords.includes(k)} onChange={(e) => toggleKw(k, e.target.checked)} style={{ width: 14, height: 14 }} /> {k}
            </label>
          ))}
        </div>
        <label className="field" style={{ marginTop: 6 }}>
          <span>Other weapon abilities (comma separated, e.g. Anti-Infantry 4+, Melta 2)</span>
          <input
            value={custom.join(', ')}
            onChange={(e) =>
              set({
                addKeywords: [
                  ...effects.addKeywords.filter((k) => COMMON_KEYWORDS.includes(k)),
                  ...e.target.value
                    .split(',')
                    .map((k) => k.trim())
                    .filter(Boolean),
                ],
              })
            }
          />
        </label>
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        {abilities.some((a) => a.items.length) ? (
          <details className="grow">
            <summary className="small">Your unit’s abilities</summary>
            {abilities.map((a) =>
              a.items.map((it) => (
                <div key={a.unit + it.name} style={{ margin: '6px 0' }}>
                  <div className="small">
                    <b>{it.name}</b> {abilities.length > 1 && <span className="muted">· {a.unit}</span>}
                  </div>
                  <div className="rule-text muted small">
                    <Rich text={it.text} />
                  </div>
                </div>
              )),
            )}
          </details>
        ) : (
          <span />
        )}
        {n > 0 && (
          <button className="small" onClick={() => onChange(noEffects())}>
            Clear effects
          </button>
        )}
      </div>
    </details>
  );
}

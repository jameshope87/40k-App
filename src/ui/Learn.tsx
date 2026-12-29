import { navigate } from '../router';
import { DRILLS } from '../play/drills';
import { DISCLAIMER } from '../play/rules';
import { Rich } from './common';

/** The learning drills: short practice games that add the rules a layer at a time. */
export default function Learn() {
  return (
    <>
      <div className="topbar">
        <button className="icon ghost" onClick={() => navigate('/')} aria-label="Back">
          ←
        </button>
        <div className="title">Learn to play</div>
      </div>
      <div className="page stack">
        <p className="lead" style={{ margin: 0 }}>
          Four short practice games. Each one adds a new layer of rules, so you only learn a little at a time. Start with Drill 1.
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          Use any units you like: a full list, a few units, or none at all. The app walks you through every step.
        </p>
        {DRILLS.map((d) => (
          <div key={d.level} className="card drill-card">
            <div className="spread">
              <h2 style={{ margin: 0 }}>
                <span className="gold">Drill {d.level}</span> · {d.name}
              </h2>
            </div>
            <div className="small muted">
              {d.sub} · {d.time} · {d.rounds} battle rounds
            </div>
            <h3>What you’ll learn</h3>
            <ul className="summary-list">
              {d.learn.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <details>
              <summary className="small">
                <b>Units, battlefield and scoring</b>
              </summary>
              <p className="small">
                <b>Units:</b> {d.units}
              </p>
              <p className="small">
                <b>Battlefield:</b> <Rich text={d.field} />
              </p>
              <p className="small">
                <b>Scoring:</b> <Rich text={d.scoring} />
              </p>
              <p className="small" style={{ marginBottom: 2 }}>
                <b>Tips</b>
              </p>
              <ul className="summary-list small">
                {d.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </details>
            <button className="primary big" style={{ width: '100%', marginTop: 10 }} onClick={() => navigate(`/play?drill=${d.level}`)}>
              ▶ Play this drill
            </button>
          </div>
        ))}
        <div className="card small">
          <b>Ready for more?</b> After Drill 4, play a full game from <a href="#/play">Play</a>. During any drill you can tap <b>Add the next layer</b> to bring in the next set of rules without
          starting again.
        </div>
        <p className="banner">Drills are practice games made for this app, not official missions. {DISCLAIMER}</p>
      </div>
    </>
  );
}

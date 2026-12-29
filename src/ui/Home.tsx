import { deleteGame, deleteRoster, gamesStore, rostersStore, saveRoster, useStore } from '../store';
import { navigate } from '../router';
import { timeAgo } from './common';
import { vp } from '../play/game';
import type { Roster } from '../roster/model';
import { uid } from '../roster/model';
import { lastBackupAt } from '../backup';

function importRosterFile(file: File) {
  file.text().then((t) => {
    try {
      const r = JSON.parse(t) as Roster;
      if (!r.forces || !r.catalogueFile) throw new Error('Not a roster file');
      saveRoster({ ...r, uid: uid(), name: `${r.name} (imported)` });
    } catch (e) {
      alert(`Could not import: ${String(e)}`);
    }
  });
}

const BACKUP_REMINDER_DAYS = 14;

function needsBackup(items: number) {
  if (!items) return false;
  const last = lastBackupAt();
  return !last || Date.now() - last > BACKUP_REMINDER_DAYS * 86400_000;
}

export default function Home() {
  const rosters = useStore(rostersStore);
  const games = useStore(gamesStore);
  return (
    <>
      <div className="topbar">
        <img src="./icon.svg" width={28} height={28} alt="" />
        <div className="title">Muster &amp; Battle</div>
        <button className="small" onClick={() => navigate('/backup')}>
          Backup
        </button>
        <button className="small" onClick={() => navigate('/data')}>
          Data
        </button>
      </div>
      <div className="page">
        {needsBackup(rosters.length + games.length) && (
          <div className="banner row" style={{ marginBottom: 12 }}>
            <span className="grow">{lastBackupAt() ? 'It’s been a while since your last backup.' : 'Your lists are only stored on this device.'} Back them up to keep them safe.</span>
            <button className="small" onClick={() => navigate('/backup')}>
              Back up now
            </button>
          </div>
        )}
        <div className="home-actions">
          <button className="home-action" onClick={() => navigate('/learn')}>
            <span className="emoji">🎓</span>
            <b>Learn</b>
            <span className="small muted">Short practice games, a few rules at a time</span>
          </button>
          <button className="home-action" onClick={() => navigate('/play')}>
            <span className="emoji">🎲</span>
            <b>Play</b>
            <span className="small muted">A full game, guided step by step</span>
          </button>
          <button className="home-action" onClick={() => navigate('/new')}>
            <span className="emoji">📋</span>
            <b>Build a list</b>
            <span className="small muted">Choose units and wargear for your army</span>
          </button>
        </div>
        <div className="grid2">
          <section>
            <div className="spread">
              <h2>Army lists</h2>
              <div className="row">
                <label className="btn small">
                  Import
                  <input type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files?.[0] && importRosterFile(e.target.files[0])} />
                </label>
                <button className="primary" onClick={() => navigate('/new')}>
                  + New list
                </button>
              </div>
            </div>
            <div className="card" style={{ padding: 0 }}>
              {!rosters.length && (
                <p className="muted" style={{ padding: 14, margin: 0 }}>
                  No army lists yet. Create one from any faction in the community army data.
                </p>
              )}
              {rosters.map((r) => (
                <div key={r.uid} className="list-item" onClick={() => navigate(`/roster/${r.uid}`)}>
                  <div className="grow">
                    <div className="ellipsis">
                      <b>{r.name}</b>
                    </div>
                    <div className="small muted ellipsis">
                      {r.catalogueName} · edited {timeAgo(r.updatedAt)}
                    </div>
                  </div>
                  <button
                    className="small ghost danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(`Delete "${r.name}"?`)) deleteRoster(r.uid);
                    }}
                    aria-label="Delete list"
                  >
                    🗑
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section>
            <div className="spread">
              <h2>Games</h2>
              <button className="primary" onClick={() => navigate('/play')}>
                ▶ Play a game
              </button>
            </div>
            <div className="card" style={{ padding: 0 }}>
              {!games.length && (
                <p className="muted" style={{ padding: 14, margin: 0 }}>
                  Start a game to be walked through each phase step by step, with rules reminders, dice rolls and an attack calculator.
                </p>
              )}
              {games.map((g) => (
                <div key={g.uid} className="list-item" onClick={() => navigate(`/play/${g.uid}`)}>
                  <div className="grow">
                    <div className="ellipsis">
                      <b>{g.name}</b>
                    </div>
                    <div className="small muted">
                      {g.drill ? `Drill ${g.drill} · ` : ''}
                      {g.stage === 'ended' ? 'Finished' : g.stage === 'prebattle' ? 'Pre-battle' : `Round ${g.round}`} · {vp(g.players[0])}–{vp(g.players[1])} VP · {timeAgo(g.updatedAt)}
                    </div>
                  </div>
                  <button
                    className="small ghost danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(`Delete game "${g.name}"?`)) deleteGame(g.uid);
                    }}
                    aria-label="Delete game"
                  >
                    🗑
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
        <p className="banner" style={{ marginTop: 24 }}>
          Unofficial fan-made tool. Army data is downloaded from community-maintained data sources (by default{' '}
          <a href="https://github.com/wn-mitch/40kdc-data" target="_blank" rel="noreferrer">
            40kdc-data
          </a>{' '}
          by Alpaca Software, CC BY 4.0). Warhammer 40,000 is a trademark of Games Workshop. This app is not affiliated with or endorsed by Games Workshop.
        </p>
      </div>
    </>
  );
}

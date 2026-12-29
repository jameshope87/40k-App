# Muster & Battle: a Warhammer 40,000 list builder and game companion

An unofficial web app, also packaged for Android, for:

1. **Learning to play** with four short practice games ("drills") that add the rules a layer at a time.
2. **Building army lists** from community-maintained army data in the BattleScribe / New Recruit format. By default this is [40kdc-data](https://github.com/wn-mitch/40kdc-data), which covers every faction.
3. **Playing a game step by step.** The app walks both players through every step of the battle:
   - a short rules summary for the current step
   - which dice to roll, with one-tap dice buttons
   - abilities from your army that may apply right now
   - an attack helper that rolls hits, wounds, saves and damage one stage at a time and tracks casualties

It runs in any modern browser, installs as a PWA (offline capable) and builds as a native Android app with Capacitor.

> **Data source status:** on 12 November 2026 GitHub removed the BSData Warhammer repositories (including `wh40k-11e` and `wh40k-10e`) after a DMCA takedown notice from Games Workshop. The app now defaults to **[40kdc-data](https://github.com/wn-mitch/40kdc-data)**, a community dataset of unit stats, points and weapon profiles whose ability text is written by the project rather than copied from official rules. Data from 40kdc-data is © Alpaca Software, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Lists, games and photos saved on a device are unaffected; lists built from BSData keep using the BSData files already on that device.

> Unofficial fan-made tool, not affiliated with or endorsed by Games Workshop. Warhammer 40,000 is a trademark of Games Workshop. No rules text is bundled with the app. Unit, weapon and ability text is downloaded from the selected data source at runtime. The turn-by-turn summaries in Play mode are short paraphrased reminders written for this app. Always check the official Core Rules.

## Features

### List builder
- Choose a data source. The default is `wn-mitch/40kdc-data` (folder `bsdata/json`, 11th edition). Any GitHub repository, or folder within one, holding BattleScribe-format data (JSON or XML) can be added, and files can also be loaded from the device.
- Pick a faction, then add units grouped by battlefield role, with search.
- Configure options: model counts, wargear choices, enhancements, warlord, detachment, battle size.
- **Model loadouts:** split models off a squad ("Split off 1") so they can take different wargear, e.g. 4× chainsword + 1× eviscerator. Groups with identical wargear can be merged back.
- Live points total against the battle-size limit, including the extra cost of repeat copies of a unit ("Requisition Thresholds") where the data defines it.
- Validation driven entirely by the data: min/max constraints, per-unit wargear limits (e.g. max 2 eviscerators in the unit), data-defined rules such as "Max 1 per 5 models", detachment points, enhancement limits, required characters and more.
- A datasheet for every unit: stats, ranged and melee weapons, abilities, rules and keywords.
- **Leader / Support attachments:** attach characters to their bodyguard units.
  - Only units the data says are eligible are offered.
  - The "one Leader and one Support per bodyguard" limits are checked.
  - Abilities that depend on an attached character (for example Feel No Pain 5+ with a Technomancer) switch on automatically.
- Rename, duplicate and remove units. Copy the list as text, or export/import it as JSON.
- **Unit photos:** take or choose photos of your painted models.
  - By default a photo is shown for every unit of that datasheet. You can also give one unit its own photo.
  - Photos are shrunk on the device (about 1280px JPEG) and stored in its built-in database (IndexedDB).
  - They appear on unit cards and in Play mode.

### Backup & restore
- One file holds all army lists, games, settings and photos.
- In the Android app it opens the share screen, so you can save it straight to Google Drive, Files or email. In a browser it downloads.
- **Restore** either *merges* (keeps the most recently edited copy of each list and game) or *replaces* everything. It also accepts a single exported list.
- The home screen reminds you if you haven't backed up for 14 days.
- Records are merged by `uid` and `updatedAt`, ready for future cloud sync.
- Catalogues are cached in IndexedDB, so the app works offline once a faction has been opened. You can also load BattleScribe data files you already have from your device (**Data sources → Load files from device**). The game system file is recognised by its contents, so renamed copies work, and the editor names any linked catalogue that is missing.

### Learn: practice drills
The **Learn** page (`#/learn`) offers four short practice games. Each adds a layer of rules:

| Drill | Adds | Rounds |
| --- | --- | --- |
| 1 · First contact | Moving, shooting and allocating damage. No Command, Charge or Fight phase. | 3 |
| 2 · Into the fray | Charges, fighting, Battle-shock, Falling back, Leaders | 4 |
| 3 · Hold the line | Terrain, cover and objectives | 5 |
| 4 · Command and control | Command Points and Stratagems | 5 |

- Each drill suggests units, a battlefield and simple scoring. Any units work: a full list, part of one or none.
- A drill uses the normal game guide with the steps, checklist items and rules detail it doesn't teach hidden. Secondary VP and Battle Ready are hidden, and CP appears from Drill 4.
- **Add the next layer** switches to the next drill mid-game (after Drill 4, the full game). Units, scores and position are kept.
- When a drill ends, **Next drill, same units** starts the next one with every unit back at full strength, or **Play again** repeats it.
- Drills are practice games written for this app, not official missions. Their content lives in `src/play/drills.ts`.

### Play mode
- **Guided games, with or without army lists.** Every step shows:
  - a one-line overview and who acts (active player, opponent or both)
  - a tick-off checklist of what to **do**, **check** and **think about**, saved per turn
  - what the opponent can react with
  - common mistakes
  - a collapsible rules detail

  A **Full / Compact** toggle hides the extra guidance once you know the game.
- **Casual or matched play:** choose the type of game at setup (you can switch in-game).
  - **Matched play** follows the Warhammer Event Companion's pre-battle order and adds event procedure: Force Disposition, terrain layouts, Fixed/Tactical secondaries, VP caps, the extra-CP limit and Battle Ready VP.
  - **Casual games** hide that procedure and add tips for first games.
  - The Glossary tab compares the two. The step content lives in `src/play/rules.ts`.
- **Attack calculator** with hand-entered weapon and target stats (no list needed). It explains each roll in plain English as you go.
- **Attached units** act as one unit: one move, one Battle-shock test, one charge. They shoot and fight with every member's weapons, and are listed together. Attacks against them use the bodyguard's profile. The attached characters can also be picked as targets on their own, for [PRECISION]. When the bodyguard is destroyed, its characters carry on as separate units.
- **Pre-battle checklist:** muster, mission, battlefield, attacker/defender, battle formations (mark units in reserves), deployment, pre-battle abilities, first turn.
- **Turn flow:** Start of turn → Command → Movement → Shooting → Charge → Fight → End of turn, for 5 battle rounds.
- Each step shows a rules summary, dice calls, "watch for" stratagem reminders and an interactive helper:
  - **Command:** gain CP for both players, and Battle-shock tests (2D6 vs Ld) for units at half strength or already shocked.
  - **Movement:** record each unit's move (stationary, normal, Advance with an automatic D6, Fall Back), and bring units in from reserves.
  - **Shooting / Fight:** attack helper per unit (see below).
  - **Charge:** 2D6 charge rolls, and marks units that charged (for Lance and similar effects).
  - **End of turn:** quick buttons for primary and secondary VP.
- **Attack helper:** pick a weapon and a target (from the opponent's list, or custom stats). It works out:
  - hit, wound (S vs T), save (AP vs armour, or the invulnerable save) and damage
  - Torrent, Lethal Hits, Sustained Hits, Devastating Wounds, Twin-linked, Anti-X, Blast, Rapid Fire, Melta, Heavy, Lance, Ignores Cover, cover, re-rolls, ±1 modifiers and Feel No Pain
  - the expected damage and the chance to destroy the unit

  Then roll **step by step** (or all at once) and apply the casualties.
- Scoreboard with CP and VP, a per-unit wound and status tracker, a game log, a glossary, and a floating dice roller.

## Running it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # production build in dist/
```

The first time you create a list, the app downloads the game system file and the faction's catalogues from GitHub (`raw.githubusercontent.com`). After that they are cached on the device.

### Web hosting

`dist/` is a static site with relative paths, so it works on any static host. `.github/workflows/pages.yml` deploys it to GitHub Pages. Enable it under **Settings → Pages → Source: GitHub Actions**.

### Android

The `android/` folder is a [Capacitor](https://capacitorjs.com) project that wraps the web build.

- **With Android Studio** (JDK 21 and the Android SDK required):
  ```bash
  npm run android:sync   # build the web app and copy it into android/
  npm run android:open   # open the project in Android Studio, then Run ▶
  ```

## How it works

| Area | Files |
| --- | --- |
| Data download (GitHub repo or folder), caching, XML→JSON | `src/bsdata/loader.ts`, `src/bsdata/xml.ts` |
| Resolving entries, links, profiles and rules into a node tree | `src/bsdata/index.ts` |
| Rules engine: modifiers, conditions, repeats, constraints, costs, validation, default selections | `src/bsdata/engine.ts` |
| Roster model, editing operations, datasheet extraction | `src/roster/*` |
| Play mode: phases and step summaries (edit these to correct or extend the reminders) | `src/play/rules.ts` |
| Dice, attack sequence and Monte-Carlo estimates | `src/play/dice.ts`, `src/play/attack.ts` |
| Game state and turn flow | `src/play/game.ts` |
| Learning drills (which steps and checklist items each drill shows) | `src/play/drills.ts` |
| Units typed in by hand | `src/play/quickUnit.ts` |
| UI (React) | `src/ui/**` |

The optional integration tests (`*.integration.test.ts`) run the engine against a local folder of BattleScribe-format data files, if you have one:

```bash
BSDATA_DIR=/path/to/data BSDATA_CAT=Necrons npx vitest run integration
```

## Known limitations / ideas for next steps

- The rules engine covers the commonly used subset of the BattleScribe format. Rarer features are not implemented:
  - New Recruit's `affects` modifiers
  - profile characteristic modifiers
  - percentage constraints
  - in-unit associations (such as icons or instruments assigned to models)
- In Play mode, damage to an attached unit is applied to the bodyguard. Pick the character as the target when attacks can be allocated to it.
- The Play-mode guidance is paraphrased and was checked against the 11th edition Core Rules and the Warhammer Event Companion. For rare interactions and FAQs, the official Rules Appendix in the Warhammer 40,000 app takes precedence.
- Planned: accounts with cloud sync (Supabase), building on the backup format.
- Ideas: shared game sessions between two phones, mission and secondary card tracking, Crusade support, importing New Recruit / BattleScribe `.rosz` files.

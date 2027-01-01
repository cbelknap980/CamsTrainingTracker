# Cam's Training Tracker

A phone web app that plays Cameron's 12-week training plan. Tap Start, and it walks through every warm-up, set, rest, superset, finisher round and stretch on a timer, logs each set with one tap, and sets next session's weights automatically from the plan's progression rules.

Plain HTML, CSS and JavaScript modules. No framework, no build step, no server. Works offline once opened. Data stays on the phone (IndexedDB) and in Cameron's own Drive backups; nothing personal is in this repo.

## Run it locally

From this folder:

```
python -m http.server 8080
```

Then open http://localhost:8080. (Any static server works. Service workers need localhost or HTTPS.)

Tests for the Session Builder and Progression Engine:

```
node tests/run-tests.mjs
```

Phone-sized browser checks (Playwright; each serves the repo on its own port): `tests/browser-test.py`, `keep-sound-test.py` (v1.42.0: the keep-alive sound through a workout and a home core session, the lock screen's Pause and Play, music from another app, and the calf raise's 15 lb steps), `next-choice-test.py` (v1.41.0: go up or hold on Session done, Home and a saved session, and the next workout following it), `sync-test.py`, `catchup-test.py`, `catchup-log-test.py` (v1.37.0: the 2:00 set-up before the incline press, a trim that cuts the Engine, the catch-up list, the Engine added to Friday, the log on Progress), `runs-test.py`, `runs-tab-test.py` (the Runs tab's goal tiles, week strip, next-run card, run rows, type colors, plan checks and blocks), `feel-test.py`, `bugfix-test.py`, `workout-test.py` (a whole Friday session at 360 x 698), `ski-test.py` (v1.38.0: box jumps by height, the ski-legs Engine and the split squat change), `trim-test.py` (v1.39.0: tick the Engine and see what it saves, the same sheet before and during the workout; v1.39.1: the pounds compared on a short day), `plan-minutes-test.py` (v1.39.5: each lift's minutes on Plan, Home and the start page agree, and week 12's max tests; v1.39.6: the intervals' minutes on the run page, the Runs tab and the computer), `after-workout-test.py` (v1.39.7: Review, Session done and Progress after a lift the timer logged: what an unrated set does, box jumps by their box, nothing cut off), `cut-off-test.py` (v1.39.8: no name or number ends in "..." on Progress, Runs, the records, a message with an Undo or the saved image), `sunday-test.py` (v1.40.0: Home and Plan on a Sunday with both runs still open), `week7-test.py` (v1.40.0: week 7 is a full building week on Home, the start page, Plan, a lift's 12 weeks and the home core session), `workout-tweaks-test.py` (v1.35.0: last week on the set, the finisher's first round, Undo trim, the finish tune). `runs-test.py` and `feel-test.py` share a port, so run those two one after the other.

## Install on the phone

1. Open the GitHub Pages URL in Chrome on Android.
2. Menu (three dots) > Add to Home screen (or "Install app").
3. Open it from the home screen once while online so the service worker caches everything. After that it works with no signal.

## What's where

| Path | What |
| --- | --- |
| `index.html` | App shell, four tabs: Home, History, Runs, Architecture |
| `css/app.css` | Styles, phone-first |
| `js/app.js` | Boot, tabs, Home, History, Runs, Settings, start/resume/summary flow |
| `js/builder.js` | Session Builder: plan session to a timeline of timed steps; v1.35.0: the last-week line (lastWeekLine) |
| `js/trim.js` | v1.39.0: what can be cut from a workout and what each cut saves (cutChoices, applyCuts), and the cuts for a time (shortOptions, shortenToFit) |
| `js/trim-view.js` | v1.39.0: the Trim sheet, the same one on the start page and in the workout |
| `js/player.js` | Player: timestamp timers, cues, wake lock, session clock, pause/skip/back; v1.35.0: Undo trim, the finish tune |
| `js/keep-sound.js` | v1.42.0: a tone too quiet to hear that keeps the clock and the beeps going with the phone locked or another app in front |
| `js/logger.js` | Saves the session record, runs progression, renders the summary; run log form |
| `js/progression.js` | Progression Engine: rules applied after each session, e1RM, what-changed; v1.38.0: box jumps move by height (heightNext); v1.41.0: a lift done heavier than asked moves up (rampedDay) |
| `js/next-choice.js` | v1.41.0: go up or hold after a workout: the numbers offered for each lift and Engine station, and what his pick does to the next target |
| `js/next-view.js` | v1.41.0: that question as a card, on Session done, Home and a saved session |
| `js/runs.js` | Runs: what each planned run asks, Garmin activities to runs, the 5K check-ins and interval paces; v1.36.0: each rep from the watch's laps (garminLaps, repCheck), the plan check on rep pace, the next session from the reps, intervalReview for the coach |
| `js/runs-view.js` | The Runs tab and a run's page (v1.36.0: Each rep) |
| `data/garmin-job.yml` | The Garmin job Cameron keeps in his private repo; v1.36.0 also saves each lap of an interval workout |
| `js/sanity.js` | v1.16: flags numbers that look wrong (under the bar, far off the target, odd reps) and fixes a saved session's weights, recomputing target, records and what-changed |
| `js/pacing.js` | v1.18: set times and set-up times that follow his pace (learned from the saved sessions; rests never change) |
| `js/store.js` | IndexedDB wrapper, settings, backup and restore |
| `js/export.js` | Backup JSON (share sheet or download), Excel export |
| `js/architecture.js` | Architecture tab: diagram drawn from `data/architecture.json`, searchable |
| `js/data.js`, `js/ui.js` | Data loading and small helpers; since v1.14 `ui.js` also holds the feel helpers (tap buzz, Undo toasts, (i) sheets, view transitions, the Android Back gesture, swipe to delete, status bar color) |
| `js/rings.js` | v1.14: the week's rings on Home and Session done (lifts, runs, VO2 max; v1.32.0 the VO2 max sheet and Home's Abs ring) |
| `js/share-card.js` | v1.14: Session done drawn as a 1080 x 1350 image for Save image; v1.39.1: the pounds lifted against last time (volumeLine) |
| `data/plan.json` | The plan as data: sessions, blocks, exercises, calendar, phases, stretch block |
| `data/rules.json` | Progression, phase overrides, ramp-up, the order the app cuts in for a time he picks (shortOnTime), timing estimates |
| `data/settings.json` | Default settings (overridden in the app's Settings screen) |
| `data/architecture.json` | Parts and flows for the Architecture tab |
| `data/core.json` | v1.31.0: the home core session as data: three versions, the ladder of harder moves for each slot, every move's how-to, the progression steps, the plank tests. v1.34.0 (core 2.0): no rests, change-over times, the plank saw ladder in place of the walkouts, harder starts |
| `js/core.js` | v1.31.0: the home core rules: this week's version, the session as timer steps (v1.34.0: all work, each with a short count before it and a clock), what the next session asks for after the ratings (v1.34.0: Easy goes up a level) |
| `js/core-view.js` | v1.31.0: the home core screens: Home card, start page, a page per move with its ladder, the timer (v1.34.0: runs by itself after Start), the done page |
| `js/core-anim.js` | v1.31.0: a moving stick figure for each of the 35 core moves, drawn as SVG from joint angles (no image files) |
| `sw.js` | Service worker, versioned cache |
| `vendor/xlsx.mini.min.js` | SheetJS (community edition) for the Excel export |
| `CHANGELOG.md` | One line per labeled publish |

## Changing the plan or the rules

Edit `data/plan.json` or `data/rules.json`, bump `VERSION` in `sw.js`, add a line to `CHANGELOG.md`, commit and push. The app picks up the new files the next time it opens with signal. If a part of the app is added, removed or renamed, update `data/architecture.json` in the same commit.

## Spec

The spec doc (purpose, block diagram, data model, player logic, progression rules, storage, roadmap, change log) lives in Claude Docs: "General - Cam's Training Tracker: Spec".

## Coach file (v1.9)

The coach review writes `coach.json` to the same private repo as `tracker-data.json`. The app reads it on open and when the sync button in the header is pressed. Only the phone applies adjustments, each one once (ids kept in kv `coachApplied`).

```json
{
  "updatedAt": "2026-11-19T03:00:00Z",
  "messages": [{ "id": "m1", "at": "2026-11-19T03:00:00Z", "replyTo": "chk_...", "text": "Reply shown in Plan > Coach check-ins." }],
  "adjustments": [
    { "id": "a1", "exerciseId": "incline_db_press", "weight": 80, "reps": 8, "reason": "..." },
    { "id": "a2", "exerciseId": "cs_row", "restDelta": -15 },
    { "id": "a3", "sessionId": "lift2", "restDelta": 15 }
  ]
}
```

`weight` and `reps` set the next target. v1.18.15: an adjustment may carry `basedOn`, the end time of the latest session of that lift the review read; once a later session of that lift is saved, its weight and reps are left out, so an old coach file can't undo a newer result. `restDelta` sets that lift's (or the whole session's) rest offset from the plan in seconds, held to ±45. Adjustments only nudge; changes to exercises, sets or sessions go through a plan revision in `data/plan.json`.

v1.37.0: each lift in `tracker-data.json` says what it left out. `cut` lists what a trim took out and Engine minutes not done (`{ kind: 'set' | 'engine' | 'stretch', sets | minutes, why: 'trim' | 'skip' }`); skipped sets are in `sets` as before. `madeUpEngine` (`{ lift, week, minutes }`) marks an Engine done on another day, and a catch-up's `catchUpFrom` gives the week each lift's sets came from. `settings.catchUpClearedAt` is when he last pressed Drop these. `catchup.js` `owedNow` gives the list as Home shows it, `leftOutLog` the history and `engineRecord` how often the Engine happened.

v1.36.0: for an interval run, the review quotes `runs.js` `intervalReview(plan, rules, settings, runs, run, today)`: what was asked, each rep's pace from the watch's laps, the plan check, any rep that looks wrong (it waits for Cameron's OK on the run's page; quote no new pace until then), and the next interval session (reps, minutes, pace range, aim, heart rate). The laps come from the Garmin job in the private repo (`.github/workflows/garmin.yml`, the same text as `data/garmin-job.yml`): Garmin's lap list, or the activity's FIT file read with Garmin's FIT SDK.

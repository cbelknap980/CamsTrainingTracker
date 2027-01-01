// Node tests for the Session Builder and Progression Engine. Run: node tests/run-tests.mjs
import { readFileSync } from 'node:fs';
import { buildTimeline, remainingSeconds, lastResults, setTiming } from '../js/builder.js';
import { applyProgression, epley, checkPR, estimateStart, effectiveTarget, flatWords, incrementFor } from '../js/progression.js';
import { effortPlain, effortLevel, spokenDuration, easyLoad, snapLoad, dumbbellOk, weekNumber, parseISODate } from '../js/data.js';
import { weekOwed, owedSetsFor, owedLines, buildCatchUpSession, slackDays, plannedDay } from '../js/catchup.js';
import { workOf, cutFrom, cutFromNotes, owedNow, owedSize, engineAddOn, withOwedEngine, leftOutLog, engineRecord } from '../js/catchup.js';
import { upgrade1370 } from '../js/upgrade.js';
import { parseRepo, toBase64, fromBase64, setupLink, readSetupLink, explainStatus } from '../js/sync.js';
import { strengthSeries, adherence, weeklySets, accessoryRows, prList, yTicks, muscleSets } from '../js/progress.js';
import { changesFor, replyFor, pendingAdjustments, withRest, thread } from '../js/coach.js';
import { applyRestAdjust } from '../js/builder.js';
import { intervalPlan, longRunPlan, checkIns, fiveKProjection, runDay, fmtSeconds } from '../js/runs.js';
import { planCheck, intervalMinutes, workoutBlocks, runGoals, inDays, planRunOf } from '../js/runs.js';
import { typeKey, TYPE_KEYS, weeklyMilesByType, weekDays, blockWeeks } from '../js/runs.js';
import { fiveKSeconds, fiveKTests, paceFrom5k, vdotFrom5k, parseMinutes, fmtDuration, paceOf, runLine, planRunForType, longRunTarget, prescription, weekRuns, weeklyMiles, garminToRun, mergeGarmin, garminList, settleWeek, isAuto, openRunDays, needsCredit, countsFor, creditOptions, countAs, keepAsSide, countCandidates, weekRange, countsMiles } from '../js/runs.js';
import { garminLinks, GARMIN_JOB } from '../js/sync.js';
import { numberFlag, flaggedGroups, applyNumberFix, rateSavedSet, rerunLift, impossibleNumber } from '../js/sanity.js';
// v1.18
import { leadIns, setupSecondsFor, repSecondsFor } from '../js/builder.js';
import { pacingConfig, setObservation, setupObservation, learnRep, learnSetup, learnPacing, pacingLines } from '../js/pacing.js';
import { runAdherence, runSummary } from '../js/progress.js';
import { gymSecondsOf, pausedInGym, isUnchecked, fmtLong, nextBadge } from '../js/logger.js';
import { Player, fmtGym, speakable } from '../js/player.js';
// v1.20
import { entryG, dayEntries, dayTotal, lastDays, addDays, fmtQty, amountText, makeEntry, checkProtein, checkFood, recentRepeat, applyFoodEdit, foodsList, foodId, progressOf, validFoodOp, applyFoodOps } from '../js/nutrition.js';
// v1.18.1
import { upgrade1181, upgrade1185, upgrade11810, upgrade1270, olderThan } from '../js/upgrade.js';
// v1.27.0
import { extraFor } from '../js/builder.js';
import { extraSecondsOf } from '../js/logger.js';
// v1.28.0
import { workLeft } from '../js/builder.js';
import { applyCuts, cutChoices, cutsBetween, minutesOf, sameCuts, shortenToFit, shortOptions } from '../js/trim.js';
import { sessionNumbers, volumeLine, lastSame } from '../js/share-card.js';
// v1.29.0
import { engineTargets, engineLines, engineDraft, engineBlock, stationSpec, allStations, startTarget, stationLabel, sledPlates, engineGear, engineNumberCheck, judgeStation, nextFromEntry, counts, decides, assumable } from '../js/engine.js';
import { upgrade1290, FIRST_ENGINE } from '../js/upgrade.js';

// v1.35.0
import { lastWeekLine, setupStartsItself } from '../js/builder.js';
// v1.31.0
import { migrate, versionForWeek, coreActive, isLightWeek, plannedDate, resolve, doseText, buildSession, applyResult, commitSession, rerate, setByHand, setGear, testDue, doneInWeek, testLines } from '../js/core.js';
import { animIds, hasAnim, moveCycle, VIEW } from '../js/core-anim.js';
// v1.33.0
import { fastSplit, fastParts, paceAnchors, paceRange, vdotForFastEnd, parsePaceRange, isPacedRun, nextIntervals, paceEventFor, runCheckinSay, FEELS } from '../js/runs.js';
import { upgrade1330, DEC13_NOTE } from '../js/upgrade.js';
// v1.41.0
import { liftQuestions, stationQuestions, pickLift, pickStation, nextPlace, sameTarget } from '../js/next-choice.js';
import { nextSize, stationAhead, aheadText, stepTarget, targetText } from '../js/engine.js';
import { upgrade1410 } from '../js/upgrade.js';
// v1.38.0
import { upgrade1380 } from '../js/upgrade.js';
// v1.39.1
import { upgrade1391, upgrade1392 } from '../js/upgrade.js';
import { checkTarget } from '../js/lift-goal.js';
import { vsLast, pastColumns } from '../js/lift-goal.js';
import { runProgress } from '../js/progress.js';
import { roundEst } from '../js/data.js';
// v1.36.0
import { garminLaps, lapReps, repStats, repCheck, rangeBefore, repLine, intervalReview, weekStage } from '../js/runs.js';
import { JOB_LINK_MAX } from '../js/sync.js';
// v1.32.0
import { weekRings, coreRing } from '../js/rings.js';

const plan = JSON.parse(readFileSync(new URL('../data/plan.json', import.meta.url)));
const rules = JSON.parse(readFileSync(new URL('../data/rules.json', import.meta.url)));
// v1.28.5: the rules as they were before rules.progressBias (an unrated last set held the lift), for the tests of those rules
const rulesNoBias = JSON.parse(JSON.stringify(rules)); delete rulesNoBias.progressBias;
const settings = JSON.parse(readFileSync(new URL('../data/settings.json', import.meta.url)));

let failures = 0;
function check(name, cond, info) {
  if (cond) console.log('  ok   ' + name);
  else { failures++; console.log('  FAIL ' + name + (info ? '  ' + JSON.stringify(info) : '')); }
}

// ---- Builder: week 1, no targets (baseline) ----
console.log('Builder, week 1 (baseline, no targets)');
for (const sid of ['lift1', 'lift2', 'lift3']) {
  const tl = buildTimeline({ plan, rules, settings, sessionId: sid, week: 1, targets: {} });
  const kinds = tl.steps.map(s => s.kind);
  // v1.11: the optional if-time block is left out of the cap check
  const minutes = tl.steps.filter(s => !s.iftime).reduce((a, s) => a + (s.seconds || 0), 0) / 60;
  // v1.18: Lift 3 is 2.8 min longer on paper: the dumbbell row is timed for both arms, the stretches for their change-overs
  check(`${sid}: planned ${minutes.toFixed(1)} min without if-time is within 72 (week 1 has baseline work-ups; v1.38.0: box jumps on Fridays)`, minutes <= 72 && minutes >= 45, { minutes });
  check(`${sid}: has a baseline top set for each main lift`, tl.steps.filter(s => s.baseline).length >= 1);
  check(`${sid}: ends with stretch steps (or if-time)`, ['stretch', 'decision', 'set', 'rest'].includes(kinds.at(-1)));
  // v1.18: a stretch done per side is one step (left, 6 s to change over, right), with an 8 s change-over between stretches
  check(`${sid}: stretch block is 4 stretches = 312 s, with 3 change-overs = 24 s`, tl.steps.filter(s => s.kind === 'stretch').length === 4 && tl.steps.filter(s => s.kind === 'stretch').reduce((a, s) => a + s.seconds, 0) === 312
    && tl.steps.filter(s => s.change).length === 3 && tl.steps.filter(s => s.change).reduce((a, s) => a + s.seconds, 0) === 24, tl.steps.filter(s => s.kind === 'stretch' || s.change).map(s => [s.name, s.seconds]));
  check(`${sid}: no two rests in a row`, !kinds.some((k, i) => k === 'rest' && kinds[i + 1] === 'rest'));
  check(`${sid}: no step without seconds except decision`, tl.steps.every(s => s.kind === 'decision' || s.seconds > 0));
}
const l1 = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 1, targets: {} });
const sqSets = l1.steps.filter(s => s.exerciseId === 'back_squat' && s.kind === 'set');
check('lift1: squat = 1 baseline + 3 work sets, work sets fill from baseline', sqSets.length === 4 && sqSets.slice(1).every(s => s.fillFromBaseline), sqSets.map(s => [s.baseline, s.fillFromBaseline]));
const bSteps = l1.steps.filter(s => s.blockId === 'B' && s.kind !== 'transition');
check('lift1: superset B alternates RDL/calf with 30 s then 75 s rests (first calf rest carries 35 s machine set-up)', bSteps.map(s => s.kind === 'set' ? s.exerciseId : s.seconds).join(',') === 'rdl,65,calf_raise,75,rdl,30,calf_raise,75,rdl,30,calf_raise', bSteps.map(s => s.kind === 'set' ? s.exerciseId : s.seconds).join(','));
const fin = l1.steps.filter(s => s.blockType === 'finisher');
check('lift1: finisher = 3 rounds x 3 items + 2 round rests', fin.filter(s => s.kind === 'set').length === 9 && fin.filter(s => s.kind === 'rest').length === 2);
check('lift1: finisher items after the first get a set-up or switch step', fin.filter(s => s.kind === 'transition' && s.lead).length === 6, fin.filter(s => s.lead).map(s => s.name));

const l2 = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 1, targets: {} });
const a = l2.steps.filter(s => s.blockId === 'A');
check('lift2: dead hang after last pull-up set', a.some(s => s.kind === 'timed' && s.name === 'Dead hang'));
const bb = l2.steps.filter(s => s.blockId === 'B' && s.kind === 'set').map(s => s.exerciseId).join(',');
check('lift2: B alternates incline press and row, 3 sets each', bb === 'incline_db_press,cs_row,incline_db_press,cs_row,incline_db_press,cs_row', bb);
// v1.11: the Engine (EMOM) replaces the old toes-to-bar / calf / face-pull block
check('lift2: old "last" block is gone', !l2.steps.some(s => s.blockId === 'last'));
const eng = wk => buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: wk, targets: {} }).steps.filter(s => s.blockId === 'engine' && s.kind === 'timed');
const e1 = eng(1);
check('lift2 week 1: Engine = 9 one-minute timed steps rotating 3 stations', e1.length === 9 && e1.every(s => s.kind === 'timed' && s.seconds === 60 && s.countdown && s.blockType === 'emom') && e1[0].name.startsWith('Min 1 of 9: Echo bike') && e1[3].name.startsWith('Min 4 of 9: Echo bike') && e1[8].round === 3, e1.map(s => s.name));
check('lift2: Engine minutes by week: 9, test, 9, 12 to week 11 (v1.40.0: week 7 as well, was 6), test', [1, 2, 3, 4, 7, 8, 12].map(w => eng(w).length).join(',') === '9,1,9,12,12,12,1', [1, 2, 3, 4, 7, 8, 12].map(w => eng(w).length));
check('lift2 weeks 2 and 12: Engine is a 2,000 m row test (v1.21.0: his gym has no ski erg)', /2,000 m row test/.test(eng(2)[0].name) && /2,000 m row retest/.test(eng(12)[0].name) && eng(2).length === 1);
check('v1.21.0 no ski erg in any Engine station or benchmark', plan.sessions.every(l => l.blocks.filter(b => b.type === 'emom').every(b => !/ski erg/i.test(JSON.stringify([b.stations, b.schedule, b.cue])))));
check('v1.21.0 Engine week 4: rower and sled push take minutes 1 and 3; week 5: Echo bike and leg raises', /Row, 14 cal/.test(eng(4)[0].name) && /Sled push/.test(eng(4)[2].name) && /Kettlebell/.test(eng(4)[1].name) && /Echo bike/.test(eng(5)[0].name) && /Leg raises/.test(eng(5)[2].name) && eng(4)[0].cue.includes('Concept2'), [eng(4).slice(0, 3).map(s => s.name), eng(5).slice(0, 3).map(s => s.name)]);
check('lift2: transition into the Engine names the functional room', l2.steps.some(s => s.kind === 'transition' && /engine \(functional room\)/.test(s.name)));
const l2w4 = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 4, targets: {} });
const engFrom = l2w4.steps.findIndex(s => s.blockId === 'engine');
const trE = shortenToFit({ steps: l2w4.steps, fromIdx: engFrom - 1, budgetSeconds: remainingSeconds(l2w4.steps, engFrom) - 1200, rules, plan });
const engLeft = trE.steps.filter(s => s.blockId === 'engine' && s.kind === 'timed');
check('20 min over, the app takes the arm rounds and the smaller lifts first (v1.38.0), then half the Engine', engLeft.length === 6 && trE.cuts['engine:engine'] === 'half' && trE.cuts['rounds:finisher'] === 1 && trE.cuts.sets, { left: engLeft.length, cuts: trE.cuts });
const l3calf = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 3, targets: {} }).steps.filter(s => s.exerciseId === 'calf_raise' && s.kind === 'set');
check('lift3: calf raise is in the finisher, 3 rounds', l3calf.length === 3 && l3calf.every(s => s.blockId === 'finisher'));

const l3 = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 1, targets: {} });
// v1.27.0 (Cameron, Dec 2): the optional Extra is an EMOM before the stretch, one option a week, not leg curls
check('lift3: the Extra question comes right after the finisher, then its set-up and 6 minutes, then the stretch', (() => { const i = l3.steps.findIndex(s => s.kind === 'decision'); const mins = l3.steps.filter(s => s.iftime && s.kind === 'timed'); return i > 0 && l3.steps[i - 1].blockType === 'finisher' && l3.steps[i + 1].kind === 'transition' && l3.steps[i + 1].iftime && mins.length === 6 && l3.steps.findIndex(s => s.kind === 'stretch') > l3.steps.indexOf(mins[5]) && !l3.steps.some(s => s.iftime && s.kind === 'set'); })());
check('lift3: side plank holds are countdown sets', l3.steps.filter(s => s.exerciseId === 'side_plank').every(s => s.holdSeconds === 25 && s.countdown));

// ---- Builder: week 3 with targets (ramp-ups) ----
console.log('Builder, week 3 with targets');
const targets = { back_squat: { weight: 185, reps: 4 }, rdl: { weight: 155, reps: 6 }, strict_press: { weight: 95, reps: 4 }, weighted_pullup: { weight: 25, reps: 4 }, power_clean: { weight: 135, reps: 2 }, front_squat: { weight: 155, reps: 5 }, push_press: { weight: 115, reps: 3 } };
const w3 = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 3, targets });
const ramps = w3.steps.filter(s => s.ramp);
check('week 3 lift1: 4 ramp-up sets on easy plate loads (v1.18.5: 45, 95, 135, 155; 135 not 130)', ramps.map(s => s.target.weight).join(',') === '45,95,135,155', ramps.map(s => s.target.weight));
check('week 3 lift1: work sets pre-filled 185 x 4', w3.steps.filter(s => s.exerciseId === 'back_squat' && !s.ramp).every(s => s.target.weight === 185 && s.target.reps === 4));
check('week 3 lift1: planned within 61 min', w3.plannedSeconds / 60 <= 61, { min: w3.plannedSeconds / 60 });
const w3l2 = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 3, targets });
check('week 3 lift2: press ramps on easy loads (95 lb target, v1.21.0: the bar and 65 only; the 50 % step waits for 185 and the 85 % step for 135)', w3l2.steps.filter(s => s.ramp).map(s => s.target.weight).join(',') === '45,65', w3l2.steps.filter(s => s.ramp).map(s => s.target.weight));
check('week 3 lift2: planned within 62 min', w3l2.plannedSeconds / 60 <= 62, { min: w3l2.plannedSeconds / 60 });
const w3l3 = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 3, targets });
check('week 3 lift3: planned within 65 min without if-time (v1.11: calf raise in the finisher; v1.18: the row is timed per arm)', w3l3.steps.filter(s => !s.iftime).reduce((a, s) => a + s.seconds, 0) / 60 <= 65, { min: w3l3.steps.filter(s => !s.iftime).reduce((a, s) => a + s.seconds, 0) / 60 });

// ---- Builder: a lighter week, week 9 heavy, week 12 retest ----
console.log('Builder, phases');
// v1.40.0: this block has no lighter week any more; the rule for one stays, so it is tested on a plan that has one
const planLight = { ...plan, phases: [...plan.phases.map(p => ({ ...p, weeks: p.weeks.filter(w => w !== 7) })), { id: 'light', name: 'Lighter week', weeks: [7], note: '' }] };
const w7 = buildTimeline({ plan: planLight, rules, settings, sessionId: 'lift1', week: 7, targets });
check('a lighter week: squat 2 work sets, finisher 2 rounds', w7.steps.filter(s => s.exerciseId === 'back_squat' && !s.ramp).length === 2 && w7.steps.filter(s => s.blockType === 'finisher' && s.kind === 'set').length === 6);
const w9 = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 9, targets: { back_squat: { weight: 195, reps: 3 } } });
check('week 9: squat rep range 3-5, target reps 3', w9.steps.filter(s => s.exerciseId === 'back_squat' && !s.ramp).every(s => s.repRange[1] === 5 && s.target.reps === 3));
const w12 = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 12, targets });
check('week 12 lift2: retest top sets + max pull-ups + max T2B', w12.steps.filter(s => s.retest).length >= 4, w12.steps.filter(s => s.retest).map(s => s.name));

// ---- Trim: back on plan ----
console.log('Trim: back on plan');
const base = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 3, targets });
const fromIdx = base.steps.findIndex(s => s.blockId === 'B');
const before = remainingSeconds(base.steps, fromIdx + 1);
const tr = shortenToFit({ steps: base.steps, fromIdx, budgetSeconds: before - 300, rules, plan });
check('5 min over: the cuts save at least 5 min', tr.fits && before - remainingSeconds(tr.steps, fromIdx + 1) >= 300, { before, cuts: tr.cuts });
check('and keep the finisher whole', tr.steps.filter(s => s.blockType === 'finisher' && s.kind === 'set').length === 9, tr.cuts);
const tr2 = shortenToFit({ steps: base.steps, fromIdx, budgetSeconds: before - 60, rules, plan });
check('1 min over: only shorter rests', sameCuts(tr2.cuts, { rests: true }) && tr2.lines.length === 1 && tr2.lines[0].startsWith('Shorter rests'), tr2.lines);

// ---- Progression ----
console.log('Progression engine');
function mkSession(week, sets, extra) {
  return { id: 's1', sessionId: 'lift1', week, phase: { id: plan.phases.find(p => p.weeks.includes(week)).id }, endedAt: '2026-12-01T07:00:00Z', sets, ...(extra || {}) };
}
const ws = (exerciseId, weight, reps, rpe, repRange, extra) => ({ exerciseId, weight, reps, rpe, repRange, done: true, ...(extra || {}) });

// baseline
let r = applyProgression({ session: mkSession(1, [ws('back_squat', 185, 5, 8, [5, 5], { baseline: true }), ws('back_squat', 165, 4, 7, [4, 6]), ws('back_squat', 165, 4, 7, [4, 6]), ws('back_squat', 165, 4, 7, [4, 6])]), targets: {}, rules, plan, settings });
check('baseline 185x5 -> training 165, reps 4', r.targets.back_squat.weight === 165 && r.targets.back_squat.reps === 4, r.targets.back_squat);
check('baseline e1RM recorded (216, shown to 5 lb since v1.18.10: 215)', r.e1rms.back_squat === 215, r.e1rms);

// main lift pass
r = applyProgression({ session: mkSession(3, [ws('back_squat', 185, 6, 8, [4, 6]), ws('back_squat', 185, 6, 8, [4, 6]), ws('back_squat', 185, 6, 7, [4, 6])]), targets: { back_squat: { weight: 185, reps: 6, stall: 0 } }, rules, plan, settings });
check('main lift pass -> +5 lb, reps settle at 5 (v1.18.6, rules R5: was reps to the bottom, 4)', r.targets.back_squat.weight === 190 && r.targets.back_squat.reps === 5, r.targets.back_squat);
// press increments 2.5
r = applyProgression({ session: mkSession(3, [ws('strict_press', 95, 6, 8, [4, 6]), ws('strict_press', 95, 6, 8, [4, 6]), ws('strict_press', 95, 6, 8, [4, 6]), ws('strict_press', 95, 6, 8, [4, 6])]), targets: { strict_press: { weight: 95, reps: 6 } }, rules, plan, settings });
check('press pass -> +5 lb (v1.18.10: 5 lb is the smallest step)', r.targets.strict_press.weight === 100, r.targets.strict_press);
// v1.18.1 (rules R4): every set made the target's 4 reps, short of the top: same weight, one more rep, not a flat session
r = applyProgression({ session: mkSession(3, [ws('back_squat', 185, 5, 8, [4, 6]), ws('back_squat', 185, 4, 8, [4, 6]), ws('back_squat', 185, 4, 8, [4, 6])]), targets: { back_squat: { weight: 185, reps: 4, stall: 0 } }, rules, plan, settings });
check('v1.18.1 R4: target reps made short of the top -> same weight, reps 5, flat count 0', r.targets.back_squat.weight === 185 && r.targets.back_squat.reps === 5 && r.targets.back_squat.stall === 0, r.targets.back_squat);
// v1.18.1 (R4): short of the target reps is a flat session; the third in a row takes 5% off
r = applyProgression({ session: mkSession(4, [ws('back_squat', 185, 4, 9, [4, 6]), ws('back_squat', 185, 4, 9, [4, 6]), ws('back_squat', 185, 3, 10, [4, 6])]), targets: { back_squat: { weight: 185, reps: 5, stall: 1 } }, rules, plan, settings });
check('v1.18.1 R4: second flat session in a row -> same target, count 2 of 3', r.targets.back_squat.weight === 185 && r.targets.back_squat.reps === 5 && r.targets.back_squat.stall === 2 && /2 of 3/.test(r.lines[0].text), [r.targets.back_squat, r.lines[0].text]);
r = applyProgression({ session: mkSession(5, [ws('back_squat', 185, 4, 9, [4, 6]), ws('back_squat', 185, 4, 9, [4, 6]), ws('back_squat', 185, 3, 10, [4, 6])]), targets: { back_squat: { weight: 185, reps: 5, stall: 2 } }, rules, plan, settings });
check('v1.18.1 R4: third flat session -> 175 x 5 (5% off, rounded to 5 lb), count back to 0, says why', r.targets.back_squat.weight === 175 && r.targets.back_squat.reps === 5 && r.targets.back_squat.stall === 0 && r.lines[0].verdict === 'drop' && /3 flat sessions in a row/.test(r.lines[0].text), [r.targets.back_squat, r.lines[0]]);
r = applyProgression({ session: mkSession(5, [ws('strict_press', 45, 4, 9, [4, 6]), ws('strict_press', 45, 4, 9, [4, 6]), ws('strict_press', 45, 3, 10, [4, 6])]), targets: { strict_press: { weight: 45, reps: 5, stall: 2 } }, rules, plan, settings });
check('v1.18.1 R4 rule 4: a reset stops at the empty bar (45 lb) and the reps go to the bottom of the range', r.targets.strict_press.weight === 45 && r.targets.strict_press.reps === 4 && r.targets.strict_press.stall === 0, r.targets.strict_press);
// v1.18.2 (Cameron, Nov 21: "Only missed reps"): rules.stall.flatAtRpe is null, so a Hard day that made its reps holds
r = applyProgression({ session: mkSession(4, [ws('back_squat', 185, 5, 9, [4, 6]), ws('back_squat', 185, 5, 9, [4, 6]), ws('back_squat', 185, 5, 9, [4, 6])]), targets: { back_squat: { weight: 185, reps: 5, stall: 1 } }, rules, plan, settings });
check('v1.18.2 only missed reps count: the target reps made with Hard sets never count as flat; v1.28.3 hardStep: 5 lb is under 3% of 185, so 190 x 5, count cleared', rules.stall.flatAtRpe === null && r.targets.back_squat.weight === 190 && r.targets.back_squat.reps === 5 && r.targets.back_squat.stall === 0 && r.lines[0].verdict === 'up' && /less than one rep's worth/.test(r.lines[0].text), [r.targets.back_squat, r.lines[0].text]);
r = applyProgression({ session: mkSession(4, [ws('back_squat', 185, 5, 10, [4, 6]), ws('back_squat', 185, 5, 10, [4, 6]), ws('back_squat', 185, 5, 10, [4, 6])]), targets: { back_squat: { weight: 185, reps: 5, stall: 2 } }, rules, plan, settings });
check('v1.18.2 only missed reps count: even Maxed sets that made the reps do not take 5% off after two flat sessions', r.targets.back_squat.weight === 185 && r.targets.back_squat.stall === 2, r.targets.back_squat);
const rules9 = { ...rules, stall: { ...rules.stall, flatAtRpe: 9 }, mainLiftTest: { ...rules.mainLiftTest, weekly: { ...rules.mainLiftTest.weekly, hardStep: undefined } } };   // the switch Cameron did not pick, without v1.28.3's hardStep
r = applyProgression({ session: mkSession(4, [ws('back_squat', 185, 5, 9, [4, 6]), ws('back_squat', 185, 5, 9, [4, 6]), ws('back_squat', 185, 5, 9, [4, 6])]), targets: { back_squat: { weight: 185, reps: 5, stall: 0 } }, rules: rules9, plan, settings });
check('v1.18.1 R4 switch: with flatAtRpe 9, the target reps made with a Hard set count as flat', r.targets.back_squat.weight === 185 && r.targets.back_squat.stall === 1, r.targets.back_squat);
check('v1.18.2 flat words read from the rules: short of the target reps only', flatWords(rules) === 'Three flat sessions in a row (short of the target reps) take 5% off.' && /Hard or Maxed/.test(flatWords(rules9)), [flatWords(rules), flatWords(rules9)]);
// v1.18 (rules R4, rule 1): a set the timer logged before an effort was picked does not move the target or the count
{
  const un = { unconfirmed: true };
  const pass = [ws('back_squat', 185, 6, 8, [4, 6]), ws('back_squat', 185, 6, 8, [4, 6]), ws('back_squat', 185, 6, 8, [4, 6], un)];
  const held = applyProgression({ session: mkSession(3, pass), targets: { back_squat: { weight: 185, reps: 6, stall: 1 } }, rules: rulesNoBias, plan, settings });
  check('v1.18 R4 rule 1 (progressBias off): a pass with one set the timer logged (no effort picked) holds: same weight, reps and flat count', held.targets.back_squat.weight === 185 && held.targets.back_squat.reps === 6 && held.targets.back_squat.stall === 1 && held.lines[0].verdict === 'hold' && held.lines[0].reason === 'effort not rated' && /no effort picked/.test(held.lines[0].text), [held.targets.back_squat, held.lines[0]]);
  const miss = applyProgression({ session: mkSession(3, [ws('back_squat', 185, 3, 10, [4, 6]), ws('back_squat', 185, 6, 8, [4, 6]), ws('back_squat', 185, 6, 8, [4, 6], un)]), targets: { back_squat: { weight: 185, reps: 5, stall: 2 } }, rules: rulesNoBias, plan, settings });
  check('v1.18 R4 rule 1 (progressBias off): it comes before a miss (no drop, count stays 2)', miss.targets.back_squat.weight === 185 && miss.targets.back_squat.stall === 2, miss.targets.back_squat);
  const acc = applyProgression({ session: mkSession(3, [ws('curl', 30, 12, 7, [10, 12], un), ws('curl', 30, 12, 7, [10, 12], un), ws('curl', 30, 12, 7, [10, 12], un)]), targets: { curl: { weight: 30, reps: 12 } }, rules: rulesNoBias, plan, settings });
  check('v1.18 R4 rule 1 (progressBias off): accessories hold too', acc.targets.curl.weight === 30 && acc.targets.curl.reps === 12, acc.targets.curl);
  const rated = applyProgression({ session: mkSession(3, pass.map(x => ({ ...x, unconfirmed: undefined }))), targets: { back_squat: { weight: 185, reps: 6, stall: 1 } }, rules, plan, settings });
  check('v1.18 R4 rule 1: once rated, the same sets move the target as usual', rated.targets.back_squat.weight === 190, rated.targets.back_squat);
}
// skipped set fails test
r = applyProgression({ session: mkSession(3, [ws('back_squat', 185, 6, 8, [4, 6]), ws('back_squat', 185, 6, 8, [4, 6]), { exerciseId: 'back_squat', repRange: [4, 6], done: false, skipped: true }]), targets: { back_squat: { weight: 185, reps: 6, stall: 0 } }, rules, plan, settings });
check('skipped set -> no increase', r.targets.back_squat.weight === 185 && /skipped/.test(r.lines[0].text), r.lines[0]);
// accessory reps first then weight
r = applyProgression({ session: mkSession(3, [ws('curl', 30, 10, 9, [10, 12]), ws('curl', 30, 10, 9, [10, 12]), ws('curl', 30, 10, 9, [10, 12])]), targets: { curl: { weight: 30, reps: 10 } }, rules, plan, settings });
check('accessory under top -> reps 11', r.targets.curl.weight === 30 && r.targets.curl.reps === 11, r.targets.curl);
r = applyProgression({ session: mkSession(3, [ws('curl', 30, 12, 9, [10, 12]), ws('curl', 30, 12, 9, [10, 12]), ws('curl', 30, 12, 9, [10, 12])]), targets: { curl: { weight: 30, reps: 12 } }, rules, plan, settings });
check('v1.18.15 two-dumbbell accessory at top: 15s to 20s a hand is too big a jump, so reps go past the top (30 x 13)', r.targets.curl.weight === 30 && r.targets.curl.reps === 13, r.targets.curl);
r = applyProgression({ session: mkSession(3, [ws('oh_tri_ext', 30, 12, 9, [10, 12]), ws('oh_tri_ext', 30, 12, 9, [10, 12]), ws('oh_tri_ext', 30, 12, 9, [10, 12])]), targets: { oh_tri_ext: { weight: 30, reps: 12 } }, rules, plan, settings });
check('v1.18.15 single-dumbbell accessory at top: 30 to 35 predicts 6, under 10 - 2, so reps go past the top (30 x 13)', r.targets.oh_tri_ext.weight === 30 && r.targets.oh_tri_ext.reps === 13, r.targets.oh_tri_ext);
// first time accessory with no target
r = applyProgression({ session: mkSession(1, [ws('rdl', 155, 6, 8, [6, 8]), ws('rdl', 155, 6, 8, [6, 8]), ws('rdl', 155, 7, 8, [6, 8])]), targets: {}, rules, plan, settings });
check('first log adopts weight 155, reps 6', r.targets.rdl.weight === 155 && r.targets.rdl.reps === 6, r.targets.rdl);
// light week unchanged
r = applyProgression({ session: mkSession(7, [ws('back_squat', 190, 6, 7, [4, 6]), ws('back_squat', 190, 6, 7, [4, 6])], { phase: { id: 'light' } }), targets: { back_squat: { weight: 190, reps: 4, stall: 0 } }, rules, plan: planLight, settings });
check('a lighter week leaves the target unchanged', r.targets.back_squat.weight === 190 && r.targets.back_squat.reps === 4, r.targets.back_squat);
// transition into heavy (week 7 session -> next week 8)
check('lighter week -> heavy note present', r.lines.some(l => /weeks 8-11/.test(l.text)) === false, r.lines); // light week returns early, by design
r = applyProgression({ session: mkSession(6, [ws('back_squat', 190, 6, 8, [4, 6]), ws('back_squat', 190, 6, 8, [4, 6]), ws('back_squat', 190, 6, 8, [4, 6])]), targets: { back_squat: { weight: 190, reps: 4, stall: 0 } }, rules, plan, settings });
check('week 6 pass, 190 x 6 on a 190 x 4 target -> v1.18.16 two reps over: double step to 200 x 5 (no heavy switch before week 8)', r.targets.back_squat.weight === 200 && r.targets.back_squat.reps === 5, r.targets.back_squat);
// power clean excluded
r = applyProgression({ session: mkSession(3, [ws('power_clean', 135, 2, 7, [2, 2]), ws('power_clean', 135, 2, 7, [2, 2]), ws('power_clean', 135, 2, 7, [2, 2]), ws('power_clean', 135, 2, 7, [2, 2])]), targets: { power_clean: { weight: 135, reps: 2 } }, rules, plan, settings });
check('v1.18.1 R4 rule 9: the power clean follows its doubles (RPE 7 doubles: no raise; v1.28.5 only all-Easy adds 5)', r.targets.power_clean.weight === 135 && /every double Easy/.test(r.lines[0].text), r.lines[0]);
r = applyProgression({ session: mkSession(3, [1, 2, 3, 4].map(() => ws('power_clean', 135, 2, 7, [2, 2]))), targets: { power_clean: { weight: 135, reps: 2 } }, rules: rulesNoBias, plan, settings });
check('... with progressBias off: never raised by the app', r.targets.power_clean.weight === 135 && /never raises the clean/.test(r.lines[0].text), r.lines[0]);
r = applyProgression({ session: mkSession(1, [ws('power_clean', 155, 2, 8, [2, 2], { baseline: true }), ws('power_clean', 155, 2, 7, [2, 2])]), targets: {}, rules, plan, settings });
check('v1.18.1 R4 rule 9: a clean baseline of 155 is the target itself (no 90%)', r.targets.power_clean.weight === 155 && /That is the target/.test(r.lines[0].text), [r.targets.power_clean, r.lines[0].text]);
// v1.18.1 (R4 rule 7): the first heavy-week session of a main lift starts 5% over, at 3 reps, once
{
  const shown = (week, t) => buildTimeline({ plan, rules, settings, sessionId: 'lift1', week, targets: { back_squat: t } }).steps.find(s => s.exerciseId === 'back_squat' && s.kind === 'set' && !s.ramp).target;
  const w8 = shown(8, { weight: 185, reps: 5, stall: 2 });
  check('v1.18.1 R4 rule 7: week 8 shows the heavy start, 195 x 3 for a 185 x 5 target', w8.weight === 195 && w8.reps === 3, w8);
  const sets8 = [1, 2, 3, 4].map(() => ws('back_squat', 195, 3, 8, [3, 5]));
  const h = applyProgression({ session: mkSession(8, sets8), targets: { back_squat: { weight: 185, reps: 5, stall: 2 } }, rules, plan, settings });
  check('v1.18.1 R4 rule 7: that session is read against 195 x 3: next 200 x 3 (v1.18.6: a step every clean session), count 0, marked so it is not applied again', h.targets.back_squat.weight === 200 && h.targets.back_squat.reps === 3 && h.targets.back_squat.stall === 0 && h.targets.back_squat.heavyStart && h.targets.back_squat.heavyStart.week === 8 && h.targets.back_squat.heavyStart.from.weight === 185, h.targets.back_squat);
  const w9 = shown(9, h.targets.back_squat);
  check('v1.18.1 R4 rule 7: week 9 shows 200 x 3 (no second 5%)', w9.weight === 200 && w9.reps === 3, w9);
  const eff = effectiveTarget({ rules, plan, settings, exerciseId: 'power_clean', target: { weight: 155, reps: 2 }, phaseId: 'heavy' });
  check('v1.18.1 R4 rule 7: never on the clean', eff.weight === 155, eff);
  check('v1.18.1 R4 rule 12: the engine hands back each lift\'s target going in (null when it had none)', h.before.back_squat.weight === 185 && h.before.back_squat.stall === 2 && !h.before.back_squat.heavyStart
    && applyProgression({ session: mkSession(3, [ws('rdl', 155, 6, 8, [6, 8])]), targets: {}, rules, plan, settings }).before.rdl === null, h.before);
}
// weighted pull-up e1RM includes bodyweight
r = applyProgression({ session: mkSession(3, [ws('weighted_pullup', 25, 6, 8, [4, 6]), ws('weighted_pullup', 25, 6, 8, [4, 6]), ws('weighted_pullup', 25, 6, 8, [4, 6]), ws('weighted_pullup', 25, 6, 8, [4, 6])]), targets: { weighted_pullup: { weight: 25, reps: 6 } }, rules, plan, settings });
check('pull-up e1RM uses bodyweight (165+25)x1.2 = 228 -> 230 to 5 lb; v1.5 jump is 5 lb', r.e1rms.weighted_pullup === 230 && r.targets.weighted_pullup.weight === 30, { e: r.e1rms, t: r.targets.weighted_pullup });
check('epley 185x5 = 216 -> 215 (v1.18.10: estimates to the nearest 5 lb); 185x6 = 222 -> 220; 248 -> 250 never shows', epley(185, 5) === 215 && epley(185, 6) === 220 && [epley(225, 3), epley(212.5, 5), epley(100, 7)].every(v => v % 5 === 0));

// ---- v1.1: last-time data and PRs ----
console.log('v1.1: last time + PRs');
const prevSessions = [
  { date: '2026-11-23', sessionName: 'Lift 1: Legs', sets: [ws('back_squat', 165, 5, 8, [4, 6]), ws('back_squat', 165, 5, 8, [4, 6]), { exerciseId: 'back_squat', ramp: true, done: true, weight: 95, reps: 5 }, ws('rdl', 155, 7, 8, [6, 8])] },
  { date: '2026-11-16', sessionName: 'Lift 1: Legs', sets: [ws('back_squat', 160, 4, 8, [4, 6])] }
];
const hist = lastResults(prevSessions);
check('lastResults picks newest session, skips ramp-ups', hist.back_squat.sets.length === 2 && hist.back_squat.sets[0].weight === 165 && hist.rdl.sets.length === 1, hist);
const tlH = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 3, targets, history: hist });
const sq = tlH.steps.find(s => s.exerciseId === 'back_squat' && s.kind === 'set' && !s.ramp);
check('work set carries last-time data', sq.last && sq.last.sets[0].weight === 165, sq.last);
check('ramp-up sets do not show last time', tlH.steps.filter(s => s.ramp).every(s => !s.last));
// engine PR tracking
r = applyProgression({ session: mkSession(3, [ws('back_squat', 185, 6, 8, [4, 6]), ws('back_squat', 185, 6, 8, [4, 6]), ws('back_squat', 185, 6, 7, [4, 6])]), targets: { back_squat: { weight: 185, reps: 6, stall: 0, bestE1rm: 200, bestWeight: 175 } }, rules, plan, settings });
check('engine reports e1RM and weight PRs', r.prs.length === 2 && r.prs.some(p => p.kind === 'e1rm' && p.value === 220) && r.prs.some(p => p.kind === 'weight' && p.value === 185), r.prs);
check('engine stores new bests', r.targets.back_squat.bestE1rm === 220 && r.targets.back_squat.bestWeight === 185, r.targets.back_squat);
r = applyProgression({ session: mkSession(1, [ws('back_squat', 185, 5, 8, [5, 5], { baseline: true }), ws('back_squat', 165, 4, 7, [4, 6])]), targets: {}, rules, plan, settings });
check('no PR reported when there was no previous best', r.prs.length === 0 && r.targets.back_squat.bestE1rm === 215, { prs: r.prs, t: r.targets.back_squat });
check('checkPR live: 190x5 beats e1RM 216', checkPR({ bestE1rm: 216, bestWeight: 185 }, 190, 5, 0).join(',') === 'e1rm,weight');
check('checkPR live: nothing without prior bests', checkPR({}, 190, 5, 0).length === 0);
check('checkPR live: pull-up adds bodyweight', checkPR({ bestE1rm: 228 }, 27.5, 6, 165).join(',') === 'e1rm');

// ---- v1.4: set timing, lead-ins, effort words, starting estimates ----
console.log('v1.4: timing, lead-ins, effort, estimates');
for (const [sid, wk, tg] of [['lift1', 1, {}], ['lift2', 1, {}], ['lift3', 1, {}], ['lift1', 3, targets], ['lift2', 3, targets], ['lift3', 3, targets], ['lift1', 7, targets], ['lift2', 12, targets]]) {
  const tl = buildTimeline({ plan, rules, settings, sessionId: sid, week: wk, targets: tg });
  const bad = tl.steps.filter((s, i) => s.kind === 'set' && !(i > 0 && ['rest', 'transition'].includes(tl.steps[i - 1].kind) && tl.steps[i - 1].countdown && tl.steps[i - 1].seconds >= rules.timing.getReadySeconds + 3));
  check(`${sid} week ${wk}: every set follows a countdown long enough for the get-ready count`, bad.length === 0, bad.map(s => s.name));
  check(`${sid} week ${wk}: idx matches position`, tl.steps.every((s, i) => s.idx === i));
}
const sqT = setTiming(rules, plan.exercises.back_squat, 5, false);
check('squat 5 reps at 6 s per rep = 6 + 30 x 1.1 = 39 s', sqT.seconds === 39 && sqT.repSeconds === 6, sqT);
const bssT = setTiming(rules, plan.exercises.bss, 8, true);
check('split squat 8/side: both sides and the switch are counted', bssT.seconds === Math.round(4 + (8 * 4 * 2 + 8) * 1.1), bssT);
const w3sets = w3.steps.filter(s => s.kind === 'set' && !s.holdSeconds);
check('work and ramp-up sets carry auto, repSeconds and equipment', w3sets.every(s => s.auto && s.repSeconds > 0 && s.equipment), w3sets.filter(s => !s.auto).map(s => s.name));
check('baseline sets stay manual', l1.steps.filter(s => s.baseline).every(s => !s.auto));
const firstSq = w3.steps.findIndex(s => s.exerciseId === 'back_squat');
check('barbell first set: the transition before it is the barbell set-up time', w3.steps[firstSq - 1].kind === 'transition' && w3.steps[firstSq - 1].seconds === rules.timing.firstSetSetupSeconds.barbell, w3.steps[firstSq - 1]);
check('work sets carry focus tips', w3.steps.filter(s => s.kind === 'set' && !s.ramp).every(s => s.tips && s.tips.length >= 1));
check('every exercise has tips; every non-timed one has a 4-part tempo', Object.values(plan.exercises).every(e => e.tips && e.tips.length && (e.timed || (e.tempo && e.tempo.length === 4))));
check('curl has a specific name', plan.exercises.curl.name === 'Standing dumbbell curl');
const trimmed = applyCuts({ steps: base.steps, fromIdx, cuts: { rests: true, 'rounds:finisher': 1 }, rules, plan });
check('trim drops finisher rounds together with their switch steps', trimmed.steps.every((s, i) => s.kind !== 'set' || ['rest', 'transition'].includes(trimmed.steps[i - 1].kind)) && !trimmed.steps.some((s, i) => s.kind === 'transition' && s.lead && (!trimmed.steps[i + 1] || trimmed.steps[i + 1].kind !== 'set')), trimmed.lines);
check('effort words: RPE 7-8 -> leave 2-3', effortPlain({ kind: 'rpe', min: 7, max: 8 }) === 'Leave 2-3 in the tank');
check('effort words: 0-1 left -> push close', effortPlain({ kind: 'rir', min: 0, max: 1 }) === 'Push close: 0-1 left');
check('effort words: 2 left', effortPlain({ kind: 'rir', min: 2, max: 2 }) === 'Leave 2 in the tank');
check('effort levels: 6 easy, 7.5 and 8 and 8.5 solid, 9 and 9.5 hard, 10 maxed', [6, 7.5, 8, 8.5, 9, 9.5, 10].map(x => effortLevel(rules, x).key).join(',') === 'easy,solid,solid,solid,hard,hard,maxed');
check('effort buttons store RPE 6, 8, 9, 10; Solid passes the main-lift test', rules.effortScale.levels.map(l => l.rpe).join(',') === '6,8,9,10' && rules.effortScale.levels[1].rpe <= rules.mainLiftTest.maxRpe);
check('estimate: RDL from squat 185 -> 140', estimateStart(rules, 'rdl', { back_squat: { weight: 185 } }, settings) === 140, estimateStart(rules, 'rdl', { back_squat: { weight: 185 } }, settings));
check('v1.5 estimate: curl from bodyweight 165 -> 50 total (2 x 25)', estimateStart(rules, 'curl', {}, settings, plan.exercises.curl) === 50, estimateStart(rules, 'curl', {}, settings, plan.exercises.curl));
check('v1.5 estimate: one-dumbbell lift is not doubled', estimateStart(rules, 'oh_tri_ext', {}, settings, plan.exercises.oh_tri_ext) === 40, estimateStart(rules, 'oh_tri_ext', {}, settings, plan.exercises.oh_tri_ext));
check('v1.5 pair lifts are marked in the plan', ['bss', 'curl', 'incline_db_press', 'lateral_raise', 'incline_curl'].every(id => plan.exercises[id].pair) && !plan.exercises.db_row.pair && !plan.exercises.oh_tri_ext.pair);
check('v1.5 every curl is named by type', ['Standing dumbbell curl', 'Incline dumbbell curl', 'Dumbbell preacher curl'].join() === [plan.exercises.curl.name, plan.exercises.incline_curl.name, plan.exercises.preacher_curl.name].join());
check('estimate: none for machines, none without a base lift', estimateStart(rules, 'leg_curl', {}, settings) === null && estimateStart(rules, 'rdl', {}, settings) === null);
check('spoken duration', spokenDuration(165) === '2 minutes 45 seconds' && spokenDuration(60) === '1 minute' && spokenDuration(30) === '30 seconds');

// ---- v1.6 Progress page helpers ----
{
  const set = (exerciseId, weight, reps, extra = {}) => ({ exerciseId, weight, reps, done: true, ...extra });
  const sess = [
    { id: 'b', sessionId: 'lift1', week: 2, date: '2026-11-24', startedAt: '2026-11-24T06:00:00', status: 'complete', sets: [set('back_squat', 135, 5, { ramp: true }), set('back_squat', 190, 5), set('back_squat', 190, 4), set('leg_curl', 80, 12), set('back_squat', 250, 1, { skipped: true })], prs: [{ exerciseId: 'back_squat', name: 'Back squat', kind: 'e1rm', value: 222, prev: 216 }] },
    { id: 'a', sessionId: 'lift1', week: 1, date: '2026-11-17', startedAt: '2026-11-17T06:00:00', status: 'complete', sets: [set('back_squat', 185, 5), set('back_squat', 185, 5), set('leg_curl', 70, 12), set('leg_curl', 70, 10)], prs: [] },
    { id: 'c', sessionId: 'lift2', week: 1, date: '2026-11-18', startedAt: '2026-11-18T06:00:00', status: 'ended_early', sets: [set('weighted_pullup', 25, 5), set('curl', 50, 10), set('strict_press', null, null, { blockId: 'A', done: false, skipped: true })], prs: [] }
  ];
  const st = { ...settings, startDate: '2026-11-16', bodyweightLb: 165 };
  const series = strengthSeries(sess, plan, st);
  const sq = series.find(x => x.id === 'back_squat');
  check('v1.6 strength: one point per session, oldest first, best work set only', sq.points.length === 2 && sq.points[0].date === '2026-11-17' && sq.points[0].e1rm === epley(185, 5) && sq.points[1].e1rm === epley(190, 5), sq.points);
  check('v1.6 strength: change since the first session', sq.delta === epley(190, 5) - epley(185, 5) && sq.pct > 0, [sq.delta, sq.pct]);
  const pu = series.find(x => x.id === 'weighted_pullup');
  check('v1.6 strength: weighted pull-up counts bodyweight', pu.addsBodyweight && pu.points[0].e1rm === epley(190, 5), pu.points);
  check('v1.6 strength: lifts with nothing logged are left out', !series.some(x => x.id === 'power_clean'));
  const a = adherence(sess, plan, st, new Date(2026, 10, 30, 8));
  const row = id => a.rows.find(r => r.id === id).cells.map(c => c.status).join(',');
  check('v1.6 status: week 3, lift 1 done twice then open', a.current === 3 && row('lift1').startsWith('done,done,open,later'), row('lift1'));
  check('v1.6 status: ended-early counts as partial, an empty past week as missed', row('lift2').startsWith('partial,missed,open,later') && row('lift3').startsWith('missed,missed,open'), [row('lift2'), row('lift3')]);
  check('v1.6 status: totals', a.logged === 3 && a.missed === 3, [a.logged, a.missed]);
  const wk = weeklySets(sess);
  check('v1.6 weekly sets: ramp-ups and skipped sets do not count', wk.length === 12 && wk[0].sets === 6 && wk[0].sessions === 2 && wk[1].sets === 3 && wk[2].sets === 0, wk.slice(0, 3));
  const acc = accessoryRows(sess, plan);
  const lc = acc.find(r => r.id === 'leg_curl');
  check('v1.6 accessories: first and latest top set', lc.sessions === 2 && lc.first.weight === 70 && lc.first.reps === 12 && lc.last.weight === 80 && !acc.some(r => r.id === 'back_squat'), lc);
  check('v1.6 PR list: newest first with the date', prList(sess).length === 1 && prList(sess)[0].date === '2026-11-24');
  check('v1.6 chart ticks: three clean numbers that hold every value', yTicks([216, 222]).join() === '215,220,225' && yTicks([200]).join() === '195,200,205' && yTicks([201, 214]).join() === '200,210,220', [yTicks([216, 222]), yTicks([200]), yTicks([201, 214])]);
}

// ---- v1.7 sync helpers ----
check('v1.7 repo name: owner/name, URL and clone forms', parseRepo('cam/training-data') === 'cam/training-data' && parseRepo(' https://github.com/cam/training-data/ ') === 'cam/training-data' && parseRepo('git@github.com:cam/training-data.git') === 'cam/training-data');
check('v1.7 repo name: junk is refused', parseRepo('training-data') === null && parseRepo('https://example.com/a/b') === null && parseRepo('') === null);
check('v1.7 base64 survives accents and long text', fromBase64(toBase64('Renée × 3 – ' + 'x'.repeat(100000))) === 'Renée × 3 – ' + 'x'.repeat(100000));
{
  const link = setupLink('https://example.github.io/app/#old', { repo: 'cam/training-data', token: 'github_pat_ABC-123_xyz' });
  const back = readSetupLink(link.slice(link.indexOf('#')));
  check('v1.7 set-up link: repo and token ride after the #, and read back', link.startsWith('https://example.github.io/app/#sync=') && !link.includes('github_pat') && back.repo === 'cam/training-data' && back.token === 'github_pat_ABC-123_xyz', link);
  check('v1.7 set-up link: anything else in the address is ignored', readSetupLink('') === null && readSetupLink('#sync=notjson') === null && readSetupLink('#other=1') === null);
}
check('v1.7 GitHub errors are explained', explainStatus(401).includes('token') && explainStatus(404).includes('repo'));

// ---- v1.9: muscle sets, coach check-ins, rest adjustments ----
console.log('v1.9 muscle groups and coach check-ins');
{
  const muscles = JSON.parse(readFileSync(new URL('../data/muscles.json', import.meta.url)));
  const planIds = new Set(); for (const s of plan.sessions) for (const b of s.blocks) for (const it of b.items || []) if (it.exercise) planIds.add(it.exercise);
  check('v1.9 muscles: every exercise in the plan has muscle groups', [...planIds].every(id => muscles.exercises[id] || plan.exercises[id].height), [...planIds].filter(id => !muscles.exercises[id]));   // v1.38.0: box jumps are power work, not sets for size
  const groupIds = new Set(muscles.groups.map(g => g.id));
  check('v1.9 muscles: every group named is a known group', Object.values(muscles.exercises).every(m => [...(m.main || []), ...(m.helper || [])].every(g => groupIds.has(g))));
  const sess = [{ week: 2, sets: [{ exerciseId: 'curl', done: true }, { exerciseId: 'curl', done: true }, { exerciseId: 'cs_row', done: true }, { exerciseId: 'curl', done: true, ramp: true }, { exerciseId: 'curl', done: false }] }, { week: 1, sets: [{ exerciseId: 'curl', done: true }] }];
  const rows = muscleSets(sess, plan, muscles, 2);
  const bi = rows.find(r => r.id === 'biceps');
  check('v1.9 muscles: main counts 1, helper half, ramp-ups and undone sets do not count', bi.done === 2.5 && bi.lastWeek === 1 && rows.find(r => r.id === 'back').done === 1, bi);
  check('v1.9 muscles: biceps get planned sets from the curls and rows in the plan', bi.planned >= 9, bi.planned);

  const targets = { incline_db_press: { weight: 90, reps: 8 }, back_squat: { weight: 185, reps: 4 } };
  const heavy = changesFor({ exerciseId: 'incline_db_press', tags: ['too_heavy'] }, { plan, rules, targets, restAdjust: {} });
  check('v1.9 check-in: Too heavy drops a pair lift one step (total of both dumbbells)', heavy.length === 1 && heavy[0].kind === 'weight' && heavy[0].to < 90 && heavy[0].to >= 80, heavy);
  const light = changesFor({ exerciseId: 'back_squat', tags: ['too_light'] }, { plan, rules, targets, restAdjust: {} });
  check('v1.9 check-in: Too light adds one step to the squat', light.length === 1 && light[0].to > 185 && light[0].to <= 195, light);
  check('v1.9 check-in: no target, no weight change, and the reply says why', changesFor({ exerciseId: 'rdl', tags: ['too_heavy'] }, { plan, rules, targets, restAdjust: {} }).length === 0 && replyFor({ exerciseId: 'rdl', tags: ['too_heavy'] }, [], plan).includes('No target'));
  const rest = changesFor({ exerciseId: 'cs_row', tags: ['rest_long'] }, { plan, rules, targets, restAdjust: { cs_row: -30 } });
  check('v1.9 check-in: Rest too long takes 15 s more off, up to 45 s', rest.length === 1 && rest[0].to === -45, rest);
  check('v1.9 check-in: rest stops at the 45 s limit', changesFor({ exerciseId: 'cs_row', tags: ['rest_long'] }, { plan, rules, targets, restAdjust: { cs_row: -45 } }).length === 0);
  check('v1.9 check-in: rest never goes under 15 s (RDL rests 30 s)', changesFor({ exerciseId: 'rdl', tags: ['rest_long'] }, { plan, rules, targets, restAdjust: { rdl: -15 } }).length === 0);
  const sessRest = changesFor({ sessionId: 'lift2', tags: ['rest_short'] }, { plan, rules, targets, restAdjust: {} });
  check('v1.9 check-in: a rest tag on a whole session moves that session', sessRest.length === 1 && sessRest[0].key === 'session:lift2' && sessRest[0].to === 15, sessRest);
  check('v1.9 check-in: Pain and Slept badly change nothing and answer in words', changesFor({ exerciseId: 'back_squat', tags: ['pain', 'tired'] }, { plan, rules, targets }).length === 0 && replyFor({ tags: ['pain', 'tired'] }, [], plan).includes('short version'));

  const lift2 = plan.sessions.find(s => s.id === 'lift2');
  const adj = applyRestAdjust(lift2, { cs_row: -15, 'session:lift2': 10, oh_tri_ext: 20 });
  const row = adj.blocks.flatMap(b => b.items || []).find(i => i.exercise === 'cs_row');
  const orig = lift2.blocks.flatMap(b => b.items || []).find(i => i.exercise === 'cs_row');
  check('v1.9 rest: exercise and session offsets add up, plan left as it was', row.restSeconds === orig.restSeconds - 5 && orig.restSeconds === 75, [row.restSeconds, orig.restSeconds]);
  const fin = adj.blocks.find(b => b.id === 'finisher'), finOrig = lift2.blocks.find(b => b.id === 'finisher');
  check('v1.9 rest: a finisher exercise moves its round rest', fin.roundRestSeconds === finOrig.roundRestSeconds + 30, [fin.roundRestSeconds, finOrig.roundRestSeconds]);
  const tl0 = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 3, targets: {} });
  const tl1 = buildTimeline({ plan, rules, settings: { ...settings, restAdjust: { 'session:lift2': -15 } }, sessionId: 'lift2', week: 3, targets: {} });
  check('v1.9 rest: shorter rests make a shorter session', tl1.plannedSeconds < tl0.plannedSeconds, [tl0.plannedSeconds, tl1.plannedSeconds]);

  const file = { messages: [{ id: 'm1', at: '2026-11-18T03:00:00Z', text: 'Nice work.' }], adjustments: [{ id: 'a1', exerciseId: 'curl', weight: 50 }, { id: 'a2', exerciseId: 'nope', weight: 5 }, { id: 'a3', sessionId: 'lift1', restDelta: -15 }, { id: 'a4', exerciseId: 'curl', weight: 55 }] };
  const pend = pendingAdjustments(file, ['a4'], plan);
  check('v1.9 coach file: unknown lifts and applied ones are skipped', pend.map(a => a.id).join() === 'a1,a3', pend);
  check('v1.9 coach file: rest offsets stay inside 45 s', withRest({}, 'x', -90).x === -45 && !('x' in withRest({ x: 15 }, 'x', 0)));
  const th = thread([{ id: 'c1', at: '2026-11-18T02:00:00Z', text: 'Heavy', reply: 'Dropped.' }], file);
  check('v1.9 thread: check-in, app answer and coach reply in time order', th.map(m => m.from).join() === 'you,app,coach', th);
}

// ---- v1.8 catch-up day ----
{
  const S = (exerciseId, blockId, extra = {}) => ({ exerciseId, blockId, name: exerciseId, ramp: false, weight: 100, reps: 8, rpe: 8, done: true, skipped: false, repRange: [6, 8], ...extra });
  const skip = { done: false, skipped: true, weight: null, reps: null };
  const lift1 = { id: 'r1', sessionId: 'lift1', week: 3, date: '2026-11-30', startedAt: '2026-11-30T13:00:00Z', status: 'ended_early', whatChanged: [{ exerciseId: 'rdl', reason: 'a set was skipped' }], sets: [
    S('back_squat', 'A', { ramp: true, ...skip }), S('back_squat', 'A'), S('back_squat', 'A'), S('back_squat', 'A'),
    S('rdl', 'B'), S('calf_raise', 'B', skip), S('rdl', 'B'), S('calf_raise', 'B', skip), S('rdl', 'B', skip), S('calf_raise', 'B', skip),
    S('bss', 'C'), S('leg_curl', 'C'), S('bss', 'C'), S('leg_curl', 'C'), S('bss', 'C'), S('leg_curl', 'C'),
    S('curl', 'finisher'), S('oh_tri_ext', 'finisher'), S('ab_wheel', 'finisher'), S('curl', 'finisher'), S('oh_tri_ext', 'finisher'), S('ab_wheel', 'finisher'),
    S('curl', 'finisher', skip), S('oh_tri_ext', 'finisher', skip), S('ab_wheel', 'finisher')
  ] };
  const thu = new Date(2026, 11, 3, 8); // Thursday of week 3, a Slack day
  const owed = weekOwed({ plan, sessions: [lift1], week: 3, today: thu });
  const l1 = owed.lifts.find(l => l.id === 'lift1');
  const item = id => l1.blocks.flatMap(b => b.items).find(i => i.exerciseId === id);
  check('v1.8 owed: skipped sets are counted per exercise, ramp-ups are not', l1.sets === 6 && item('rdl').sets === 1 && item('calf_raise').sets === 3 && item('curl').sets === 1 && item('oh_tri_ext').sets === 1 && !item('back_squat'), l1);
  check('v1.8 owed: knows which exercises the session already logged (v1.18.1: no undoStall)', item('rdl').hadDone && !('undoStall' in item('rdl')) && !item('calf_raise').hadDone);
  check('v1.8 owed: a lift whose day passed with nothing logged is missed; a later one is not', owed.missed.join() === 'lift2' && owed.lifts.find(l => l.id === 'lift2').day === 'Wednesday' && !owed.lifts.some(l => l.id === 'lift3'), owed.missed);
  check('v1.8 owed: other weeks owe nothing', weekOwed({ plan, sessions: [lift1], week: 4, today: new Date(2026, 11, 7, 8) }).totalSets === 0);
  check('v1.8 Slack days come from the calendar', slackDays(plan).join() === 'Thursday,Sunday' && plannedDay(plan, 'lift3').name === 'Friday', slackDays(plan));
  check('v1.8 owed lines read plainly', owedLines(owed)[0].short === 'Legs' && owedLines(owed)[0].text.startsWith('Romanian deadlift 1 set, Standing calf raise 3 sets'), owedLines(owed));

  const cu = buildCatchUpSession(plan, rules, owed);
  check('v1.8 catch-up session: warm-up, the owed blocks in plan order, stretch', cu.blocks.map(b => `${b.id}/${b.type}`).join() === 'warmup/warmup,lift1:B/superset,lift1:finisher/finisher,stretch/stretch', cu.blocks.map(b => `${b.id}/${b.type}`));
  const tlc = buildTimeline({ plan, rules, settings, session: cu, week: 3, targets: { rdl: { weight: 150, reps: 6 }, calf_raise: { weight: 140, reps: 10 }, curl: { weight: 50, reps: 10 }, oh_tri_ext: { weight: 40, reps: 10 } } });
  const sets = tlc.steps.filter(s => s.kind === 'set' && !s.ramp);
  check('v1.8 catch-up timeline: exactly the owed sets, tagged with the lift they came from', sets.length === 6 && sets.filter(s => s.exerciseId === 'calf_raise').length === 3 && sets.every(s => s.blockId.startsWith('lift1:')) && tlc.sessionId === 'catchup' && tlc.catchUp, sets.map(s => [s.exerciseId, s.blockId]));
  check('v1.8 catch-up timeline: every set still gets a get-ready count, and it is short', tlc.plannedSeconds / 60 < 25 && tlc.steps.filter(s => s.kind === 'stretch').length === 4, tlc.plannedSeconds / 60);
  const onlyCalf = buildCatchUpSession(plan, rules, { lifts: [{ id: 'lift1', short: 'Legs', sets: 2, blocks: [{ blockId: 'B', items: [{ exerciseId: 'calf_raise', sets: 2, hadDone: true, undoStall: false }] }] }] });
  const b = onlyCalf.blocks[1];
  check('v1.8 a superset with one exercise left becomes straight sets with a full rest', b.type === 'straight' && b.items.length === 1 && b.items[0].sets === 2 && b.items[0].restSeconds >= 75, b);
  check('v1.8 nothing owed, no catch-up session', buildCatchUpSession(plan, rules, { lifts: [{ id: 'lift2', missed: true, sets: 0, blocks: [] }] }) === null);
  const w7 = buildTimeline({ plan: planLight, rules, settings, session: cu, week: 7, targets: {} });
  check('v1.8 lighter week does not halve owed sets again', w7.steps.filter(s => s.kind === 'set' && s.exerciseId === 'calf_raise').length === 3);

  // the catch-up gets logged: sets made up come off the list, and targets move only for exercises not logged before
  const made = { id: 'c1', sessionId: 'catchup', week: 3, date: '2026-12-03', startedAt: '2026-12-03T13:00:00Z', endedAt: '2026-12-03T13:30:00Z', status: 'complete', catchUp: true, catchUpInfo: cu.catchUpInfo, phase: { id: 'build' }, sets: [
    S('rdl', 'lift1:B', { weight: 150, reps: 8, repRange: [6, 8] }),
    S('calf_raise', 'lift1:B', { weight: 140, reps: 15, repRange: [10, 15] }), S('calf_raise', 'lift1:B', { weight: 140, reps: 15, repRange: [10, 15] }), S('calf_raise', 'lift1:B', { weight: 140, reps: 15, repRange: [10, 15] }),
    S('curl', 'lift1:finisher', { weight: 50, reps: 12, repRange: [10, 12] }), S('oh_tri_ext', 'lift1:finisher', skip)
  ] };
  const after = weekOwed({ plan, sessions: [lift1, made], week: 3, today: thu });
  check('v1.8 made-up sets come off the list; one skipped again stays', after.lifts.find(l => l.id === 'lift1').sets === 1 && owedSetsFor(plan, [lift1, made], 'lift1', 3) === 1, after.lifts.find(l => l.id === 'lift1'));
  const res = applyProgression({ session: made, targets: { rdl: { weight: 150, reps: 7, stall: 1 }, calf_raise: { weight: 140, reps: 10, stall: 0 }, curl: { weight: 50, reps: 11 } }, rules, plan, settings });
  const line = id => res.lines.find(l => l.exerciseId === id);
  check('v1.18.1 catch-up sets for a lift already logged do not move its target or its flat count (R4 rule 11)', res.targets.rdl.weight === 150 && res.targets.rdl.reps === 7 && res.targets.rdl.stall === 1 && line('rdl').reason === 'catch-up sets', [res.targets.rdl, line('rdl')]);
  check('v1.8 an exercise done only on the catch-up day progresses as usual', res.targets.calf_raise.weight > 140 && line('calf_raise').verdict === 'up', [res.targets.calf_raise, line('calf_raise')]);
  const a2 = adherence([lift1, made, { ...made, id: 'c2', sets: [S('oh_tri_ext', 'lift1:finisher')] }], plan, { ...settings, startDate: '2026-11-16' }, thu);
  const a1 = adherence([lift1, made], plan, { ...settings, startDate: '2026-11-16' }, thu);
  check('v1.8 Progress: ended early stays partial until everything is made up, then counts as done', a1.rows[0].cells[2].status === 'partial' && a2.rows[0].cells[2].status === 'done', [a1.rows[0].cells[2], a2.rows[0].cells[2]]);
  // v1.15: Cameron's week-1 Upper day ended early in a block the plan later dropped (the old Wednesday "last" block),
  // so nothing is owed for it; it was still ended early, not done
  const oldBlock = { id: 'u1', sessionId: 'lift2', week: 1, date: '2026-11-18', status: 'ended_early', sets: [
    S('strict_press', 'A', { weight: 95, reps: 5 }), S('t2b', 'last', { reps: 8 }), S('t2b', 'last', skip), S('face_pull', 'last', skip)] };
  const a3 = adherence([oldBlock], plan, { ...settings, startDate: '2026-11-16' }, thu);
  check('v1.15 Progress: ended early in a block no longer in the plan still shows as ended early', owedSetsFor(plan, [oldBlock], 'lift2', 1) === 0 && a3.rows[1].cells[0].status === 'partial', a3.rows[1].cells[0]);
  const mon = { id: 'm1', sessionId: 'lift1', week: 1, date: '2026-11-16', status: 'ended_early', sets: [S('back_squat', 'A', skip), S('back_squat', 'A', skip), S('rdl', 'B', skip)] };
  const tue = { id: 'm2', sessionId: 'lift1', week: 1, date: '2026-11-17', status: 'complete', sets: [S('back_squat', 'A'), S('back_squat', 'A'), S('rdl', 'B')] };
  const twice = weekOwed({ plan, sessions: [mon, tue], week: 1, today: thu });
  check('v1.15 catch-up: a lift ended early and then done in full the next day owes nothing', !twice.lifts.some(l => l.id === 'lift1') && owedSetsFor(plan, [mon, tue], 'lift1', 1) === 0, twice.lifts);
  const halfTue = { ...tue, id: 'm3', status: 'ended_early', sets: [S('back_squat', 'A'), S('back_squat', 'A', skip), S('rdl', 'B', skip)] };
  check('v1.15 catch-up: two partial attempts owe what the better one left', owedSetsFor(plan, [mon, halfTue], 'lift1', 1) === 2, weekOwed({ plan, sessions: [mon, halfTue], week: 1, today: thu }).lifts);
}

// ---- v1.16: numbers that look wrong ----
{
  const sq = plan.exercises.back_squat, lr = plan.exercises.lateral_raise, bss = plan.exercises.bss, curl = plan.exercises.leg_curl;
  const set = (extra = {}) => ({ exerciseId: 'back_squat', done: true, skipped: false, ramp: false, repRange: [4, 6], target: { weight: 170, reps: 4 }, weight: 170, reps: 4, ...extra });
  const code = (st, ex = sq) => (numberFlag(st, ex, rules) || {}).code || null;
  check('v1.16 flag: a barbell weight under the empty bar', code(set({ weight: 5, target: { weight: null } })) === 'under-bar' && code(set({ weight: 45 })) !== 'under-bar');
  check('v1.16 flag: half the target or less, and half again over it', code(set({ weight: 85 })) === 'light' && code(set({ weight: 255 })) === 'heavy' && code(set({ weight: 175 })) === null && code(set({ weight: 120 })) === null);
  check('v1.16 flag: small weights need a real gap (a 10 lb lateral raise at 15 is fine)', code({ ...set(), exerciseId: 'lateral_raise', repRange: [12, 15], target: { weight: 10, reps: 12 }, weight: 15, reps: 12 }, lr) === null);
  const one = numberFlag({ ...set(), exerciseId: 'bss', repRange: [8, 10], target: { weight: 70, reps: 8 }, weight: 35, reps: 8 }, bss, rules);
  check('v1.16 flag: a two-dumbbell lift at exactly half asks if it was one dumbbell', one && one.short === 'one dumbbell?', one);
  check('v1.16 flag: far more reps than planned, and 0 reps', code(set({ reps: 40 })) === 'reps' && code(set({ reps: 0 })) === 'reps' && code(set({ reps: 6 })) === null);
  check('v1.16 flag: no target and over 500 lb', code({ ...set(), exerciseId: 'leg_curl', target: { weight: null }, weight: 1000, repRange: [8, 12] }, curl) === 'heavy');
  check('v1.16 flag: ramp-ups, skipped sets and confirmed numbers are never flagged', code(set({ weight: 5, ramp: true })) === null && code(set({ weight: 5, skipped: true })) === null && code(set({ weight: 5, numberOk: true })) === null);
  // v1.18: reps below 0 or part of a rep were saved without a flag (the hands-on test logged -2 and 2.5 reps)
  check('v1.18 flag: reps below 0 and part of a rep', code(set({ reps: -2 })) === 'reps' && code(set({ reps: 2.5 })) === 'reps' && numberFlag(set({ reps: 2.5 }), sq, rules).short === 'part of a rep');
  check('v1.18 flag: a weight below 0 on a dumbbell lift', code({ ...set(), exerciseId: 'lateral_raise', repRange: [12, 15], target: { weight: null }, weight: -10, reps: 12 }, lr) === 'negative');
  const lrSet = w => ({ ...set(), exerciseId: 'lateral_raise', repRange: [12, 15], target: { weight: null }, weight: w, reps: 12 });
  const calf = plan.exercises.calf_raise;
  check('v1.18 flag: 0 lb or under 2.5 lb on a dumbbell, machine or cable lift, with no target or a small one (independent review)',
    code(lrSet(0), lr) === 'light' && numberFlag(lrSet(0), lr, rules).text === '0 lb on a lift that uses weight'
    && code({ ...lrSet(0), target: { weight: 10, reps: 12 } }, lr) === 'light'
    && code({ ...lrSet(0.5), exerciseId: 'calf_raise' }, calf) === 'light'
    && code(lrSet(5), lr) === null && code({ ...lrSet(2.5), exerciseId: 'calf_raise' }, calf) === null);
  const pu = plan.exercises.weighted_pullup;
  check('v1.18 refused where typed: reps below 0, part of a rep, a weight below 0 (on a pull-up added weight may be below 0)',
    impossibleNumber({ weight: 185, reps: -2 }, sq) !== '' && impossibleNumber({ weight: 185, reps: 2.5 }, sq) === 'Reps are whole numbers' && impossibleNumber({ weight: -5, reps: 5 }, sq) !== ''
    && impossibleNumber({ weight: -20, reps: 5 }, pu) === '' && impossibleNumber({ weight: 185, reps: 5 }, sq) === '' && impossibleNumber({ weight: null, reps: null }, sq) === ''
    && impossibleNumber({ reps: 22.5 }, sq, { hold: true }) === '' && impossibleNumber({ reps: -1 }, sq, { hold: true }) !== '' && impossibleNumber({ weight: 187.5, reps: 5 }, sq) === '');

  // Cameron's Nov 17 Legs: baseline saved as 5 x 5, then 10 x 4 three times; he lifted 195
  const S = (w, extra = {}) => set({ weight: w, rpe: 8, blockId: 'A', ...extra });
  const nov17 = { id: 'n17', sessionId: 'lift1', week: 1, date: '2026-11-17', startedAt: '2026-11-17T17:00:00Z', endedAt: '2026-11-17T18:00:00Z', status: 'complete', phase: { id: 'baseline' },
    sets: [S(5, { baseline: true, repRange: [5, 5], reps: 5, target: { weight: null, reps: 5 }, setIndex: 0 }), S(10, { target: { weight: 5, reps: 4 }, setIndex: 1 }), S(10, { target: { weight: 10, reps: 4 }, setIndex: 2 }), S(10, { target: { weight: 10, reps: 4 }, setIndex: 3 }),
      { exerciseId: 'rdl', done: true, ramp: false, repRange: [6, 8], target: { weight: null }, weight: 195, reps: 6, rpe: 8, blockId: 'B' }],
    whatChanged: [{ exerciseId: 'back_squat', text: 'Back squat baseline: 5 lb x 5. Training weight 5 lb through week 2.' }, { exerciseId: 'rdl', text: 'RDL line' }], e1rms: { back_squat: 11 }, prs: [] };
  const g = flaggedGroups([nov17], plan, rules);
  check('v1.16 saved sets: one group for the squat, all four sets offered, the RDL left alone', g.length === 1 && g[0].exerciseId === 'back_squat' && g[0].flagged.length === 4 && g[0].sets.join() === '0,1,2,3', g);
  const tgt = { back_squat: { weight: 5, reps: 4, source: 'baseline', e1rm: 11, bestE1rm: 11, bestWeight: 10, baselineWeight: 5 } };
  const fix = applyNumberFix({ sessions: [nov17], targets: tgt, recordId: 'n17', exerciseId: 'back_squat', weights: { 0: 195, 1: 195, 2: 195, 3: 195 }, checked: [0, 1, 2, 3], plan, rules, settings });
  check('v1.16 fix: the target is worked out again from 195 (90% of the baseline, 175 x 4)', fix.retargeted && fix.target.weight === 175 && fix.target.reps === 4 && fix.target.baselineWeight === 195, fix.target);
  check('v1.16 fix: records and e1RM come from the right numbers', fix.target.bestWeight === 195 && fix.target.bestE1rm === epley(195, 5) && fix.record.e1rms.back_squat === epley(195, 5), [fix.target, fix.record.e1rms]);
  check('v1.16 fix: what-changed says so, in place, other lines kept; input not changed', fix.record.whatChanged[0].text.includes('195') && fix.record.whatChanged[0].text.includes('corrected') && fix.record.whatChanged[1].text === 'RDL line' && nov17.sets[0].weight === 5, fix.record.whatChanged);
  check('v1.16 fix: nothing flagged afterwards', flaggedGroups([fix.record], plan, rules).length === 0);
  const kept = applyNumberFix({ sessions: [nov17], targets: tgt, recordId: 'n17', exerciseId: 'back_squat', weights: {}, checked: [0, 1, 2, 3], plan, rules, settings });
  check('v1.16 It\'s right: numbers stay and are not flagged again', kept.record.sets[0].weight === 5 && flaggedGroups([kept.record], plan, rules).length === 0);
  const later = { ...nov17, id: 'n24', date: '2026-11-24', startedAt: '2026-11-24T17:00:00Z', endedAt: '2026-11-24T18:00:00Z', sets: [S(180, { target: { weight: 175, reps: 4 } })], whatChanged: [] };
  const old = applyNumberFix({ sessions: [later, nov17], targets: { back_squat: { weight: 185, reps: 4, source: 'engine' } }, recordId: 'n17', exerciseId: 'back_squat', weights: { 0: 195, 1: 195, 2: 195, 3: 195 }, checked: [0, 1, 2, 3], plan, rules, settings });
  check('v1.16 fix of an older session keeps the newer target but updates the records', !old.retargeted && old.target.weight === 185 && old.target.bestWeight === 195, old.target);
  const hand = applyNumberFix({ sessions: [nov17], targets: { back_squat: { weight: 150, reps: 5, source: 'you', updated: '2026-11-18T09:00:00Z' } }, recordId: 'n17', exerciseId: 'back_squat', weights: { 0: 195 }, checked: [0], plan, rules, settings });
  check('v1.16 fix keeps a target set by hand after that session', !hand.retargeted && hand.target.weight === 150 && hand.target.source === 'you', hand.target);
}

// ---- v1.18.1 (rules R4, rule 12): a correction or a late rating re-runs the session from the target it had going in ----
{
  const W = (weight, reps, rpe, extra = {}) => ({ exerciseId: 'back_squat', name: 'Back squat', done: true, skipped: false, ramp: false, repRange: [4, 6], weight, reps, rpe, blockId: 'A', ...extra });
  const mkRec = (id, week, sets, start, phase = 'build') => ({ id, sessionId: 'lift1', week, phase: { id: phase }, date: start.slice(0, 10), startedAt: start, endedAt: start.replace('T17', 'T18'), status: 'complete', sets });
  // as saveSession stores it: the engine's result, and targetsBefore
  const save = (rec, targets) => { const res = applyProgression({ session: rec, targets, rules, plan, settings }); rec.targetsBefore = res.before; rec.whatChanged = res.lines; rec.prs = res.prs; return res.targets; };

  // a flat session (count 1 -> 2) saved with a typo, fixed later: the fix must not count the session again (it reset to 175)
  const t5 = { weight: 185, reps: 5 };
  const flat = mkRec('f1', 4, [W(185, 4, 9, { target: t5, setIndex: 1 }), W(185, 4, 9, { target: t5, setIndex: 2 }), W(18, 3, 10, { target: t5, setIndex: 3 })], '2026-12-08T17:00:00Z');
  const after = save(flat, { back_squat: { weight: 185, reps: 5, stall: 1, source: 'engine' } });
  check('v1.18.1 rule 12: the saved session keeps the target and flat count it had going in', flat.targetsBefore.back_squat.weight === 185 && flat.targetsBefore.back_squat.stall === 1 && after.back_squat.stall === 2, [flat.targetsBefore, after.back_squat]);
  const fx = applyNumberFix({ sessions: [flat], targets: after, recordId: 'f1', exerciseId: 'back_squat', weights: { 2: 185 }, checked: [2], plan, rules, settings });
  check('v1.18.1 rule 12: fixing a typo re-runs from count 1, so it stays 185 x 5 at count 2 (it used to reach 3 and take 5% off)', fx.retargeted && fx.target.weight === 185 && fx.target.reps === 5 && fx.target.stall === 2, fx.target);
  const fx2 = applyNumberFix({ sessions: [fx.record], targets: fx.target, recordId: 'f1', exerciseId: 'back_squat', weights: { 2: 185 }, checked: [2], plan, rules, settings });
  check('v1.18.1 rule 12: fixing it twice gives the same answer', fx2.target.weight === 185 && fx2.target.stall === 2, fx2.target);

  // week 8: the screen showed the heavy start (195 x 3) for a bare 185 x 5; a typo fix must not add it again (plan thread)
  const t8 = { weight: 195, reps: 3 };
  const heavy = mkRec('h8', 8, [W(195, 3, 8, { repRange: [3, 5], target: t8, setIndex: 1 }), W(195, 3, 8, { repRange: [3, 5], target: t8, setIndex: 2 }), W(195, 3, 8, { repRange: [3, 5], target: t8, setIndex: 3 }), W(19, 3, 8, { repRange: [3, 5], target: t8, setIndex: 4 })], '2027-01-05T17:00:00Z', 'heavy');
  const a8 = save(heavy, { back_squat: { weight: 185, reps: 5, stall: 0, source: 'engine' } });
  const f8 = applyNumberFix({ sessions: [heavy], targets: a8, recordId: 'h8', exerciseId: 'back_squat', weights: { 3: 195 }, checked: [3], plan, rules, settings });
  check('v1.18.1 rule 12, week 8: re-run from the bare 185 x 5 applies the heavy start once: 200 x 3 next (v1.18.6), marked', f8.target.weight === 200 && f8.target.reps === 3 && f8.target.stall === 0 && f8.target.heavyStart && f8.target.heavyStart.week === 8, f8.target);
  const t9 = { weight: 200, reps: 3 };
  const w9 = mkRec('h9', 9, [W(200, 3, 8, { repRange: [3, 5], target: t9, setIndex: 1 }), W(200, 3, 8, { repRange: [3, 5], target: t9, setIndex: 2 }), W(200, 3, 8, { repRange: [3, 5], target: t9, setIndex: 3 }), W(20, 3, 8, { repRange: [3, 5], target: t9, setIndex: 4 })], '2027-01-12T17:00:00Z', 'heavy');
  const a9 = save(w9, { back_squat: f8.target });
  const f9 = applyNumberFix({ sessions: [heavy, w9], targets: a9, recordId: 'h9', exerciseId: 'back_squat', weights: { 3: 200 }, checked: [3], plan, rules, settings });
  check('v1.18.1 rule 12, week 9: a marked target keeps its mark, no second 5% (205 x 3, one step)', f9.target.weight === 205 && f9.target.reps === 3 && f9.target.heavyStart && f9.target.heavyStart.week === 8, f9.target);
  const old8 = { ...heavy, id: 'o8', targetsBefore: undefined };
  const r8 = rerunLift({ record: old8, exerciseId: 'back_squat', plan, rules, settings });
  check('v1.18.1 rule 12: a session saved before v1.18.1 starts from the target it showed, at count 0, with no second heavy start', r8.going.weight === 195 && r8.going.stall === 0 && r8.target.weight === 195 && r8.target.reps === 3, [r8.going, r8.target]);
  // a re-run whose result has no heavy-start mark takes it off (the next heavy-week screen applies it again from the fixed target)
  const t6 = { weight: 185, reps: 5 };
  const w6 = mkRec('w6', 6, [W(185, 5, 8, { target: t6, setIndex: 1 }), W(185, 5, 8, { target: t6, setIndex: 2 }), W(18, 5, 8, { target: t6, setIndex: 3 })], '2026-12-22T17:00:00Z');
  const a6 = save(w6, { back_squat: { weight: 185, reps: 5, stall: 0 } });
  const marked = { ...a6.back_squat, weight: 195, reps: 3, heavyStart: { week: 8, from: { weight: a6.back_squat.weight, reps: a6.back_squat.reps } } };
  const f6 = applyNumberFix({ sessions: [w6], targets: { back_squat: marked }, recordId: 'w6', exerciseId: 'back_squat', weights: { 2: 185 }, checked: [2], plan, rules, settings });
  check('v1.18.1 rule 12: a fix to the week-6 session drops the heavy-start mark Home had put on (it comes back from the fixed target)', !f6.target.heavyStart && f6.target.weight === 190 && f6.target.reps === 5, f6.target);

  // rating a set after Save
  const t6b = { weight: 185, reps: 6 };
  const un = mkRec('u1', 3, [W(185, 6, 8, { target: t6b, setIndex: 1 }), W(185, 6, 8, { target: t6b, setIndex: 2 }), W(185, 6, 8, { target: t6b, setIndex: 3, unconfirmed: true })], '2026-12-01T17:00:00Z');
  const au = save(un, { back_squat: { weight: 185, reps: 6, stall: 1, source: 'engine' } });
  check('v1.18.1 rate after Save: saved unrated, v1.28.5 counts it as Hard: the squat takes the small step, 190 x 5, count 0', au.back_squat.weight === 190 && au.back_squat.reps === 5 && au.back_squat.stall === 0 && /no effort picked, so it counts as Hard/.test(un.whatChanged[0].text), [au.back_squat, un.whatChanged[0].text]);
  const rated = rateSavedSet({ sessions: [un], targets: au, recordId: 'u1', index: 2, rpe: 8, plan, rules, settings });
  check('v1.18.1 rate after Save: rated Solid, the session counts: 190 x 5 (v1.18.6), count 0, the line says it was rated later', rated.why === 'latest' && rated.retargeted && rated.target.weight === 190 && rated.target.reps === 5 && rated.target.stall === 0 && !rated.record.sets[2].unconfirmed && rated.record.sets[2].rpe === 8 && /rated after saving/.test(rated.record.whatChanged[0].text) && un.sets[2].unconfirmed === true, [rated.target, rated.record.whatChanged[0]]);
  const two = mkRec('u2', 3, [W(185, 6, 8, { target: t6b, setIndex: 1 }), W(185, 6, 8, { target: t6b, setIndex: 2, unconfirmed: true }), W(185, 6, 8, { target: t6b, setIndex: 3, unconfirmed: true })], '2026-12-01T17:00:00Z');
  const a2 = save(two, { back_squat: { weight: 185, reps: 6, stall: 1 } });
  const one = rateSavedSet({ sessions: [two], targets: a2, recordId: 'u2', index: 1, rpe: 8, plan, rules, settings });
  check('v1.18.1 rate after Save: one of two rated, the other still unrated counts as Hard (v1.28.5): 190 x 5', one.stillUnrated === 1 && one.target.weight === 190 && one.target.reps === 5 && !/rated after saving/.test(one.record.whatChanged[0].text), [one.target, one.record.whatChanged[0].text]);
  const both = rateSavedSet({ sessions: [one.record], targets: { back_squat: one.target }, recordId: 'u2', index: 2, rpe: 9, plan, rules, settings });
  check('v1.18.2 rate after Save: the second rated Hard: every set made 6 with a Hard set; v1.28.3 hardStep: 5 lb is under 3% of 185, so 190 x 5 and the count clears', both.stillUnrated === 0 && both.target.weight === 190 && both.target.reps === 5 && both.target.stall === 0, both.target);
  const newer = mkRec('u3', 4, [W(190, 4, 8, { target: { weight: 190, reps: 4 }, setIndex: 1 })], '2026-12-08T17:00:00Z');
  const late = rateSavedSet({ sessions: [newer, un], targets: { back_squat: { weight: 190, reps: 5, stall: 0 } }, recordId: 'u1', index: 2, rpe: 8, plan, rules, settings });
  check('v1.18.1 rate after Save: on an older session the rating is kept and the newer target is left alone', late.why === 'later' && !late.retargeted && late.target.weight === 190 && late.target.reps === 5 && late.record.sets[2].rpe === 8, late);
  const byHand = rateSavedSet({ sessions: [un], targets: { back_squat: { weight: 180, reps: 6, stall: 1, source: 'you', updated: un.endedAt } }, recordId: 'u1', index: 2, rpe: 8, plan, rules, settings });
  check('v1.18.1 rate after Save: a next target he typed on Review stays as he typed it', byHand.why === 'hand' && !byHand.retargeted && byHand.target.weight === 180, byHand.target);
  const byCoach = rateSavedSet({ sessions: [un], targets: { back_squat: { weight: 180, reps: 6, stall: 0, source: 'coach', updated: '2026-12-02T05:00:00.000Z' } }, recordId: 'u1', index: 2, rpe: 8, plan, rules, settings });
  check('v1.18.1 rate after Save: a target the coach set after the session stays (the nightly review or a check-in)', byCoach.why === 'coach' && !byCoach.retargeted && byCoach.target.weight === 180 && byCoach.record.sets[2].rpe === 8, byCoach.target);
  const coachBefore = rateSavedSet({ sessions: [un], targets: { back_squat: { weight: 185, reps: 6, stall: 1, source: 'coach', updated: '2026-11-29T05:00:00.000Z' } }, recordId: 'u1', index: 2, rpe: 8, plan, rules, settings });
  check('v1.18.1 rate after Save: a coach target from before the session moves as usual (190 x 5)', coachBefore.why === 'latest' && coachBefore.target.weight === 190 && coachBefore.target.reps === 5, coachBefore.target);
  const fixCoach = applyNumberFix({ sessions: [w6], targets: { back_squat: { weight: 190, reps: 5, stall: 0, source: 'coach', updated: '2026-12-23T05:00:00.000Z' } }, recordId: 'w6', exerciseId: 'back_squat', weights: { 2: 185 }, checked: [2], plan, rules, settings });
  check('v1.18.1 number fix: a target the coach set since stays; the session is still corrected', !fixCoach.retargeted && fixCoach.target.weight === 190 && fixCoach.target.reps === 5 && fixCoach.record.sets[2].weight === 185, [fixCoach.target, fixCoach.record.sets[2]]);
  const pre = { ...un, id: 'p1', targetsBefore: undefined };
  const preR = rateSavedSet({ sessions: [pre], targets: { back_squat: { weight: 185, reps: 6, stall: 0 } }, recordId: 'p1', index: 2, rpe: 8, plan, rules, settings });
  check('v1.18.1 rate after Save: a session saved before v1.18.1 re-runs from the target it showed (190 x 5)', preR.target.weight === 190 && preR.target.reps === 5, preR.target);
}

// ---- v1.10: runs and Garmin ----
{
  const st = { ...settings, startDate: '2026-11-16' };
  check('v1.10 time: 27:30, 1:02:30 and 27.5 all read as minutes; nonsense does not', parseMinutes('27:30') === 27.5 && parseMinutes('1:02:30') === 62.5 && parseMinutes('27.5') === 27.5 && parseMinutes('') === null && parseMinutes('a:b') === null && parseMinutes('abc') === null);
  check('v1.10 time prints as a clock', fmtDuration(27.5) === '27:30' && fmtDuration(62.5) === '1:02:30' && fmtDuration(8.867) === '8:52' && fmtDuration(null) === '');
  check('v1.10 one line per run; bike distance carries no pace', runLine({ type: 'Intervals', distance: 3.1, minutes: 27.5, hr: 151.6 }, rules) === '3.1 mi · 27:30 · 8:52/mi · HR 152' && runLine({ type: 'Bike/rower sub', distance: 5.59, minutes: 25 }, rules) === '5.59 mi · 25:00' && runLine({ type: 'Easy run' }, rules) === '');
  const [r1, r2] = plan.runs;
  check('v1.10 the interval set follows the week', prescription(r1, 1).text === '5 × 2 min fast, 2 min easy' && prescription(r1, 6).text === '5 × 3 min fast, 2 min easy' && prescription(r1, 11).text === '4 × 4 min fast, 2-3 min easy', [prescription(r1, 1).text, prescription(r1, 6).text, prescription(r1, 11).text]);
  // v1.22.0 (Nov 26 run plan review): 5K time trial in weeks 3 and 12, 3 rounds in the lighter week 7
  check('v1.23.0 weeks 3, 7 and 12 are a 5K check-in; the weeks around them keep their intervals', [3, 7, 12].every(w => prescription(r1, w).kind === 'test' && prescription(r1, w).text === '5K check-in' && prescription(r1, w).lines.length === 4) && /Compare it with your week 3 time/.test(prescription(r1, 12).lines[3])
    && prescription(r1, 2).text === '5 × 2 min fast, 2 min easy' && prescription(r1, 4).text === '5 × 2 min fast, 2 min easy' && prescription(r1, 6).text === '5 × 3 min fast, 2 min easy' && prescription(r1, 8).text === '5 × 3 min fast, 2 min easy' && prescription(r1, 9).text === '4 × 4 min fast, 2-3 min easy',
    [3, 7, 8, 12].map(w => prescription(r1, w).text));
  check('v1.22.0 every interval week 1-12 is covered by exactly one stage or test', Array.from({ length: 12 }, (_, i) => i + 1).every(w => r1.intervals.filter(iv => w >= iv.weeks[0] && w <= iv.weeks[1]).length === 1));
  check('v1.10 the numbers on the plan runs agree with their notes', r1.note.includes('5 x 2 min fast / 2 min easy') && r1.note.includes('5 x 3 / 2') && r1.note.includes('4 x 4 / 2-3') && r2.note.includes('Start 3.5 mi, then add 0.5 mi') && r2.distance.startMiles === 3.5 && r2.distance.stepMiles === 0.5
    && r1.note.includes('Weeks 3, 7 and 12: a 5K check-in') && r1.tests.map(t => t.week).join() === '3,7,12' && r1.note.includes(`reach ${r1.hr.fastEnd[0]}-${r1.hr.fastEnd[1]}`) && r1.note.includes(r1.goal.fiveK)
    && r2.note.includes(`never more than ${r2.distance.maxJump * 100}% past your longest run in the last ${r2.distance.windowDays} days`) && r2.note.includes(`passes ${r2.hr.easy[1]}`));
  // v1.18.4 (Cameron, Nov 24): pace targets and heart rate in place of RPE, in the plan data and the note alike
  const lines1 = prescription(r1, 1).lines || [], lines6 = prescription(r1, 6).lines || [], lines12 = prescription(r1, 11).lines || [];
  check('v1.18.4 each interval stage has its own pace, and the fast line shows it with the heart rate check', lines1[0] === 'Fast: 7:45-8:15 per mile. Heart rate 170-180 by the end of each one.' && lines6[0].startsWith('Fast: 8:00-8:25') && lines12[0].startsWith('Fast: 8:10-8:35'), [lines1, lines6[0], lines12[0]]);
  check('v1.18.4 the easy line says how far heart rate comes down, and no line uses RPE', lines1[1] === 'Easy: jog or walk until heart rate is under 160.' && ![...lines1, r1.note, r1.effort, r2.note, r2.effort].some(t => /RPE/.test(t)), lines1);
  check('v1.18.4 the paces and heart rates in the note are the plan data\'s', r1.intervals.every(iv => r1.note.includes(iv.pace)) && r1.note.includes(`${r1.hr.fastEnd[0]}-${r1.hr.fastEnd[1]}`) && r1.note.includes(`under ${r1.hr.easyUnder}`) && r2.note.includes(`${r2.hr.easy[0]}-${r2.hr.easy[1]}`) && r2.effort.includes(`${r2.hr.easy[0]}-${r2.hr.easy[1]}`));
  check('v1.18.4 a run without pace data keeps the old wording', prescription({ ...r1, hr: undefined }, 1).text === '5 × 2 min hard, 2 min easy' && !prescription({ ...r1, hr: undefined }, 1).lines);
  const lr = (d, date, type = 'Long run') => ({ id: 'r' + date, date, type, planId: 'run2', distance: d, minutes: d * 10, week: 1 });
  const oldR2 = { ...r2, distance: { startMiles: 3.5, stepMiles: 0.5, capMiles: 7 } };
  check('v1.10 long run (no maxJump): starts at 3.5, goes half a mile past the longest, a ski day does not move it, stops at the cap',
    longRunTarget(oldR2, []).miles === 3.5 && longRunTarget(oldR2, [lr(3.62, '2026-11-21')]).miles === 4 && longRunTarget(oldR2, [lr(3.62, '2026-11-21'), lr(2, '2026-11-28')]).miles === 4
    && longRunTarget(oldR2, [lr(9, '2026-11-21', 'Ski day')]).miles === 3.5 && longRunTarget(oldR2, [lr(6.8, '2026-12-20')]).miles === 7 && longRunTarget(oldR2, [lr(8, '2026-12-20')]).miles === 7,
    [longRunTarget(oldR2, [lr(3.62, '2026-11-21')]), longRunTarget(oldR2, [lr(9, '2026-11-21', 'Ski day')])]);
  // v1.22.0 (Nov 26 run plan review, Frandsen et al. BJSM 2025): at most 10% past the longest run of any kind in the last 30 days
  const ivr = (d, date) => ({ id: 'i' + date, date, type: 'Intervals', planId: 'run1', distance: d, minutes: d * 9, week: 1 });
  const lrt = (runs, asOf) => longRunTarget(r2, runs, asOf).miles;
  check('v1.22.0 long run: his Nov 22 run (3.66 mi) still gives 4.0 mi; 3.62 gives 3.75 (10%, rounded down to a quarter mile)',
    r2.distance.maxJump === 0.1 && r2.distance.windowDays === 30 && lrt([lr(3.66, '2026-11-22')], '2026-11-23') === 4 && lrt([lr(3.62, '2026-11-21')]) === 3.75 && lrt([]) === 3.5,
    [lrt([lr(3.66, '2026-11-22')], '2026-11-23'), lrt([lr(3.62, '2026-11-21')])]);
  let chain = [], d = 3.66, seq = [];
  for (let k = 0; k < 12 && seq[seq.length - 1] !== 7; k++) { chain.push(lr(d, `2026-12-${String(k + 1).padStart(2, '0')}`)); d = lrt(chain); seq.push(d); }
  check('v1.22.0 long run: run exactly as asked, it climbs 4, 4.25, 4.5, 4.75, 5, 5.5 ... to the 7 mi cap, never more than 10% or 0.5 mi a step',
    seq[0] === 4 && seq[1] === 4.25 && seq[seq.length - 1] === 7 && seq.every((m, k) => m <= (k ? seq[k - 1] : 3.66) * 1.1 + 1e-9 && m - (k ? seq[k - 1] : 3.66) <= 0.5 + 1e-9), seq);
  check('v1.22.0 long run: after 30 days with no runs it starts again at 3.5; a ski month does not keep the old distance',
    lrt([lr(6, '2026-12-01'), lr(9, '2026-12-20', 'Ski day')], '2027-01-05') === 3.5 && lrt([lr(6, '2026-12-01')], '2026-12-20') === 6.5, [lrt([lr(6, '2026-12-01'), lr(9, '2026-12-20', 'Ski day')], '2027-01-05')]);
  check('v1.22.0 long run: intervals and easy runs count toward the longest run in the window; bike and ski days do not',
    lrt([lr(6, '2026-12-01'), ivr(3, '2026-12-29')], '2027-01-05') === 3.25 && lrt([ivr(3.2, '2026-11-20')], '2026-11-23') === 3.5
    && lrt([{ id: 'b', date: '2026-12-29', type: 'Bike/rower sub', distance: 10, minutes: 30 }], '2027-01-05') === 3.5 && lrt([lr(6.8, '2026-12-20')]) === 7 && lrt([lr(8, '2026-12-20')]) === 7,
    [lrt([lr(6, '2026-12-01'), ivr(3, '2026-12-29')], '2027-01-05')]);
  const realRuns = [lr(3.66, '2026-11-22'), ivr(2.81, '2026-11-18')];
  const wk2 = weekRuns({ plan, settings: st, runs: realRuns, week: 2, today: new Date('2026-11-26T08:00:00') });
  const wk8 = weekRuns({ plan, settings: st, runs: realRuns, week: 8, today: new Date('2026-11-26T08:00:00') });
  check('v1.22.0 this week the long run reads 4 mi with the 30 days before it named; a later week shows the same next step as of today',
    wk2[1].plan.text === '4 mi' && /longest run in the 30 days before this week: 3.7 mi/.test(wk2[1].plan.detail) && /longest run in the last 30 days: 3.7 mi/.test(wk8[1].plan.detail) && /130-150/.test(wk2[1].plan.detail) && wk8[1].plan.text === '4 mi', [wk2[1].plan, wk8[1].plan.text]);
  // v1.23.0 (Cameron, Nov 26): 5K check-ins that set the interval paces
  const tt = (id, date, extra) => ({ id, date, type: '5K test', planId: 'run1', week: weekNumber(parseISODate(date), '2026-11-16'), ...extra });
  check('v1.23.0 a 5K check-in reads Garmin\'s fastest 5K inside the run, or a 3.0-3.5 mi run scaled to 5K; other run types have none',
    fiveKSeconds(tt('a', '2026-12-01', { best5k: 1600.4, distance: 4.9, minutes: 45 })) === 1600 && fiveKSeconds(tt('b', '2026-12-01', { distance: 3.11, minutes: 26.7 })) === 1600
    && fiveKSeconds(tt('c', '2026-12-01', { distance: 4.5, minutes: 45 })) === null && fiveKSeconds({ type: 'Intervals', best5k: 1500 }) === null,
    [fiveKSeconds(tt('b', '2026-12-01', { distance: 3.11, minutes: 26.7 }))]);
  const pf = r1.paceFrom5k;
  check('v1.23.0 paces from a 23:00 5K match the fit-runner numbers (Daniels interval pace, 3K pace, McMillan 15-min pace: 7:00-7:25)',
    paceFrom5k(1380, 2, pf) === '7:00-7:20' && paceFrom5k(1380, 3, pf) === '7:05-7:20' && paceFrom5k(1380, 4, pf) === '7:10-7:25' && Math.round(vdotFrom5k(1380)) === 42,
    [2, 3, 4].map(h => paceFrom5k(1380, h, pf)));
  check('v1.23.0 a slower 5K gives slower paces, and every band runs fast to slow',
    paceFrom5k(1620, 2, pf) === '8:10-8:30' && paceFrom5k(1620, 4, pf) === '8:20-8:35' && [1380, 1620, 1800].every(sec => [2, 3, 4].every(h => { const [a, b] = paceFrom5k(sec, h, pf).split('-').map(parseMinutes); return a < b; })),
    [paceFrom5k(1620, 2, pf), paceFrom5k(1620, 4, pf)]);
  const dec1 = tt('t1', '2026-12-01', { best5k: 1600 });
  const w4 = prescription(r1, 4, [dec1]);
  check('v1.23.0 after the Dec 1 check-in, week 4\'s fast parts come from it and say so; with no check-in the plan\'s bands stay',
    w4.pace === '8:05-8:25' && w4.lines[0] === 'Fast: 8:05-8:25 per mile (from your Dec 1 5K, 26:40). Heart rate 170-180 by the end of each one.' && prescription(r1, 4, []).pace === '7:45-8:15' && prescription(r1, 9, [dec1]).pace === '8:15-8:30',
    [w4.lines[0], prescription(r1, 9, [dec1]).pace]);
  const jan = tt('t2', '2026-12-29', { best5k: 1450 });
  const tests2 = fiveKTests([dec1, jan], r1.fiveKCheck);
  check('v1.23.0 a 5K more than 5% off the last one waits for his OK and does not move the paces; his OK lets it',
    tests2[1].flagged && /2:30 faster than your last 5K \(26:40\)/.test(tests2[1].why) && prescription(r1, 8, [dec1, jan]).pace === '8:10-8:25'
    && !fiveKTests([dec1, { ...jan, fiveKConfirmed: 1450 }], r1.fiveKCheck)[1].flagged && prescription(r1, 8, [dec1, { ...jan, fiveKConfirmed: 1450 }]).pace === '7:25-7:40'
    && fiveKTests([tt('t3', '2026-12-01', { best5k: 700 })], r1.fiveKCheck)[0].flagged && !fiveKTests([tt('t4', '2026-12-29', { best5k: 1560 }), dec1], r1.fiveKCheck)[1].flagged,
    [tests2[1], prescription(r1, 8, [dec1, { ...jan, fiveKConfirmed: 1450 }]).pace]);
  check('v1.23.0 Count it in a check-in week makes the run the 5K test; other weeks it stays the intervals; a bike session stays a bike session',
    countAs({ id: 'g', type: 'Easy run', week: 3 }, r1).type === '5K test' && countAs({ id: 'g', type: 'Easy run', week: 2 }, r1).type === 'Intervals' && countAs({ id: 'g', type: 'Bike/rower sub', week: 3 }, r1).type === 'Bike/rower sub');
  // v1.24.0 (Cameron, Nov 26: "lets put these 5k tests in the plan as defined points... show the plan over the 12 week sprints")
  const st24 = { startDate: '2026-11-16' };
  const nov26 = new Date('2026-11-26T13:00:00');
  const runs24 = [{ id: 'a', date: '2026-11-18', type: 'Intervals', planId: 'run1', distance: 2.81, minutes: 27.36, week: 1 }, { id: 'b', date: '2026-11-22', type: 'Long run', planId: 'run2', distance: 3.66, minutes: 36.33, week: 1 }];
  const ip = intervalPlan(plan, st24, runs24, r1, nov26);
  check('v1.24.0 run 1 over the 12 weeks: the check-ins sit in weeks 3, 7 and 12 on Tuesdays (Dec 1, Dec 29, Feb 2); the stages fill the rest',
    ip.length === 12 && ip.filter(r => r.kind === 'test').map(r => `${r.week} ${r.date}`).join() === '3 2026-12-01,7 2026-12-29,12 2027-02-02'
    && ip.map(r => r.text).join('|') === '5 × 2 min|5 × 2 min|5K check-in|5 × 2 min|5 × 3 min|5 × 3 min|5K check-in|5 × 3 min|4 × 4 min|4 × 4 min|4 × 4 min|5K check-in' && ip[0].done && ip[0].done.id === 'a' && !ip[1].done,
    ip.map(r => [r.week, r.date, r.text]));
  check('v1.24.0 before the first check-in, weeks 1-2 use the plan\'s pace and later weeks wait for the check-in before them',
    ip[0].pace === '7:45-8:15' && ip[1].pace === '7:45-8:15' && ip[3].pace === null && ip[3].waitsFor === 3 && ip[7].waitsFor === 7 && ip[10].waitsFor === 7, ip.map(r => [r.week, r.pace, r.waitsFor]));
  const withDec1 = runs24.concat([tt('t1', '2026-12-01', { best5k: 1600 })]);
  const ip2 = intervalPlan(plan, st24, withDec1, r1, new Date('2026-12-02T09:00:00'));
  check('v1.24.0 after Dec 1 (26:40), weeks 4-6 show the paces it sets; weeks 8-11 wait for the week 7 check-in',
    ip2[3].pace === '8:05-8:25' && ip2[3].paceFrom.date === '2026-12-01' && ip2[4].pace === paceFrom5k(1600, 3, r1.paceFrom5k) && ip2[2].done && ip2[7].pace === null && ip2[7].waitsFor === 7,
    ip2.map(r => [r.week, r.pace, r.waitsFor]));
  const missed3 = intervalPlan(plan, st24, runs24, r1, new Date('2026-12-08T09:00:00'));
  check('v1.24.0 a check-in week that passed with no 5K stops holding the paces: week 4 goes back to the plan\'s pace',
    missed3[3].waitsFor === null && missed3[3].pace === '7:45-8:15' && missed3[7].waitsFor === 7, missed3.map(r => [r.week, r.pace, r.waitsFor]));
  const ck = checkIns(plan, st24, withDec1, r1);
  check('v1.24.0 check-ins: the three fixed points with their dates, the Dec 1 one carrying its time',
    ck.map(c => c.week).join() === '3,7,12' && ck[0].result && ck[0].result.seconds === 1600 && !ck[1].result && ck[2].date === '2027-02-02' && runDay(plan, st24, 'run2', 2) === '2026-11-28', ck);
  const pj = fiveKProjection(r1, withDec1, st24);
  const at = (k, w) => pj.cases[k].find(x => x.week === w).seconds;
  check('v1.24.0 5K projection from Dec 1 (26:40): doing well 0.5% a week, steady 0.3%, struggling flat, out to week 12',
    pj.from.week === 3 && pj.from.seconds === 1600 && pj.cases.well.length === 10 && at('well', 3) === 1600 && at('well', 7) === Math.round(1600 * 0.995 ** 4) && at('steady', 12) === Math.round(1600 * 0.997 ** 9) && at('struggle', 12) === 1600
    && fmtSeconds(at('well', 12)) === '25:29' && fmtSeconds(at('steady', 12)) === '25:57' && fiveKProjection(r1, runs24, st24) === null,
    [fmtSeconds(at('well', 12)), fmtSeconds(at('steady', 12))]);
  check('v1.24.0 the rates rest on the plan\'s sources and stay inside them: doing well no faster than VDOT O2\'s best (1 point a 4 weeks, about 0.6% a week), struggling not slower than flat',
    r1.projection.perWeek.well <= 0.006 && r1.projection.perWeek.well > r1.projection.perWeek.steady && r1.projection.perWeek.steady > r1.projection.perWeek.struggle && r1.projection.perWeek.struggle === 0
    && ['VDOT O2', 'Gunnarsson', 'Skovgaard', 'Esfarjani'].every(n => r1.projection.why.includes(n) && r1.projection.say.includes(n)));
  check('v1.24.0 a flagged 5K does not start the projection; his OK does', fiveKProjection(r1, withDec1.concat([jan]), st24).from.seconds === 1600 && fiveKProjection(r1, withDec1.concat([{ ...jan, fiveKConfirmed: 1450 }]), st24).from.seconds === 1450);
  const lp = longRunPlan(plan, st24, runs24, r2, nov26);
  check('v1.24.0 long run over the 12 weeks from his Nov 22 run (3.66 mi), run as asked: 4, 4.25, 4.5, 4.75, 5, 5.5, 6, 6.5, then 7 from week 10',
    lp.map(r => r.miles).join() === '3.5,4,4.25,4.5,4.75,5,5.5,6,6.5,7,7,7' && lp[0].done && lp[0].done.id === 'b' && lp[0].past && lp[1].now && !lp[2].done && lp[1].date === '2026-11-28',
    lp.map(r => r.miles));
  const lpSki = longRunPlan(plan, st24, runs24.concat([{ id: 's', date: '2026-11-28', type: 'Ski day', distance: null, minutes: 240 }]), r2, new Date('2026-11-30T09:00:00'));
  check('v1.24.0 a ski day covers week 2 but adds no miles, so week 3 asks what week 2 did (4 mi)', lpSki[1].done && lpSki[1].done.type === 'Ski day' && lpSki[2].miles === 4, lpSki.map(r => r.miles));
  check('v1.10 a ski day counts for the long run, a 5K test for the intervals, an easy run for neither', planRunForType(plan, 'Ski day').id === 'run2' && planRunForType(plan, '5K test').id === 'run1' && planRunForType(plan, 'Easy run') === null);
  const wk = (runs, day) => weekRuns({ plan, settings: st, runs, week: 1, today: new Date(day + 'T08:00:00') });
  const mon = wk([], '2026-11-16'), tue = wk([], '2026-11-17'), thu = wk([], '2026-11-19'), sun = wk([], '2026-11-22');
  check('v1.10 this week: each run is later, today, or not logged yet, and the long run has the whole weekend', mon.map(r => r.status).join() === 'later,later' && tue[0].status === 'today' && thu[0].status === 'open' && thu[1].status === 'later' && sun[1].status === 'today' && tue[0].date === '2026-11-17', [mon, sun].map(x => x.map(r => r.status)));
  const done = wk([{ id: 'a', date: '2026-11-19', type: 'Intervals', planId: 'run1', distance: 3, minutes: 28 }, { id: 'b', date: '2026-11-21', type: 'Ski day', distance: null, minutes: 240 }, { id: 'c', date: '2026-11-10', type: 'Long run', distance: 5 }], '2026-11-22');
  check('v1.10 this week: a run on another day still counts, a ski day covers the long run, last week\'s run does not', done[0].status === 'done' && done[0].run.id === 'a' && done[1].status === 'done' && done[1].run.id === 'b', done.map(r => [r.status, r.run && r.run.id]));
  const miles = weeklyMiles([{ date: '2026-11-17', type: 'Intervals', distance: 3.17 }, { date: '2026-11-21', type: 'Long run', distance: 3.6 }, { date: '2026-11-18', type: 'Bike/rower sub', distance: 5.59 }, { date: '2026-11-24', type: 'Easy run', distance: 2 }, { date: '2026-11-10', type: 'Easy run', distance: 9 }], st, rules);
  check('v1.10 miles by week leave out the bike and anything before the block', miles.length === 12 && miles[0].miles === 6.8 && miles[0].runs === 2 && miles[1].miles === 2 && miles[2].miles === 0, miles.slice(0, 3));

  const g = (id, typeKey, start, meters, seconds, extra = {}) => ({ activityId: id, activityName: 'x', startTimeLocal: start, activityType: { typeKey }, distance: meters, duration: seconds, averageHR: 150, maxHR: 171, elevationGain: 30, ...extra });
  const one = garminToRun(g(7, 'trail_running', '2026-11-17 06:12:33', 5100, 1720), { rules });
  check('v1.10 Garmin: meters and seconds become miles and minutes', one.id === 'garmin-7' && one.garminId === '7' && one.date === '2026-11-17' && one.startTime === '06:12' && one.distance === 3.17 && one.minutes === 28.67 && one.hr === 150 && one.maxHr === 171 && one.climbFt === 98 && one.guess === true, one);
  check('v1.10 Garmin: lifts and walks are not runs; short jogs and short spins are left out; a ski day and a long spin count', garminToRun(g(1, 'strength_training', '2026-11-17 06:00:00', 0, 3000), { rules }) === null && garminToRun(g(2, 'walking', '2026-11-17 06:00:00', 2000, 1500), { rules }) === null
    && garminToRun(g(3, 'running', '2026-11-17 06:00:00', 500, 200), { rules }) === null && garminToRun(g(4, 'indoor_cycling', '2026-11-17 06:00:00', 5000, 720), { rules }) === null
    && garminToRun(g(5, 'resort_skiing_snowboarding_ws', '2026-11-21 09:00:00', 30000, 14400), { rules }).type === 'Ski day' && garminToRun(g(6, 'indoor_cycling', '2026-11-18 18:00:00', 9000, 1500), { rules }).type === 'Bike/rower sub');
  const other = garminToRun({ summaryId: 'abc', activityType: 'RUNNING', startTimeInSeconds: 1795155153, startTimeOffsetInSeconds: -25200, distanceInMeters: 5000, durationInSeconds: 1500, averageHeartRateInBeatsPerMinute: 149 }, { rules });
  check('v1.10 Garmin: the other field names Garmin uses are read too', other && other.garminId === 'abc' && other.distance === 3.11 && other.minutes === 25 && other.hr === 149 && /^\d{4}-\d{2}-\d{2}$/.test(other.date), other);
  check('v1.10 Garmin: the list is found whatever wraps it', garminList([1, 2]).length === 2 && garminList({ fetchedAt: 'x', activities: [1] }).length === 1 && garminList({ activityList: [1, 2, 3] }).length === 3 && garminList(null).length === 0);
  const file = { activities: [g(13, 'running', '2026-11-22 09:00:00', 3000, 1200), g(12, 'running', '2026-11-21 08:00:00', 5800, 2160), g(11, 'running', '2026-11-17 06:12:33', 5100, 1720), g(10, 'running', '2026-11-14 08:00:00', 5000, 1500)] };
  const typed = { id: 'run_1', date: '2026-11-17', type: '5K test', planId: 'run1', distance: 3.1, minutes: 27, rpe: 9, notes: 'windy', week: 1 };
  const m = mergeGarmin([typed], file, { plan, rules, settings: st, ignored: [], appVersion: 't' });
  const by = Object.fromEntries(m.put.map(r => [r.id, r]));
  check('v1.10 merge: a run typed that day takes the watch\'s numbers and keeps its type, effort and notes', m.updated === 1 && by.run_1.garminId === '11' && by.run_1.distance === 3.17 && by.run_1.type === '5K test' && by.run_1.rpe === 9 && by.run_1.notes === 'windy' && by.run_1.source === 'garmin', by.run_1);
  check('v1.18.1 merge: weekend runs from Garmin land as easy runs that count for no planned run, nothing from before the block', m.added === 2 && by['garmin-12'].type === 'Easy run' && by['garmin-12'].planId === null && by['garmin-13'].type === 'Easy run' && by['garmin-13'].planId === null && !by['garmin-10'] && by['garmin-12'].week === 1 && by['garmin-12'].rpe === null && needsCredit(by['garmin-12']), m.put.map(r => [r.id, r.type, r.planId]));
  const after = [by.run_1, { ...by['garmin-12'], type: 'Easy run', planId: null, rpe: 4, notes: 'legs heavy', typeLocked: true, autoType: false }, by['garmin-13']]; // v1.12: a type Cameron taps is locked
  settleWeek(after, 1, { plan, rules, settings: st }); // and the sheet settles the rest of that week
  const again = mergeGarmin(after, file, { plan, rules, settings: st, ignored: [], appVersion: 't' });
  check('v1.10 merge: the same file again changes nothing', again.put.length === 0 && again.added === 0 && again.updated === 0 && again.seen === 3, again);
  const fixed = mergeGarmin(after, { activities: [g(12, 'running', '2026-11-21 08:00:00', 6000, 2200)] }, { plan, rules, settings: st, ignored: [], appVersion: 't' });
  check('v1.10 merge: a corrected activity updates the numbers, not what Cameron set', fixed.updated === 1 && fixed.put[0].distance === 3.73 && fixed.put[0].type === 'Easy run' && fixed.put[0].rpe === 4 && fixed.put[0].notes === 'legs heavy', fixed.put[0]);
  const gone = mergeGarmin([], file, { plan, rules, settings: st, ignored: ['12'], appVersion: 't' });
  check('v1.10 merge: a Garmin run Cameron deleted stays out', gone.added === 2 && !gone.put.some(r => r.garminId === '12'), gone.put.map(r => r.id));
  const links = garminLinks('cam/training-data', 'main', 'name: Garmin runs\non: push\n');
  check('v1.10 set-up links point at the repo: new secret, and a new file with the job filled in', links.secret === 'https://github.com/cam/training-data/settings/secrets/actions/new' && links.job === 'https://github.com/cam/training-data/new/main?filename=.github%2Fworkflows%2Fgarmin.yml&value=name%3A%20Garmin%20runs%0Aon%3A%20push%0A' && GARMIN_JOB === '.github/workflows/garmin.yml', links);
}

// ---- v1.12: runs off schedule ----
{
  const st = { ...settings, startDate: '2026-11-16' };
  const ctx = { plan, rules, settings: st };
  const g = (id, start, meters, seconds, extra = {}) => ({ activityId: id, activityName: 'Run', startTimeLocal: start, activityType: { typeKey: 'running' }, distance: meters, duration: seconds, averageHR: 150, ...extra });
  const merge = (runs, acts, ignored = []) => mergeGarmin(runs, { activities: acts }, { ...ctx, ignored, appVersion: 't' });
  const byId = m => Object.fromEntries(m.put.map(r => [r.id, r]));
  // week 2: Mon Nov 23 .. Sun Nov 29. Intervals planned Tue 24, long run Sat 28 / Sun 29.
  // v1.18.1 (Cameron, Nov 21: "dont automatically count the Garmin run as intervals ... Maybe make me log it to take
  // credit"): a Garmin run is an easy run that counts toward miles and for no planned run until he taps Count it.
  const wed = merge([], [g(1, '2026-11-25 18:00:00', 4500, 1700)]);
  check('v1.18.1 a Wednesday run with Tuesday missed is an easy run, not the intervals, and says why', byId(wed)['garmin-1'].type === 'Easy run' && byId(wed)['garmin-1'].planId === null && /only when you say which one/.test(byId(wed)['garmin-1'].autoWhy), byId(wed)['garmin-1']);
  const wk2 = (runs, day = '2026-11-27') => weekRuns({ plan, settings: st, runs, week: 2, today: new Date(day + 'T08:00:00') });
  const w2 = wk2([byId(wed)['garmin-1']]);
  check('v1.18.1 that run leaves both planned runs open (it still counts toward the week\'s miles)', w2[0].status === 'open' && !w2[0].run && w2[1].status === 'later' && weeklyMiles([byId(wed)['garmin-1']], st, rules)[1].miles === 2.8, w2.map(r => r.status));
  const vo2 = merge([], [g(7, '2026-11-27 18:00:00', 4800, 1900, { trainingEffectLabel: 'VO2MAX' })]);
  check('v1.18.1 even a run Garmin marks as intervals waits for his tap (the sign is kept on the record)', byId(vo2)['garmin-7'].type === 'Easy run' && byId(vo2)['garmin-7'].planId === null && byId(vo2)['garmin-7'].intervalLike === true, byId(vo2)['garmin-7']);
  check('v1.12 interval signs: Garmin\'s label, its anaerobic effect, or max speed well above average', garminToRun(g(8, '2026-11-25 18:00:00', 4000, 1500, { anaerobicTrainingEffect: 2.6 }), { rules }).intervalLike === true
    && garminToRun(g(9, '2026-11-25 18:00:00', 4000, 1500, { trainingEffectLabel: 'AEROBIC_BASE' }), { rules }).intervalLike === false
    && garminToRun(g(10, '2026-11-25 18:00:00', 4000, 1500, { averageSpeed: 2.7, maxSpeed: 4.3 }), { rules }).intervalLike === true
    && garminToRun(g(11, '2026-11-25 18:00:00', 4000, 1500), { rules }).intervalLike === null);
  // Count it
  const [run1, run2] = plan.runs;
  const range2 = weekRange(st, 2);
  const two = byId(merge([], [g(3, '2026-11-26 18:00:00', 4500, 1700), g(4, '2026-11-28 08:00:00', 6400, 3500)]));
  const pool = [two['garmin-3'], two['garmin-4']];
  check('v1.18.1 Count it offers this week\'s waiting Garmin runs under each open planned run, oldest first', countCandidates(plan, pool, run1, range2).map(r => r.id).join() === 'garmin-3,garmin-4' && countCandidates(plan, pool, run2, range2).length === 2 && countCandidates(plan, pool, run1, weekRange(st, 3)).length === 0);
  const counted = countAs(two['garmin-3'], run1);
  check('v1.18.1 Count it makes it that run, for good: type, planned run and locked', counted.type === 'Intervals' && counted.planId === 'run1' && counted.typeLocked && !isAuto(counted) && !needsCredit(counted) && countsFor(plan, counted, run1) && !countsFor(plan, counted, run2), counted);
  const w2b = wk2([counted, two['garmin-4']], '2026-11-29');
  check('v1.18.1 counted, the intervals are done; the long run still waits for its tap', w2b[0].status === 'done' && w2b[0].run.id === 'garmin-3' && w2b[1].status === 'today' && !w2b[1].run && countCandidates(plan, [counted, two['garmin-4']], run1, range2).length === 1, w2b.map(r => r.status));
  const side = keepAsSide(two['garmin-4']);
  check('v1.18.1 Side run: an easy run for good, in the miles, for no planned run, and no planned run asks about it again', side.type === 'Easy run' && side.planId === null && side.typeLocked === true && !needsCredit(side) && !countsFor(plan, side, run1) && !countsFor(plan, side, run2)
    && countCandidates(plan, [counted, side], run2, range2).length === 0 && countsMiles(rules, side.type) && side.distance === two['garmin-4'].distance, side);
  const again2 = mergeGarmin([counted, two['garmin-4']], { activities: [g(3, '2026-11-26 18:00:00', 4500, 1700), g(4, '2026-11-28 08:00:00', 6400, 3500)] }, { ...ctx, ignored: [], appVersion: 't' });
  check('v1.18.1 a later Garmin pull keeps what he counted', again2.put.length === 0, again2.put);
  const hand = merge([{ id: 'run_9', date: '2026-11-24', type: 'Intervals', planId: 'run1', distance: 3, minutes: 30 }], [g(14, '2026-11-26 18:00:00', 4500, 1700)]);
  check('v1.12 a run logged by hand keeps its slot; the Garmin run is an easy run', byId(hand)['garmin-14'].type === 'Easy run' && !byId(hand)['run_9'], hand.put.map(r => [r.id, r.type]));
  check('v1.12 old Garmin runs: Easy run is still the app\'s pick, anything else was Cameron\'s', isAuto({ id: 'garmin-1', type: 'Easy run' }) && !isAuto({ id: 'garmin-1', type: 'Intervals' }) && !isAuto({ id: 'run_1', type: 'Easy run' }) && !isAuto({ id: 'garmin-1', type: 'Easy run', typeLocked: true }));
  const ski = byId(merge([], [g(15, '2026-11-28 09:00:00', 30000, 14400, { activityType: { typeKey: 'resort_skiing_snowboarding_ws' } }), g(18, '2026-11-26 07:00:00', 9000, 1800, { activityType: { typeKey: 'indoor_rowing' } })]));
  check('v1.18.1 a ski day still counts for the long run by itself, as the plan says', ski['garmin-15'].type === 'Ski day' && ski['garmin-15'].planId === 'run2' && !needsCredit(ski['garmin-15']) && wk2([ski['garmin-15']], '2026-11-29')[1].status === 'done', ski['garmin-15']);
  check('v1.18.1 a rower session (an Engine finisher on the watch) waits for his tap; counted, it stays a bike/rower sub for the intervals', ski['garmin-18'].type === 'Bike/rower sub' && ski['garmin-18'].planId === null && needsCredit(ski['garmin-18']) && wk2([ski['garmin-18']])[0].status === 'open'
    && creditOptions(plan, ski['garmin-18']).map(r => r.id).join() === 'run1' && countAs(ski['garmin-18'], run1).type === 'Bike/rower sub' && countsFor(plan, countAs(ski['garmin-18'], run1), run1), ski['garmin-18']);
  // the old app picked planned runs by itself: settling the week again (v1.18.1 upgrade) makes those easy runs; his picks stay
  const oldPick = { ...two['garmin-3'], type: 'Intervals', planId: 'run1', autoType: true, autoWhy: 'the week\'s intervals were still open' };
  const mine = { ...two['garmin-4'], type: 'Long run', planId: 'run2', typeLocked: true, autoType: false };
  const changed = settleWeek([oldPick, mine], 2, ctx);
  check('v1.18.1 settling a week turns the app\'s old picks into easy runs and leaves his alone', changed.length === 1 && changed[0].id === 'garmin-3' && oldPick.type === 'Easy run' && oldPick.planId === null && mine.type === 'Long run' && mine.planId === 'run2', [oldPick, mine].map(r => [r.id, r.type, r.planId]));
  check('v1.18.1 settling again changes nothing', settleWeek([oldPick, mine], 2, ctx).length === 0);
  // the one-time upgrade on his phone
  const before = {
    targets: { back_squat: { weight: 185, reps: 5, stall: 1, source: 'engine' }, strict_press: { weight: 95, reps: 4, stall: 0 }, curl: { weight: 40, reps: 10 } },
    runs: [
      { ...two['garmin-3'], type: 'Intervals', planId: 'run1', autoType: true, autoWhy: 'the week\'s intervals were still open' },
      { ...two['garmin-4'], type: 'Long run', planId: 'run2', typeLocked: true, autoType: false },
      { ...ski['garmin-18'], planId: 'run1', autoType: false },
      { ...ski['garmin-15'] },
      { id: 'run_5', date: '2026-11-24', type: 'Intervals', planId: 'run1', distance: 3 }
    ]
  };
  const snap = JSON.stringify(before);
  const up = upgrade1181({ ...before, rules });
  const upBy = Object.fromEntries(up.runs.map(r => [r.id, r]));
  check('v1.18.1 upgrade: flat counts from the old rule start again at 0 (R4 rule 11), nothing else in the targets moves', up.zeroed === 1 && up.targets.back_squat.stall === 0 && up.targets.back_squat.weight === 185 && up.targets.strict_press.stall === 0 && up.targets.curl.weight === 40, up.targets);
  check('v1.18.1 upgrade: the app\'s own pick becomes an easy run; a rower session loses the intervals credit the old app gave it', up.runs.length === 2 && upBy['garmin-3'].type === 'Easy run' && upBy['garmin-3'].planId === null && upBy['garmin-18'].type === 'Bike/rower sub' && upBy['garmin-18'].planId === null, up.runs.map(r => [r.id, r.type, r.planId]));
  check('v1.18.1 upgrade: his own picks, the ski day and runs logged by hand stay; the input is not changed', !upBy['garmin-4'] && !upBy['garmin-15'] && !upBy['run_5'] && JSON.stringify(before) === snap);
  check('v1.18.1 upgrade: run again on its own output, nothing changes', upgrade1181({ targets: up.targets, runs: before.runs.map(r => upBy[r.id] || r), rules }).runs.length === 0);
  check('v1.18.1 versions compare part by part (1.9 is older than 1.18.1)', olderThan('1.18.0', '1.18.1') && olderThan('1.9', '1.18.1') && olderThan('0', '1.18.1') && !olderThan('1.18.1', '1.18.1') && !olderThan('1.19.0', '1.18.1'));
  const days = (iso, id) => openRunDays({ ...ctx, runId: id, week: 2, today: new Date(iso + 'T09:00:00') }).map(d => d.name + (d.today ? '*' : ''));
  check('v1.12 open intervals can move to Thursday, Saturday or Sunday; past days and lift days drop off', days('2026-11-25', 'run1').join() === 'Thursday,Saturday,Sunday' && days('2026-11-26', 'run1').join() === 'Thursday*,Saturday,Sunday' && days('2026-11-28', 'run1').join() === 'Saturday*,Sunday' && days('2026-11-29', 'run1').join() === 'Sunday*', [days('2026-11-25', 'run1'), days('2026-11-26', 'run1')]);
  const moveDays = rules.runSchedule.moveTo;
  check('v1.12 no run is ever offered on a lift day', Object.values(moveDays).flat().every(d => !plan.sessions.some(s => s.id === plan.calendar[d])));
}

// ---- v1.18: Cameron's notes from his third workout ----
console.log('v1.18 builder: sides, change-overs, learned times');
{
  const t = rules.timing;
  const tl = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 3, targets });
  const st = tl.steps.filter(s => s.kind === 'stretch');
  check('v1.18 a stretch done per side is one step: left, a change-over, right', st[0].perSide && st[0].sideSeconds === 60 && st[0].seconds === 120 + t.holdSwitchSeconds && st[1].perSide && st[1].sideSeconds === 45 && st[1].seconds === 90 + t.holdSwitchSeconds && !st[2].perSide && st[2].seconds === 45, st.map(x => [x.name, x.seconds, x.sideSeconds]));
  check('v1.18 the calf stretch says it is both legs at once', st[3].name === 'Calf stretch on a step' && st[3].where === 'Both legs at once' && !st[3].perSide, st[3]);
  const ch = tl.steps.filter(s => s.change);
  check('v1.18 a short change-over sits between stretches, and none before the first', ch.length === 3 && ch.every(s => s.kind === 'transition' && s.countdown && s.seconds === t.stretchSwitchSeconds && s.blockType === 'stretch') && !tl.steps[tl.steps.indexOf(st[0]) - 1].change && ch[0].name === 'Next: 90/90 hip hold', ch.map(s => s.name));
  const row = tl.steps.filter(s => s.exerciseId === 'db_row' && s.kind === 'set');
  const rowSecs = Math.round(t.setStartSeconds.dumbbell + (8 * 2 * 4 + t.sideSwitchSeconds) * (1 + t.setMarginFraction));
  check('v1.18 the dumbbell row is timed for both arms and the change-over (83 s, it was 39 s for both)', row.length === 3 && row.every(s => s.perSide && s.auto && s.seconds === rowSecs) && rowSecs === 83 && setTiming(rules, plan.exercises.db_row, 8, false).seconds === 39, row.map(s => s.seconds));
  const plank = tl.steps.filter(s => s.exerciseId === 'side_plank');
  check('v1.18 side plank: 25 s a side with the change-over planned in', plank.length === 3 && plank.every(s => s.perSide && s.holdSeconds === 25 && s.seconds === 50 + t.holdSwitchSeconds + 4), plank.map(s => s.seconds));
  // approved by Cameron on Nov 20: the calf raise loses its 1 s squeeze at the top; the 2 s pause at the bottom stays
  check('v1.18 the calf raise keeps its tempo (the 2 s pause at the bottom), with no squeeze at the top: 5 s a rep', !!plan.exercises.calf_raise.keepTempo && plan.exercises.calf_raise.tempo.join() === '2,2,1,0' && repSecondsFor(rules, plan.exercises.calf_raise) === 5 && !plan.exercises.calf_raise.tips.some(x => /squeeze/i.test(x)), plan.exercises.calf_raise);
  // approved the same day: on Friday the rest before the lighter lift of a pair is 30 s (it was 60 s)
  const l3 = plan.sessions.find(x => x.id === 'lift3');
  const restOf = id => l3.blocks.flatMap(b => b.items || []).find(i => i.exercise === id).restSeconds;
  check('v1.18 Lift 3: 30 s after the front squat and after the push press, the other rests as they were', restOf('front_squat') === 30 && restOf('push_press') === 30 && restOf('lateral_raise') === 80 && restOf('db_row') === 75 && restOf('power_clean') === 90, ['front_squat', 'push_press', 'lateral_raise', 'db_row', 'power_clean'].map(restOf));

  // learned times replace the plan's; rests stay as planned
  const pacing = { db_row: { repSeconds: 5 }, front_squat: { setupSeconds: 120 }, lateral_raise: { repSeconds: 2.5, setupSeconds: 10 } };
  const paced = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 3, targets, pacing });
  const secsOf = (x, id) => x.steps.filter(s => s.exerciseId === id && s.kind === 'set' && !s.ramp).map(s => s.seconds);
  check('v1.18 learned seconds per rep change the set time: row 83 to 101 s, lateral raise 50 to 37 s', secsOf(paced, 'db_row').join() === '101,101,101' && secsOf(tl, 'lateral_raise').join() === '50,50,50' && secsOf(paced, 'lateral_raise').join() === '37,37,37', [secsOf(paced, 'db_row'), secsOf(tl, 'lateral_raise'), secsOf(paced, 'lateral_raise')]);
  check('v1.18 a learned set is marked, a planned one is not', paced.steps.filter(s => s.exerciseId === 'db_row' && s.kind === 'set').every(s => s.learned && s.repSeconds === 5) && !paced.steps.some(s => s.exerciseId === 'push_press' && s.learned));
  const setupOf = (x, id) => x.steps.filter(s => s.setupExercise === id).map(s => [s.kind, s.seconds, s.setupSeconds].join('/')).join();
  check('v1.18 learned set-up time: front squat 60 to 120 s; lateral raise 30 to 10 s inside its rest', setupOf(tl, 'front_squat') === 'transition/60/60' && setupOf(paced, 'front_squat') === 'transition/120/120' && setupOf(tl, 'lateral_raise') === 'rest/60/30' && setupOf(paced, 'lateral_raise') === 'rest/40/10', [setupOf(tl, 'front_squat'), setupOf(paced, 'front_squat'), setupOf(tl, 'lateral_raise'), setupOf(paced, 'lateral_raise')]);
  const pureRests = x => x.steps.filter(s => s.kind === 'rest').map(s => s.seconds - (s.setupSeconds || 0)).join();
  check('v1.18 rest times are never changed by pacing', pureRests(tl) === pureRests(paced));
  check('v1.18 setupSecondsFor: by equipment, or what was learned', setupSecondsFor(rules, plan.exercises.front_squat, null) === 60 && setupSecondsFor(rules, plan.exercises.front_squat, { setupSeconds: 95 }) === 95 && setupSecondsFor(rules, plan.exercises.lateral_raise, {}) === 30);
  check('v1.18 planned time follows the learned times', paced.plannedSeconds === tl.plannedSeconds + 3 * 18 - 3 * 13 + 60 - 20, [tl.plannedSeconds, paced.plannedSeconds]);

  // the lead-ins can be built again on what is left of a session (Equipment taken reorders sets, then calls this)
  const sig = arr => arr.map(s => [s.kind, s.seconds, s.name, s.setupSeconds || 0, s.lead ? 'L' : '', s.change ? 'C' : ''].join('|')).join('\n');
  const rebuild = at => {
    const head = tl.steps.slice(0, at);
    const seen = head.filter(x => x.kind === 'set' && x.exerciseId).map(x => x.exerciseId);
    return [...head, ...leadIns({ plan, rules, pacing: null }, tl.steps.slice(at).map(x => ({ ...x })), seen)];
  };
  // Equipment taken always rebuilds from the countdown in front of a set
  const leadAt = tl.steps.map((x, i) => ((x.kind === 'rest' || x.kind === 'transition') && tl.steps[i + 1] && tl.steps[i + 1].kind === 'set' ? i : -1)).filter(i => i >= 0);
  const differ = [0, ...leadAt].filter(at => sig(rebuild(at)) !== sig(tl.steps));
  check(`v1.18 lead-ins built again from any of the ${leadAt.length} countdowns give the same timeline`, leadAt.length > 30 && differ.length === 0, differ);
  const fromSet = rebuild(tl.steps.findIndex(x => x.kind === 'set' && x.exerciseId === 'side_plank'));
  check('v1.18 a set that lost its countdown gets one again', fromSet.length === tl.steps.length + 1 && fromSet.every((x, i) => x.kind !== 'set' || ['rest', 'transition'].includes(fromSet[i - 1].kind)), fromSet.length);
  const again2 = leadIns({ plan, rules, pacing }, paced.steps.map(x => ({ ...x })), []);
  check('v1.18 lead-ins built again keep the learned set-up times', sig(again2) === sig(paced.steps));
}

console.log('v1.18 pacing: what one set says');
{
  const cfg = pacingConfig(rules);
  check('v1.18 pacing rules: 3 sets in a row, 2 sessions for set-up, never under half or over 1.75 x the tempo', cfg.inARow === 3 && cfg.setup.inARow === 2 && cfg.minFactor === 0.5 && cfg.maxFactor === 1.75);
  // Lateral raise: 12 reps, the timer gives 50 s (4 s to start + 12 x 3.5 s + 10%)
  const rec = (secs, more = {}) => ({ exerciseId: 'lateral_raise', done: true, reps: 12, target: { reps: 12, weight: 30 }, at: '2026-11-20T18:00:00Z', secs: { plan: 50, ...secs }, ...more });
  const o = (secs, more) => setObservation(rec(secs, more), plan, rules);
  const early = o({ took: 30, by: 'done' });
  check('v1.18 Done with 20 s to spare is early; it used 2.2 s a rep of the 3.5 allowed', early && early.dir === 'early' && Math.abs(early.used - 26 / 12) < 1e-9 && Math.abs(early.allot - 46 / 1.1 / 12) < 1e-9, early);
  check('v1.18 Done 5 s before the end is not early (under 15% of the set)', o({ took: 45, by: 'done' }).dir === 'fit');
  check('v1.18 a set that ran to its timer fits', o({ took: 50, by: 'timer' }).dir === 'fit');
  const ext = o({ took: 62, by: 'timer', ext: 15 });
  check('v1.18 a set extended by 15 s is late, and needed all the time it took', ext.dir === 'late' && Math.abs(ext.used - 58 / 12) < 1e-9, ext);
  const paused = o({ took: 50, by: 'timer', paused: 12 });
  check('v1.18 a set paused for 12 s is late: the pause counts as time needed', paused.dir === 'late' && Math.abs(paused.used - 58 / 12) < 1e-9, paused);
  check('v1.18 a 3 s pause is not', o({ took: 50, by: 'timer', paused: 3 }).dir === 'fit');
  check('v1.18 a long pause counts for 30 s at most', Math.abs(o({ took: 50, by: 'timer', paused: 400 }).used - 76 / 12) < 1e-9);
  check('v1.18 Done after 6 s was a tap by mistake: it says nothing', o({ took: 6, by: 'done' }) === null);
  check('v1.18 numbers typed by hand say nothing about pace', o({ took: 30, by: 'manual' }) === null);
  check('v1.18 ramp-up, baseline, retest, all-out and skipped sets are left out', o({ took: 30, by: 'done' }, { ramp: true }) === null && o({ took: 30, by: 'done' }, { baseline: true }) === null && o({ took: 30, by: 'done' }, { retest: true }) === null && o({ took: 30, by: 'done' }, { amrap: true }) === null && o({ took: 30, by: 'done' }, { done: false, skipped: true }) === null);
  check('v1.18 a set saved before v1.18 (no timing kept) says nothing', setObservation({ exerciseId: 'lateral_raise', done: true, reps: 12, target: { reps: 12 } }, plan, rules) === null);
  const short = setObservation({ ...rec({ took: 25, by: 'done' }), reps: 8 }, plan, rules);
  check('v1.18 fewer reps than planned: early is judged against the time those reps get', short.dir === 'early' && Math.abs(short.used - 21 / 8) < 1e-9, short);
  // Dumbbell row, 8 a side: 83 s = 4 + (16 x 4 + 8) x 1.1
  const rowRec = (secs) => ({ exerciseId: 'db_row', done: true, reps: 8, perSide: true, target: { reps: 8, weight: 55 }, secs: { plan: 83, ...secs } });
  const rowFit = setObservation(rowRec({ took: 83, by: 'timer' }), plan, rules);
  check('v1.18 a set done per side counts both sides and the change-over: 4 s a rep allowed', rowFit.dir === 'fit' && Math.abs(rowFit.allot - 4) < 0.02, rowFit);
  const rowLate = setObservation(rowRec({ took: 98, by: 'timer', ext: 15 }), plan, rules);
  check('v1.18 the row extended by 15 s: 5.4 s a rep', rowLate.dir === 'late' && Math.abs(rowLate.used - 86 / 16) < 1e-9, rowLate);
  // independent review: a pause and an early Done read as late when Done came after Resume, and as early during the pause
  const brk = o({ took: 25, by: 'done', paused: 30 });
  const brkPaused = o({ took: 25, by: 'done' });
  check('v1.18 a 30 s pause and Done with 25 s to spare is early either way round (the pause was a break, not slow reps)', brk.dir === 'early' && brkPaused.dir === 'early' && brk.used === brkPaused.used, [brk, brkPaused]);
  const tight = o({ took: 47, by: 'done', paused: 20 });
  check('v1.18 a 20 s pause on a set that still used its time is late, and the pause counts as time needed', tight.dir === 'late' && Math.abs(tight.used - 63 / 12) < 1e-9, tight);
}

console.log('v1.18 pacing: when the time changes');
{
  const cfg = pacingConfig(rules);
  const ob = (dir, used, at) => ({ dir, used, allot: 3.5, at: at || null });
  const three = learnRep([ob('early', 2.17), ob('early', 2.3), ob('early', 2.0)], 3.5, cfg, false);
  check('v1.18 three sets in a row ended early: the slowest of them plus 8%, so 2.5 s a rep', three.repSeconds === 2.5 && three.changes.length === 1 && three.changes[0].dir === 'early' && three.run === null, three);
  const two = learnRep([ob('early', 2.17), ob('early', 2.3)], 3.5, cfg, false);
  check('v1.18 two in a row change nothing yet', two.repSeconds === null && two.run.dir === 'early' && two.run.n === 2, two);
  const broken = learnRep([ob('early', 2.17), ob('early', 2.3), ob('fit', 3.4), ob('early', 2.0)], 3.5, cfg, false);
  check('v1.18 a set that fit in between starts the count again', broken.repSeconds === null && broken.run.n === 1, broken);
  const mixed = learnRep([ob('early', 2.17), ob('early', 2.3), ob('late', 4.8)], 3.5, cfg, false);
  check('v1.18 early, early, late is not three in a row', mixed.repSeconds === null && mixed.run.dir === 'late' && mixed.run.n === 1, mixed);
  const late = learnRep([ob('late', 4.4), ob('late', 4.83), ob('late', 4.6)], 3.5, cfg, false);
  check('v1.18 three sets in a row extended or paused: the slowest of them, 4.8 s a rep', late.repSeconds === 4.8 && late.changes[0].dir === 'late', late);
  const cap = learnRep([ob('late', 9), ob('late', 9), ob('late', 9)], 3.5, cfg, false);
  check('v1.18 never more than 1.75 x the tempo', cap.repSeconds === 6.1, cap);
  const floor = learnRep([ob('early', 1), ob('early', 1), ob('early', 1)], 3.5, cfg, false);
  check('v1.18 never less than half the tempo', floor.repSeconds === 1.8, floor);
  const bss = learnRep([ob('late', 9), ob('late', 9), ob('late', 9)], 4.5, cfg, false);
  check('v1.18 rounding never goes past 1.75 x the tempo (4.5 s a rep: 7.8, not 7.9)', bss.repSeconds === 7.8, bss);
  const near = learnRep([ob('early', 3.1), ob('early', 3.1), ob('early', 3.1)], 3.5, cfg, false);
  check('v1.18 within 7% of the tempo it stays on the tempo', near.repSeconds === null && near.changes.length === 0, near);
  const keep = learnRep([ob('early', 3), ob('early', 3), ob('early', 3), ob('early', 3), ob('early', 3), ob('early', 3)], 6, cfg, true);
  check('v1.18 a keep-tempo lift (the calf raise pause) is never shortened, and the rushing is counted', keep.repSeconds === null && keep.nudge === 2 && keep.changes.length === 0, keep);
  const keepLate = learnRep([ob('late', 7), ob('late', 7.4), ob('late', 7.2)], 6, cfg, true);
  check('v1.18 a keep-tempo lift can still get more time', keepLate.repSeconds === 7.4, keepLate);
  const back = learnRep([ob('early', 2.17), ob('early', 2.3), ob('early', 2.0), ob('late', 3), ob('late', 3.1), ob('late', 2.9)], 3.5, cfg, false);
  check('v1.18 shortened too far, then extended three times: it comes back up to the slowest of those', back.repSeconds === 3.1 && back.changes.length === 2 && back.changes[1].from === 2.5, back);
  const again = learnRep([ob('late', 4.83), ob('late', 4.83), ob('late', 4.83), ob('early', 3.6), ob('early', 3.4), ob('early', 3.5)], 3.5, cfg, false);
  check('v1.18 lengthened, then ended early three times: back down, to the tempo when that is close', again.changes.length === 2 && again.repSeconds === 3.9, again);

  // set-up: seconds until the Set-up done tap
  const lead = (l, more = {}) => setupObservation({ exerciseId: 'front_squat', lead: l, ...more }, rules);
  const slow = lead({ plan: 60, setup: 60, by: 'tap', tap: 150 });
  check('v1.18 Set-up done after 2:30 on a 1:00 set-up: more time needed (the tap plus the 5 s count, 2:00 at most since v1.39.3)', slow.dir === 'more' && slow.need === 120 && slow.allot === 60, slow);
  check('v1.18 a tap 8 s before the end fits', lead({ plan: 60, setup: 60, by: 'tap', tap: 52 }).dir === 'fit');
  const quick = lead({ plan: 60, setup: 60, by: 'tap', tap: 20 });
  check('v1.18 a tap after 20 s: less time needed', quick.dir === 'less' && quick.need === 25, quick);
  const inRest = lead({ plan: 90, setup: 30, by: 'tap', tap: 70 });
  check('v1.18 set-up inside a rest: only the part after the rest counts', inRest.dir === 'less' && inRest.need === 15, inRest);
  check('v1.18 a tap during the rest itself needs the least there is', lead({ plan: 90, setup: 30, by: 'tap', tap: 10 }).need === 10);
  check('v1.18 a countdown that ran out by itself is never "less"', lead({ plan: 60, setup: 60, by: 'timer', took: 60 }).dir === 'fit' && lead({ plan: 60, setup: 60, by: 'timer', took: 20 }).dir === 'fit');
  check('v1.18 a pause during set-up counts as set-up time', lead({ plan: 60, setup: 60, by: 'timer', took: 60, paused: 45 }).dir === 'more');
  // independent review: a 10-minute pause made the learned set-up 5 min
  const longPause = lead({ plan: 60, setup: 60, by: 'tap', tap: 650, tapPaused: 600 });
  check('v1.18 of a long pause before Set-up done, 1 min counts (10 min paused: 115 s, not 300)', longPause.need === 115 && longPause.dir === 'more', longPause);
  check('v1.18 the same cap when the countdown ran out by itself', lead({ plan: 60, setup: 60, by: 'timer', took: 60, paused: 600 }).need === 120);
  check('v1.18 no set-up time in the countdown: nothing to learn', lead({ plan: 60, setup: 0, by: 'tap', tap: 100 }) === null && lead({ plan: 60, setup: 0, by: 'tap', tap: 100 }, { ramp: true }) === null && setupObservation({ exerciseId: 'front_squat' }, rules) === null);
  check('v1.18 a main lift starts with a ramp-up: the set-up before that first ramp-up counts', lead({ plan: 60, setup: 60, by: 'tap', tap: 150 }, { ramp: true }).dir === 'more' && lead({ plan: 60, setup: 60, by: 'tap', tap: 150 }, { ramp: true }).need === 120);
  const su = (dir, need) => ({ dir, need, allot: 60, at: null });
  const more = learnSetup([su('more', 105), su('more', 95)], 60, cfg);
  check('v1.18 two sessions in a row with a slow set-up: their average, 1:40', more.setupSeconds === 100 && more.changes.length === 1, more);
  check('v1.18 one slow set-up changes nothing', learnSetup([su('more', 155)], 60, cfg).setupSeconds === null && learnSetup([su('more', 155), su('fit', 60), su('more', 150)], 60, cfg).setupSeconds === null);
  const less = learnSetup([su('less', 25), su('less', 31)], 60, cfg);
  check('v1.18 two quick set-ups in a row: 30 s (rounded to 5)', less.setupSeconds === 30, less);
  check('v1.18 set-up never under 10 s or over 2 min (5 min before v1.39.3)', learnSetup([su('less', 2), su('less', 3)], 60, cfg).setupSeconds === 10 && learnSetup([su('more', 900), su('more', 900)], 60, cfg).setupSeconds === 120);
}

console.log('v1.18 pacing: from saved sessions');
{
  const set = (id, i, secs, more = {}) => ({ exerciseId: id, name: id, setIndex: i, done: true, reps: more.reps || 12, target: { reps: more.reps || 12, weight: 30 }, at: `2026-11-20T18:0${i}:00Z`, secs, ...more });
  const sesA = { id: 'a', sessionId: 'lift3', week: 1, date: '2026-11-20', startedAt: '2026-11-20T18:00:00Z', sets: [
    set('lateral_raise', 1, { plan: 50, took: 30, by: 'done' }), set('lateral_raise', 2, { plan: 50, took: 31, by: 'done' }), set('lateral_raise', 3, { plan: 50, took: 29, by: 'done' }),
    set('db_row', 1, { plan: 83, took: 98, by: 'timer', ext: 15 }, { reps: 8, perSide: true }), set('db_row', 2, { plan: 83, took: 98, by: 'timer', ext: 15 }, { reps: 8, perSide: true }), set('db_row', 3, { plan: 83, took: 98, by: 'timer', ext: 15 }, { reps: 8, perSide: true }),
    set('calf_raise', 1, { plan: 76, took: 40, by: 'done' }, { reps: 11 }), set('calf_raise', 2, { plan: 76, took: 40, by: 'done' }, { reps: 11 }), set('calf_raise', 3, { plan: 76, took: 40, by: 'done' }, { reps: 11 }),
    { exerciseId: 'front_squat', name: 'Front squat', setIndex: 1, done: true, reps: 5, target: { reps: 5 }, at: '2026-11-20T18:10:00Z', lead: { plan: 60, setup: 60, by: 'tap', tap: 150 } }
  ] };
  const sesB = { id: 'b', sessionId: 'lift3', week: 2, date: '2026-11-27', startedAt: '2026-11-27T18:00:00Z', sets: [
    { exerciseId: 'front_squat', name: 'Front squat', setIndex: 1, done: true, reps: 5, target: { reps: 5 }, at: '2026-11-27T18:10:00Z', lead: { plan: 60, setup: 60, by: 'tap', tap: 140 } }
  ] };
  const one = learnPacing({ sessions: [sesA], plan, rules, settings });
  check('v1.18 after one session: lateral raise sets get shorter, the row longer', one.lateral_raise && one.lateral_raise.repSeconds === 2.4 && one.db_row && one.db_row.repSeconds === 5.4 && one.lateral_raise.tempoSeconds === 3.5 && one.db_row.tempoSeconds === 4, one);
  check('v1.18 the calf raise is not shortened, however fast it was done', one.calf_raise && one.calf_raise.repSeconds === undefined && one.calf_raise.nudge === 1, one.calf_raise);
  check('v1.18 one slow set-up is not enough to change the front squat set-up', !one.front_squat || one.front_squat.setupSeconds === undefined, one.front_squat);
  const both = learnPacing({ sessions: [sesB, sesA], plan, rules, settings });
  check('v1.18 two sessions in a row (in any order): front squat set-up 1:00 to 2:00, the most it learns since v1.39.3', both.front_squat.setupSeconds === 120 && both.front_squat.defaultSetup === 60, both.front_squat);
  check('v1.18 Settings off: nothing is learned', Object.keys(learnPacing({ sessions: [sesA, sesB], plan, rules, settings: { ...settings, adaptTiming: false } })).length === 0);
  const since = learnPacing({ sessions: [sesA, sesB], plan, rules, settings: { ...settings, pacingSince: '2026-11-25T00:00:00.000Z' } });
  check('v1.18 Start over forgets the sessions before it', !since.lateral_raise && !since.db_row && (!since.front_squat || since.front_squat.setupSeconds === undefined), since);
  const live = learnPacing({ sessions: [], plan, rules, settings, extra: sesA.sets });
  check('v1.18 the sets of the session under way count too', live.lateral_raise && live.lateral_raise.repSeconds === 2.4, live.lateral_raise);
  check('v1.18 sessions saved before v1.18 teach nothing and break nothing', Object.keys(learnPacing({ sessions: [{ id: 'old', date: '2026-11-17', sets: [{ exerciseId: 'back_squat', done: true, reps: 4, weight: 185, target: { reps: 4 } }] }, { id: 'odd' }, null], plan, rules, settings })).length === 0);

  // what the start page says about it
  const plain = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 3, targets });
  const paced = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 3, targets, pacing: both });
  const lines = pacingLines(plain, paced);
  const line = id => (lines.find(l => l.exerciseId === id) || {}).text;
  check('v1.18 start page: lateral raise sets get 36 s, the plan gives 50', line('lateral_raise') === 'sets get 36 s (the plan\'s tempo gives 50 s)', lines);
  check('v1.18 start page: the row gets 108 s, the plan gives 83', line('db_row') === 'sets get 108 s (the plan\'s tempo gives 83 s)', lines);
  check('v1.18 start page: front squat set-up 2:00, was 1:00', line('front_squat') === 'set-up 2:00 (was 1:00)', lines);
  check('v1.18 start page: lifts that did not change are not listed', lines.length === 3 && pacingLines(plain, plain).length === 0, lines.map(l => l.exerciseId));
}

console.log('v1.18 player rules (no screen needed)');
{
  const mk = (sid, week, tg, st) => {
    const tl = buildTimeline({ plan, rules, settings: st || settings, sessionId: sid, week, targets: tg });
    const p = new Player({ timeline: tl, plan, rules, settings: st || settings, targets: tg, container: null, onFinish: () => {} });
    return { tl, p, at: pred => tl.steps.findIndex(pred) };
  };
  const tg = { ...targets, lateral_raise: { weight: 30, reps: 12 }, db_row: { weight: 55, reps: 8 }, calf_raise: { weight: 105, reps: 11 } };
  const { tl, p, at } = mk('lift3', 3, tg);
  const done = (i, w) => { const s = tl.steps[i]; s.done = true; s.record = { exerciseId: s.exerciseId, done: true, weight: w != null ? w : (s.target ? s.target.weight : null), reps: s.target ? s.target.reps : null }; };
  // confirm rules
  const firstClean = at(s => s.kind === 'set' && s.exerciseId === 'power_clean');
  check('v1.18 the countdown before the first set of an exercise waits for a tap', p.needsConfirm(firstClean - 1) === true);
  const cleans = tl.steps.map((s, i) => (s.kind === 'set' && s.exerciseId === 'power_clean' ? i : -1)).filter(i => i >= 0);
  const ramps = cleans.filter(i => tl.steps[i].ramp), work = cleans.filter(i => !tl.steps[i].ramp);
  done(cleans[0]);
  check('v1.21.0 one ramp-up to the next does not wait (rampUp.confirmBetween false)', tl.steps[cleans[1]].ramp && tl.steps[cleans[1]].target.weight !== tl.steps[cleans[0]].target.weight && p.needsConfirm(cleans[1] - 1) === false, [tl.steps[cleans[0]].target, tl.steps[cleans[1]].target]);
  cleans.slice(1, cleans.indexOf(work[0])).forEach(i => done(i));
  check('v1.18 a barbell set at a new weight waits too (the first work set after the ramp-ups: the bar has to be reloaded)', tl.steps[work[0]].target.weight !== tl.steps[ramps[ramps.length - 1]].target.weight && p.needsConfirm(work[0] - 1) === true, [tl.steps[ramps[ramps.length - 1]].target, tl.steps[work[0]].target]);
  done(work[0]);
  check('v1.18 the same weight again does not wait', tl.steps[work[1]].target.weight === tl.steps[work[0]].target.weight && p.needsConfirm(work[1] - 1) === false);
  done(work[0], 140);
  check('v1.18 a set logged at another weight than planned makes the next one wait', p.needsConfirm(work[1] - 1) === true);
  const lr = tl.steps.map((s, i) => (s.kind === 'set' && s.exerciseId === 'lateral_raise' ? i : -1)).filter(i => i >= 0);
  done(lr[0], 30); tl.steps[lr[1]].target = { ...tl.steps[lr[1]].target, weight: 40 };
  check('v1.18 dumbbells at a new weight do not wait (only the bar does)', p.needsConfirm(lr[1] - 1) === false);
  const firstStretch = at(s => s.kind === 'stretch');
  check('v1.18 the stretch block waits for Ready; the change-overs inside it do not', p.needsConfirm(firstStretch - 1) === true && tl.steps.every((s, i) => !s.change || p.needsConfirm(i) === false));
  const off = mk('lift3', 3, tg, { ...settings, confirmSetup: false });
  check('v1.18 Settings off: nothing waits', off.tl.steps.every((s, i) => off.p.needsConfirm(i) === false));
  const l2 = mk('lift2', 3, tg);
  const eng = l2.at(s => s.blockType === 'emom');
  check('v1.18 the Engine waits for Ready as well', l2.p.needsConfirm(eng - 1) === true && l2.p.needsConfirm(eng) === false);

  // what is said (Cameron: "say reps when saying workout types")
  const x = i => tl.steps[i];
  check('v1.18 voice: a barbell set says its reps and weight', p.setSpeech(x(work[1])) === 'Power clean, set 2 of 4, 2 reps at 135 pounds.', p.setSpeech(x(work[1])));
  check('v1.18 voice: two dumbbells are said as two', p.spokenTarget(x(lr[0])) === '12 reps with two 15 pound dumbbells', p.spokenTarget(x(lr[0])));
  const rowI = at(s => s.kind === 'set' && s.exerciseId === 'db_row');
  check('v1.18 voice: a lift done per side says each side', p.setSpeech(x(rowI)) === 'Dumbbell row, set 1 of 3, 8 reps each side at 55 pounds.' && p.readySpeech(x(rowI)) === 'Dumbbell row, 8 reps each side.', [p.setSpeech(x(rowI)), p.readySpeech(x(rowI))]);
  const plankI = at(s => s.exerciseId === 'side_plank');
  check('v1.18 voice: a hold says its seconds', p.readySpeech(x(plankI)) === 'Side plank, 25 seconds each side.' && p.spokenTarget(x(plankI)) === '25 seconds each side');
  check('v1.18 voice: the get-ready line is the name and the reps', p.readySpeech(x(work[1])) === 'Power clean, 2 reps.' && p.readySpeech({ name: 'Pull-up', target: { reps: 1 } }) === 'Pull-up, 1 rep.');
  const wp = l2.at(s => s.kind === 'set' && s.exerciseId === 'weighted_pullup' && !s.ramp);
  check('v1.18 voice: weighted pull-up says the added weight', l2.p.spokenTarget(l2.tl.steps[wp]) === '4 reps with 25 pounds added', l2.p.spokenTarget(l2.tl.steps[wp]));
  check('v1.18 voice: a stretch per side says the time each side', p.timedSpeech(x(firstStretch)) === 'Couch stretch. 1 minute each side. Left side first.' && p.timedSpeech(x(at(s => s.name === 'Calf stretch on a step'))) === 'Calf stretch on a step, both legs at once. 45 seconds.', [p.timedSpeech(x(firstStretch))]);
  p.s.idx = rowI - 1;
  check('v1.18 voice: a rest names the next set with its reps and weight', /^Rest, .+\. Then Dumbbell row, set 1 of 3, 8 reps each side at 55 pounds\.$/.test(p.leadSpeech(x(rowI - 1))), p.leadSpeech(x(rowI - 1)));

  // sides
  const sp = p.sidePlan(x(rowI));
  check('v1.18 sides on a set: 4 s to get set, 36 s left, 8 s to change over, 36 s right', sp.start === 4 && Math.abs(sp.leftEnd - 39.5) < 0.01 && Math.abs(sp.rightStart - 47.5) < 0.01 && sp.end === 83 && p.sided(x(rowI)), sp);
  const hp = p.sidePlan(x(plankI));
  check('v1.18 sides on a hold: 25 s, 6 s to change over, 25 s (it ran 50 s straight through)', hp.leftEnd === 25 && hp.rightStart === 31 && hp.end === 56 && p.stepSeconds(x(plankI)) === 56, hp);
  const cp = p.sidePlan(x(firstStretch));
  check('v1.18 sides on a stretch: 1:00, 6 s, 1:00', cp.leftEnd === 60 && cp.rightStart === 66 && cp.end === 126 && p.sided(x(firstStretch)) && !p.sided(x(at(s => s.name === 'Forward fold'))), cp);

  // the top row
  check('v1.18 top row: the block and its lifts in full, with a short form to fall back on', p.whereTexts(x(rowI)).full === 'Block C · Push press + Dumbbell row' && p.whereTexts(x(rowI)).short === 'Block C · Push press + DB row', p.whereTexts(x(rowI)));
  check('v1.18 top row: finisher shows the round; warm-up and stretch are named', p.whereTexts(x(plankI)).full === 'Finisher · Round 1 of 3' && p.whereTexts(x(0)).full === 'Warm-up' && p.whereTexts(x(firstStretch)).full === 'Stretch block');
  check('v1.18 strip letters: W, J (jumps, v1.38.0), A, B, C, F, + (the Extra, v1.27.0 before the stretch), S for Lift 3 and E for the Engine', [...new Set(tl.steps.map(s => p.blockMark(s)))].join('') === 'WJABCF+S' && l2.p.blockMark(l2.tl.steps[eng]) === 'E', [...new Set(tl.steps.map(s => p.blockMark(s)))].join(''));

  // Equipment taken inside a finisher (Cameron: "I don't see equipment taken on the standing calf raise finisher")
  const calfI = at(s => s.kind === 'set' && s.exerciseId === 'calf_raise');
  p.s.idx = calfI - 1;
  const cc = p.swapChoices();
  check('v1.18 Equipment taken on the calf raise: do it after the last round', cc.length === 1 && cc[0].kind === 'later' && cc[0].title === 'Do Standing calf raise after the last round' && /3 sets/.test(cc[0].sub), cc);
  const curlI = at(s => s.kind === 'set' && s.blockType === 'finisher');
  p.s.idx = curlI - 1;
  const fc = p.swapChoices();
  check('v1.18 Equipment taken on the first finisher lift: any other lift of the round first, or this one last, or... no other block', fc.filter(c => c.kind === 'first').map(c => c.title).join('; ') === 'Do Rope pushdown first; Do Side plank first; Do Standing calf raise first' && fc.filter(c => c.kind === 'later').length === 1 && fc.filter(c => c.kind === 'block').length === 0, fc.map(c => c.kind + ':' + c.title));
  const bI = at(s => s.kind === 'set' && s.blockId === 'B');
  p.s.idx = bI - 1;
  // v1.28.1: and, in a superset, the other lift first or this one after it
  check('v1.18 Equipment taken before a block still offers the later blocks', p.swapChoices().filter(c => c.kind === 'block').map(c => c.kind + ':' + c.title.split(':')[0]).join() === 'block:Block C,block:Finisher', p.swapChoices().map(c => c.title));
  p.s.idx = work[2];
  check('v1.18 nothing to swap in the middle of a set', p.swapChoices().length === 0);

  // independent review: an early Right tap or +15 s changed the set itself, so after Undo or Back it ran short or long
  {
    const r = mk('lift3', 3, tg);
    const ri = r.at(s => s.kind === 'set' && s.exerciseId === 'db_row');
    r.p.tick = () => {};
    r.p.s.idx = ri; r.p.beginStep();
    const planned = r.tl.steps[ri].seconds;
    r.p.s.stepStart -= 12000;   // 12 s in: the left side is under way
    r.p.switchSideNow();
    const early = r.p.stepSeconds(r.tl.steps[ri]);
    r.p.beginStep();            // the same set again, as after Undo or Back one step
    check('v1.18 Right tapped early ends this pass sooner, but the set keeps its 83 s for the next time it runs', planned === 83 && Math.abs(early - 47.5) < 0.1 && r.tl.steps[ri].seconds === 83 && r.p.stepSeconds(r.tl.steps[ri]) === 83 && r.p.s.sideAt.end === 83, [planned, early, r.tl.steps[ri].seconds]);
    const li = r.at(s => s.kind === 'set' && s.exerciseId === 'lateral_raise');
    r.p.s.idx = li; r.p.beginStep();
    const lp = r.tl.steps[li].seconds;
    r.p.s.stepExt = 15;
    const ext = r.p.stepSeconds(r.tl.steps[li]);
    r.p.beginStep();
    check('v1.18 +15 s on a set lasts for this pass only', ext === lp + 15 && r.tl.steps[li].seconds === lp && r.p.stepSeconds(r.tl.steps[li]) === lp, [lp, ext]);
  }
  // independent review: the loud set-end and PR beeps started in the same instant and clipped
  {
    const starts = [];
    const node = () => ({ connect() {}, frequency: { value: 0 }, Q: { value: 0 }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
    const audio = { currentTime: 10, state: 'running', destination: {}, createBiquadFilter: node, createGain: node, createOscillator: () => ({ ...node(), start: t => starts.push(t), stop() {} }) };
    const q = new Player({ timeline: tl, plan, rules, settings: { ...settings, cues: { ...(settings.cues || {}), beep: true, loud: true } }, targets: tg, container: null, onFinish: () => {} });
    q.audio = audio;
    q.tone('setEnd'); q.tone('pr');
    const endLen = Math.max(...rules.cues.tones.setEnd.map(([, dt, dur]) => dt + dur));
    check('v1.18 a PR beep asked for with the set-end beep starts after it ends', starts.length === 5 && starts[0] === 10 && Math.min(...starts.slice(2)) >= 10 + endLen, starts);
    audio.currentTime = 20; starts.length = 0; q.tone('tick');
    check('v1.18 a beep on its own plays at once', starts.length === 1 && starts[0] === 20, starts);
  }

  check('v1.18 gym clock: 47:12, then 1:02:45 past the hour', fmtGym(47 * 60 + 12) === '47:12' && fmtGym(3765) === '1:02:45' && fmtGym(-3) === '0:00' && fmtGym(59.9) === '0:59');
  p.s.sessionStart = 1000000; p.s.goneMs = 0;
  check('v1.18 gym time runs from Start, and leaves out a long gap with the app closed', p.gymMs(1000000 + 3600000) === 3600000 && (p.s.goneMs = 2400000, p.gymMs(1000000 + 3600000)) === 1200000 && p.gymMs(999000) === 0);
}

console.log('v1.18 runs on Progress, gym time, unchecked sets');
{
  const st = { ...settings, startDate: '2026-11-16' };
  const runs = [
    { id: 'r1', date: '2026-11-17', type: 'Intervals', planId: 'run1', distance: 2.8, minutes: 27 },
    { id: 'r2', date: '2026-11-24', type: 'Intervals', planId: 'run1', distance: 3, minutes: 29 },
    { id: 'r3', date: '2026-11-28', type: 'Long run', planId: 'run2', distance: 4, minutes: 40 },
    { id: 'r4', date: '2026-11-29', type: 'Bike/rower sub', planId: null, distance: 12, minutes: 45 }
  ];
  const ra = runAdherence(runs, plan, st, new Date(2026, 11, 2, 9));   // Wednesday of week 3
  const cells = id => ra.rows.find(r => r.id === id).cells.map(c => c.status).join();
  check('v1.18 Progress: the intervals row is done, done, open, then to come', cells('run1') === 'done,done,open,later,later,later,later,later,later,later,later,later', cells('run1'));
  check('v1.18 Progress: the long run was missed in week 1 and done in week 2', cells('run2') === 'missed,done,open,later,later,later,later,later,later,later,later,later' && ra.logged === 3 && ra.missed === 1, [cells('run2'), ra.logged, ra.missed]);
  check('v1.18 Progress: run rows carry short names that fit the grid', ra.rows.map(r => r.short).join() === 'Intervals,Long run' && ra.rows.every(r => r.isRun));
  check('v1.18 Progress: a done cell knows its date', ra.rows[1].cells[1].date === '2026-11-28' && ra.rows[1].cells[0].date === null);
  const rs = runSummary(runs, st, rules);
  check('v1.18 Running card: 3 runs, 9.8 running miles (the bike counts in neither, v1.41.1), longest 4 mi', rs.count === 3 && rs.miles === 9.8 && rs.longest.id === 'r3' && rs.minutes === 141, rs);
  check('v1.18 Running card: latest pace 10:00 a mile, miles by week 2.8 then 7', rs.latestPace.date === '2026-11-28' && rs.latestPace.pace === 10 && rs.weeks[0].miles === 2.8 && rs.weeks[1].miles === 7 && rs.weeks[1].runs === 2 && rs.weeks.length === 12, [rs.latestPace, rs.weeks.slice(0, 3)]);
  const none = runSummary([], st, rules);
  check('v1.18 Running card: no runs, no numbers', none.count === 0 && none.miles === 0 && none.longest === null && none.latestPace === null);
  check('v1.18 Progress: no runs yet is all open or to come', runAdherence([], plan, st, new Date(2026, 10, 18, 9)).rows.every(r => r.cells[0].status === 'open' && r.cells[1].status === 'later'));

  check('v1.18 gym time is saved with the session; older sessions add working and paused time', gymSecondsOf({ gymSeconds: 5561, actualSeconds: 4234, pausedSeconds: 1327 }) === 5561 && gymSecondsOf({ actualSeconds: 4234, pausedSeconds: 1327 }) === 5561 && gymSecondsOf({ actualSeconds: 600 }) === 600 && gymSecondsOf(null) === 0);
  check('v1.18 paused time shown beside gym time is the pause inside it (hours with the app closed are neither)', pausedInGym({ gymSeconds: 2700, actualSeconds: 2400, pausedSeconds: 9000 }) === 300 && pausedInGym({ actualSeconds: 4234, pausedSeconds: 1327 }) === 1327 && pausedInGym({ actualSeconds: 600 }) === 0 && pausedInGym(null) === 0);
  check('v1.18 long times read 1 h 33 min', fmtLong(5561) === '1 h 33 min' && fmtLong(2820) === '47 min' && fmtLong(3600) === '1 h 00 min');
  check('v1.18 a set the timer logged counts as unchecked until it is confirmed', isUnchecked({ unconfirmed: true, done: true }) && !isUnchecked({ done: true }) && !isUnchecked({ unconfirmed: true, done: false, skipped: true }) && !isUnchecked({ unconfirmed: true, done: true, ramp: true }) && !isUnchecked(null));
  check('v1.18 exercise names written for the eye are speakable', speakable('Min 3 of 9: Kettlebell swings x 12') === 'Minute 3 of 9. Kettlebell swings, 12 reps' && speakable('Empty-bar clean + front squat complex x2') === 'Empty-bar clean and front squat complex, 2 times'
    && speakable('Bike or ski erg, 12-15 cal') === 'Bike or ski erg, 12 to 15 calories' && speakable('90/90 hip hold') === '90 90 hip hold', [speakable('Min 3 of 9: Kettlebell swings x 12'), speakable('90/90 hip hold')]);
}

{
  console.log('\nv1.18.5: easy ramp-up loads, no 27.5 lb dumbbells');
  const ramp = t => rules.rampUp.steps.slice(1).map(rs => easyLoad(rules, t * rs.fraction, t));
  check('v1.18.5 ramp-ups: squat 185 is 95, 135, 155 (his Nov 24 screen asked 130)', ramp(185).join() === '95,135,155', ramp(185));
  check('v1.18.5 ramp-ups: every ramp-up load is the bar, 45s and at most one more plate a side, and under the work weight', [95, 120, 155, 185, 200, 225, 250, 275, 300, 315].every(t => ramp(t).every(w => w < t && [0, 5, 10, 15, 25, 35].includes(((w - 45) / 2) % 45))), [200, 250, 300].map(ramp));
  check('v1.18.5 ramp-ups: heavier targets keep a real spread (315: 155, 225, 275)', ramp(315).join() === '155,225,275', ramp(315));
  const curl = plan.exercises.curl, row = plan.exercises.db_row;
  check('v1.18.5 dumbbells: 55 on a two-dumbbell curl is 2 x 27.5, which the gym does not have', !dumbbellOk(rules, curl, 55) && dumbbellOk(rules, curl, 50) && dumbbellOk(rules, curl, 60) && dumbbellOk(rules, curl, 35));
  check('v1.18.5 dumbbells: 55 -> 50 (lighter on a tie), 27.5 on a single dumbbell -> 25; good sizes stay; v1.18.10: a barbell lands on 5 lb (137.5 -> 135, 92.5 -> 90, 98 -> 100)', snapLoad(rules, curl, 55) === 50 && snapLoad(rules, row, 27.5) === 25 && snapLoad(rules, curl, 60) === 60 && snapLoad(rules, plan.exercises.back_squat, 137.5) === 135 && snapLoad(rules, plan.exercises.strict_press, 92.5) === 90 && snapLoad(rules, plan.exercises.strict_press, 98) === 100);
  const f = numberFlag({ weight: 55, reps: 10, target: { weight: 55, reps: 10 }, repRange: [10, 12], done: true }, curl, rules);
  check('v1.18.5 flag: a logged 55 lb curl asks what he really used', f && f.code === 'dumbbell' && /27\.5/.test(f.text), f);
  check('v1.18.5 flag: a 50 or 60 lb curl is fine', !numberFlag({ weight: 50, reps: 10, target: { weight: 55, reps: 10 }, repRange: [10, 12], done: true }, curl, rules) && !numberFlag({ weight: 60, reps: 10, target: { weight: 55, reps: 10 }, repRange: [10, 12], done: true }, curl, rules));
  const up = upgrade1185({ targets: { curl: { weight: 55, reps: 10 }, oh_tri_ext: { weight: 80, reps: 8 }, back_squat: { weight: 185, reps: 6 } }, rules, plan });
  check('v1.18.5 upgrade: his stored 55 lb curl target becomes 50 (2 x 25), reps and other lifts stay', up.zeroed === 1 && up.targets.curl.weight === 50 && up.targets.curl.reps === 10 && up.targets.oh_tri_ext.weight === 80 && up.targets.back_squat.weight === 185, up.targets);
  const sess = { id: 's', week: 3, phase: { id: 'build' }, endedAt: '2026-11-30T20:00:00Z', sets: [1, 2, 3].map(i => ({ exerciseId: 'curl', setIndex: i, weight: 50, reps: 12, rpe: 8, done: true })) };
  const pr = applyProgression({ session: sess, targets: { curl: { weight: 55, reps: 10 } }, rules, plan, settings });
  check('v1.18.5 progression: a 55 target reads as 50 (v1.18.15: 3 x 12 at 50 then climbs to 50 x 14, the next step is 60, never 65)', pr.targets.curl.weight === 50 && pr.targets.curl.reps === 14, pr.targets.curl);
  const hold = applyProgression({ session: { ...sess, sets: sess.sets.map(x => ({ ...x, unconfirmed: true })) }, targets: { curl: { weight: 55, reps: 10 } }, rules, plan, settings });
  check('v1.18.5 progression: an unrated session holds at 50, not 55', hold.targets.curl.weight === 50, hold.targets.curl);
}


// ---- v1.18.6: rules R5, main lifts step up every clean session (Cameron, Nov 24: "I want to be pushed") ----
{
  console.log('\nv1.18.6: weekly steps on the main lifts (rules R5)');
  const go = (id, week, t, sets, range) => applyProgression({ session: mkSession(week, sets.map(([w, r, e, x]) => ws(id, w, r, e, range, x))), targets: { [id]: { stall: 0, ...t } }, rules, plan, settings }).targets[id];
  let t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8], [195, 5, 8], [195, 5, 6]], [4, 6]);
  check('R5 squat: 195 x 5 on all three sets at Solid or easier -> 200 x 5', t.weight === 200 && t.reps === 5 && t.stall === 0, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8], [195, 5, 9], [195, 5, 8]], [4, 6]);
  check('R5 squat: a Hard set that made its reps, nothing counted; v1.28.3 a small step on the squat (200 x 5)', t.weight === 200 && t.reps === 5 && t.stall === 0, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8], [195, 5, 8], [195, 4, 9]], [4, 6]);
  check('R5 squat: a missed rep holds 195 x 5 and counts one flat session', t.weight === 195 && t.reps === 5 && t.stall === 1, t);
  t = go('back_squat', 3, { weight: 195, reps: 5, stall: 2 }, [[195, 5, 8], [195, 5, 8], [195, 4, 9]], [4, 6]);
  check('R5 squat: the third flat session in a row still takes 5% off (185 x 5)', t.weight === 185 && t.reps === 5 && t.stall === 0, t);
  t = go('back_squat', 3, { weight: 185, reps: 6 }, [[185, 6, 8], [185, 6, 8], [185, 6, 8]], [4, 6]);
  check('R5 squat: a 6-rep target steps up and settles at 5 reps (190 x 5)', t.weight === 190 && t.reps === 5, t);
  t = go('back_squat', 3, { weight: 190, reps: 4 }, [[190, 4, 8], [190, 4, 8], [190, 4, 8]], [4, 6]);
  check('R5 squat: a 4-rep target gains a rep before weight (190 x 5)', t.weight === 190 && t.reps === 5, t);
  t = applyProgression({ session: mkSession(3, [[195, 5, 8], [195, 5, 8], [195, 5, 8, { unconfirmed: true }]].map(([w, r, e, x]) => ws('back_squat', w, r, e, [4, 6], x))), targets: { back_squat: { weight: 195, reps: 5, stall: 0 } }, rules: rulesNoBias, plan, settings }).targets.back_squat;
  check('R5 squat (progressBias off): an unrated set still holds the target (R4 rule 1)', t.weight === 195 && t.reps === 5, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8], [195, 5, 8], [195, 5, 8, { unconfirmed: true }]], [4, 6]);
  check('R5 squat (v1.28.5): an unrated last set counts as Hard, 5 lb is under a rep: 200 x 5', t.weight === 200 && t.reps === 5, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8], [195, 5, 8], [null, null, null, { done: false, skipped: true }]], [4, 6]);
  check('R5 squat: two of three sets done holds', t.weight === 195 && t.reps === 5, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[200, 5, 8], [200, 5, 8], [200, 5, 8]], [4, 6]);
  check('R5 squat: 200 x 5 done against a 195 target -> 205 x 5', t.weight === 205 && t.reps === 5, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[205, 4, 9], [205, 4, 9], [205, 4, 9]], [4, 6]);
  check('R5 squat: 205 x 4 at Hard against 195 x 5 -> the target follows to 205 x 4, no extra step', t.weight === 205 && t.reps === 4, t);
  t = go('strict_press', 2, { weight: 90, reps: 5 }, [[90, 5, 8], [90, 5, 8], [90, 5, 8], [90, 5, 8]], [4, 6]);
  check('R5 press: week 2 no longer blocks a step (90 x 5 -> 95 x 5; 5 lb steps since v1.18.10)', t.weight === 95 && t.reps === 5, t);
  t = go('weighted_pullup', 3, { weight: 30, reps: 5 }, [[30, 5, 8], [30, 5, 8], [30, 5, 8], [30, 5, 8]], [4, 6]);
  check('R5 pull-up: +30 x 5 -> +35 x 5', t.weight === 35 && t.reps === 5, t);
  t = go('push_press', 3, { weight: 95, reps: 5 }, [[95, 5, 8], [95, 5, 8], [95, 5, 8]], [3, 5]);
  check('R5 push press: steps are 5 lb now (95 x 5 -> 100 x 5)', t.weight === 100 && t.reps === 5, t);
  t = go('front_squat', 3, { weight: 140, reps: 5 }, [[140, 5, 8], [140, 5, 8], [140, 5, 8]], [5, 6]);
  check('R5 front squat: 140 x 5 -> 145 x 5', t.weight === 145 && t.reps === 5, t);
  t = go('back_squat', 9, { weight: 225, reps: 3, heavyStart: { week: 8, from: { weight: 215, reps: 5 } } }, [[225, 3, 8], [225, 3, 8], [225, 3, 8]], [3, 5]);
  check('R5 heavier weeks: reps stay at 3 and the weight steps (225 x 3 -> 230 x 3)', t.weight === 230 && t.reps === 3, t);
  t = applyProgression({ session: mkSession(7, [ws('back_squat', 215, 5, 8, [4, 6]), ws('back_squat', 215, 5, 8, [4, 6])], { phase: { id: 'light' } }), targets: { back_squat: { weight: 215, reps: 5, stall: 0 } }, rules, plan: planLight, settings }).targets.back_squat;
  check('R5 lighter week: nothing moves', t.weight === 215 && t.reps === 5, t);
  t = go('rdl', 3, { weight: 195, reps: 8 }, [[195, 8, 8], [195, 8, 8], [195, 8, 8]], [6, 8]);
  check('RDL: accessory rule unchanged, steps land on 10s (195 x 8 -> 200 x 6)', t.weight === 200 && t.reps === 6, t);
  t = go('rdl', 4, { weight: 200, reps: 8 }, [[200, 8, 8], [200, 8, 8], [200, 8, 8]], [6, 8]);
  check('RDL: then 10 lb a step (200 x 8 -> 210 x 6)', t.weight === 210 && t.reps === 6, t);
  t = go('rdl', 3, { weight: 195, reps: 6 }, [[195, 6, 8], [195, 6, 8], [195, 6, 9]], [6, 8]);
  check('RDL: reps first, a Hard last set adds one rep (195 x 6 -> 195 x 7)', t.weight === 195 && t.reps === 7, t);

  console.log('\nv1.18.7: the last set\'s rating sets the pace (rules.lastSetRating)');
  const U = { unconfirmed: true };
  t = go('curl', 3, { weight: 50, reps: 10 }, [[50, 10, 9, U], [50, 10, 9, U], [50, 10, 9]], [10, 12]);
  check('last set rated Hard, earlier sets unrated: the curl moves a rep (50 x 11); it used to hold', t.weight === 50 && t.reps === 11, t);
  t = go('curl', 3, { weight: 50, reps: 10 }, [[50, 10, 9], [50, 10, 9], [50, 10, 9, U]], [10, 12]);
  check('last set unrated: v1.28.5 counts it as Hard, one rep (50 x 11); it held before', t.weight === 50 && t.reps === 11, t);
  t = go('curl', 3, { weight: 50, reps: 10 }, [[50, 10, 9, U], [50, 10, 9, U], [50, 10, 8]], [10, 12]);
  check('last set Solid: two more reps (50 x 12)', t.weight === 50 && t.reps === 12, t);
  t = go('curl', 3, { weight: 50, reps: 11 }, [[50, 11, 8], [50, 11, 8], [50, 11, 8]], [10, 12]);
  check('last set Solid near the top: v1.18.15 reps may pass the top while 60 is out of reach (50 x 13)', t.weight === 50 && t.reps === 13, t);
  t = go('curl', 3, { weight: 50, reps: 10 }, [[50, 10, 9], [50, 10, 9], [50, 10, 6]], [10, 12]);
  check('last set Easy: v1.18.15 60 is out of reach from 50 x 10 (predicts 7 with the Easy bonus), so three more reps (50 x 13)', t.weight === 50 && t.reps === 13, t);
  t = go('curl', 3, { weight: 50, reps: 10 }, [[50, 10, 6], [50, 10, 6], [50, 10, 10]], [10, 12]);
  check('Easy early, Maxed last: the last set decides; v1.28.5 Maxed holds (50 x 10), it was one rep', t.weight === 50 && t.reps === 10, t);
  t = go('curl', 3, { weight: 50, reps: 10 }, [[50, 10, 8], [50, 10, 8], [50, 8, 6]], [10, 12]);
  check('a missed rep never earns more than one rep, whatever the rating (50 x 9 -> clamps to 10)', t.weight === 50 && t.reps === 10, t);
  t = go('curl', 3, { weight: 50, reps: 10 }, [[50, 10, 6], [50, 10, 6], [null, null, null, { done: false, skipped: true }]], [10, 12]);
  check('Easy on the last set done but a planned set missing: no weight step', t.weight === 50, t);
  t = go('leg_curl', 2, { weight: 100, reps: 10 }, [[100, 10, 9], [100, 10, 9], [100, 10, 6]], [8, 12]);
  check('week 2 no longer holds an accessory: Easy last set on the leg curl -> 105 x 8', t.weight === 105 && t.reps === 8, t);
  t = go('ab_wheel', 3, { reps: 10 }, [[null, 10, 9, U], [null, 10, 9, U], [null, 10, 8]], [10, 12]);
  check('bodyweight move, last set Solid: 10 -> 12', t.reps === 12, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8, U], [195, 5, 8, U], [195, 5, 8]], [4, 6]);
  check('main lift: last set rated Solid, earlier sets unrated -> steps up (200 x 5)', t.weight === 200 && t.reps === 5, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 9], [195, 5, 8, U], [195, 5, 8]], [4, 6]);
  check('main lift: a set he rated Hard still counts, even with a Solid last set (v1.28.3: Hard steps the squat 5 lb, 200 x 5)', t.weight === 200 && t.reps === 5, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8, U], [195, 5, 8, U], [195, 5, 9]], [4, 6]);
  check('main lift: last set Hard (v1.28.3: Hard steps the squat 5 lb, 200 x 5)', t.weight === 200 && t.reps === 5, t);
  const off = JSON.parse(JSON.stringify(rules)); delete off.lastSetRating;
  const h = applyProgression({ session: mkSession(3, [ws('curl', 50, 10, 9, [10, 12], U), ws('curl', 50, 10, 9, [10, 12], U), ws('curl', 50, 10, 8, [10, 12])]), targets: { curl: { weight: 50, reps: 10 } }, rules: off, plan, settings }).targets.curl;
  check('without rules.lastSetRating an unrated set holds the lift as before', h.weight === 50 && h.reps === 10, h);
  const old = JSON.parse(JSON.stringify(rules)); delete old.mainLiftTest.weekly;
  const o = applyProgression({ session: mkSession(3, [1, 2, 3].map(() => ws('back_squat', 195, 5, 8, [4, 6]))), targets: { back_squat: { weight: 195, reps: 5, stall: 0 } }, rules: old, plan, settings }).targets.back_squat;
  check('without rules.mainLiftTest.weekly the R4 rule still applies (195 x 5 -> 195 x 6)', o.weight === 195 && o.reps === 6, o);
  check('the power clean is not a weekly lift', !rules.mainLiftTest.weekly.exercises.includes('power_clean') && rules.mainLiftTest.weekly.exercises.length === 5);
}


// ---- v1.18.8: the projection's three cases ----
{
  console.log('\nv1.18.8: projection, three cases');
  const { projectExercise } = await import('../js/projection.js');
  const today = new Date('2026-11-25T12:00:00');
  const proj = (id, t) => projectExercise({ plan, rules, settings: { ...settings, startDate: '2026-11-16' }, sessions: [], targets: { [id]: t }, exerciseId: id, today });
  const sq = proj('back_squat', { weight: 195, reps: 5, stall: 0 });
  check('squat from 195 x 5: doing well 250 x 3, steady 230 x 3, struggling 220 x 3 by week 11 (v1.40.0: week 7 builds too)', sq.end.well.weight === 250 && sq.end.well.reps === 3 && sq.end.steady.weight === 230 && sq.end.struggle.weight === 220, sq.end);
  check('squat: estimated max 230 now; 275, 255, 240 at the end; retest 5-rep weights 235, 215, 205', sq.now.max === 230 && sq.end.well.max === 275 && sq.end.steady.max === 255 && sq.end.struggle.max === 240 && sq.end.well.fiveRep === 235 && sq.end.steady.fiveRep === 215 && sq.end.struggle.fiveRep === 205, [sq.now, sq.end]);
  check('squat: the struggling case never resets (a rep short two weeks in three, the third clears the count)', sq.weeks.every((w, i, a) => !i || w.struggle.weight >= a[i - 1].struggle.weight - 0), sq.weeks.map(w => w.struggle.weight));
  check('squat: his old best (245) comes from plan.json', sq.oldBest === 245 && sq.weekly === true);
  check('v1.18.9 squat: the benchmark (Intermediate at 165 lb, 274, shown as 275) comes from plan.json; accessories have none', sq.standard.lb === 275 && /165/.test(sq.standard.label) && proj('curl', { weight: 50, reps: 10 }).standard === null);
  const pu = proj('weighted_pullup', { weight: 30, reps: 5, stall: 0 });
  check('pull-up: max is added weight (65 now, was 63 before 5 lb rounding) and no case passes 20% over today on bodyweight + load', pu.now.max === 65 && pu.end.well.e1rm <= Math.round(230 * 1.2) && pu.end.well.max > pu.end.steady.max && pu.end.steady.max > pu.end.struggle.max, [pu.now, pu.end]);
  const cu = proj('curl', { weight: 50, reps: 10 });
  check('curl: every case stays within 35% of today and on dumbbells the gym has', ['well', 'steady', 'struggle'].every(c => cu.end[c].e1rm <= 67 * 1.35 + 1 && cu.end[c].weight % 10 === 0) && cu.weekly === false, cu.end);
  const lr = proj('lateral_raise', { weight: 30, reps: 12 });
  check('lateral raise: no more 30 -> 80; one dumbbell step at most (40)', lr.end.well.weight <= 40, lr.end.well);
  const aw = proj('ab_wheel', { reps: 10 });
  check('ab wheel: reps only, doing well reaches the top of the range plus 5 (v1.28.5: 17)', aw.kind === 'reps' && aw.end.well.reps === 17, aw.end);
  const noCap = JSON.parse(JSON.stringify(rules)); delete noCap.projection;
  const free = projectExercise({ plan, rules: noCap, settings: { ...settings, startDate: '2026-11-16' }, sessions: [], targets: { lateral_raise: { weight: 30, reps: 12 } }, exerciseId: 'lateral_raise', today });
  check('without rules.projection the lines run free (the cap is what holds them)', free.end.well.weight > 40, free.end.well);
}

// ---- v1.18.10: every weight the app asks for or shows is a friendly one (Cameron, Nov 25) ----
{
  console.log('\nv1.18.10: 5 lb steps everywhere');
  const { projectExercise, CASES } = await import('../js/projection.js');
  const today = new Date('2026-11-25T12:00:00');
  const st = { ...settings, startDate: '2026-11-16', bodyweightLb: 165 };
  // his targets on Nov 25 (strict press put on a 2.5 step to check it comes back to the grid)
  const T = { back_squat: { weight: 195, reps: 5 }, rdl: { weight: 195, reps: 7 }, calf_raise: { weight: 105, reps: 12 }, bss: { weight: 70, reps: 8 }, leg_curl: { weight: 100, reps: 11 },
    curl: { weight: 60, reps: 10 }, oh_tri_ext: { weight: 80, reps: 8 }, strict_press: { weight: 92.5, reps: 5 }, weighted_pullup: { weight: 30, reps: 5 }, incline_db_press: { weight: 120, reps: 7 },
    cs_row: { weight: 55, reps: 8 }, lateral_raise: { weight: 30, reps: 12 }, incline_curl: { weight: 40, reps: 8 }, front_squat: { weight: 140, reps: 5 }, push_press: { weight: 95, reps: 5 },
    db_row: { weight: 55, reps: 8 }, preacher_curl: { weight: 25, reps: 8 }, rope_pushdown: { weight: 90, reps: 10 }, ab_wheel: { reps: 10 } };
  const loadable = (id, w) => { const ex = plan.exercises[id]; if (w == null) return true; const per = ex.equipment === 'dumbbell' && ex.pair ? w / 2 : w; return per % 5 === 0 && !(ex.equipment === 'dumbbell' && per === 27.5); };
  const bad = [], badMax = [];
  for (const id of Object.keys(T)) {
    const p = projectExercise({ plan, rules, settings: st, sessions: [], targets: T, exerciseId: id, today });
    if (!p || p.kind === 'self') continue;
    for (const w of [{ now: p.now }, ...p.weeks].flatMap(r => Object.values(r).filter(v => v && typeof v === 'object'))) {
      if (!loadable(id, w.weight)) bad.push(`${id} ${w.weight}`);
      if (w.max != null && w.max % 5) badMax.push(`${id} ${w.max}`);
      if (w.fiveRep != null && w.fiveRep % 5) bad.push(`${id} 5RM ${w.fiveRep}`);
    }
    if (p.standard && p.standard.lb % 5) badMax.push(`${id} standard ${p.standard.lb}`);
  }
  check('v1.18.10 Plan sheet: every target in every case, every week, on every lift is a weight he can load (5 lb steps, dumbbells per hand, no 27.5s)', !bad.length, bad.slice(0, 8));
  check('v1.18.10 Plan sheet: every estimated max and benchmark shown is on 5 lb (no 248, 242, 274)', !badMax.length, badMax.slice(0, 8));
  // the engine itself, a session at a time, from off-grid starting points
  const offs = [];
  for (const [id, w] of [['strict_press', 92.5], ['push_press', 97.5], ['back_squat', 187.5], ['front_squat', 142.5], ['weighted_pullup', 27.5], ['rope_pushdown', 92.5], ['curl', 55]]) {
    const ex = plan.exercises[id];
    const n = ex.mainLift ? 3 : 3;
    for (const rpe of [6, 8, 9]) {
      const r = applyProgression({ session: mkSession(4, Array.from({ length: n }, () => ws(id, w, 5, rpe, [3, 12]))), targets: { [id]: { weight: w, reps: 5, stall: 2 } }, rules, plan, settings: st });
      if (!loadable(id, r.targets[id].weight)) offs.push(`${id} ${w} rpe ${rpe} -> ${r.targets[id].weight}`);
    }
  }
  check('v1.18.10 engine: from an off-step target (92.5 press, 27.5 pull-up, 2 x 27.5 curl) the next target is always on a 5 lb step', !offs.length, offs);
  const missed = applyProgression({ session: mkSession(4, [1, 2, 3, 4].map(() => ws('strict_press', 95, 3, 9, [4, 6]))), targets: { strict_press: { weight: 95, reps: 5, stall: 2 } }, rules, plan, settings: st }).targets.strict_press;
  check('v1.18.10 the 5% reset on a 95 press lands on 90, not 90.25 or 92.5', missed.weight === 90, missed);
  check('v1.18.10 the strict press steps 5 lb like every other lift', incrementFor(rules, 'strict_press', plan.exercises.strict_press) === 5 && Object.values(rules.increments.byExercise).every(v => v >= 5));
  const heavy = effectiveTarget({ rules, plan, settings: st, exerciseId: 'strict_press', target: { weight: 95, reps: 5 }, phaseId: 'heavy' });
  check('v1.18.10 heavy-week start on a 95 press: 95 x 1.05 = 99.75 -> 100', heavy.weight === 100, heavy);
  const up = upgrade11810({ targets: { strict_press: { weight: 92.5, reps: 5, e1rm: 111, bestE1rm: 111 }, back_squat: { weight: 195, reps: 5, e1rm: 228, bestE1rm: 221, baselineE1rm: 216 }, curl: { weight: 55, reps: 10, bestE1rm: 73 }, ab_wheel: { reps: 10 } }, rules, plan });
  check('v1.18.10 upgrade: a 92.5 press target goes to 90, a 2 x 27.5 curl to 50, every stored estimate to 5 lb (228 -> 230, 221 -> 220)', up.targets.strict_press.weight === 90 && up.targets.curl.weight === 50 && up.targets.back_squat.e1rm === 230 && up.targets.back_squat.bestE1rm === 220 && up.targets.back_squat.baselineE1rm === 215 && up.targets.strict_press.e1rm === 110 && up.targets.ab_wheel.reps === 10 && up.zeroed === 3, up);
  check('v1.18.10 upgrade: run again on its own output, nothing changes', upgrade11810({ targets: up.targets, rules, plan }).zeroed === 0);
}

// ---- v1.18.11: a goal per lift, a hand-set target, the chart's columns (Cameron, Nov 25) ----
{
  console.log('\nv1.18.11: goals, overrides and the chart');
  const { goalPushFor, goalMax } = await import('../js/progression.js');
  const { checkGoal, checkTarget, chartColumns, weekReaching, canPush, pushStep, goalShownMax, goalAtReps } = await import('../js/lift-goal.js');
  const { projectExercise } = await import('../js/projection.js');
  const withGoal = (id, g) => ({ ...settings, startDate: '2026-11-16', liftGoals: { [id]: g } });
  const go = (id, week, t, sets, range, st) => applyProgression({ session: mkSession(week, sets.map(([w, r, e, x]) => ws(id, w, r, e, range, x))), targets: { [id]: { stall: 0, ...t } }, rules, plan, settings: st }).targets[id];
  const pushSq = withGoal('back_squat', { weight: 265, reps: 1, push: 5 });
  let t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8], [195, 5, 8], [195, 5, 8]], [4, 6], pushSq);
  check('push: a clean squat session steps 10 lb (195 -> 205 x 5) while the goal is ahead', t.weight === 205 && t.reps === 5, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8], [195, 5, 8], [195, 5, 8]], [4, 6], withGoal('back_squat', { weight: 265, reps: 1, push: 0 }));
  check('a goal on normal steps changes nothing (195 -> 200)', t.weight === 200, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8], [195, 5, 9], [195, 5, 8]], [4, 6], pushSq);
  check('push: a Hard day takes the normal 5 lb step only, no push (v1.28.3: 200 x 5)', t.weight === 200 && t.reps === 5 && t.stall === 0, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[195, 5, 8], [195, 5, 8], [195, 4, 9]], [4, 6], pushSq);
  check('push: a missed rep holds and counts one flat session, as before', t.weight === 195 && t.stall === 1, t);
  t = go('back_squat', 3, { weight: 195, reps: 5 }, [[200, 5, 8], [200, 5, 8], [200, 5, 8]], [4, 6], pushSq);
  check('push: heavier than the target with every set made steps 10 from there (200 -> 210)', t.weight === 210, t);
  t = go('back_squat', 3, { weight: 230, reps: 5 }, [[230, 5, 8], [230, 5, 8], [230, 5, 8]], [4, 6], pushSq);
  check('push: a target already at the goal (230 x 5, est. 268 >= 265) is back on 5 lb steps', t.weight === 235, t);
  const lines = applyProgression({ session: mkSession(3, [195, 195, 195].map(w => ws('back_squat', w, 5, 8, [4, 6]))), targets: { back_squat: { weight: 195, reps: 5, stall: 0 } }, rules, plan, settings: pushSq }).lines;
  check('push: the what-changed line says the extra is toward his goal', /5 lb extra toward your goal/.test(lines[0].text) && /goal/.test(lines[0].reason), lines[0]);
  t = go('rdl', 3, { weight: 195, reps: 8 }, [[195, 8, 8], [195, 8, 8], [195, 8, 8]], [6, 8], withGoal('rdl', { weight: 275, reps: 1, push: 10 }));
  const t0 = go('rdl', 3, { weight: 195, reps: 8 }, [[195, 8, 8], [195, 8, 8], [195, 8, 8]], [6, 8], settings);
  check('push: an accessory (RDL) ignores a push, its rules are unchanged', t.weight === t0.weight && t.reps === t0.reps && t.weight === 200, [t, t0]);
  check('push: the power clean never pushes', goalPushFor(rules, 'power_clean', plan.exercises.power_clean, withGoal('power_clean', { weight: 185, reps: 1, push: 5 }), { weight: 155, reps: 2 }) === 0);
  const puGoal = w => goalPushFor(rules, 'weighted_pullup', plan.exercises.weighted_pullup, withGoal('weighted_pullup', { weight: w, reps: 1, push: 5 }), { weight: 30, reps: 5 });
  check('push: the pull-up goal counts bodyweight (+70 x 1 beats +30 x 5 at 165 lb, +60 x 1 does not)', puGoal(70) === 5 && puGoal(60) === 0 && goalMax(225, 1) === 225);
  check('canPush: the weekly main lifts only', canPush(rules, 'back_squat', plan.exercises.back_squat) && canPush(rules, 'weighted_pullup', plan.exercises.weighted_pullup) && !canPush(rules, 'rdl', plan.exercises.rdl) && !canPush(rules, 'power_clean', plan.exercises.power_clean) && !canPush(rules, 'curl', plan.exercises.curl) && pushStep(rules, 'back_squat', plan.exercises.back_squat) === 5);

  // goals checked before they can be saved (Cameron, Nov 19: bad numbers must not move the plan)
  const cg = (id, g, now) => checkGoal({ rules, plan, settings: { ...settings }, exerciseId: id, goal: g, now });
  const sqNow = { weight: 195, reps: 5 };
  let c = cg('back_squat', { weight: 265, reps: 1 }, sqNow);
  check('goal 265 x 1 on a 195 x 5 squat: fine, 15% over an estimated 230', c.level === 'ok' && c.max === 265 && Math.round(c.gain * 100) === 15, c);
  c = cg('back_squat', { weight: 290, reps: 1 }, sqNow);
  check('goal 290: flagged, past the 20% a block adds (needs his OK)', c.level === 'flag' && /20%/.test(c.text) && /Androulakis/.test(c.text), c);
  c = cg('back_squat', { weight: 2650, reps: 1 }, sqNow);
  check('goal 2650 (a typo): refused', c.level === 'block' && /typo/.test(c.text), c);
  c = cg('back_squat', { weight: 225, reps: 1 }, sqNow);
  check('goal under today (225 x 1 < est. 228): refused, already there', c.level === 'block' && /already there/.test(c.text), c);
  c = cg('back_squat', { weight: 30, reps: 1 }, sqNow);
  check('goal under the empty bar: refused', c.level === 'block' && /empty bar/.test(c.text), c);
  c = cg('back_squat', { weight: 225, reps: 20 }, sqNow);
  check('goal for 20 reps: refused (1 to 12)', c.level === 'block', c);
  c = cg('back_squat', { weight: '', reps: 1 }, sqNow);
  check('goal with no weight: refused', c.level === 'block', c);
  c = cg('weighted_pullup', { weight: 69, reps: 1 }, { weight: 30, reps: 5 });
  check('pull-up goal +69: shown as added weight, gain on bodyweight + load', c.level === 'ok' && c.max === 69, c);
  check('goal shown max and the 5-rep weight it gives: 265 x 1 -> 225 x 5 on 5 lb steps', goalShownMax(plan.exercises.back_squat, { weight: 265, reps: 1 }, settings) === 265 && goalAtReps(plan.exercises.back_squat, { weight: 265, reps: 1 }, 5, settings, 5) === 225);

  // a next target typed by hand
  const ct = (id, w, r, cur, range) => checkTarget({ rules, plan, exerciseId: id, current: cur, weight: w, reps: r, range });
  check('override 205 x 5 on a 195 squat: fine', ct('back_squat', 205, 5, sqNow, [4, 6]).level === 'ok');
  check('override 295: flagged (half again the target)', ct('back_squat', 295, 5, sqNow, [4, 6]).level === 'flag');
  check('override 30 on the squat: refused (under the bar)', ct('back_squat', 30, 5, sqNow, [4, 6]).level === 'block');
  check('override 197: flagged (not a 5 lb step)', ct('back_squat', 197, 5, sqNow, [4, 6]).level === 'flag');
  check('override 8 reps on a 4-6 lift: flagged', ct('back_squat', 195, 8, sqNow, [4, 6]).level === 'flag');
  check('override 55 on a curl pair (2 x 27.5): flagged, no such dumbbell', ct('curl', 55, 10, { weight: 50, reps: 10 }, [10, 12]).level === 'flag');
  check('override 235 x 5 on 195 x 5: flagged, a big jump for one session (est. max 275, 20% over)', (() => { const c = ct('back_squat', 235, 5, sqNow, [4, 6]); return c.level === 'flag' && /20% over/.test(c.text) && /big jump/.test(c.text); })(), ct('back_squat', 235, 5, sqNow, [4, 6]));
  check('override 210 x 5 on 195 x 5 (8% over): fine', ct('back_squat', 210, 5, sqNow, [4, 6]).level === 'ok');
  check('override on the pull-up counts bodyweight: +40 x 5 on +30 x 5 is fine (5% over, not 33%)', checkTarget({ rules, plan, settings, exerciseId: 'weighted_pullup', current: { weight: 30, reps: 5 }, weight: 40, reps: 5, range: [4, 6] }).level === 'ok');
  check('override with no reps: refused', ct('back_squat', 195, '', sqNow, [4, 6]).level === 'block');
  check('override reps on a bodyweight lift (ab wheel 12): fine', ct('ab_wheel', null, 12, { weight: null, reps: 10 }, [10, 12]).level === 'ok');

  // the chart's columns
  const today = new Date('2026-11-25T12:00:00');
  const sq = projectExercise({ plan, rules, settings: { ...settings, startDate: '2026-11-16' }, sessions: [], targets: { back_squat: { weight: 195, reps: 5, stall: 0 } }, exerciseId: 'back_squat', today });
  const cw = chartColumns(sq, 'weight'), cm = chartColumns(sq, 'max');
  check('chart: a column a week, 3 to 12; week 3 is the next session, at the target he has now (195 x 5)', cw.length === 10 && cw[0].week === 3 && cw[9].week === 12 && cw[0].v.well === 195 && cw[0].t.well.reps === 5, cw.map(c => c.week));
  check('chart, weight: the weight lifted that week (week 4 doing well 200, week 8 the heavier start 230 x 3, week 11 245 x 3)', cw[1].v.well === 200 && cw[5].v.well === 230 && cw[5].t.well.reps === 3 && cw[8].v.well === 245 && cw[8].t.well.reps === 3, cw.map(c => c.v.well));
  check('chart, weight: week 12 is the retest, the 5-rep weight of what the block built (doing well about 235 x 5)', cw[9].retest && cw[9].v.well === sq.end.well.fiveRep && cw[9].v.well === 235, cw[9]);
  check('chart, estimated max: never dips by the few pounds a heavier week reads lower; the retest shows the block\'s end (275)', cm.every((c, i) => !i || ['well', 'steady', 'struggle'].every(k => c.v[k] >= cm[i - 1].v[k])) && cm[9].v.well === sq.end.well.max && cm[9].v.well === 275 && cm[9].retest, cm.map(c => c.v));
  check('weekReaching: doing well reaches 265 in week 10, steady never', weekReaching(sq, 'well', 265) === 10 && weekReaching(sq, 'steady', 265) === null, [weekReaching(sq, 'well', 265), weekReaching(sq, 'steady', 265)]);
  const loadableLift = !Object.keys(plan.exercises).some(id => {
    const p = projectExercise({ plan, rules, settings: { ...settings, startDate: '2026-11-16' }, sessions: [], targets: { [id]: { weight: plan.exercises[id].equipment === 'bodyweight' ? null : 100, reps: 8 } }, exerciseId: id, today });
    return p && p.weeks && p.weeks.some(w => ['well', 'steady', 'struggle'].some(c => w.lift[c].weight != null && w.lift[c].weight % 5));
  });
  check('every week\'s lifted weight, on every lift, is a 5 lb step', loadableLift);
  const pushed = projectExercise({ plan, rules, settings: withGoal('back_squat', { weight: 265, reps: 1, push: 5 }), sessions: [], targets: { back_squat: { weight: 195, reps: 5, stall: 0 } }, exerciseId: 'back_squat', today });
  check('projection with a push: doing well reaches 265 sooner (week 6), steady gets there too, nothing past the 20% cap', weekReaching(pushed, 'well', 265) === 6 && weekReaching(pushed, 'steady', 265) === 10 && pushed.end.well.e1rm <= Math.round(228 * 1.2) + 1, [weekReaching(pushed, 'well', 265), weekReaching(pushed, 'steady', 265), pushed.end.well]);
  check('push stops at the goal: after 225 x 5 (est. 265) the steps are 5 again (230 in week 7)', chartColumns(pushed, 'weight')[4].v.well === 230, chartColumns(pushed, 'weight').map(c => c.v.well));
  const aw = projectExercise({ plan, rules, settings: { ...settings, startDate: '2026-11-16' }, sessions: [], targets: { ab_wheel: { reps: 10 } }, exerciseId: 'ab_wheel', today });
  check('chart, a reps lift: reps in every column, no retest column', chartColumns(aw, 'weight').every(c => !c.retest && c.v.well != null) && chartColumns(aw, 'weight')[0].v.well === 10);
  const fewer = projectExercise({ plan, rules, settings: { ...settings, startDate: '2026-11-16' }, sessions: [], targets: { back_squat: { weight: 195, reps: 5 } }, exerciseId: 'back_squat', today: new Date('2027-02-01T08:00:00') });
  check('late in the block (week 12 only): one column, the retest', chartColumns(fewer, 'weight').length === 1 && chartColumns(fewer, 'weight')[0].retest, fewer && fewer.weeks.map(w => w.week));

  // the row and the lift page read the same numbers, the way the workout builds them
  const { nextNumbers, nextWeekOf } = await import('../js/lift-goal.js');
  const placeIn = (sid, id) => { const s = plan.sessions.find(x => x.id === sid); for (const b of s.blocks) for (const it of b.items || []) if (it.exercise === id) return { b, it }; return null; };
  const nn = (sid, id, t, ph) => { const p = placeIn(sid, id); return nextNumbers({ plan, rules, settings }, p.it, p.b, t, ph); };
  const lc1 = placeIn('lift1', 'leg_curl'), lr3 = placeIn('lift3', 'lateral_raise');
  check('next numbers: a lift has the sets of the session it sits in', nn('lift1', 'leg_curl', { weight: 100, reps: 11 }, 'build').sets === lc1.it.sets && nn('lift3', 'lateral_raise', { weight: 30, reps: 12 }, 'build').sets === lr3.it.sets, [lc1.it.sets, lr3.it.sets]);
  const tri1 = placeIn('lift1', 'oh_tri_ext');
  check('next numbers: reps held inside the item\'s range, as the workout does (8 on a 10-12 item shows 10)', tri1.it.reps && nn('lift1', 'oh_tri_ext', { weight: 80, reps: 8 }, 'build').reps === Math.max(8, tri1.it.reps[0]), tri1.it.reps);
  check('next numbers: the squat in a heavier week shows its heavier start (5% up, 3 reps)', (() => { const n = nn('lift1', 'back_squat', { weight: 230, reps: 5, stall: 0 }, 'heavy'); return n.reps === 3 && n.weight > 230 && n.weight % 5 === 0; })());
  check('next numbers: the lighter week cuts the sets', nn('lift1', 'back_squat', { weight: 195, reps: 5 }, 'light').sets < placeIn('lift1', 'back_squat').it.sets);
  check('next numbers: a curl pair the rack can\'t make (2 x 27.5) shows the one it can', nn('lift1', 'curl', { weight: 55, reps: 10 }, 'build').weight === 50);
  check('nextWeekOf: Monday\'s session logged in week 2 comes round next in week 3', nextWeekOf(plan, { ...settings, startDate: '2026-11-16' }, [{ sessionId: 'lift1', week: 2 }], 'lift1', new Date('2026-11-25T12:00:00')) === 3);
}

// ---- v1.18.12: the coach file keeps the targets he set himself ----
{
  console.log('\nv1.18.12: the coach file and his own targets');
  const { keepsOwnTarget } = await import('../js/coach.js');
  const { ownTargetFlagged } = await import('../js/lift-goal.js');
  const sq = (endedAt, ex = 'back_squat') => ({ endedAt, sets: [{ exerciseId: ex, done: true, weight: 195, reps: 5 }] });
  const you = (updated, extra = {}) => ({ weight: 205, reps: 5, source: 'you', updated, ...extra });
  check('a target he set after his last squat stays', keepsOwnTarget(you('2026-11-25T15:00:00.000Z'), [sq('2026-11-24T01:00:00.000Z')], 'back_squat'));
  check('one set on that session\'s Review (same time as its end) stays', keepsOwnTarget(you('2026-11-24T01:00:00.000Z'), [sq('2026-11-24T01:00:00.000Z')], 'back_squat'));
  check('one set before a later squat session does not (that session moved on from it)', !keepsOwnTarget(you('2026-11-20T15:00:00.000Z'), [sq('2026-11-24T01:00:00.000Z')], 'back_squat'));
  check('a later session of another lift does not count', keepsOwnTarget(you('2026-11-20T15:00:00.000Z'), [sq('2026-11-18T01:00:00.000Z'), sq('2026-11-24T01:00:00.000Z', 'rdl')], 'back_squat'));
  check('a skipped or ramp-up set is not a logged session', keepsOwnTarget(you('2026-11-20T15:00:00.000Z'), [{ endedAt: '2026-11-24T01:00:00.000Z', sets: [{ exerciseId: 'back_squat', done: true, ramp: true }, { exerciseId: 'back_squat', done: false, skipped: true }] }], 'back_squat'));
  check('one he saved past a warning (flagged) does not', !keepsOwnTarget(you('2026-11-25T15:00:00.000Z', { flagged: true }), [], 'back_squat'));
  check('a coach or engine target does not', !keepsOwnTarget({ weight: 195, reps: 5, source: 'coach', updated: '2026-11-25T15:00:00.000Z' }, [], 'back_squat') && !keepsOwnTarget(null, [], 'back_squat'));
  const of = (id, before, weight, reps) => ownTargetFlagged({ rules, plan, settings, exerciseId: id, before, weight, reps });
  check('hand-set 205 x 5 over 195 x 5: not flagged', !of('back_squat', { weight: 195, reps: 5 }, 205, 5));
  check('hand-set 235 x 5 over 195 x 5 (20% jump): flagged', of('back_squat', { weight: 195, reps: 5 }, 235, 5));
  check('hand-set 30 on the squat (under the bar): flagged', of('back_squat', { weight: 195, reps: 5 }, 30, 5));
  check('a rep count off the plan alone is his call: not flagged', !of('back_squat', { weight: 195, reps: 5 }, 195, 8));
}

// ---- v1.18.13: skipping the stretch still counts as a workout ----
{
  console.log('\nv1.18.13: a workout with the stretch skipped');
  const { workLeft, stretchMissed } = await import('../js/builder.js');
  const { upgrade11813 } = await import('../js/upgrade.js');
  for (const sid of ['lift1', 'lift2', 'lift3']) {
    const tl = buildTimeline({ plan, rules, settings, sessionId: sid, week: 3, targets: {} });
    const steps = tl.steps.map(s => ({ ...s }));
    const firstStretch = steps.findIndex(s => s.blockType === 'stretch');
    check(`${sid}: has a stretch block`, firstStretch > 0);
    check(`${sid}: at the start, training is left`, workLeft(steps, 0));
    // everything before the stretch done, If time left untouched
    steps.forEach((s, i) => { if (i < firstStretch && !s.iftime) s.done = true; });
    check(`${sid}: with every set and the Engine done, only the stretch left = nothing left to train`, !workLeft(steps, firstStretch));
    check(`${sid}: ending on the step before the stretch also counts`, !workLeft(steps, firstStretch - 1));
    check(`${sid}: the stretch counts as missed`, stretchMissed(steps));
    const lastSet = steps.map((s, i) => [s, i]).filter(([s]) => s.kind === 'set' && !s.iftime).pop()[1];
    steps[lastSet].done = false;
    check(`${sid}: one work set left = still an early end`, workLeft(steps, lastSet));
    const emom = steps.findIndex(s => s.blockType === 'emom');
    if (emom >= 0) { steps[lastSet].done = true; steps[emom].done = false; check(`${sid}: an Engine minute left = still an early end`, workLeft(steps, emom)); }
    steps.forEach(s => { s.done = true; });
    check(`${sid}: stretch done = not missed`, !stretchMissed(steps));
  }
  // the Player decides when the session ends
  const tl = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 3, targets: {} });
  const firstStretch = tl.steps.findIndex(s => s.blockType === 'stretch');
  const endAt = idx => {
    const t = JSON.parse(JSON.stringify(tl)); let draft = null;
    t.steps.forEach((s, i) => { if (i < idx && !s.iftime) { s.done = true; if (s.kind === 'set') s.record = { exerciseId: s.exerciseId, weight: 100, reps: 5, done: true, skipped: false }; } });
    const p = Object.create(Player.prototype);
    p.s = { timeline: t, idx, status: 'running', sessionStart: Date.now() - 3600e3, pausedTotal: 0, pausedAt: null, trims: [], prs: [], startedISO: new Date().toISOString(), gymStart: Date.now() - 3600e3 };
    p.teardown = () => {}; p.gymMs = () => 3600e3; p.onFinish = d => { draft = d; };
    p.finish('ended_early');
    return draft;
  };
  const a = endAt(firstStretch);
  check('End session on the stretch saves it as complete, stretch skipped', a.status === 'complete' && a.stretchSkipped === true, [a.status, a.stretchSkipped]);
  const b = endAt(firstStretch - 3);
  check('End session with sets left stays ended early', b.status === 'ended_early', b.status);
  // saved sessions: his Nov 24 Lift 1 (every set done, ended at the stretch) becomes complete
  const all = s => s.map(x => ({ exerciseId: 'back_squat', done: true, skipped: false, ...x }));
  const recs = [
    { id: 'nov24', sessionId: 'lift1', status: 'ended_early', engineMinutes: 0, sets: all([{}, {}, {}]) },
    { id: 'nov18', sessionId: 'lift2', status: 'ended_early', engineMinutes: 0, sets: all([{}, { done: false, skipped: true }]) },
    { id: 'eng', sessionId: 'lift2', status: 'ended_early', engineMinutes: 0, sets: all([{}, {}]) },
    { id: 'eng2', sessionId: 'lift2', status: 'ended_early', engineMinutes: 8, sets: all([{}, {}]) },
    { id: 'ok', sessionId: 'lift3', status: 'complete', sets: all([{}]) },
    { id: 'none', sessionId: 'lift3', status: 'ended_early', sets: [] }
  ];
  const snap = JSON.stringify(recs);
  const up = upgrade11813({ targets: {}, sessions: recs, plan });
  const ids = up.sessions.map(s => s.id).sort().join(',');
  const lift2Engine = plan.sessions.find(l => l.id === 'lift2').blocks.some(b => b.type === 'emom');
  check('upgrade: ended early with every set done becomes complete; a skipped set, a missed Engine or no sets stay', ids === (lift2Engine ? 'eng2,nov24' : 'eng,eng2,nov24'), ids);
  check('upgrade: the input is not changed and a second run changes nothing', JSON.stringify(recs) === snap && upgrade11813({ sessions: recs.map(r => up.sessions.find(x => x.id === r.id) || r), plan }).sessions.length === 0);
  check('upgrade: the week grid then shows Lift 1 week 2 as done', adherence([{ ...up.sessions.find(s => s.id === 'nov24'), week: 2 }], plan, { ...settings, startDate: '2026-11-16' }, new Date('2026-11-25T12:00:00')).rows.find(r => r.id === 'lift1').cells[1].status === 'done');
}

{
  console.log('\nv1.18.15: audit fixes (rules.accessoryJump, lastSetRating.unratedHeavierFollows; with beatPlan off, as they shipped)');
  const r1815 = JSON.parse(JSON.stringify(rules)); r1815.lastSetRating.beatPlan = false; delete r1815.progressBias;
  const go = (id, t, sets, range, week = 3) => applyProgression({ session: mkSession(week, sets.map(([w, r, e, x]) => ws(id, w, r, e, range, x))), targets: { [id]: { ...t } }, rules: r1815, plan, settings }).targets[id];
  const U = { unconfirmed: true };
  let t = go('curl', { weight: 50, reps: 10 }, [[60, 10, 8, U], [60, 10, 9, U], [60, 10, 9, U]], [10, 12]);
  check('his Nov 24 curl: 60 x 10 on every set, last set unrated: the target follows to 60, reps stay 10', t.weight === 60 && t.reps === 10, t);
  t = go('curl', { weight: 50, reps: 10 }, [[60, 10, 8, U], [60, 10, 9, U], [50, 10, 9, U]], [10, 12]);
  check('unrated with one set at the target weight: still holds (50 x 10)', t.weight === 50 && t.reps === 10, t);
  t = go('curl', { weight: 50, reps: 10 }, [[60, 9, 8, U], [60, 9, 9, U], [60, 9, 9, U]], [10, 12]);
  check('unrated, heavier but short of the reps: holds', t.weight === 50 && t.reps === 10, t);
  t = go('back_squat', { weight: 185, reps: 5, stall: 2 }, [[195, 5, 8, U], [195, 5, 8, U], [195, 5, 8, U]], [4, 6]);
  check('a main lift done heavier with the last set unrated follows the weight, no extra step, flat count cleared', t.weight === 195 && t.reps === 5 && t.stall === 0, t);
  t = go('lateral_raise', { weight: 30, reps: 19 }, [[30, 20, 9], [30, 20, 9], [30, 20, 9]], [12, 15]);
  check('lateral raise at the extended top (30 x 20): jumps to 40 at the reps it predicts (7), marked as a jump', t.weight === 40 && t.reps === 7 && t.jumpedTo === 40, t);
  t = go('curl', { weight: 60, reps: 15 }, [[60, 15, 9], [60, 15, 9], [60, 15, 9]], [10, 12]);
  check('curl 60 x 15: 70 predicts 8, within 2 of the bottom: jumps to 70 x 8', t.weight === 70 && t.reps === 8 && t.jumpedTo === 70, t);
  const tl = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 3, targets: { curl: t } });
  check('the workout asks for 70 x 8 after that jump (under the bottom of 10-12)', tl.steps.some(x => x.kind === 'set' && x.exerciseId === 'curl' && x.target.weight === 70 && x.target.reps === 8));
  const t2 = go('curl', t, [[70, 9, 9], [70, 9, 9], [70, 9, 9]], [10, 12]);
  check('after the jump reps build back (70 x 10)', t2.weight === 70 && t2.reps === 10 && t2.jumpedTo == null, t2);
  const tl2 = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 3, targets: { oh_tri_ext: { weight: 80, reps: 8 } } });
  check('a target from another session\'s lower range still shows this session\'s bottom (triceps 80 x 8 shows 10 on Lift 1)', tl2.steps.some(x => x.kind === 'set' && x.exerciseId === 'oh_tri_ext' && x.target.reps === 10));
  t = go('rdl', { weight: 195, reps: 8 }, [[195, 8, 8], [195, 8, 8], [195, 8, 8]], [6, 8]);
  check('barbell RDL at the top steps as before (200 x 6)', t.weight === 200 && t.reps === 6, t);
  t = go('leg_curl', { weight: 100, reps: 12 }, [[100, 12, 9], [100, 12, 9], [100, 12, 9]], [8, 12]);
  check('machine leg curl at the top steps as before (105 x 8)', t.weight === 105 && t.reps === 8, t);
  let a = go('curl', { weight: 70, reps: 10 }, [[70, 8, 10], [70, 7, 10], [70, 7, 10]], [10, 12]);
  check('2+ reps short once: holds, short count 1', a.weight === 70 && a.reps === 10 && a.short === 1, a);
  a = go('curl', a, [[70, 8, 10], [70, 7, 10], [70, 7, 10]], [10, 12]);
  check('2+ reps short twice in a row: back one step at the reps made (60 x 7 -> reps held at the bottom, 10)', a.weight === 60 && a.reps === 10 && !a.short, a);
  a = go('curl', { weight: 70, reps: 10, short: 1 }, [[70, 10, 9], [70, 10, 9], [70, 10, 9]], [10, 12]);
  check('a session that makes the reps clears the short count', a.weight === 70 && a.reps === 11 && !a.short, a);
  let b = go('curl', { weight: 70, reps: 10 }, [[60, 10, 9], [60, 10, 9], [60, 10, 9]], [10, 12]);
  check('done lighter once: holds 70', b.weight === 70 && b.short === 1, b);
  b = go('curl', b, [[60, 10, 9], [60, 10, 9], [60, 11, 9]], [10, 12]);
  check('done lighter twice in a row: the target comes down to the weight used (60 x 10)', b.weight === 60 && b.reps === 10 && !b.short, b);
  const { stalledLifts } = await import('../js/progression.js');
  const { staleAdjustment } = await import('../js/coach.js');
  const fs = (date, w, r, ph = 'build', range = [5, 6]) => ({ id: date, endedAt: `${date}T20:00:00Z`, phase: { id: ph }, sets: [1, 2, 3].map(i => ({ exerciseId: 'front_squat', setIndex: i, weight: w, reps: r, rpe: 9, done: true, repRange: range, target: { weight: w, reps: r } })) });
  const T = { front_squat: { weight: 140, reps: 5 } };
  let st = stalledLifts({ sessions: [fs('2026-12-04', 140, 5), fs('2026-12-11', 140, 5), fs('2026-12-18', 140, 5)], targets: T, plan, rules, settings });
  check('stall note: front squat at 140 x 5 three sessions running is named; its 5-6 range has no room, so it offers 135 x 5', st.length === 1 && st[0].exerciseId === 'front_squat' && st[0].offer.weight === 135 && st[0].offer.reps === 5, st);
  st = stalledLifts({ sessions: [fs('2026-12-04', 135, 5), fs('2026-12-11', 140, 5), fs('2026-12-18', 140, 5)], targets: T, plan, rules, settings });
  check('stall note: two sessions at the same numbers is not enough', st.length === 0, st);
  st = stalledLifts({ sessions: [fs('2026-12-04', 140, 5), fs('2026-12-11', 140, 5, 'light'), fs('2026-12-18', 140, 5)], targets: T, plan, rules, settings });
  check('stall note: the light week is not counted', st.length === 0, st);
  st = stalledLifts({ sessions: [fs('2026-12-04', 140, 5), fs('2026-12-11', 140, 5), fs('2026-12-18', 140, 5)], targets: T, plan, rules, settings: { ...settings, stallNoteSeen: { front_squat: '140x5' } } });
  check('stall note: once answered at these numbers it stays away', st.length === 0, st);
  const sq = (date) => ({ ...fs(date, 195, 5, 'build', [4, 6]), sets: fs(date, 195, 5, 'build', [4, 6]).sets.map(x => ({ ...x, exerciseId: 'back_squat' })) });
  st = stalledLifts({ sessions: [sq('2026-12-01'), sq('2026-12-08'), sq('2026-12-15')], targets: { back_squat: { weight: 195, reps: 5 } }, plan, rules, settings });
  check('stall note: back squat (4-6) offers one rep fewer, 195 x 4', st.length === 1 && st[0].offer.weight === 195 && st[0].offer.reps === 4, st);
  const ss = [{ endedAt: '2026-11-24T23:53:55.873Z', sets: [{ exerciseId: 'curl', done: true }] }];
  check('coach change based on the latest session applies', !staleAdjustment({ exerciseId: 'curl', weight: 60, basedOn: '2026-11-24T23:53:55.873Z' }, ss));
  check('coach change older than a saved session of that lift is left out', staleAdjustment({ exerciseId: 'curl', weight: 60, basedOn: '2026-11-20T00:00:00Z' }, ss));
  check('coach change with no basedOn applies as before; another lift\'s session does not count', !staleAdjustment({ exerciseId: 'curl', weight: 60 }, ss) && !staleAdjustment({ exerciseId: 'rdl', weight: 200, basedOn: '2026-11-20T00:00:00Z' }, ss));
  const off = JSON.parse(JSON.stringify(rules)); off.accessoryJump.on = false; off.lastSetRating.unratedHeavierFollows = false; off.lastSetRating.beatPlan = false; delete off.progressBias;
  const o1 = applyProgression({ session: mkSession(3, [1, 2, 3].map(() => ws('curl', 30, 12, 9, [10, 12]))), targets: { curl: { weight: 30, reps: 12 } }, rules: off, plan, settings }).targets.curl;
  const o2 = applyProgression({ session: mkSession(3, [1, 2, 3].map(() => ws('curl', 60, 10, 9, [10, 12], U))), targets: { curl: { weight: 50, reps: 10 } }, rules: off, plan, settings }).targets.curl;
  check('switched off, both rules go back to v1.18.14 (40 x 10; unrated holds at 50)', o1.weight === 40 && o1.reps === 10 && o2.weight === 50, [o1, o2]);
}

{
  console.log('\nv1.18.16: Easy and extra reps on main lifts (rules mainLiftTest.weekly.bigStep)');
  const go = (id, t, sets, range, week = 3) => applyProgression({ session: mkSession(week, sets.map(([w, r, e, x]) => ws(id, w, r, e, range, x))), targets: { [id]: { stall: 0, ...t } }, rules, plan, settings }).targets[id];
  const SQ = { weight: 195, reps: 5 }, R = [4, 6];
  let t = go('back_squat', SQ, [[195, 5, 8], [195, 5, 8], [195, 5, 8]], R);
  check('all Solid: one step (200 x 5)', t.weight === 200 && t.reps === 5, t);
  t = go('back_squat', SQ, [[195, 5, 6], [195, 5, 6], [195, 5, 6]], R);
  check('all Easy: two steps (205 x 5)', t.weight === 205 && t.reps === 5, t);
  t = go('back_squat', SQ, [[195, 5, 6], [195, 5, 6], [195, 5, 8]], R);
  check('Easy, Easy, Solid: one step (200)', t.weight === 200, t);
  t = go('back_squat', SQ, [[195, 5, 8], [195, 5, 8], [195, 7, 8]], R);
  check('last set 2 over the reps at Solid: two steps (205 x 5)', t.weight === 205 && t.reps === 5, t);
  t = go('back_squat', SQ, [[195, 7, 8], [195, 7, 8], [195, 6, 8]], R);
  check('last set only 1 over: one step (200)', t.weight === 200, t);
  t = go('back_squat', SQ, [[195, 7, 8], [195, 7, 8], [195, 7, 10]], R);
  check('extra reps but last set Maxed: holds, reps stay 5 (was 6)', t.weight === 195 && t.reps === 5, t);
  t = go('back_squat', SQ, [[205, 5, 6], [205, 5, 6], [205, 5, 6]], R);
  check('heavier than the target, all Easy: follows and takes two steps (215 x 5)', t.weight === 215 && t.reps === 5, t);
  t = go('back_squat', SQ, [[205, 7, 9], [205, 7, 9], [205, 7, 9]], R);
  check('heavier, Hard, extra reps: v1.28.2 the extra reps make Hard count as Solid, one step from 205 (210 x 5), never two', t.weight === 210 && t.reps === 5, t);
  t = go('back_squat', SQ, [[205, 5, 9], [205, 5, 9], [205, 5, 9]], R);
  check('heavier, Hard, no extra reps: follows the weight, reps stay 5', t.weight === 205 && t.reps === 5, t);
  t = go('strict_press', { weight: 95, reps: 5 }, [[95, 5, 6], [95, 5, 6], [95, 5, 6], [95, 5, 6]], R);
  check('strict press all Easy: 105 x 5', t.weight === 105 && t.reps === 5, t);
  t = go('back_squat', SQ, [[195, 5, 6, { unconfirmed: true }], [195, 5, 6, { unconfirmed: true }], [195, 5, 6]], R);
  check('earlier sets unrated, last set Easy: the last set stands, two steps (205)', t.weight === 205, t);
  t = go('back_squat', { weight: 210, reps: 3 }, [[210, 5, 8], [210, 5, 8], [210, 5, 8]], [3, 5], 9);
  check('heavy weeks: 210 x 5 on a 210 x 3 target at Solid: two steps, reps stay 3 (220 x 3)', t.weight === 220 && t.reps === 3, t);
  t = go('rdl', { weight: 195, reps: 7 }, [[195, 7, 6], [195, 7, 6], [195, 7, 6]], [6, 8]);
  check('accessories are not on this rule (RDL Easy: one step, 200 x 6)', t.weight === 200 && t.reps === 6, t);
  const off = JSON.parse(JSON.stringify(rules)); delete off.mainLiftTest.weekly.bigStep;
  const o = applyProgression({ session: mkSession(3, [1, 2, 3].map(() => ws('back_squat', 195, 5, 6, R))), targets: { back_squat: { ...SQ, stall: 0 } }, rules: off, plan, settings }).targets.back_squat;
  check('without bigStep: one step as before (200)', o.weight === 200, o);
}

{
  console.log('\nv1.28.2: a Hard set past the reps asked counts as Solid (rules mainLiftTest.weekly.extraRepCredit)');
  const U = { unconfirmed: true };
  const run = (id, t, sets, range, week = 4, r = rules) => applyProgression({ session: mkSession(week, sets.map(([w, rp, e, x]) => ws(id, w, rp, e, range, x))), targets: { [id]: { stall: 0, ...t } }, rules: r, plan, settings });
  const P = { weight: 95, reps: 5 }, R = [4, 6];
  let r = run('strict_press', P, [[95, 5, 8], [95, 6, 8], [95, 6, 9], [95, 5, 8, U]], R);
  check('his Dec 9 press (5 Solid, 6 Solid, 6 Hard, 5 unrated): 100 x 5, and the line says why', r.targets.strict_press.weight === 100 && r.targets.strict_press.reps === 5 && r.lines[0].credited && /counts as Solid/.test(r.lines[0].text), [r.targets.strict_press, r.lines[0].text]);
  r = run('strict_press', P, [[95, 5, 9], [95, 5, 9], [95, 5, 9], [95, 5, 8]], R);
  check('Hard at exactly the reps asked is not credited (his Nov 25 press); v1.28.3 hardStep adds a rep (95 x 6)', r.targets.strict_press.weight === 95 && r.targets.strict_press.reps === 6 && !r.lines[0].credited, r.targets.strict_press);
  r = run('strict_press', P, [[95, 5, 8], [95, 6, 8], [95, 6, 9], [95, 5, 9]], R);
  check('one Hard set with extra reps and another Hard at 5: holds', r.targets.strict_press.weight === 95, r.targets.strict_press);
  r = run('strict_press', P, [[95, 5, 8], [95, 7, 10], [95, 5, 8], [95, 5, 8]], R);
  check('Maxed still holds, even 2 reps over', r.targets.strict_press.weight === 95 && r.targets.strict_press.reps === 5, r.targets.strict_press);
  r = run('strict_press', P, [[95, 6, 9], [95, 6, 9], [95, 6, 9], [95, 7, 9]], R);
  check('Hard with 2 extra on the last set: one step only (100), the double step needs Solid or Easy', r.targets.strict_press.weight === 100 && r.targets.strict_press.reps === 5, r.targets.strict_press);
  r = run('weighted_pullup', { weight: 30, reps: 5 }, [[30, 5, 8], [30, 6, 9], [30, 5, 8], [30, 5, 8]], R);
  check('pull-up: +30 x 5, 6 at Hard, 5, 5 -> +35 x 5', r.targets.weighted_pullup.weight === 35 && r.targets.weighted_pullup.reps === 5, r.targets.weighted_pullup);
  r = run('weighted_pullup', { weight: 30, reps: 5 }, [[30, 5, 8, U], [30, 5, 8, U], [30, 5, 9], [30, 5, 8, U]], R);
  check('his Dec 9 pull-ups (5 x 4, set 3 Hard, the rest unrated): v1.28.5 counts the unrated sets as Hard, +35 x 5 (they held before)', r.targets.weighted_pullup.weight === 35 && r.targets.weighted_pullup.reps === 5, r.targets.weighted_pullup);
  r = run('weighted_pullup', { weight: 30, reps: 5 }, [[30, 5, 8, U], [30, 5, 8, U], [30, 5, 9], [30, 5, 8, U]], R, 4, rulesNoBias);
  check('... with progressBias off they still hold at +30 x 5', r.targets.weighted_pullup.weight === 30 && r.targets.weighted_pullup.reps === 5, r.targets.weighted_pullup);
  r = run('weighted_pullup', { weight: 30, reps: 5 }, [[30, 6, 9], [30, 6, 9], [30, 4, 8], [30, 5, 8]], R);
  check('a missed rep still holds and counts one flat session', r.targets.weighted_pullup.weight === 30 && r.targets.weighted_pullup.stall === 1, r.targets.weighted_pullup);
  r = run('back_squat', { weight: 225, reps: 3, heavyStart: { week: 8, from: { weight: 215, reps: 5 } } }, [[225, 4, 9], [225, 4, 9], [225, 4, 9]], [3, 5], 9);
  check('heavy weeks: 4 at Hard on a 3-rep target counts as Solid (225 x 3 -> 230 x 3)', r.targets.back_squat.weight === 230 && r.targets.back_squat.reps === 3, r.targets.back_squat);
  const off = JSON.parse(JSON.stringify(rules)); delete off.mainLiftTest.weekly.extraRepCredit;
  const acc = [['rdl', { weight: 195, reps: 7 }, [[195, 8, 9], [195, 8, 9], [195, 8, 9]], [6, 8]], ['curl', { weight: 60, reps: 10 }, [[60, 11, 9], [60, 11, 9], [60, 11, 9]], [10, 12]], ['incline_db_press', { weight: 120, reps: 7 }, [[120, 8, 9], [120, 8, 9], [120, 8, 9]], [6, 10]]];
  check('accessories are not on this rule: same result with and without it', acc.every(([id, t, sets, rr]) => JSON.stringify(run(id, t, sets, rr).targets[id]) === JSON.stringify(run(id, t, sets, rr, 4, off).targets[id])));
  r = run('strict_press', P, [[95, 5, 8], [95, 6, 8], [95, 6, 9], [95, 5, 8, U]], R, 4, off);
  check('without extraRepCredit: the Dec 9 press is a Hard day, so v1.28.3 adds a rep (95 x 6)', r.targets.strict_press.weight === 95 && r.targets.strict_press.reps === 6, r.targets.strict_press);
  delete off.mainLiftTest.weekly.hardStep;
  r = run('strict_press', P, [[95, 5, 8], [95, 6, 8], [95, 6, 9], [95, 5, 8, U]], R, 4, off);
  check('without extraRepCredit and hardStep: the Dec 9 press holds at 95 x 5 as before', r.targets.strict_press.weight === 95 && r.targets.strict_press.reps === 5, r.targets.strict_press);

  // the one-time pass, on his real Dec 9 Lift 2 as saved (press and pull-up sets, targets going in)
  const { upgrade1282 } = await import('../js/upgrade.js');
  const dec9 = { ...mkSession(4, [ws('strict_press', 95, 5, 8, R, { target: P, edited: true }), ws('weighted_pullup', 30, 5, 8, R, { target: { weight: 30, reps: 5 }, ...U }), ws('strict_press', 95, 6, 8, R, { target: P, edited: true }), ws('weighted_pullup', 30, 5, 8, R, { target: { weight: 30, reps: 5 }, ...U }), ws('strict_press', 95, 6, 9, R, { target: P }), ws('weighted_pullup', 30, 5, 9, R, { target: { weight: 30, reps: 5 }, edited: true }), ws('strict_press', 95, 5, 8, R, { target: P, ...U }), ws('weighted_pullup', 30, 5, 8, R, { target: { weight: 30, reps: 5 }, ...U })]), id: 'ses_mxh3neaz_amx1m', date: '2026-12-09', startedAt: '2026-12-10T04:14:08.345Z', endedAt: '2026-12-10T05:11:22.666Z', targetsBefore: { strict_press: { weight: 95, reps: 5, stall: 0 }, weighted_pullup: { weight: 30, reps: 5, stall: 0 } }, whatChanged: [{ exerciseId: 'strict_press', text: 'Strict press: 4 x 5/6/6/5 at 95 lb, a set was Hard or Maxed. Same target next time.', verdict: 'hold' }, { exerciseId: 'weighted_pullup', text: 'old', verdict: 'hold' }] };
  const tg = { strict_press: { weight: 95, reps: 5, stall: 0, source: 'engine', updated: '2026-12-10T05:11:22.666Z', sessionId: 'ses_mxh3neaz_amx1m', bestE1rm: 115 }, weighted_pullup: { weight: 30, reps: 5, stall: 0, source: 'coach', updated: '2026-11-25T22:06:57.911Z' } };
  const snap = JSON.stringify([dec9, tg]);
  const up = upgrade1282({ targets: tg, sessions: [dec9], rules, plan, settings });
  const pl = up.sessions[0] && up.sessions[0].whatChanged.find(x => x.exerciseId === 'strict_press');
  check('upgrade 1.28.2: his press moves to 100 x 5, pull-ups stay +30 x 5, the session line says why', up.targets.strict_press.weight === 100 && up.targets.strict_press.reps === 5 && up.targets.weighted_pullup.weight === 30 && up.targets.weighted_pullup.reps === 5 && up.zeroed === 1 && pl && /counts as Solid/.test(pl.text) && up.targets.strict_press.bestE1rm === 115, [up.targets.strict_press, up.lifts, pl && pl.text]);
  const again = upgrade1282({ targets: up.targets, sessions: [up.sessions[0]], rules, plan, settings });
  check('upgrade 1.28.2: the input is not changed and a second run changes nothing', JSON.stringify([dec9, tg]) === snap && again.zeroed === 0, again.lifts);
  const mine = upgrade1282({ targets: { ...tg, strict_press: { ...tg.strict_press, weight: 95, reps: 4, source: 'you', updated: '2026-12-11T16:00:00Z' } }, sessions: [dec9], rules, plan, settings });
  check('upgrade 1.28.2: "Try 4 reps" picked on the Holding steady card is his own target and stays (95 x 4)', mine.zeroed === 0 && mine.targets.strict_press.weight === 95 && mine.targets.strict_press.reps === 4, mine.targets.strict_press);
}

{
  console.log('\nv1.28.3: after a Hard day, a rep or 5 lb, whichever is the smaller step (rules mainLiftTest.weekly.hardStep)');
  const U = { unconfirmed: true };
  const run = (id, t, sets, range, o = {}) => applyProgression({ session: mkSession(o.week || 4, sets.map(([w, rp, e, x]) => ws(id, w, rp, e, range, x))), targets: { [id]: { stall: 0, ...t } }, rules: o.rules || rules, plan, settings: o.settings || settings });
  const T = (r, id) => r.targets[id];
  const R46 = [4, 6];
  let r = run('strict_press', { weight: 100, reps: 5 }, [[100, 5, 8], [100, 5, 9], [100, 5, 8], [100, 5, 8]], R46);
  check('press 100 x 5 with a Hard set: 5 lb is 5% of 100, so one more rep (100 x 6), and the line says why', T(r, 'strict_press').weight === 100 && T(r, 'strict_press').reps === 6 && T(r, 'strict_press').stall === 0 && r.lines[0].verdict === 'up' && /5 lb is 5% of the weight you move, more than one rep's worth/.test(r.lines[0].text), [T(r, 'strict_press'), r.lines[0].text]);
  r = run('strict_press', { weight: 100, reps: 6 }, [[100, 6, 8], [100, 6, 8], [100, 6, 8], [100, 6, 8]], R46);
  check('then 100 x 6 at Solid: 105 x 5', T(r, 'strict_press').weight === 105 && T(r, 'strict_press').reps === 5, T(r, 'strict_press'));
  r = run('strict_press', { weight: 100, reps: 6 }, [[100, 6, 8], [100, 6, 9], [100, 6, 8], [100, 6, 8]], R46);
  check('100 x 6 with a Hard set: 6 is the most this rule adds, so it holds there (not flat)', T(r, 'strict_press').weight === 100 && T(r, 'strict_press').reps === 6 && T(r, 'strict_press').stall === 0 && r.lines[0].verdict === 'hold' && /most reps/.test(r.lines[0].text), [T(r, 'strict_press'), r.lines[0].text]);
  r = run('strict_press', { weight: 100, reps: 6 }, [[100, 6, 8], [100, 7, 9], [100, 6, 8], [100, 6, 8]], R46);
  check('100 x 6 with a Hard set of 7: the extra rep makes it Solid (v1.28.2), 105 x 5', T(r, 'strict_press').weight === 105 && T(r, 'strict_press').reps === 5, T(r, 'strict_press'));
  r = run('strict_press', { weight: 100, reps: 6, stall: 1 }, [[100, 6, 8], [100, 6, 9], [100, 5, 9], [100, 5, 9]], R46);
  check('100 x 6 asked, 6, 6, 5, 5 done: working on the extra rep, holds 100 x 6 and the count stays 1 (not flat)', T(r, 'strict_press').weight === 100 && T(r, 'strict_press').reps === 6 && T(r, 'strict_press').stall === 1 && /does not count toward a reset/.test(r.lines[0].text), [T(r, 'strict_press'), r.lines[0].text]);
  r = run('strict_press', { weight: 100, reps: 6 }, [[100, 6, 8], [100, 6, 9], [100, 5, 9], [100, 4, 10]], R46);
  check('100 x 6 asked, a set of 4: a real miss, holds and counts flat (1)', T(r, 'strict_press').weight === 100 && T(r, 'strict_press').reps === 6 && T(r, 'strict_press').stall === 1, T(r, 'strict_press'));
  r = run('strict_press', { weight: 100, reps: 5 }, [[100, 5, 8], [100, 5, 10], [100, 5, 8], [100, 5, 8]], R46);
  check('a Maxed set that made the reps still holds, not flat', T(r, 'strict_press').weight === 100 && T(r, 'strict_press').reps === 5 && T(r, 'strict_press').stall === 0, T(r, 'strict_press'));
  r = run('strict_press', { weight: 100, reps: 5 }, [[100, 5, 9], [100, 5, 9], [100, 4, 9], [100, 5, 9]], R46);
  check('a missed rep on a Hard day still holds and counts flat', T(r, 'strict_press').weight === 100 && T(r, 'strict_press').reps === 5 && T(r, 'strict_press').stall === 1, T(r, 'strict_press'));
  r = run('strict_press', { weight: 100, reps: 5 }, [[100, 5, 9], [100, 5, 9], [100, 5, 9], [100, 5, 8, U]], R46);
  check('an unrated last set counts as Hard (v1.28.5): 5 lb is 5% of 100, so a rep (100 x 6)', T(r, 'strict_press').weight === 100 && T(r, 'strict_press').reps === 6, T(r, 'strict_press'));
  r = run('back_squat', { weight: 200, reps: 5 }, [[200, 5, 8], [200, 5, 9], [200, 5, 9]], R46);
  check('squat 200 x 5 with Hard sets: 5 lb is 2.5%, so 205 x 5 (no double step)', T(r, 'back_squat').weight === 205 && T(r, 'back_squat').reps === 5 && /5 lb is only 2.5% of the weight you move, less than one rep's worth/.test(r.lines[0].text), [T(r, 'back_squat'), r.lines[0].text]);
  r = run('back_squat', { weight: 200, reps: 4 }, [[200, 4, 9], [200, 4, 9], [200, 4, 9]], R46);
  check('squat at 4 reps (a Try 4 reps pick) with a Hard set: the rep comes back first (200 x 5)', T(r, 'back_squat').weight === 200 && T(r, 'back_squat').reps === 5, T(r, 'back_squat'));
  r = run('weighted_pullup', { weight: 30, reps: 5 }, [[30, 5, 8], [30, 5, 8], [30, 5, 9], [30, 5, 8]], R46);
  check('pull-up +30 at 165 lb bodyweight: 5 lb is 2.6% of 195, so +35 x 5', T(r, 'weighted_pullup').weight === 35 && T(r, 'weighted_pullup').reps === 5, T(r, 'weighted_pullup'));
  r = run('weighted_pullup', { weight: 30, reps: 5 }, [[30, 5, 8], [30, 5, 8], [30, 5, 9], [30, 5, 8]], R46, { settings: { ...settings, bodyweightLb: 120 } });
  check('pull-up +30 at 120 lb bodyweight: 5 lb is 3.3% of 150, so a rep (+30 x 6)', T(r, 'weighted_pullup').weight === 30 && T(r, 'weighted_pullup').reps === 6, T(r, 'weighted_pullup'));
  r = run('front_squat', { weight: 155, reps: 5 }, [[155, 5, 8], [155, 5, 9], [155, 5, 8]], [5, 6]);
  check('front squat 155 (5 lb is 3.2%): a rep, 155 x 6', T(r, 'front_squat').weight === 155 && T(r, 'front_squat').reps === 6, T(r, 'front_squat'));
  r = run('front_squat', { weight: 170, reps: 5 }, [[170, 5, 8], [170, 5, 9], [170, 5, 8]], [5, 6]);
  check('front squat 170 (2.9%): 175 x 5', T(r, 'front_squat').weight === 175 && T(r, 'front_squat').reps === 5, T(r, 'front_squat'));
  r = run('push_press', { weight: 110, reps: 5 }, [[110, 5, 8], [110, 5, 9], [110, 5, 8]], [3, 5]);
  check('push press 110 x 5 (4.5%): its range tops out at 5, so a Hard day still holds', T(r, 'push_press').weight === 110 && T(r, 'push_press').reps === 5 && T(r, 'push_press').stall === 0, T(r, 'push_press'));
  r = run('back_squat', { weight: 225, reps: 3, heavyStart: { week: 8, from: { weight: 215, reps: 5 } } }, [[225, 3, 9], [225, 3, 9], [225, 3, 8]], [3, 5], { week: 9 });
  check('heavy weeks, squat 225 x 3 Hard: 230 x 3', T(r, 'back_squat').weight === 230 && T(r, 'back_squat').reps === 3, T(r, 'back_squat'));
  r = run('strict_press', { weight: 110, reps: 3, heavyStart: { week: 8, from: { weight: 105, reps: 5 } } }, [[110, 3, 9], [110, 3, 8], [110, 3, 8], [110, 3, 8]], [3, 5], { week: 9 });
  check('heavy weeks, press 110 x 3 Hard: a rep (110 x 4), then Solid at 4 steps back to 3', T(r, 'strict_press').weight === 110 && T(r, 'strict_press').reps === 4, T(r, 'strict_press'));
  r = run('strict_press', { weight: 110, reps: 4, heavyStart: { week: 8, from: { weight: 105, reps: 5 } } }, [[110, 4, 8], [110, 4, 8], [110, 4, 8], [110, 4, 8]], [3, 5], { week: 10 });
  check('... 110 x 4 Solid in the heavy weeks: 115 x 3', T(r, 'strict_press').weight === 115 && T(r, 'strict_press').reps === 3, T(r, 'strict_press'));
  r = run('rdl', { weight: 195, reps: 7 }, [[195, 7, 9], [195, 7, 9], [195, 7, 9]], [6, 8]);
  const offH = JSON.parse(JSON.stringify(rules)); delete offH.mainLiftTest.weekly.hardStep;
  const r2 = run('rdl', { weight: 195, reps: 7 }, [[195, 7, 9], [195, 7, 9], [195, 7, 9]], [6, 8], { rules: offH });
  check('accessories are not on this rule (RDL the same with and without)', JSON.stringify(T(r, 'rdl')) === JSON.stringify(T(r2, 'rdl')), [T(r, 'rdl'), T(r2, 'rdl')]);
  r = run('strict_press', { weight: 100, reps: 5 }, [[100, 5, 8], [100, 5, 9], [100, 5, 8], [100, 5, 8]], R46, { rules: offH });
  check('without hardStep: a Hard day holds as before', T(r, 'strict_press').weight === 100 && T(r, 'strict_press').reps === 5, T(r, 'strict_press'));
}

{
  console.log('\nv1.20: Nutrition tab (protein)');
  const foods = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url)));
  const C = foods.check;
  check('settings goal is 160 g (Cameron, Nov 25)', settings.proteinGoalG === 160, settings.proteinGoalG);
  const byId = Object.fromEntries(foods.foods.map(f => [f.id, f]));
  check('starting buttons from his photo and message: whey 24, Oikos 15, Pure Protein 20, think! 20, FitCrunch 16, Chomps 10',
    byId.whey.g === 24 && byId.oikos.g === 15 && byId.pure_protein.g === 20 && byId.think_bar.g === 20 && byId.fitcrunch.g === 16 && byId.chomps.g === 10);
  check('chicken and turkey are a serving of ½ lb (half his 1 lb pack), canned chicken and rice listed, all est. ones flagged as estimates',
    byId.chicken.qty === 0.5 && byId.turkey.qty === 0.5 && byId.canned_chicken && byId.rice && ['chicken', 'turkey', 'canned_chicken', 'rice'].every(id => byId[id].source === 'estimate'));
  check('every starting button passes its own number check', foods.foods.every(f => checkFood(f, C).ok), foods.foods.filter(f => !checkFood(f, C).ok).map(f => f.id));
  check('ids are unique', new Set(foods.foods.map(f => f.id)).size === foods.foods.length);
  const e = (id, date, at, servings = 1) => makeEntry(byId[id], { id: `${id}-${at}`, date, at, servings });
  const log = [
    e('whey', '2026-11-25', '2026-11-25T14:00:00.000Z', 2),
    e('chicken', '2026-11-25', '2026-11-25T19:00:00.000Z', 1),
    e('oikos', '2026-11-25', '2026-11-25T16:00:00.000Z', 1),
    e('chomps', '2026-11-24', '2026-11-24T20:00:00.000Z', 1.5),
    makeEntry({ name: 'Eggs', g: 18 }, { id: 'o1', date: '2026-11-23', at: '2026-11-23T13:00:00.000Z', servings: 1 })
  ];
  check('an entry is protein x servings: 2 scoops = 48 g, 1.5 sticks = 15 g', entryG(log[0]) === 48 && entryG(log[3]) === 15);
  check('day total Nov 25 = 48 + 50 + 15 = 113', dayTotal(log, '2026-11-25') === 113, dayTotal(log, '2026-11-25'));
  check('day list is in time order', dayEntries(log, '2026-11-25').map(x => x.foodId).join() === 'whey,oikos,chicken');
  check('Other entry keeps its name and has no food id', log[4].foodId === null && log[4].name === 'Eggs' && dayTotal(log, '2026-11-23') === 18);
  const days = lastDays(log, '2026-11-25', 160, 7);
  check('last 7 days end today, oldest first, with totals and logged days', days.length === 7 && days[0].date === '2026-11-19' && days[6].date === '2026-11-25' && days[6].total === 113 && days[5].total === 15 && days.filter(d => d.logged).length === 3, days);
  check('a day at the goal counts as hit, under it does not', lastDays([e('chicken', '2026-11-25', 'a', 3.2)], '2026-11-25', 160, 1)[0].hit === true && days[6].hit === false);
  check('addDays crosses months (Dec 1 - 1 = Nov 30)', addDays('2026-12-01', -1) === '2026-11-30' && addDays('2026-11-30', 1) === '2026-12-01');
  check('amounts in words: ½ lb, 1 lb, 1½ bars, 1 scoop, 3 sticks',
    amountText(byId.chicken, 1) === '½ lb' && amountText(byId.chicken, 2) === '1 lb' && amountText(byId.pure_protein, 1.5) === '1½ bars' && amountText(byId.whey, 1) === '1 scoop' && amountText(byId.chomps, 3) === '3 sticks',
    [amountText(byId.chicken, 1), amountText(byId.chicken, 2), amountText(byId.pure_protein, 1.5)]);
  check('fmtQty: ¼ ½ ¾ 1½ 2', ['¼', '½', '¾', '1½', '2'].join() === [0.25, 0.5, 0.75, 1.5, 2].map(fmtQty).join(), [0.25, 0.5, 0.75, 1.5, 2].map(fmtQty));
  // Cameron's rule (Nov 19): a number that looks wrong is held for a look
  check('protein check refuses blank, text, 0, below 0 and over 300 g', ['', 'abc', 0, -5, 301].every(v => checkProtein(v, C).refuse));
  check('protein check asks Save anyway over 120 g at once, over 80 g for one serving', checkProtein(130, C).warn && checkProtein(90, C, 'serving').warn && checkProtein(90, C).ok && checkProtein(40, C, 'serving').ok);
  check('a food needs a name and a serving above 0', checkFood({ name: '', g: 20, qty: 1 }, C).refuse && checkFood({ name: 'Bar', g: 20, qty: 0 }, C).refuse && checkFood({ name: 'Bar', g: 20, qty: 1 }, C).ok);
  const tap = e('whey', '2026-11-25', '2026-11-25T20:00:00.000Z');
  check('the same food again inside a minute is a likely double tap', !!recentRepeat([tap], 'whey', '2026-11-25T20:00:40.000Z', C) && !recentRepeat([tap], 'whey', '2026-11-25T20:01:30.000Z', C) && !recentRepeat([tap], 'oikos', '2026-11-25T20:00:10.000Z', C));
  const fixed = applyFoodEdit(log, { ...byId.whey, g: 25 }, '2026-11-25');
  check('a fixed label changes today\'s entries of that food only (48 -> 50), other foods and days unchanged', entryG(fixed[0]) === 50 && entryG(fixed[1]) === 50 && fixed[3] === log[3]);
  const mine = foodsList(null, foods);
  check('no saved buttons: the starting list (a copy)', mine.length === foods.foods.length && mine[0] !== foods.foods[0]);
  check('saved buttons win over the starting list', foodsList([{ id: 'x', name: 'X', g: 5 }], foods).length === 1);
  check('a new button gets a unique id', foodId('Cottage cheese', mine) === 'cottage_cheese' && foodId('Whey', [{ id: 'whey' }]) === 'whey_2');
  const pr = progressOf(113, 160);
  check('progress: 113 of 160 = 71%, 47 to go; 170 is hit, 100% wide', pr.pct === 71 && pr.left === 47 && !pr.hit && progressOf(170, 160).hit && progressOf(170, 160).pct === 100, pr);

  console.log('\nv1.20.2: food from the computer, applied by the phone');
  const pc = makeEntry(byId.chicken, { date: '2026-11-25', at: '2026-11-25T23:00:00.000Z', servings: 1, id: 'pc1' });
  const steps = [
    { id: 'o1', type: 'add', entry: pc },
    { id: 'o2', type: 'set', entryId: log[0].id, servings: 1 },
    { id: 'o3', type: 'remove', entryId: log[3].id }
  ];
  const r1 = applyFoodOps(log, steps);
  check('add, change and delete apply in order (113 - 24 + 50 = 139 on Nov 25)', r1.applied.join() === 'o1,o2,o3' && dayTotal(r1.log, '2026-11-25') === 139 && r1.log.length === log.length, [dayTotal(r1.log, '2026-11-25'), r1.applied]);
  check('the added entry is marked as from the computer, and the old log is not changed', r1.log.find(x => x.id === 'pc1').fromComputer === true && log.length === 5 && log[0].servings === 2);
  const r2 = applyFoodOps(r1.log, steps.slice(0, 2));
  check('applying the same steps again changes nothing (no double chicken)', dayTotal(r2.log, '2026-11-25') === 139 && r2.log.filter(x => x.id === 'pc1').length === 1);
  const r3 = applyFoodOps(log, [{ id: 'a', type: 'add', entry: pc }, { id: 'b', type: 'remove', entryId: 'pc1' }]);
  check('added then deleted on the computer: nothing lands', !r3.log.some(x => x.id === 'pc1') && r3.applied.length === 2);
  const badSteps = [
    { id: 'x1', type: 'add', entry: { ...pc, id: 'big', g: 400 } },
    { id: 'x2', type: 'add', entry: { ...pc, id: 'neg', servings: -1 } },
    { id: 'x3', type: 'add', entry: { ...pc, id: 'nodate', date: 'today' } },
    { id: 'x4', type: 'set', entryId: log[0].id, g: 0 },
    { id: 'x5', type: 'eat', entryId: log[0].id },
    { id: 'x6', type: 'add', entry: { ...pc, id: 'many', servings: 8 } }
  ];
  const r4 = applyFoodOps(log, badSteps);
  check('steps with numbers that cannot be right are left out (400 g, -1 servings, no date, 0 g, unknown, 8 x 50 g)', r4.bad.join() === 'x1,x2,x3,x4,x5,x6' && r4.applied.length === 0 && dayTotal(r4.log, '2026-11-25') === 113, r4.bad);
  check('a step needs an id', !validFoodOp({ type: 'remove', entryId: 'a' }) && validFoodOp({ id: 'z', type: 'remove', entryId: 'a' }));
}

{
  console.log('\nv1.21.0: workout 5 tweaks (beat the plan, faster ramp-ups, no set-up tap on quick lifts, slow lifts, Engine)');
  const U = { unconfirmed: true };
  const go = (id, t, sets, range, week = 3) => applyProgression({ session: mkSession(week, sets.map(([w, r, e, x]) => ws(id, w, r, e, range, x))), targets: { [id]: { stall: 0, ...t } }, rules, plan, settings });
  // his Nov 25 row: target 55 x 8; 55 x 8 rated Easy, then 60 x 8 twice that the timer logged (guess Solid)
  let r = go('cs_row', { weight: 55, reps: 8 }, [[55, 8, 6], [60, 8, 8, U], [60, 8, 8, U]], [8, 10]);
  let l = r.lines.find(x => x.exerciseId === 'cs_row');
  check('his Nov 25 row (55 x 8, 60 x 8, 60 x 8, last unrated): beat the plan, so 60 x 10 next time, not 55 x 8', r.targets.cs_row.weight === 60 && r.targets.cs_row.reps === 10 && l.beat === true && /You beat the plan/.test(l.text), [r.targets.cs_row, l.text]);
  r = go('incline_curl', { weight: 40, reps: 8 }, [[50, 8, 6], [50, 8, 9, U], [50, 8, 9, U]], [8, 12]);
  check('his Nov 25 incline curl (40 asked, 50 x 8 on every set; the finisher guess is Hard): 50 x 9', r.targets.incline_curl.weight === 50 && r.targets.incline_curl.reps === 9, r.targets.incline_curl);
  r = go('lateral_raise', { weight: 30, reps: 12 }, [[30, 14, 9, U], [30, 14, 9, U], [30, 14, 9, U]], [12, 15]);
  check('more reps than asked at the same weight, all unrated: counts too (30 x 14 -> 30 x 15)', r.targets.lateral_raise.weight === 30 && r.targets.lateral_raise.reps === 15, r.targets.lateral_raise);
  r = go('lateral_raise', { weight: 30, reps: 12 }, [[30, 12, 9, U], [30, 12, 9, U], [30, 12, 9, U]], [12, 15]);
  check('exactly the plan, all unrated: not a beat; v1.28.5 counts it as Hard, one rep (30 x 13)', r.targets.lateral_raise.weight === 30 && r.targets.lateral_raise.reps === 13 && !r.lines[0].beat && r.lines[0].assumed, r.targets.lateral_raise);
  r = go('cs_row', { weight: 55, reps: 8 }, [[60, 8, 8, U], [60, 8, 8, U], [60, 7, 8, U]], [8, 10]);
  check('one set short of the target reps: not a beat; counted as Hard it follows the 60 he used at 7 + 1 reps (60 x 8)', r.targets.cs_row.weight === 60 && r.targets.cs_row.reps === 8 && !r.lines[0].beat, r.targets.cs_row);
  r = go('cs_row', { weight: 55, reps: 8 }, [[60, 8, 8, U], [60, 8, 8, U], [null, null, null, { done: false, skipped: true }]], [8, 10]);
  check('a planned set skipped (2 of 3 done): not a beat (counted as Hard: 60, one rep, as a rated Hard set would)', r.targets.cs_row.weight === 60 && r.targets.cs_row.reps === 9 && !r.lines[0].beat, r.targets.cs_row);
  r = go('back_squat', { weight: 185, reps: 5 }, [[195, 5, 8, U], [195, 5, 8, U], [195, 5, 8, U]], [4, 6]);
  check('main lift done heavier, last set unrated (guess Solid): steps up from what he did, 200 x 5', r.targets.back_squat.weight === 200 && r.targets.back_squat.reps === 5 && r.targets.back_squat.stall === 0, r.targets.back_squat);
  r = go('back_squat', { weight: 185, reps: 5 }, [[195, 5, 9], [195, 5, 9], [195, 5, 8, U]], [4, 6]);
  check('main lift done heavier with sets he rated Hard: the weight he used, no step (195 x 5)', r.targets.back_squat.weight === 195 && r.targets.back_squat.reps === 5, r.targets.back_squat);
  r = go('cs_row', { weight: 55, reps: 8 }, [[60, 8, 9], [60, 8, 9], [60, 8, 9]], [8, 10]);
  check('last set rated: the normal rule, no beat note (60 x 9 on Hard)', r.targets.cs_row.weight === 60 && r.targets.cs_row.reps === 9 && !r.lines[0].beat, r.targets.cs_row);
  const offB = JSON.parse(JSON.stringify(rules)); offB.lastSetRating.beatPlan = false; delete offB.progressBias;
  const o = applyProgression({ session: mkSession(3, [ws('cs_row', 55, 8, 6, [8, 10]), ws('cs_row', 60, 8, 8, [8, 10], U), ws('cs_row', 60, 8, 8, [8, 10], U)]), targets: { cs_row: { weight: 55, reps: 8 } }, rules: offB, plan, settings }).targets.cs_row;
  check('beatPlan false: back to holding at 55 x 8', o.weight === 55 && o.reps === 8, o);

  // the one-time pass over saved sessions
  const { upgrade1210 } = await import('../js/upgrade.js');
  const rec = { ...mkSession(2, [ws('cs_row', 55, 8, 6, [8, 10], { target: { weight: 55, reps: 8 } }), ws('cs_row', 60, 8, 8, [8, 10], U), ws('cs_row', 60, 8, 8, [8, 10], U), ws('curl', 60, 10, 9, [10, 12], U), ws('curl', 60, 10, 9, [10, 12], U), ws('curl', 60, 10, 9, [10, 12], U)]), id: 'nov25', startedAt: '2026-11-26T00:10:00Z', endedAt: '2026-11-26T01:13:00Z', targetsBefore: { cs_row: { weight: 55, reps: 8, stall: 0 }, curl: { weight: 50, reps: 10, stall: 0 } }, whatChanged: [{ exerciseId: 'cs_row', text: 'old', verdict: 'hold' }] };
  const tg0 = { cs_row: { weight: 55, reps: 8, source: 'engine', updated: '2026-11-18T17:42:06Z' }, curl: { weight: 60, reps: 10, source: 'coach', updated: '2026-11-26T04:00:00Z' } };
  const snap = JSON.stringify([rec, tg0]);
  const up = upgrade1210({ targets: tg0, sessions: [rec], rules, plan, settings });
  check('upgrade 1.21.0: his row moves to 60 x 10 and the session says why; a target the coach set since stays', up.targets.cs_row.weight === 60 && up.targets.cs_row.reps === 10 && up.targets.curl.weight === 60 && up.targets.curl.reps === 10 && up.zeroed === 1 && /beat the plan/.test(up.sessions[0].whatChanged.find(x => x.exerciseId === 'cs_row').text), [up.targets, up.lifts]);
  const again = upgrade1210({ targets: up.targets, sessions: [up.sessions[0]], rules, plan, settings });
  check('upgrade 1.21.0: the input is not changed and a second run changes nothing', JSON.stringify([rec, tg0]) === snap && again.zeroed === 0, again.lifts);

  // ramp-ups
  const rampOf = (sid, ex, t) => {
    const tl = buildTimeline({ plan, rules, settings, sessionId: sid, week: 3, targets: { ...targets, ...t } });
    const i0 = tl.steps.findIndex(x => x.ramp && x.exerciseId === ex);
    const steps = tl.steps.slice(i0, tl.steps.findIndex(x => x.kind === 'set' && x.exerciseId === ex && !x.ramp));
    return { w: steps.filter(x => x.ramp).map(x => x.target.weight).join(','), rests: steps.filter(x => x.kind === 'rest').map(x => x.seconds).join(','), secs: steps.filter(x => x.ramp).map(x => x.seconds) };
  };
  let rp = rampOf('lift2', 'strict_press', { strict_press: { weight: 95, reps: 5 } });
  check('press at 95: two ramp-ups (bar, 65), 30 s between, 60 s before the first work set', rp.w === '45,65' && rp.rests === '30,60', rp);
  check('ramp-up reps are quick (the bar x 5 is timed under 25 s, not at the press tempo)', rp.secs[0] <= 25, rp.secs);
  rp = rampOf('lift2', 'strict_press', { strict_press: { weight: 135, reps: 5 } });
  check('press at 135: the 85 % step comes back (bar, 95, 115)', rp.w === '45,95,115' && rp.rests === '30,30,60', rp);
  rp = rampOf('lift1', 'back_squat', { back_squat: { weight: 195, reps: 5 } });
  check('squat at 195 keeps all four (45, 95, 135, 165), 30 s between', rp.w === '45,95,135,165' && rp.rests === '30,30,30,60', rp);

  // set-up taps
  const tl = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 3, targets: { ...targets, strict_press: { weight: 95, reps: 5 }, incline_db_press: { weight: 120, reps: 7 }, cs_row: { weight: 55, reps: 8 } } });
  const p = new Player({ timeline: tl, plan, rules, settings, targets, container: null, onFinish: () => {} });
  const first = ex => tl.steps.findIndex(x => x.kind === 'set' && x.exerciseId === ex);
  check('the strict press (barbell) still waits for Set-up done before its first ramp-up', p.needsConfirm(first('strict_press') - 1) === true);
  check('weighted pull-up, row and the dumbbell finisher start on their own', ['weighted_pullup', 'cs_row', 'lateral_raise', 'incline_curl', 'oh_tri_ext'].every(ex => p.needsConfirm(first(ex) - 1) === false), ['weighted_pullup', 'cs_row', 'lateral_raise'].map(ex => p.needsConfirm(first(ex) - 1)));
  const plan2 = JSON.parse(JSON.stringify(plan)); plan2.exercises.cs_row.confirmSetup = true;
  const p2 = new Player({ timeline: tl, plan: plan2, rules, settings, targets, container: null, onFinish: () => {} });
  check('confirmSetup true on an exercise brings its tap back', p2.needsConfirm(first('cs_row') - 1) === true);
  const eng = tl.steps.findIndex(x => x.blockType === 'emom');
  check('the Engine still waits for Ready', p.needsConfirm(eng - 1) === true);

  // slow lifts
  const slow = Object.entries(plan.exercises).filter(([, e]) => e.slow).map(([k]) => k).sort().join(',');
  check('eight lifts are marked slow (v1.27.0: and the machine preacher curl that took the dumbbell one\'s place)', slow === 'ab_wheel,bss,calf_raise,incline_curl,leg_curl,machine_preacher_curl,oh_tri_ext,preacher_curl,rdl', slow);
  check('overhead triceps extension: 3 s down (set of 8 gets about 48 s, was 39)', plan.exercises.oh_tri_ext.tempo[0] === 3 && setTiming(rules, plan.exercises.oh_tri_ext, 8, false).seconds === 48, setTiming(rules, plan.exercises.oh_tri_ext, 8, false));
  check('no main lift, clean or push press is marked slow', ['back_squat', 'front_squat', 'strict_press', 'weighted_pullup', 'power_clean', 'push_press'].every(k => !plan.exercises[k].slow));
  const early = [1, 2, 3, 4].map(i => ({ dir: 'early', used: 2.5, at: `t${i}` }));
  check('pacing never shortens a slow lift (learnRep with keep-tempo)', learnRep(early, 5, pacingConfig(rules), true).repSeconds == null && learnRep(early, 5, pacingConfig(rules), false).repSeconds != null);
  const lp = learnPacing({ sessions: [{ startedAt: '2026-12-01', sets: [1, 2, 3].map(i => ({ exerciseId: 'incline_curl', done: true, reps: 8, weight: 50, setIndex: i, secs: { plan: 48, took: 22, by: 'done' }, at: `2026-12-01T00:0${i}:00Z` })) }], plan, rules, settings });
  check('his early Done taps on the incline curl do not shorten its timer', !(lp.incline_curl && lp.incline_curl.repSeconds), lp.incline_curl);
  const sp = new Player({ timeline: tl, plan, rules, settings, targets, container: null, onFinish: () => {} });
  const curl = tl.steps[first('incline_curl')];
  const n1 = sp.slowNudge({ ...curl, record: { secs: { plan: 48, took: 25 } } }, plan.exercises.incline_curl, false);
  const n2 = sp.slowNudge({ ...curl, record: { secs: { plan: 48, took: 25 } } }, plan.exercises.incline_curl, false);
  const n3 = sp.slowNudge({ ...tl.steps[first('oh_tri_ext')], record: { secs: { plan: 48, took: 46 } } }, plan.exercises.oh_tri_ext, false);
  check('Done well before the timer on a slow lift says so once per lift; on time says nothing', /slow lift: 3 s down, pause with straight arms. Use the whole timer/.test(n1) && n2 === '' && n3 === '', [n1, n2, n3]);
}

// ---- v1.25.0: the Runs tab cleaned up (Cameron, Nov 26). Plan check, intervals as blocks, the goals card. ----
{
  console.log('v1.25.0 Runs tab: plan check, blocks, goals');
  const run1 = plan.runs.find(r => r.id === 'run1'), run2 = plan.runs.find(r => r.id === 'run2');
  const st = { ...settings, startDate: '2026-11-16' };
  const ask = w => prescription(run1, w, [], '2026-11-16');
  check('intervals take warm-up + reps + cool-down: weeks 1-4 28 min, 5-8 33, 9-12 34 (easy 2-3 counts as 2.5)', intervalMinutes(run1, ask(1)) === 28 && intervalMinutes(run1, ask(5)) === 33 && intervalMinutes(run1, ask(9)) === 34, [intervalMinutes(run1, ask(1)), intervalMinutes(run1, ask(5)), intervalMinutes(run1, ask(9))]);
  const bl = workoutBlocks(run1, ask(1));
  check('week 1 as blocks: warm-up, 5 fast and 5 easy, cool-down, 28 min in all', bl.length === 12 && bl[0].kind === 'warm' && bl[11].kind === 'cool' && bl.filter(b => b.kind === 'fast').length === 5 && bl.reduce((m, b) => m + b.min, 0) === 28, bl);
  check('no blocks for a 5K check-in week or the long run', workoutBlocks(run1, ask(3)) === null && workoutBlocks(run2, prescription(run2, 2, [], '2026-11-23')) === null);
  // made-up runs shaped like his first two weeks (his own log never goes in the app repo)
  const his = [
    { id: 'r-1', source: 'manual', date: '2026-11-18', type: 'Intervals', planId: 'run1', distance: 2.7, minutes: 27, hr: 160, week: 1 },
    { id: 'r-2', source: 'manual', date: '2026-11-22', type: 'Long run', planId: 'run2', distance: 3.6, minutes: 36, hr: 158, week: 1 },
    { id: 'r-3', source: 'manual', date: '2026-11-26', type: 'Intervals', planId: 'run1', distance: 3.4, minutes: 61, hr: 135, week: 2 }
  ];
  const pc = r => planCheck(plan, rules, st, his, r);
  check('Nov 18 intervals, 27 of 28 min: on plan', pc(his[0]).level === 'good' && pc(his[0]).label === 'On plan' && pc(his[0]).detail === '27 min of about 28', pc(his[0]));
  check('Nov 22 long run, 3.6 of the 3.5 mi week 1 asked: on plan, and no heart rate check before the Nov 26 heart rates', pc(his[1]).level === 'good' && pc(his[1]).hr === null && pc(his[1]).detail === '3.6 of 3.5 mi', pc(his[1]));
  check('Nov 26 intervals, 61 of 28 min (the watch ran on?): well over, red', pc(his[2]).level === 'off' && pc(his[2]).label === 'Well over' && pc(his[2]).ratio === 2.18, pc(his[2]));
  const lr = (d, mi, hr) => planCheck(plan, rules, st, his, { id: 'x', date: d, type: 'Long run', planId: 'run2', distance: mi, minutes: mi * 10, hr, week: 2 });
  check('the bands: 80-120% on plan, 50-79% a bit short, 121-150% a bit long, past that well off (TrainingPeaks, Final Surge)',
    lr('2026-11-28', 3.1, 140).level === 'good' && lr('2026-11-28', 2.9, 140).label === 'A bit short' && lr('2026-11-28', 5, 140).label === 'A bit long' && lr('2026-11-28', 1.8, 140).label === 'Well short' && lr('2026-11-28', 5.7, 140).label === 'Well over',
    [3.1, 2.9, 5, 1.8, 5.7].map(m => lr('2026-11-28', m, 140).label));
  check('long run heart rate from Nov 26: 150 is easy, 158 a bit high (yellow), 165 high (red), and the distance still shows', lr('2026-11-28', 3.75, 150).level === 'good' && lr('2026-11-28', 3.75, 158).level === 'near' && lr('2026-11-28', 3.75, 158).label === 'HR high' && lr('2026-11-28', 3.75, 165).level === 'off' && lr('2026-11-28', 3.75, 165).detail.startsWith('3.75 of 3.75 mi'), [lr('2026-11-28', 3.75, 158), lr('2026-11-28', 3.75, 165)]);
  check('short and too hard says both', lr('2026-11-28', 2.9, 165).label === 'A bit short · HR high', lr('2026-11-28', 2.9, 165).label);
  check('a 5K check-in is on plan once it has a 5K time', planCheck(plan, rules, st, his, { id: 'k', date: '2026-12-01', type: '5K test', planId: 'run1', distance: 4.5, minutes: 44, best5k: 1600, week: 3 }).label === '5K done');
  check('nothing for a side run, a Garmin run not counted yet, a ski day, or a run before the plan',
    planCheck(plan, rules, st, his, { id: 'garmin-1', date: '2026-11-27', type: 'Easy run', planId: null, typeLocked: true, distance: 2, minutes: 20, week: 2 }) === null &&
    planCheck(plan, rules, st, his, { id: 'garmin-2', date: '2026-11-27', type: 'Easy run', distance: 2, minutes: 20, week: 2 }) === null &&
    planCheck(plan, rules, st, his, { id: 's', date: '2026-11-28', type: 'Ski day', planId: 'run2', week: 2, minutes: 200 }) === null &&
    planCheck(plan, rules, st, his, { id: 'o', date: '2026-11-10', type: 'Intervals', planId: 'run1', distance: 2, minutes: 28, week: 0 }) === null);
  check('planRunOf follows Count it', planRunOf(plan, his[0]).id === 'run1' && planRunOf(plan, { id: 'garmin-9', type: 'Easy run' }) === null);
  check('inDays: today, tomorrow, in 5 days, in 4 weeks', inDays('2026-11-26', '2026-11-26') === 'today' && inDays('2026-11-26', '2026-11-27') === 'tomorrow' && inDays('2026-11-26', '2026-12-01') === 'in 5 days' && inDays('2026-12-01', '2026-12-29') === 'in 4 weeks');
  const g = runGoals({ plan, settings: st, runs: his, today: new Date(2026, 10, 26, 15, 15) });
  check('goals on Thu Nov 26: 5K 23:00 with no time yet, first check-in Tue Dec 1 in 5 days', g.fiveK.goal === '23:00' && g.fiveK.latest === null && g.fiveK.share === 0 && g.fiveK.next.date === '2026-12-01' && g.fiveK.next.when === 'in 5 days', g.fiveK);
  check('long run: 3.6 of 7 mi (51%), 3.75 mi this weekend (10% rule), 7 mi in week 11 if every one is done', g.long.cap === 7 && g.long.longest.miles === 3.6 && Math.round(g.long.share * 100) === 51 && g.long.ask === 3.75 && g.long.reachWeek === 11, g.long);
  check('3 planned runs done, none missed', g.done.runs === 3 && g.done.missed === 0, g.done);
  const k1 = { id: 'k1', date: '2026-12-01', type: '5K test', planId: 'run1', distance: 4.5, minutes: 44, best5k: 1620, week: 3 };
  const k2 = { id: 'k2', date: '2026-12-29', type: '5K test', planId: 'run1', distance: 4.5, minutes: 43, best5k: 1560, week: 7 };
  const g2 = runGoals({ plan, settings: st, runs: [...his, k1, k2], today: new Date(2026, 11, 30, 12) });
  check('after two check-ins (27:00, then 26:00): a quarter of the way from 27:00 to 23:00, next one Tue Feb 2', g2.fiveK.latest.seconds === 1560 && Math.round(g2.fiveK.share * 100) === 25 && g2.fiveK.next.date === '2027-02-02', g2.fiveK);
  const g3 = runGoals({ plan, settings: st, runs: [...his, k1], today: new Date(2026, 11, 15, 12) });
  check('on Dec 15 (week 5): 4 done, and 4 missed in weeks that are over (weeks 2 and 3 long runs, both runs in week 4)', g3.done.runs === 4 && g3.done.missed === 4, g3.done);
}

// ---- v1.26.0: the Runs tab's layout and look (Cameron, Nov 26). Type colors, miles by type, the week strip. ----
{
  console.log('v1.26.0 Runs tab: type keys, miles by type, week strip');
  const plan = JSON.parse(readFileSync(new URL('../data/plan.json', import.meta.url)));
  const rules = JSON.parse(readFileSync(new URL('../data/rules.json', import.meta.url)));
  const st = { startDate: '2026-11-16' };
  check('one key per run type; easy runs, subs and ski days share one', typeKey('Long run') === 'lr' && typeKey('Intervals') === 'iv' && typeKey('5K test') === 'fk' && typeKey('Easy run') === 'other' && typeKey('Ski day') === 'other' && TYPE_KEYS.join() === 'lr,iv,fk,other');
  // made-up runs (his own log never goes in the app repo)
  const runs = [
    { id: 'm-1', date: '2026-11-18', type: 'Intervals', planId: 'run1', distance: 2.7, minutes: 27, week: 1 },
    { id: 'm-2', date: '2026-11-22', type: 'Long run', planId: 'run2', distance: 3.6, minutes: 36, week: 1 },
    { id: 'm-3', date: '2026-11-26', type: 'Intervals', planId: 'run1', distance: 3.4, minutes: 61, week: 2 },
    { id: 'm-4', date: '2026-11-27', type: 'Easy run', planId: null, typeLocked: true, distance: 1.5, minutes: 15, week: 2 },
    { id: 'm-5', date: '2026-11-28', type: 'Ski day', week: 2, minutes: 180 }
  ];
  const mb = weeklyMilesByType(runs, st, rules);
  check('miles by type: week 1 is 3.6 long run + 2.7 intervals = 6.3; week 2 is 3.4 intervals + 1.5 other = 4.9, the ski day adds none',
    mb[0].miles === 6.3 && mb[0].parts.lr === 3.6 && mb[0].parts.iv === 2.7 && mb[1].miles === 4.9 && mb[1].parts.iv === 3.4 && mb[1].parts.other === 1.5 && mb[1].runs === 2,
    mb.slice(0, 2));
  check('the totals match weeklyMiles', weeklyMiles(runs, st, rules).every((r, i) => r.miles === mb[i].miles && r.runs === mb[i].runs));
  const days = weekDays({ plan, settings: st, runs, week: 2, today: new Date(2026, 10, 26, 15) });
  const mark = iso => days.find(d => d.date === iso).marks;
  check('week 2 strip: Mon Nov 23 to Sun Nov 29, today is Thu 26', days.length === 7 && days[0].date === '2026-11-23' && days[6].date === '2026-11-29' && days.filter(d => d.today).map(d => d.date).join() === '2026-11-26' && days[0].past && !days[4].past);
  check('the intervals planned Tue show done on Thu, when they were run (not on Tue)', mark('2026-11-24').length === 0 && mark('2026-11-26').length === 1 && mark('2026-11-26')[0].state === 'done' && mark('2026-11-26')[0].key === 'iv', [mark('2026-11-24'), mark('2026-11-26')]);
  check('a ski day counts as the long run: done on Sat in the grey, and Sun has nothing left', mark('2026-11-28').length === 1 && mark('2026-11-28')[0].type === 'Ski day' && mark('2026-11-28')[0].key === 'other' && mark('2026-11-28')[0].state === 'done' && mark('2026-11-29').length === 0, [mark('2026-11-28'), mark('2026-11-29')]);
  check('a run outside the plan sits on its day (easy run Fri)', mark('2026-11-27').length === 1 && mark('2026-11-27')[0].key === 'other' && mark('2026-11-27')[0].state === 'done');
  const noSki = weekDays({ plan, settings: st, runs: runs.filter(r => r.type !== 'Ski day'), week: 2, today: new Date(2026, 10, 26, 15) });
  check('with no ski day, the weekend long run is planned on Sat and Sun, either day', noSki.slice(5).every(d => d.marks.length === 1 && d.marks[0].key === 'lr' && d.marks[0].state === 'planned' && d.marks[0].either), noSki.slice(5));
  const d3 = weekDays({ plan, settings: st, runs, week: 3, today: new Date(2026, 11, 1, 9) });
  check('week 3: the check-in Tue Dec 1 is planned as a 5K (its own color), today', d3[1].date === '2026-12-01' && d3[1].today && d3[1].marks[0].key === 'fk' && d3[1].marks[0].state === 'planned' && !d3[1].marks[0].either, d3[1]);
}

// ---- v1.30.0: the Runs tab made clearer (Cameron, Dec 12). A run whose day went by on the week strip, the 12 weeks of
// planned runs, a missed check-in on the 5K goal, the plan check's ask for the run page. Made-up runs shaped like his
// (his own log never goes in the app repo). ----
{
  console.log('v1.30.0 Runs tab: missed and still-fits days, the 12 weeks of planned runs, the run page');
  const plan = JSON.parse(readFileSync(new URL('../data/plan.json', import.meta.url)));
  const rules = JSON.parse(readFileSync(new URL('../data/rules.json', import.meta.url)));
  const st = { startDate: '2026-11-16' };
  const runs = [
    { id: 'm-1', date: '2026-11-18', type: 'Intervals', planId: 'run1', distance: 2.8, minutes: 27.4, week: 1 },
    { id: 'm-2', date: '2026-11-22', type: 'Long run', planId: 'run2', distance: 3.66, minutes: 36.3, week: 1 },
    { id: 'm-3', date: '2026-11-26', type: 'Intervals', planId: 'run1', distance: 3.5, minutes: 63, hr: 135, week: 2 },
    { id: 'garmin-4', garminId: '4', date: '2026-11-29', type: 'Bike/rower sub', planId: null, minutes: 21.6, week: 2 },
    { id: 'm-5', date: '2026-12-12', type: 'Long run', planId: 'run2', distance: 4.01, minutes: 43.9, hr: 152, week: 4 }
  ];
  const sat = new Date(2026, 11, 12, 14, 27);
  const days = weekDays({ plan, rules, settings: st, runs, week: 4, today: sat });
  const at = iso => days.find(d => d.date === iso).marks;
  check('Sat Dec 12: the intervals asked Tue Dec 8 and not logged are a missed mark on Tue', at('2026-12-08').length === 1 && at('2026-12-08')[0].state === 'missed' && at('2026-12-08')[0].key === 'iv', at('2026-12-08'));
  check('... and still fit today and Sunday (dashed), not Thursday (gone by)', at('2026-12-12').some(m => m.fits && m.id === 'run1') && at('2026-12-13').length === 1 && at('2026-12-13')[0].fits && at('2026-12-13')[0].either && at('2026-12-10').length === 0, [at('2026-12-10'), at('2026-12-12'), at('2026-12-13')]);
  check('... Saturday also has the long run done (the strip shows a done mark first)', at('2026-12-12').some(m => m.state === 'done' && m.key === 'lr'), at('2026-12-12'));
  const noRules = weekDays({ plan, settings: st, runs, week: 4, today: sat });
  check('without rules (older callers) the missed mark stays and no day is offered', noRules[1].marks[0].state === 'missed' && noRules[6].marks.length === 0, noRules.map(d => d.marks));
  const b = blockWeeks({ plan, settings: st, runs, today: sat });
  const st4 = w => b.weeks[w - 1].runs.map(r => `${r.key}:${r.state}`).join(' ');
  check('12 weeks, this one is week 4', b.weeks.length === 12 && b.weeks.filter(w => w.now).map(w => w.week).join() === '4');
  check('week 1 both done; week 2 intervals done, long run missed (the bike ride does not count for it)', st4(1) === 'iv:done lr:done' && st4(2) === 'iv:done lr:missed', [st4(1), st4(2)]);
  check('week 3 the 5K check-in and the long run missed; week 4 intervals not logged yet, long run done; week 5 to come', st4(3) === 'fk:missed lr:missed' && st4(4) === 'iv:open lr:done' && st4(5) === 'iv:later lr:later', [st4(3), st4(4), st4(5)]);
  check('4 done, 3 missed: week 2 long run, week 3 5K and long run', b.done === 4 && b.missed.map(m => `${m.week} ${m.short}`).join(', ') === '2 long run, 3 5K, 3 long run', b);
  const g = runGoals({ plan, settings: st, runs, today: sat });
  check('the 5K goal knows the Dec 1 check-in went by with no 5K, and the next is Tue Dec 29', g.fiveK.missed.length === 1 && g.fiveK.missed[0].date === '2026-12-01' && g.fiveK.next.date === '2026-12-29' && !g.fiveK.next.passed, g.fiveK);
  check('the old count agrees: 4 done, 3 missed', g.done.runs === 4 && g.done.missed === 3, g.done);
  check('the long run: 4.01 of 7 mi, and 7 mi by week 12 (10% a week from 4.01)', g.long.longest.miles === 4.01 && g.long.reachWeek === 12, g.long);
  const pc = r => planCheck(plan, rules, st, runs, r);
  const lr = pc(runs[4]);
  check('the run page\'s Plan / You: Dec 12 long run asked 4 mi in week 4, did 4.01, avg HR 152 is 2 over 150 (yellow)', lr.planned === 4 && lr.did === 4.01 && lr.unit === 'mi' && lr.week === 4 && lr.run.id === 'run2' && lr.level === 'near' && lr.label === 'HR high', lr);
  const iv = pc(runs[2]);
  check('Nov 26 intervals asked about 28 min (5 x 2 at 7:45-8:15), did 63: well over', iv.planned === 28 && iv.did === 63 && iv.unit === 'min' && iv.ask.reps === 5 && iv.ask.pace === '7:45-8:15' && iv.label === 'Well over', iv);
}

// ---- v1.27.0: notes from Cameron's Dec 2 workout ----
{
  console.log('v1.27.0: skip rest to the get-ready count, the Extra, the machine preacher curl');
  const l3plan = plan.sessions.find(x => x.id === 'lift3');
  const xb = l3plan.blocks.find(b => b.type === 'iftime');
  check('Lift 3 blocks: warm-up, jumps, A, B, C, finisher, Extra, stretch', l3plan.blocks.map(b => b.id).join() === 'warmup,J,A,B,C,finisher,iftime,stretch');
  check('the Extra turns every week: weeks 1-4 four different options, week 5 the first again', [1, 2, 3, 4, 5, 12].map(w => extraFor(xb, w).id).join() === 'wall_balls,t2b_burpees,jump_rope,hspu_bike,wall_balls,hspu_bike', [1, 2, 3, 4, 5, 12].map(w => extraFor(xb, w).id));
  check('the options are the gym\'s or have a stand-in in their cue (no rope, no wall ball, no kick-up)', /Echo bike/.test(xb.rotation.find(o => o.id === 'jump_rope').stations[0].cue) && /thrusters/.test(xb.rotation.find(o => o.id === 'wall_balls').stations[0].cue) && /Pike push-ups/.test(xb.rotation.find(o => o.id === 'hspu_bike').stations[0].cue));
  check('no ski erg anywhere in the Extra', !/ski ?erg/.test(JSON.stringify(xb).toLowerCase()));
  const tg = { ...targets, machine_preacher_curl: { weight: 55, reps: 10 }, lateral_raise: { weight: 30, reps: 12 }, db_row: { weight: 55, reps: 8 } };
  const tl = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 4, targets: tg });
  const dec = tl.steps.findIndex(s => s.kind === 'decision');
  const mins = tl.steps.filter(s => s.iftime && s.kind === 'timed');
  check('week 4: handstand push-ups and the Echo bike, minute by minute, 6 minutes', /Handstand push-ups \+ Echo bike/.test(tl.steps[dec].name) && mins.map(s => (/Handstand/.test(s.name) ? 'h' : (/Echo bike/.test(s.name) ? 'b' : '?'))).join('') === 'hbhbhb' && mins.every(s => s.seconds === 60 && s.emom), mins.map(s => s.name));
  const inTime = tl.steps.reduce((a, s) => a + (s.iftime ? 0 : s.seconds || 0), 0);
  check('not in the time: the plan\'s seconds leave every Extra step out; extraSeconds is its 1 min set-up + 6 min', tl.plannedSeconds === inTime && tl.extraSeconds === 420, [tl.plannedSeconds, inTime, tl.extraSeconds]);
  check('Lift 3 plans within 64 min (60 until v1.38.0 added the box jumps, about 5 min)', tl.plannedSeconds <= 64 * 60, tl.plannedSeconds / 60);
  check('the light week halves the Extra (3 min)', buildTimeline({ plan: planLight, rules, settings, sessionId: 'lift3', week: 7, targets: tg }).steps.filter(s => s.iftime && s.kind === 'timed').length === 3);
  check('no leg curl in Lift 3 any more (Monday keeps its 3 sets)', !tl.steps.some(s => s.exerciseId === 'leg_curl') && buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 4, targets: tg }).steps.filter(s => s.kind === 'set' && s.exerciseId === 'leg_curl').length === 3);
  const trimmed = applyCuts({ steps: tl.steps, cuts: { rests: true, stretch: true, sets: true, 'rounds:finisher': 0 }, rules, plan });
  check('Trim leaves the Extra as it is unless he ticks it', trimmed.steps.filter(s => s.iftime).length === tl.steps.filter(s => s.iftime).length && trimmed.steps.filter(s => s.iftime).every(s => !s.trimmed && !s.removed));
  check('remainingSeconds leaves the Extra out unless asked for it', remainingSeconds(tl.steps, 0) === tl.plannedSeconds && remainingSeconds(tl.steps, 0, true) === tl.plannedSeconds + tl.extraSeconds);

  // the machine preacher curl
  const mp = tl.steps.find(s => s.kind === 'set' && s.exerciseId === 'machine_preacher_curl');
  const before = tl.steps[tl.steps.indexOf(mp) - 1];
  check('the finisher starts with the machine preacher curl (the dumbbell one is gone from the plan)', mp && mp.blockId === 'finisher' && mp.round === 1 && !tl.steps.some(s => s.exerciseId === 'preacher_curl') && plan.exercises.machine_preacher_curl.equipment === 'machine');
  check('machine preacher curl: 55 lb x 10 from its target, 5 lb steps', mp.target.weight === 55 && mp.target.reps === 10 && incrementFor(rules, 'machine_preacher_curl', plan.exercises.machine_preacher_curl) === 5, mp.target);
  check('90 s to get to the machine and set it up (the dumbbell had 30)', before.kind === 'transition' && before.seconds === 90 && before.setupExercise === 'machine_preacher_curl' && setupSecondsFor(rules, plan.exercises.preacher_curl) === 30, [before.kind, before.seconds]);
  check('what his pace teaches still wins over the 90 s', setupSecondsFor(rules, plan.exercises.machine_preacher_curl, { setupSeconds: 120 }) === 120);

  // the player: Ready before the Extra, the time, Skip rest
  const p = new Player({ timeline: tl, plan, rules, settings, targets: tg, container: null, onFinish: () => {} });
  p.renderStep = () => {}; p.persist = () => {}; p.cue = () => {}; p.scheduleNotification = () => {};
  p.goTo = i => { p.s.idx = i; p.beginStep(); };   // no screen here
  p.s.sessionStart = Date.now();
  check('the Extra\'s set-up waits for Ready (the walk to the functional room)', p.needsConfirm(dec + 1) === true && p.needsConfirm(dec + 2) === false);
  p.s.idx = dec; p.beginStep();
  const q0 = p.projection();
  p.s.extraOn = true;
  const q1 = p.projection();
  check('at the Extra question the time left has none of it; Do it adds it to the time left and to the plan alike, so ahead or behind does not move', Math.round(q1.remaining - q0.remaining) === 420 && Math.abs(q1.deltaSeconds - q0.deltaSeconds) <= 1, [q0.remaining, q1.remaining, q0.deltaSeconds, q1.deltaSeconds]);
  check('Do it moves the 60 min cap out by the Extra as well, so Trim does not come up for it', Math.abs(q1.overCapSeconds - q0.overCapSeconds) <= 1, [q0.overCapSeconds, q1.overCapSeconds]);
  p.s.extraOn = false;
  check('Skip it on the Extra: the time left is the stretch and its set-up only', Math.round(q0.remaining) === remainingSeconds(tl.steps, dec + 1), q0.remaining);

  const rowSets = tl.steps.map((s, i) => (s.kind === 'set' && s.exerciseId === 'db_row' ? i : -1)).filter(i => i >= 0);
  const rest = rowSets[1] - 1;
  p.s.idx = rest; p.beginStep();
  check('a rest before a set: Skip rest is on offer with time on the clock', tl.steps[rest].kind === 'rest' && p.leadsIn() && p.canSkipToReady(), tl.steps[rest].kind);
  p.skipRest();
  check('Skip rest goes to the 5 s get-ready count, still on the rest (Cameron: "start the 5sec pre set timer vs going straight into workout")', p.s.idx === rest && Math.abs(p.remainingInStep() - rules.timing.getReadySeconds) < 0.3 && p.isReady() && p.s.toReady, [p.s.idx, p.remainingInStep()]);
  check('in the get-ready count the button starts the set at once', p.canSkipToReady() === false);
  p.skipRest();
  check('... and a second tap starts it', p.s.idx === rest + 1 && tl.steps[rest].done);
  const setupI = tl.steps.findIndex((s, i) => s.kind === 'transition' && i > 0 && p.leadsIn(i) && !p.needsConfirm(i) && s.seconds > 10);
  p.s.idx = setupI; p.beginStep();
  check('Start now on a set-up countdown goes to the get-ready count too', p.canSkipToReady() === true);
  const off = new Player({ timeline: tl, plan, rules: { ...rules, timing: { ...rules.timing, skipToReady: false } }, settings, targets: tg, container: null, onFinish: () => {} });
  off.s.sessionStart = Date.now(); off.s.idx = rest; off.beginStep();
  check('skipToReady false: Skip rest starts the set straight away, as before', off.canSkipToReady() === false);

  // the saved session: the Extra's minutes are not held against the plan
  check('the Extra on a saved session: 6 min of it are kept out of over and under the plan', extraSecondsOf({ extra: { name: 'Wall balls', minutes: 6 } }) === 360 && extraSecondsOf({}) === 0);

  // the one-time fix of the Dec 2 preacher curls (made-up session in the same shape; his own log never goes in the app repo)
  const S = (id, w, i, extra) => ({ exerciseId: id, name: plan.exercises[id].name, setIndex: i, round: i, blockId: 'finisher', weight: w, reps: 8, rpe: 9, done: true, skipped: false, unconfirmed: true, target: { weight: w, reps: 8 }, repRange: [8, 12], ...(extra || {}) });
  const ses = { id: 'ses_test', sessionId: 'lift3', sessionName: 'Lift 3', week: 3, phase: { id: 'build' }, date: '2026-12-02', startedAt: '2026-12-03T04:00:00Z', endedAt: '2026-12-03T05:14:00Z', status: 'complete',
    targetsBefore: { preacher_curl: { weight: 25, reps: 8, stall: 0 }, rope_pushdown: { weight: 90, reps: 10, stall: 0 } },
    whatChanged: [{ exerciseId: 'preacher_curl', name: 'Dumbbell preacher curl', text: 'Dumbbell preacher curl: 3 x 8 at 25 lb.', verdict: 'hold' }],
    sets: [S('preacher_curl', 25, 1), S('rope_pushdown', 90, 1), S('preacher_curl', 25, 2), S('rope_pushdown', 90, 2), S('preacher_curl', 25, 3), S('rope_pushdown', 90, 3)] };
  const T = { preacher_curl: { weight: 25, reps: 8 }, rope_pushdown: { weight: 90, reps: 10 } };
  const up = upgrade1270({ targets: T, sessions: [ses], plan, rules, settings });
  const fixed = up.sessions[0];
  const mpSets = fixed.sets.filter(x => x.exerciseId === 'machine_preacher_curl');
  check('Dec 2 fix: the three preacher curls become the machine at 55 lb, rated Solid, no longer unchecked; the pushdowns are untouched', mpSets.length === 3 && mpSets.every(x => x.weight === 55 && x.reps === 8 && x.rpe === 8 && !x.unconfirmed && x.fixedFrom.weight === 25) && fixed.sets.filter(x => x.exerciseId === 'rope_pushdown').every(x => x.weight === 90 && x.unconfirmed), mpSets);
  check('Dec 2 fix: the machine starts at 55 x 10 (Solid adds two reps), best 55', up.targets.machine_preacher_curl.weight === 55 && up.targets.machine_preacher_curl.reps === 10 && up.targets.machine_preacher_curl.bestWeight === 55 && up.zeroed === 1, up.targets.machine_preacher_curl);
  check('Dec 2 fix: the what-changed line is the machine\'s, the dumbbell line is gone', fixed.whatChanged.some(l => l.exerciseId === 'machine_preacher_curl' && /55 lb/.test(l.text)) && !fixed.whatChanged.some(l => l.exerciseId === 'preacher_curl'), fixed.whatChanged);
  check('Dec 2 fix: runs once (a second pass finds nothing to change)', upgrade1270({ targets: up.targets, sessions: [fixed], plan, rules, settings }).zeroed === 0 && upgrade1270({ targets: up.targets, sessions: [fixed], plan, rules, settings }).sessions.length === 0);
  check('Dec 2 fix: another day, or other weights, are left alone', upgrade1270({ targets: T, sessions: [{ ...ses, date: '2026-12-09' }], plan, rules, settings }).sessions.length === 0 && upgrade1270({ targets: T, sessions: [{ ...ses, sets: ses.sets.map(x => (x.exerciseId === 'preacher_curl' ? { ...x, weight: 30 } : x)) }], plan, rules, settings }).sessions.length === 0);
  check('Dec 2 fix: a machine target he set himself since stays', (() => { const o = upgrade1270({ targets: { ...T, machine_preacher_curl: { weight: 60, reps: 8, source: 'you' } }, sessions: [ses], plan, rules, settings }); return o.zeroed === 0 && o.targets.machine_preacher_curl.weight === 60 && o.sessions.length === 1; })());
}

// ---- v1.28.0: Short on time (Cameron, Dec 4: "always offer a trim feature or fast workout feature when I have limited time") ----
{
  console.log('v1.28.0: Short on time');
  const tg = { ...targets, machine_preacher_curl: { weight: 55, reps: 10 }, lateral_raise: { weight: 30, reps: 12 }, db_row: { weight: 55, reps: 8 }, calf_raise: { weight: 105, reps: 12 },
    incline_db_press: { weight: 120, reps: 7 }, cs_row: { weight: 60, reps: 10 }, incline_curl: { weight: 50, reps: 9 }, oh_tri_ext: { weight: 90, reps: 9 }, bss: { weight: 60, reps: 8 }, leg_curl: { weight: 100, reps: 10 }, curl: { weight: 60, reps: 10 }, rope_pushdown: { weight: 90, reps: 10 } };
  const isMain = id => !!(plan.exercises[id] && plan.exercises[id].mainLift);
  const mainSets = st => st.filter(s => s.kind === 'set' && isMain(s.exerciseId)).map(s => `${s.exerciseId}:${s.setIndex}:${s.ramp ? 'r' : 'w'}:${s.target && s.target.weight}`).join();
  for (const id of ['lift1', 'lift2', 'lift3']) for (const week of [4, 7]) {
    const tl = buildTimeline({ plan, rules, settings, sessionId: id, week, targets: tg });
    const opts = shortOptions({ steps: tl.steps, rules, plan });
    const fast = opts[opts.length - 1];
    check(`${id} week ${week}: shorter versions on offer, longest first, the last one the fastest`, opts.length >= 2 && fast.fastest && opts.every((o, i) => i === 0 || o.minutes < opts[i - 1].minutes) && opts[0].minutes < Math.round(tl.plannedSeconds / 60), opts.map(o => o.minutes));
    check(`${id} week ${week}: every version keeps the warm-up, the ramp-ups and every main-lift set as they were`, opts.every(o => mainSets(o.res.steps) === mainSets(tl.steps) && o.res.steps.filter(s => s.blockType === 'warmup').length === tl.steps.filter(s => s.blockType === 'warmup').length));
    check(`${id} week ${week}: every lift keeps at least one set, accessories at least 2, the finisher a round`, opts.every(o => [...new Set(tl.steps.filter(s => s.kind === 'set').map(s => s.exerciseId))].every(ex => {
      const n = o.res.steps.filter(s => s.kind === 'set' && !s.ramp && s.exerciseId === ex).length;
      const was = tl.steps.filter(s => s.kind === 'set' && !s.ramp && s.exerciseId === ex).length;
      const inFin = tl.steps.some(s => s.exerciseId === ex && s.blockType === 'finisher');
      return n >= 1 && (inFin || isMain(ex) || n >= Math.min(2, was));
    })));
    check(`${id} week ${week}: each version fits its minutes (the plan's time is the steps left)`, opts.every(o => Math.round(o.res.remainingSeconds / 60) === o.minutes && o.res.remainingSeconds === remainingSeconds(o.res.steps, 0)), opts.map(o => [o.minutes, o.res.remainingSeconds]));
    check(`${id} week ${week}: no rest left in front of a set-up or another rest`, opts.every(o => o.res.steps.every((s, i) => !(s.kind === 'rest' && o.res.steps[i + 1] && ['rest', 'transition'].includes(o.res.steps[i + 1].kind)))));
  }
  const l1 = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 4, targets: tg });
  const first = shortenToFit({ steps: l1.steps, budgetSeconds: l1.plannedSeconds - 120, rules, plan });
  check('cheapest first: 2 min off Legs only shortens rests (the stretch stays)', first.lines.length === 1 && /rests/.test(first.lines[0]) && first.steps.some(s => s.blockType === 'stretch'), first.lines);
  check('a rest before a main lift keeps 2 min or more; accessory rests keep 45 s or more', first.steps.every((s, i) => {
    if (s.kind !== 'rest' || !s.trimmed) return true;
    const nx = first.steps.slice(i + 1).find(x => x.kind === 'set');
    return (s.seconds - (s.setupSeconds || 0)) >= (nx && isMain(nx.exerciseId) ? 120 : 45);
  }));
  const l1f = shortenToFit({ steps: l1.steps, budgetSeconds: 0, rules, plan });
  check('Legs fastest: stretch to home, finisher one round, accessories 2 sets', !l1f.steps.some(s => s.blockType === 'stretch') && Math.max(...l1f.steps.filter(s => s.blockType === 'finisher' && s.kind === 'set').map(s => s.round)) === 1 && l1f.steps.filter(s => s.exerciseId === 'rdl' && s.kind === 'set').length === 2 && l1f.lines.some(n => /Stretch left for home/.test(n)), l1f.lines);
  check('the finisher names count the rounds that are left', l1f.steps.filter(s => s.blockType === 'finisher' && s.round != null).every(s => s.roundCount === 1));
  const l2 = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 4, targets: tg });
  const l2o = shortOptions({ steps: l2.steps, rules, plan });
  const eng = o => o.res.cuts['engine:engine'];
  const half = l2o.find(o => eng(o) === 'half');
  check('Upper (v1.38.0): the Engine goes to half (6 min, names renumbered) only after the arm rounds and an accessory set are cut', half && half.res.lines.some(n => /sets instead/.test(n)) && half.res.lines.some(n => /Finisher: 1 round/.test(n)) && half.res.lines.some(n => /Engine: 6 min instead of 12/.test(n)) && l2o.filter(o => !o.res.cuts.sets).every(o => !eng(o)) && half.res.steps.filter(s => s.blockType === 'emom' && s.kind === 'timed').every(s => / of 6:/.test(s.name)), half && half.res.lines);
  check('Upper fastest: the Engine is skipped only in the fastest version', eng(l2o[l2o.length - 1]) === 'all' && l2o[l2o.length - 1].res.lines.some(n => /^Engine skipped/.test(n)) && l2o.slice(0, -1).every(o => eng(o) !== 'all'));
  const l3 = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 4, targets: tg });
  const l3s = shortenToFit({ steps: l3.steps, budgetSeconds: l3.plannedSeconds - 60, rules, plan });
  check('Full body: a short version leaves the Extra out too (it was never in the time)', !l3s.steps.some(s => s.iftime) && l3s.lines.some(n => n.startsWith('Extra left out')), l3s.lines);
  check('Full body: as long as it is, nothing is cut', shortenToFit({ steps: l3.steps, budgetSeconds: l3.plannedSeconds, rules, plan }).lines.length === 0);

  // progression: what was cut is not judged; the main lifts read exactly as in the full session
  const recOf = tl => ({ id: 'x', sessionId: tl.sessionId, week: 4, phase: tl.phase, sets: tl.steps.filter(s => s.kind === 'set').map(s => ({ exerciseId: s.exerciseId, name: s.name, blockId: s.blockId, setIndex: s.setIndex, round: s.round, ramp: s.ramp, weight: s.target ? s.target.weight : null, reps: s.target ? s.target.reps : null, rpe: 8, done: true, skipped: false, target: s.target, repRange: s.repRange })) });
  const fastL1 = { ...l1, steps: l1f.steps };
  const pFull = applyProgression({ session: recOf(l1), targets: tg, rules, plan, settings });
  const pShort = applyProgression({ session: recOf(fastL1), targets: tg, rules, plan, settings });
  check('progression: the back squat moves the same after the fastest Legs as after the full one', JSON.stringify(pFull.targets.back_squat) === JSON.stringify(pShort.targets.back_squat), [pFull.targets.back_squat, pShort.targets.back_squat]);
  check('progression: no lift is held back or stalled by a cut set (no miss, no stall count, no lower weight)', Object.keys(pShort.targets).every(ex => !tg[ex] || ((pShort.targets[ex].stall || 0) <= (pFull.targets[ex].stall || 0) && (pShort.targets[ex].weight || 0) >= (tg[ex].weight || 0))), Object.fromEntries(Object.keys(pShort.targets).map(ex => [ex, [pShort.targets[ex].weight, pShort.targets[ex].stall]])));
  check('a finished short version has no skipped sets, so Progress counts the lift as whole (weekOwed)', (() => {
    const rec = { ...recOf(fastL1), sessionId: 'lift1', week: 4, status: 'complete' };
    return weekOwed({ plan, sessions: [rec], week: 4 }).lifts.length === 0;
  })());
  check('a finished short version has no work left, so it saves as complete (v1.18.13 rule)', !workLeft(l1f.steps.map(s => ({ ...s, done: true })), 0));

  // the player
  const p = new Player({ timeline: { ...l2, short: { minutes: 46, fullSeconds: l2.plannedSeconds, notes: ['x'], cuts: { 'engine:engine': 'all' } } }, plan, rules, settings, targets: tg, container: null, onFinish: () => {} });
  check('a short version picked before the start: its cuts are on the session from the first step', p.s.trims.join() === 'x' && p.s.short.minutes === 46 && p.s.short.when === 'start');
  const q = new Player({ timeline: { ...l2, steps: l2.steps.map(s => ({ ...s })) }, plan, rules, settings, targets: tg, container: null, onFinish: () => {} });
  q.renderStep = () => {}; q.persist = () => {}; q.cue = () => {}; q.scheduleNotification = () => {};
  q.s.sessionStart = Date.now();
  const fin = q.steps.findIndex(s => s.blockType === 'finisher' && s.kind === 'set');
  for (let i = 0; i < fin; i++) q.steps[i].done = true;
  q.s.idx = fin; q.beginStep();
  check('in the workout, on time: Short on time is still on offer', q.projection().deltaSeconds < 60 && q.canShorten());
  const qb = q.trimBase();
  const qo = shortOptions({ ...qb.env, nowSeconds: qb.nowSeconds });
  const pick = qo[qo.length - 1];
  const wasDelta = q.projection().deltaSeconds;
  q.trimTo(pick.res.cuts);
  const qp = q.projection();
  check('apply the fastest from the finisher: steps done stay, the shorter workout becomes the plan (as far ahead of it as before)', q.steps.slice(0, fin).every(s => s.done) && Math.abs(qp.deltaSeconds - wasDelta) <= 1 && Math.round(qp.remaining / 60) === pick.minutes && q.s.trims.length === 2 && q.s.short.when === 'during' && q.s.short.minutes === Math.round(q.s.timeline.plannedSeconds / 60), [qp.deltaSeconds, q.s.trims]);
  const st = q.steps.findIndex(s => s.blockType === 'stretch');
  check('... and the stretch is gone from what is left; the Engine, done before the arms (v1.38.0), stays done', st < 0 && q.steps.filter(s => s.blockType === 'emom' && s.kind === 'timed').every(s => s.done));
  const r2 = new Player({ timeline: buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 4, targets: tg }), plan, rules, settings, targets: tg, container: null, onFinish: () => {} });
  r2.s.idx = r2.steps.findIndex(s => s.blockType === 'stretch' && s.kind === 'stretch');
  check('nothing to cut once only the stretch is left: no offer', r2.canShorten() === false);
  const set = (w, r) => ({ done: true, weight: w, reps: r, exerciseId: 'x' });
  const full = { sets: [set(100, 10), set(100, 10), set(100, 10)], actualSeconds: 3600 };
  const shortRec = { sets: [set(100, 10), set(100, 10)], actualSeconds: 2400, short: { minutes: 40 } };
  check('volume: a short day is compared too, either way round (v1.39.1; v1.28.0 left it out)', sessionNumbers(shortRec, full).change === -33 && sessionNumbers(full, shortRec).change === 50 && sessionNumbers(full, { ...full }).change === 0);
}

console.log('v1.28.1 Equipment taken everywhere (Cameron, Dec 7: "I dont always see option for (excersise taken) move to next and come back")');
{
  const hadDoc = 'document' in globalThis;
  if (!hadDoc) globalThis.document = { getElementById: () => null, hidden: false };
  const tg = { ...targets, back_squat: { weight: 195, reps: 5 }, strict_press: { weight: 95, reps: 5 }, weighted_pullup: { weight: 30, reps: 5 } };
  const mk = (sid, week = 4) => {
    const tl = buildTimeline({ plan, rules, settings, sessionId: sid, week, targets: tg });
    const p = new Player({ timeline: tl, plan, rules, settings, targets: tg, container: null, onFinish: () => {} });
    p.goTo = i => { p.s.idx = i; };
    return p;
  };
  // walk up to step i as if every step before it was done
  const walk = (p, i) => { p.steps.forEach((s, j) => { s.done = j < i; if (s.kind === 'set') s.record = j < i ? { done: true, exerciseId: s.exerciseId } : undefined; }); p.s.idx = i; };
  const pick = (p, kind, text) => p.swapChoices().find(c => c.kind === kind && (!text || c.title.includes(text)));
  const kinds = p => p.steps.slice(p.s.idx).map(s => s.kind);

  // 1. every countdown into a set has it, but the last lift of the last finisher round when only the stretch or the Extra is left
  for (const sid of ['lift1', 'lift2', 'lift3']) {
    const p = mk(sid);
    const without = [];
    p.steps.forEach((s, i) => { walk(p, i); if (p.leadsIntoSet(i) && !p.swapChoices().length) without.push(p.steps[i + 1].name + (p.steps[i + 1].round ? ' r' + p.steps[i + 1].round : '')); });
    const expect = { lift1: ['Ab wheel r3'], lift2: ['Overhead triceps extension r3'], lift3: ['Standing calf raise r3'] }[sid];
    check(`${sid}: Equipment taken on every countdown into a set but ${expect.join(', ') || 'none'}`, without.join() === expect.join(), without);
  }

  // 2. his Dec 7 leg curl: the rest after the first split squat set
  {
    const p = mk('lift1');
    const i = p.steps.findIndex(s => s.kind === 'set' && s.exerciseId === 'leg_curl') - 1;
    walk(p, i);
    const ch = p.swapChoices();
    check('Dec 7 leg curl: the other lift first, the leg curl after the split squats, or the finisher now', ch.map(c => c.kind + ':' + c.title.split(':')[0]).join(' | ') === 'first:Do Bulgarian split squat first | later:Do Seated leg curl after the Bulgarian split squat sets | block:Finisher', ch.map(c => c.title));
    const before = JSON.stringify(p.steps.map(s => [s.kind, s.name, s.seconds]));
    p.doSwap(pick(p, 'later'));
    const c = p.steps.filter((s, j) => j >= i && s.blockId === 'C').map(s => (s.kind === 'set' ? s.exerciseId + s.setIndex : s.kind + s.seconds));
    check('... leg curl after: split squats 2 and 3 a round\'s rest apart (30 + 60 s), then 3 leg curls the same, the first with its set-up', c.join() === 'rest90,bss2,rest90,bss3,rest65,leg_curl1,rest90,leg_curl2,rest90,leg_curl3,transition30', c);
    check('... no two countdowns in a row and a countdown before every set', p.steps.every((s, j) => !(['rest', 'transition'].includes(s.kind) && p.steps[j + 1] && ['rest'].includes(p.steps[j + 1].kind))) && p.steps.every((s, j) => s.kind !== 'set' || j === 0 || ['rest', 'transition'].includes(p.steps[j - 1].kind)));
    check('... the finisher\'s set-up keeps its name', p.steps.some(s => s.kind === 'transition' && s.name.startsWith('Set up for finisher: ')));
    check('... the set numbers stay with their sets', p.steps.filter(s => s.exerciseId === 'leg_curl' && s.kind === 'set').map(s => s.setIndex).join() === '1,2,3');
    // Undo puts it back
    const q = mk('lift1'); walk(q, i);
    q.doSwap(pick(q, 'first'));
    const f = q.steps.filter((s, j) => j > i && s.blockId === 'C' && s.kind === 'set').map(s => s.exerciseId + s.setIndex);
    check('... or the split squat first: bss2, leg curl 1, then on as planned', f.join() === 'bss2,leg_curl1,leg_curl2,bss3,leg_curl3', f);
    check('... the rest before a split squat after a split squat is a round\'s rest', q.steps[i].seconds === 90, q.steps[i].seconds);
    void before;
  }

  // 3. pull-up bar taken after the first press set: the dead hang stays after the last pull-up
  {
    const p = mk('lift2');
    const i = p.steps.findIndex(s => s.kind === 'set' && s.exerciseId === 'weighted_pullup') - 1;
    walk(p, i);
    p.doSwap(pick(p, 'later'));
    const a = p.steps.filter((s, j) => j >= i && s.blockId === 'A').map(s => (s.kind === 'set' ? s.exerciseId.slice(0, 5) + s.setIndex : s.kind === 'timed' ? s.name : s.kind + s.seconds));
    check('pull-ups after the presses: presses 160 s apart (80 + 80), pull-ups the same, dead hang last', a.join() === 'rest160,stric2,rest160,stric3,rest160,stric4,rest120,weigh1,rest160,weigh2,rest160,weigh3,rest160,weigh4,Dead hang,transition30', a);
  }

  // 4. mid-way through the squats: a later block now, the squats after it
  {
    const p = mk('lift1');
    const w = p.steps.map((s, j) => (s.kind === 'set' && s.exerciseId === 'back_squat' && !s.ramp ? j : -1)).filter(j => j >= 0);
    walk(p, w[1] - 1);
    const ch = p.swapChoices();
    check('between squat sets: Block B, Block C or the finisher now, the rest of the squats after it', ch.map(c => c.title.split(':')[0]).join() === 'Block B,Block C,Finisher' && ch.every(c => c.sub === 'The rest of Block A comes right after it'), ch.map(c => [c.title, c.sub]));
    const i = p.s.idx;
    p.doSwap(ch[0]);
    const s0 = p.steps[i];
    check('... the squat rest under way becomes the set-up for the RDL (60 s, as between two blocks)', s0.kind === 'transition' && s0.seconds === 60 && /^Set up for Romanian deadlift/.test(s0.name) && p.steps[i + 1].exerciseId === 'rdl', [s0.kind, s0.seconds, s0.name]);
    const back = p.steps.findIndex((s, j) => j > i && s.exerciseId === 'back_squat');
    check('... the last two squat sets come right after Block B, behind a Set up for Back squat', p.steps[back - 1].name === 'Set up for Back squat' && p.steps[back - 2].exerciseId === 'calf_raise' && p.steps.filter((s, j) => j > i && s.exerciseId === 'back_squat').length === 2, [p.steps[back - 1].name, p.steps[back - 2].exerciseId]);
  }

  // 5. Lift 2 (v1.38.0: the Engine comes right after the press and pull-ups): the bar is taken, so the Engine now
  {
    const p = mk('lift2');
    const i = p.steps.findIndex(s => s.kind === 'set' && s.exerciseId === 'weighted_pullup' && s.setIndex === 4) - 1;
    walk(p, i);
    const e = pick(p, 'block', 'Engine');
    check('Lift 2: the Engine is on offer from the block before it, and not from the ones after it', !!e && e.sub === 'The rest of Block A comes right after it' && (walk(p, p.steps.findIndex(s => s.kind === 'set' && s.blockId === 'B') - 1), !pick(p, 'block', 'Engine')), e);
    walk(p, i);
    p.doSwap(e);
    check('... the countdown sets up the Engine and waits for Ready; the last pull-ups follow it', p.steps[i].name === 'Set up for engine (functional room)' && p.steps[i + 1].blockType === 'emom' && p.needsConfirm(i) && p.steps.findIndex((s, j) => j > i && s.exerciseId === 'weighted_pullup') > i + 12, [p.steps[i].name, p.steps[i + 1].name]);
  }

  // 6. on the set itself: the choices are its countdown's, and a pick steps back first
  {
    const p = mk('lift1');
    const i = p.steps.findIndex(s => s.kind === 'set' && s.exerciseId === 'leg_curl');
    walk(p, i);
    p.back = function () { const prev = this.steps[this.s.idx - 1]; prev.done = false; this.s.idx -= 1; };
    check('on the leg curl set: the swaps are the ones from its rest', p.swapAt() === i - 1 && p.swapChoices(p.swapAt()).length === 3);
    walk(p, i - 1);
    check('on the rest itself: swapAt is the rest', p.swapAt() === i - 1);
  }
  if (!hadDoc) delete globalThis.document;
}

// ---- v1.29.0 Engine targets (Cameron, Dec 9: "For engine, we don't have targets outside of row. Fix.") ----
console.log('v1.29.0 Engine targets');
{
  const block = engineBlock(plan);
  const all = allStations(block);
  check('every Engine station and its rower/sled stand-in has an id, a measure and a start; ids are unique', all.length === 7 && all.every(st => st.id && st.measure && st.start != null) && new Set(all.map(st => st.id)).size === 7, all.map(st => st.id));
  check('weights are on 5 lb steps and the kettlebell starts on a bell in the list', all.filter(st => st.measure === 'kb' || st.measure === 'sled').every(st => st.start % 5 === 0 && (st.step || 5) % 5 === 0) && rules.engine.kettlebellsLb.every(b => b % 5 === 0) && rules.engine.kettlebellsLb.includes(stationSpec(plan, 'kb_swing').start));
  const names = wk => eng(wk).slice(0, 3).map(s => s.name.replace(/^Min \d+ of \d+:\s*/, ''));
  check('week 4 (rower weeks): Row, 14 cal / Kettlebell swings, 35 lb × 12 / Sled push, 90 lb, 2 lengths', names(4).join(' / ') === 'Row, 14 cal / Kettlebell swings, 35 lb × 12 / Sled push, 90 lb, 2 lengths', names(4));
  check('week 5: Echo bike, 11 cal / Kettlebell swings, 35 lb × 12 / Leg raises × 8 + 5 slam balls (20 lb)', names(5).join(' / ') === 'Echo bike, 11 cal / Kettlebell swings, 35 lb × 12 / Leg raises × 8 + 5 slam balls (20 lb)', names(5));
  check('each Engine minute carries its station and target', eng(4).every(s => s.stationId && s.stationTarget) && eng(4)[1].stationTarget.weight === 35 && eng(4)[1].stationId === 'kb_swing');
  const tr = wk => buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: wk, targets: {} }).steps.find(s => s.kind === 'transition' && /engine \(functional room\)/.test(s.name));
  check('the set-up into the Engine says what to have ready (week 4: the bell and the sled; week 5: the bell; test week: nothing)', tr(4).cue === 'Grab the 35 lb kettlebell. Load the sled with 90 lb (two 45s).' && tr(5).cue === 'Grab the 35 lb kettlebell.' && !tr(2).cue, [tr(4).cue, tr(5).cue, tr(2).cue]);
  check('the test weeks have no station targets', eng(2).every(s => !s.stationId) && eng(12).every(s => !s.stationId));
  check('sled plates in pairs', sledPlates(90) === 'two 45s' && sledPlates(100) === 'two 45s and two 5s' && sledPlates(110) === 'two 45s and two 10s' && sledPlates(0) === 'the empty sled' && sledPlates(95) === null);
  check('Engine names read aloud', speakable('Min 2 of 12: Kettlebell swings, 35 lb × 12') === 'Minute 2 of 12. Kettlebell swings, 35 pounds, 12 reps' && speakable('Min 3 of 12: Leg raises × 8 + 5 slam balls') === 'Minute 3 of 12. Leg raises, 8 reps and 5 slam balls' && speakable('Min 1 of 12: Row, 14 cal') === 'Minute 1 of 12. Row, 14 calories', [speakable('Min 2 of 12: Kettlebell swings, 35 lb × 12'), speakable('Min 3 of 12: Leg raises × 8 + 5 slam balls')]);

  // his first Engine, Dec 9 (week 4), saved before the app could log it
  const dec9 = { id: 'ses_dec9', sessionId: 'lift2', date: '2026-12-09', week: 4, endedAt: '2026-12-10T05:11:22.666Z', engineMinutes: 12, sets: [], status: 'complete' };
  const other = { id: 'ses_dec7', sessionId: 'lift1', date: '2026-12-07', week: 4, endedAt: '2026-12-08T03:00:00Z', sets: [] };
  const up = upgrade1290({ targets: {}, sessions: [dec9, other], plan, rules });
  const rec = up.sessions[0];
  check('one-time fix: only his Dec 9 Lift 2 gets the Engine he told us (row 15, 14, 14, 12; bell 35; sled 90)', up.sessions.length === 1 && rec.id === 'ses_dec9' && rec.engine.stations.map(e => e.id).join() === 'row,kb_swing,sled' && rec.engine.stations[0].values.join() === '15,14,14,12' && rec.engine.stations[1].weight === 35 && rec.engine.stations[2].weight === 90 && !dec9.engine, rec && rec.engine);
  check('... runs once: a session that has an Engine log is left alone, and so is any other date', upgrade1290({ targets: {}, sessions: [rec], plan, rules }).sessions.length === 0 && upgrade1290({ targets: {}, sessions: [{ ...dec9, date: '2026-12-16' }], plan, rules }).sessions.length === 0);
  const sessions = [rec, other];
  const t5 = engineTargets({ plan, rules, sessions, week: 5 });
  const t6 = engineTargets({ plan, rules, sessions, week: 6 });
  check('targets from his Dec 9: week 5 Echo bike 11 (plan), bell 40 × 12 (35 every round, no word: the smallest step), leg raises 8; week 6 row 14 (short in 3 of 4 at 15), sled 100', t5.bike.target.cal === 11 && t5.bike.from === 'plan' && t5.kb_swing.target.weight === 40 && t5.kb_swing.target.reps === 12 && t5.kb_swing.assumed === 1 && t5.leg_raise.target.reps === 8 && t6.row.target.cal === 14 && t6.row.verdict === 'down' && t6.row.assumed === 0 && t6.sled.target.weight === 100 && t6.sled.verdict === 'up', { t5, t6 });
  const t5off = engineTargets({ plan, rules: rulesNoBias, sessions, week: 5 }), t6off = engineTargets({ plan, rules: rulesNoBias, sessions, week: 6 });
  check('... with progressBias off, the bell and the sled stay at the plan start (35, 90) and the row still drops to 14', t5off.kb_swing.target.weight === 35 && t5off.kb_swing.from === 'plan' && t6off.sled.target.weight === 90 && t6off.row.target.cal === 14, { t5off, t6off });
  const lines = engineLines(rec, plan, rules).map(l => l.text);
  check('Session done lines for Dec 9', lines[0] === 'Row: 15, 14, 14, 12 cal against 15 cal. Short in 3 of 4 rounds, so down to 14 cal.' && lines[1] === 'Kettlebell swings: 35 lb × 12. Every round done, no word on how it felt, so up to 40 lb × 12 in week 5.' && lines[2] === 'Sled push: 90 lb, 2 lengths. Every round done, no word on how it felt, so up to 100 lb, 2 lengths.', lines);

  // the rules, one station at a time
  const spec = id => stationSpec(plan, id);
  const e = (id, target, more) => ({ id, rounds: 4, planned: 4, target, ...more });
  const nx = (id, entry, minutesDone = 12, upcoming = 12) => nextFromEntry(spec(id), entry, { minutes: minutesDone }, rules, upcoming);
  check('Time to spare: row +1 cal, the next bell up (35 to 40), sled +10 lb, leg raises +1', nx('row', e('row', { cal: 14 }, { result: 'spare' })).target.cal === 15 && nx('kb_swing', e('kb_swing', { weight: 35, reps: 12 }, { result: 'spare', weight: 35 })).target.weight === 40 && nx('sled', e('sled', { weight: 90, lengths: 2 }, { result: 'spare', weight: 90 })).target.weight === 100 && nx('leg_raise', e('leg_raise', { reps: 8 }, { result: 'spare' })).target.reps === 9);
  check('Just made it holds (the pull-back)', nx('row', e('row', { cal: 14 }, { result: 'made' })).target.cal === 14 && nx('row', e('row', { cal: 14 }, { result: 'made' })).verdict === 'hold');
  const blankRow = (more) => e('row', { cal: 14 }, { result: null, ...more });
  check('progressBias: not answered with every round done takes the smallest step (row 14 to 15), counted as a step on no answer', nx('row', blankRow()).target.cal === 15 && nx('row', blankRow()).verdict === 'up' && nx('row', blankRow()).assumed === 1 && decides(blankRow(), rules) && !counts(blankRow()));
  check('... a station cut short, or with a number waiting for a look, does not decide; with progressBias off a blank never does', !decides(blankRow({ rounds: 3 }), rules) && !decides(blankRow({ flag: 'x' }), rules) && !decides(blankRow(), rulesNoBias) && nx('row', blankRow(), 12, 12).target.cal === 15);
  const capN = rules.progressBias.unratedInARow;
  check(`... after ${capN} steps in a row on no answer it holds until he taps one; any answer starts the count again`, nx('row', blankRow({ assumed: capN - 1 })).target.cal === 15 && nx('row', blankRow({ assumed: capN - 1 })).assumed === capN && nx('row', blankRow({ assumed: capN })).verdict === 'hold' && nx('row', blankRow({ assumed: capN })).assumed === capN && /no word on how it felt 4 times in a row/.test(nx('row', blankRow({ assumed: capN })).why) && nx('row', e('row', { cal: 14 }, { result: 'spare', assumed: capN })).assumed === 0 && nx('row', e('row', { cal: 14 }, { result: 'spare', assumed: capN })).target.cal === 15);
  const tlA = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 5, targets: {}, engine: t5 });
  const dA = engineDraft(tlA.steps.map(x => ({ ...x, done: true })), 5);
  check('the workout carries the count: the bell\'s minutes say 40 lb and its draft entry has assumed 1, the others none', tlA.steps.filter(x => x.stationId === 'kb_swing').every(x => x.stationAssumed === 1 && /40 lb × 12$/.test(x.name)) && dA.stations.find(x => x.id === 'kb_swing').assumed === 1 && !('assumed' in dA.stations.find(x => x.id === 'bike')), dA.stations);
  check('Missed some: short in one round holds, in two or more steps down one, over in every round goes up', nx('row', e('row', { cal: 14 }, { result: 'missed', values: [14, 14, 14, 13] })).target.cal === 14 && nx('row', e('row', { cal: 14 }, { result: 'missed', values: [14, 13, 14, 12] })).target.cal === 13 && nx('row', e('row', { cal: 14 }, { result: 'missed', values: [16, 15, 15, 15] })).target.cal === 15);
  check('the bell he used counts: 40 lb with time to spare goes to 45; missed with the 40 comes back to 35', nx('kb_swing', e('kb_swing', { weight: 35, reps: 12 }, { result: 'spare', weight: 40 })).target.weight === 45 && nx('kb_swing', e('kb_swing', { weight: 40, reps: 12 }, { result: 'missed', weight: 40, values: [12, 10, 9, 12] })).target.weight === 35);
  check('leg raises stop at 10 and never drop under 6; the heaviest bell stays', nx('leg_raise', e('leg_raise', { reps: 10 }, { result: 'spare' })).target.reps === 10 && nx('leg_raise', e('leg_raise', { reps: 10 }, { result: 'spare' })).verdict === 'hold' && nx('leg_raise', e('leg_raise', { reps: 6 }, { result: 'missed', values: [5, 5, 6, 4] })).target.reps === 6 && nx('kb_swing', e('kb_swing', { weight: 70, reps: 12 }, { result: 'spare', weight: 70 })).target.weight === 70);
  const rulesGrow = { ...rules, engine: { ...rules.engine, holdWhenMinutesGrow: true } };
  const grow = (done, next, ru) => nextFromEntry(stationSpec(plan, 'row'), e('row', { cal: 14 }, { result: 'spare' }), { minutes: done }, ru, next);
  check('v1.38.0: a step up no longer waits for a longer Engine ("adding reps every time"); with holdWhenMinutesGrow on it still would', grow(6, 12, rules).target.cal === 15 && grow(12, 15, rulesGrow).target.cal === 14 && /holds a week/.test(grow(12, 15, rulesGrow).why) && grow(15, 15, rulesGrow).target.cal === 15);
  const wk = id => ({ id, rounds: 4, planned: 4 });
  const s6 = { id: 's6', sessionId: 'lift2', date: '2026-12-23', week: 6, endedAt: '2026-12-24T04:00:00Z', engine: { week: 6, minutes: 12, stations: [{ ...wk('row'), target: { cal: 14 }, result: 'spare' }, { ...wk('kb_swing'), target: { weight: 35, reps: 12 }, result: 'spare', weight: 35 }, { ...wk('sled'), target: { weight: 90, lengths: 2 }, result: 'spare', weight: 90 }] } };
  const t7 = engineTargets({ plan, rules, sessions: [s6, rec], week: 7 });
  const t8 = engineTargets({ plan, rules, sessions: [s6, rec], week: 8 });
  check('the latest logged Engine decides: after week 6 with time to spare, bell 40 in week 7, row 15 and sled 100 after it', t7.kb_swing.target.weight === 40 && t8.row.target.cal === 15 && t8.sled.target.weight === 100 && t8.kb_swing.target.weight === 40, { t7: t7.kb_swing, t8 });

  // numbers that can't be right are refused, ones that look wrong are flagged and count only once confirmed
  const nc = (id, t, v, weight) => engineNumberCheck(spec(id), t, v, { rules, weight });
  check('number checks: 41 cal, -1, 13.5 and a 37 lb bell are refused; 21 cal against 14 and a 60 lb bell against 35 are flagged', nc('row', { cal: 14 }, 41).refuse && nc('row', { cal: 14 }, -1).refuse && nc('row', { cal: 14 }, 13.5).refuse && nc('kb_swing', { weight: 35, reps: 12 }, 37, true).refuse && nc('row', { cal: 14 }, 21).flag && nc('kb_swing', { weight: 35, reps: 12 }, 60, true).flag && !nc('row', { cal: 14 }, 12) && !nc('kb_swing', { weight: 35, reps: 12 }, 40, true));
  check('a flagged station holds until he says it is right', !counts(e('row', { cal: 14 }, { result: 'spare', flag: 'x' })) && counts(e('row', { cal: 14 }, { result: 'spare', flag: 'x', numberOk: true })));

  // the draft the player hands to Review
  const tl4 = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 4, targets: {} });
  const steps = tl4.steps.map(s => ({ ...s }));
  steps.filter(s => s.blockId === 'engine' && s.kind === 'timed').forEach((s, i) => { if (i < 9) s.done = true; else s.skipped = true; });
  const d = engineDraft(steps, 4);
  check('the Engine draft: each station, its target, the minutes planned and rounds done (3 of 4 when the last round was cut)', d.minutes === 9 && d.plannedMinutes === 12 && d.stations.map(x => `${x.id}:${x.rounds}/${x.planned}`).join() === 'row:3/4,kb_swing:3/4,sled:3/4' && d.stations[0].target.cal === 14 && d.stations.every(x => x.result === null), d);
  check('no Engine draft on a test week or a session without the Engine', engineDraft(buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 2, targets: {} }).steps, 2) === null && engineDraft(buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 4, targets: {} }).steps, 4) === null);
  const tlE = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 6, targets: {}, engine: t6 });
  check('buildTimeline takes the targets from engineTargets', tlE.steps.filter(s => s.stationId === 'row').every(s => s.name.endsWith('Row, 14 cal')));
  check('the Extra keeps its own names (no targets there)', buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 4, targets: {} }).steps.filter(s => s.iftime && s.kind === 'timed').every(s => !s.stationId));
}

// v1.28.4: a lift's 12 weeks from the workout (Cameron, Dec 11, mid-workout: "I want to see the progression plan in
// workout... how weight and reps increase over next weeks"). Made-up numbers.
console.log('\nv1.28.4: the 12 weeks from the workout');
{
  const { projectExercise, occurrences } = await import('../js/projection.js');
  const st = { ...settings, startDate: '2026-11-16', bodyweightLb: 165 };
  const tg = { push_press: { weight: 120, reps: 5, stall: 0 }, back_squat: { weight: 200, reps: 5, stall: 0 }, db_row: { weight: 70, reps: 8 } };
  const fri = new Date(2026, 11, 11, 9, 0), sat = new Date(2026, 11, 12, 9, 0);
  const cur = { sessionId: 'lift3', week: 4 };
  const proj = (today, current, sessions = [], id = 'push_press') => projectExercise({ plan, rules, settings: st, sessions, targets: tg, exerciseId: id, today, current });
  check('Friday of week 4 (Lift 3 day): the workout\'s 12 weeks are the Plan tab\'s, the same numbers', JSON.stringify(proj(fri, cur)) === JSON.stringify(proj(fri)) && proj(fri).weeks[0].week === 4);
  const late = proj(sat, cur), plain = proj(sat);
  check('Lift 3 done late, on Saturday: without the workout the 12 weeks would start at week 5', plain.weeks[0].week === 5 && plain.weeks[0].lift.well.weight === 120, plain.weeks[0]);
  check('... from the workout they start with today\'s session (week 4 at 120 x 5) and week 5 is one step up (125 x 5)', late.weeks[0].week === 4 && late.weeks[0].lift.well.weight === 120 && late.weeks[0].lift.well.reps === 5 && late.weeks[1].lift.well.weight === 125, late.weeks.slice(0, 2).map(w => w.lift.well));
  const occ = occurrences({ plan, settings: st, sessions: [], exerciseId: 'push_press', today: sat, current: cur });
  check('... the session under way is first, marked current, once', occ[0].current === true && occ[0].week === 4 && occ.filter(o => o.week === 4).length === 1, occ.slice(0, 2));
  const logged = [{ sessionId: 'lift3', week: 4, sets: [] }];
  check('a session already saved is never counted again', proj(sat, cur, logged).weeks[0].week === 5);
  check('a lift that is not in the session under way is not touched (back squat during Lift 3)', JSON.stringify(proj(sat, cur, [], 'back_squat')) === JSON.stringify(proj(sat, undefined, [], 'back_squat')));
  const all = proj(sat, cur).weeks.flatMap(w => ['well', 'steady', 'struggle'].flatMap(c => [w[c].weight, w.lift[c].weight]));
  check('every weight on the 12 weeks is on a 5 lb step', all.every(w => w == null || w % 5 === 0), all.filter(w => w % 5));

  // the player: which lifts the screen offers, and what it hands to the page
  const hadDoc2 = 'document' in globalThis;
  if (!hadDoc2) globalThis.document = { getElementById: () => null, hidden: false };
  const tl = buildTimeline({ plan, rules, settings: st, sessionId: 'lift3', week: 4, targets: tg });
  const calls = [];
  const p = new Player({ timeline: tl, plan, rules, settings: st, targets: tg, container: null, onFinish: () => {}, onLiftPlan: (id, w) => calls.push([id, w]) });
  const at = i => { p.steps.forEach((x, j) => { x.done = j < i; if (x.kind === 'set') x.record = j < i ? { done: true, exerciseId: x.exerciseId } : undefined; }); p.s.idx = i; };
  const drill = p.steps.findIndex(x => x.blockType === 'warmup');
  at(drill);
  check('a warm-up drill has no 12 weeks to show', p.liftPlanId(p.steps[drill]) === null);
  const ramp = p.steps.findIndex(x => x.kind === 'set' && x.exerciseId === 'push_press' && x.ramp);
  const work = p.steps.findIndex(x => x.kind === 'set' && x.exerciseId === 'push_press' && !x.ramp);
  at(work);
  p.openLiftPlan(p.steps[work]);
  const [id, w] = calls.pop() || [];
  check('on a push press set: the page opens for the push press with this workout\'s numbers (3 x 5 at 120, Lift 3, week 4)', id === 'push_press' && w.sessionId === 'lift3' && w.week === 4 && w.now.weight === 120 && w.now.reps === 5 && w.now.sets === 3, w);
  if (ramp >= 0) { p.openLiftPlan(p.steps[ramp]); const r = calls.pop(); check('from a ramp-up: Today is still the work sets (120 x 5), not the ramp weight', r && r[1].now.weight === 120 && r[1].now.reps === 5, r); }
  const restAfter = p.steps.findIndex((x, j) => j > work && x.kind !== 'set');
  at(restAfter);
  const offered = p.liftPlanSteps().map(x => x.exerciseId);
  check('on the rest after push press set 1 (superset): the row up next and the push press just done, both on offer', offered.length === 2 && offered.includes('db_row') && offered.includes('push_press'), offered);
  const none = new Player({ timeline: tl, plan, rules, settings: st, targets: tg, container: null, onFinish: () => {} });
  check('with no page to open (old callers), nothing is offered', none.liftPlanId(p.steps[work]) === null);
  if (!hadDoc2) delete globalThis.document;
}


{
  console.log('\nv1.28.5: bias toward progress (rules.progressBias; Cameron, Dec 11: "why hav3 we not been increasing side plank times?... bias towards progress and let me pull it back")');
  const { progressBias, holdSecondsFor, targetRepBounds } = await import('../js/progression.js');
  const { rerunProgressBias } = await import('../js/sanity.js');
  const { upgrade1285 } = await import('../js/upgrade.js');
  const U = { unconfirmed: true };
  const T = (res, id) => res.targets[id];
  const L = (res, id) => res.lines.find(l => l.exerciseId === id);
  const go = (id, t, sets, range, o = {}) => applyProgression({ session: mkSession(o.week || 4, sets.map(([w, r, e, x]) => ws(id, w, r, e, range, x)), o.extra), targets: { [id]: { stall: 0, ...t } }, rules: o.rules || rules, plan, settings });
  const hold = (secs, rpe, x) => ({ exerciseId: 'side_plank', weight: null, reps: secs, rpe, holdSeconds: x && x.asked || secs, perSide: true, repRange: [secs, secs], done: true, ...(x || {}) });
  const plank = (t, sets, o = {}) => applyProgression({ session: mkSession(o.week || 4, sets, o.extra), targets: { side_plank: t }, rules: o.rules || rules, plan, settings });
  check('the rule is on in rules.json, and deleting it switches it off', !!progressBias(rules) && !progressBias(rulesNoBias));

  // timed holds: the side plank
  let r = plank({}, [hold(25, 9), hold(25, 9), hold(25, 9)]);
  check('side plank, his Dec 11 (3 rounds at 25 s a side, nothing rated): 30 s a side next time', T(r, 'side_plank').reps === 30 && L(r, 'side_plank').verdict === 'up' && /Next time 30 s a side/.test(L(r, 'side_plank').text), [T(r, 'side_plank'), L(r, 'side_plank')]);
  const ex = plan.exercises.side_plank;
  check('... the next workout asks 30 s (the plan says 25)', holdSecondsFor(rules, ex, 25, T(r, 'side_plank')) === 30 && holdSecondsFor(rulesNoBias, ex, 25, T(r, 'side_plank')) === 25);
  const tl = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 5, targets: { side_plank: { reps: 30 } } });
  const ps = tl.steps.filter(x => x.exerciseId === 'side_plank' && x.kind === 'set');
  check('... the workout\'s side plank rounds are 30 s a side, timed for both sides', ps.length === 3 && ps.every(x => x.holdSeconds === 30 && x.target.reps === 30 && x.seconds >= 60), ps.map(x => [x.holdSeconds, x.seconds]));
  r = plank({ reps: 30 }, [hold(30, 9), hold(30, 9), hold(30, 6)]);
  check('last round Easy: two steps, 40 s', T(r, 'side_plank').reps === 40, T(r, 'side_plank'));
  r = plank({ reps: 30 }, [hold(30, 9), hold(30, 9), hold(30, 10)]);
  check('last round Maxed: the time holds at 30 s (his brake)', T(r, 'side_plank').reps === 30 && L(r, 'side_plank').verdict === 'hold', [T(r, 'side_plank'), L(r, 'side_plank').text]);
  r = plank({ reps: 30 }, [hold(30, 9), hold(30, 9), hold(22, 9, { asked: 30 })]);
  check('a round cut short (22 of 30): holds at 30 s', T(r, 'side_plank').reps === 30 && /shorter than 30 s/.test(L(r, 'side_plank').text), L(r, 'side_plank').text);
  r = plank({ reps: 30 }, [hold(30, 9), hold(30, 9), { ...hold(30, null), done: false, skipped: true }]);
  check('a round skipped: holds at 30 s', T(r, 'side_plank').reps === 30, T(r, 'side_plank'));
  r = plank({ reps: 45 }, [hold(45, 9), hold(45, 9), hold(45, 9)]);
  check('at 45 s: stays at 45 and says to try the Copenhagen plank', T(r, 'side_plank').reps === 45 && /Copenhagen plank/.test(L(r, 'side_plank').text), L(r, 'side_plank').text);
  r = plank({ reps: 40 }, [hold(40, 6), hold(40, 6), hold(40, 6)]);
  check('Easy at 40: two steps would pass 45, so 45', T(r, 'side_plank').reps === 45, T(r, 'side_plank'));
  r = plank({ reps: 30 }, [hold(30, 9), hold(30, 9)], { week: 7, extra: { phase: { id: 'light' } } });
  check('light week: same time', T(r, 'side_plank').reps === 30 && L(r, 'side_plank').verdict === 'hold', T(r, 'side_plank'));
  r = plank({}, [hold(25, 9), hold(25, 9), hold(25, 9)], { rules: rulesNoBias });
  check('rule off: nothing moves, as before', T(r, 'side_plank').reps == null && L(r, 'side_plank').verdict === 'none');

  // an unrated last set counts as Hard
  r = go('lateral_raise', { weight: 30, reps: 13 }, [[30, 13, 9, U], [30, 13, 9, U], [30, 13, 9, U]], [12, 15]);
  check('his Dec 11 lateral raise (30 x 13, nothing rated): 30 x 14, and the line says why', T(r, 'lateral_raise').weight === 30 && T(r, 'lateral_raise').reps === 14 && L(r, 'lateral_raise').assumed && /counts as Hard/.test(L(r, 'lateral_raise').text), L(r, 'lateral_raise').text);
  r = go('lateral_raise', { weight: 30, reps: 13 }, [[30, 13, 9, U], [30, 13, 9, U], [30, 12, 9, U]], [12, 15]);
  check('... a missed rep typed on an unrated set: holds at 30 x 13', T(r, 'lateral_raise').weight === 30 && T(r, 'lateral_raise').reps === 13, T(r, 'lateral_raise'));
  r = go('cs_row', { weight: 60, reps: 10 }, [[60, 10, 8, U], [60, 10, 8, U], [60, 10, 8, U]], [8, 10]);
  check('his Dec 10 row (60 x 10, the top of 8-10, nothing rated): one machine step at the predicted reps, 65 x 6', T(r, 'cs_row').weight === 65 && T(r, 'cs_row').reps === 6, T(r, 'cs_row'));
  r = go('weighted_pullup', { weight: 30, reps: 5 }, [[30, 5, 8, U], [30, 5, 8, U], [30, 5, 9], [30, 5, 8, U]], [4, 6]);
  check('his Dec 9 pull-ups: +35 x 5 (5 lb is 2.6% of 195, under a rep)', T(r, 'weighted_pullup').weight === 35 && T(r, 'weighted_pullup').reps === 5, T(r, 'weighted_pullup'));
  r = go('push_press', { weight: 120, reps: 5 }, [[120, 5, 8, U], [120, 5, 8, U], [120, 5, 8, U]], [3, 5]);
  check('push press at 120 x 5 unrated: Hard at its top reps holds; a Solid rating moves it', T(r, 'push_press').weight === 120 && T(r, 'push_press').reps === 5, T(r, 'push_press'));
  r = go('rdl', { weight: 195, reps: 7 }, [[195, 7, 8, U], [195, 7, 8], [195, 7, 10]], [6, 8]);
  check('a rated last set still decides: Maxed on the RDL holds at 195 x 7', T(r, 'rdl').weight === 195 && T(r, 'rdl').reps === 7 && !L(r, 'rdl').assumed, T(r, 'rdl'));

  // the guard: three steps in a row on no rating, then it waits for a rating
  let t = { weight: 200, reps: 5, stall: 0 };
  const sq = [[null, 5, 8, U], [null, 5, 8, U], [null, 5, 8, U]];
  const steps = [];
  for (let i = 0; i < 4; i++) { const res = applyProgression({ session: mkSession(4, sq.map(([, rp, e, x]) => ws('back_squat', t.weight, rp, e, [4, 6], x))), targets: { back_squat: t }, rules, plan, settings }); t = res.targets.back_squat; steps.push(`${t.weight}x${t.reps}:${t.assumed || 0}`); if (i === 3) var lastLine = res.lines[0]; }
  check('squat never rated: 205, 210, 215, then it holds and asks for a rating', steps.join(' ') === '205x5:1 210x5:2 215x5:3 215x5:3' && /Rate the last set/.test(lastLine.text), [steps, lastLine && lastLine.text]);
  const res = applyProgression({ session: mkSession(4, [ws('back_squat', 215, 5, 8, [4, 6]), ws('back_squat', 215, 5, 8, [4, 6]), ws('back_squat', 215, 5, 8, [4, 6])]), targets: { back_squat: t }, rules, plan, settings });
  check('... a rated Solid session moves it (220) and clears the count', res.targets.back_squat.weight === 220 && !res.targets.back_squat.assumed, res.targets.back_squat);

  // Maxed is the brake on accessories and bodyweight moves
  r = go('curl', { weight: 60, reps: 11 }, [[60, 11, 9], [60, 11, 9], [60, 11, 10]], [10, 12]);
  check('curl 60 x 11, last set Maxed: same target (it was one more rep)', T(r, 'curl').weight === 60 && T(r, 'curl').reps === 11 && /Maxed adds nothing/.test(L(r, 'curl').text), [T(r, 'curl'), L(r, 'curl').text]);
  r = go('curl', { weight: 60, reps: 11 }, [[60, 11, 9], [60, 11, 9], [60, 10, 10]], [10, 12]);
  check('... Maxed and a rep short: the target stays 60 x 11', T(r, 'curl').weight === 60 && T(r, 'curl').reps === 11, T(r, 'curl'));
  r = go('curl', { weight: 60, reps: 11 }, [[60, 13, 9], [60, 13, 9], [60, 13, 10]], [10, 12]);
  check('... Maxed at 13 when 11 was asked: 60 x 13, what he made, no more', T(r, 'curl').weight === 60 && T(r, 'curl').reps === 13, T(r, 'curl'));
  r = go('lateral_raise', { weight: 30, reps: 20 }, [[30, 20, 9], [30, 20, 9], [30, 20, 10]], [12, 15]);
  check('... Maxed at the top: no dumbbell jump (30 x 20)', T(r, 'lateral_raise').weight === 30 && T(r, 'lateral_raise').reps === 20, T(r, 'lateral_raise'));

  // bodyweight moves climb past the range
  check('ab wheel range 10-12 may ask up to 17', JSON.stringify(targetRepBounds(rules, plan.exercises.ab_wheel, [10, 12], { reps: 12 })) === '[10,17]' && JSON.stringify(targetRepBounds(rulesNoBias, plan.exercises.ab_wheel, [10, 12], { reps: 12 })) === '[10,12]');
  r = go('ab_wheel', { weight: null, reps: 12 }, [[null, 12, 9], [null, 12, 9], [null, 12, 9]], [10, 12]);
  check('ab wheel 3 x 12, Hard: 13 next time (it stopped at 12)', T(r, 'ab_wheel').reps === 13, T(r, 'ab_wheel'));
  r = go('ab_wheel', { weight: null, reps: 12 }, [[null, 12, 9], [null, 12, 9], [null, 12, 10]], [10, 12]);
  check('ab wheel Maxed: holds at 12', T(r, 'ab_wheel').reps === 12 && L(r, 'ab_wheel').verdict === 'hold', T(r, 'ab_wheel'));
  r = go('ab_wheel', { weight: null, reps: 17 }, [[null, 17, 9], [null, 17, 9], [null, 17, 9]], [10, 12]);
  check('ab wheel at 17: stays and says to make it harder', T(r, 'ab_wheel').reps === 17 && /make it harder/.test(L(r, 'ab_wheel').text), L(r, 'ab_wheel').text);
  r = go('ab_wheel', { weight: null, reps: 10 }, [[null, 10, 9, U], [null, 10, 9, U], [null, 10, 9, U]], [10, 12]);
  check('his ab wheel, unrated at 10: 11', T(r, 'ab_wheel').reps === 11, T(r, 'ab_wheel'));

  // the power clean
  r = go('power_clean', { weight: 165, reps: 2 }, [[165, 2, 6], [165, 2, 6], [165, 2, 6], [165, 2, 6]], [2, 2]);
  check('clean, every double Easy: 170 next time', T(r, 'power_clean').weight === 170 && /every double Easy/.test(L(r, 'power_clean').text), [T(r, 'power_clean'), L(r, 'power_clean').text]);
  r = go('power_clean', { weight: 165, reps: 2 }, [[165, 2, 6], [165, 2, 6], [165, 2, 8], [165, 2, 6]], [2, 2]);
  check('clean with one Solid double: stays at the weight used (165)', T(r, 'power_clean').weight === 165, T(r, 'power_clean'));
  r = go('power_clean', { weight: 165, reps: 2 }, [[165, 2, 7, U], [165, 2, 7, U], [165, 2, 7, U], [165, 2, 7, U]], [2, 2]);
  check('clean not rated: stays (counted as Hard, not Easy)', T(r, 'power_clean').weight === 165, T(r, 'power_clean'));
  r = go('power_clean', { weight: 165, reps: 2 }, [[175, 2, 6], [175, 2, 6], [175, 2, 6], [175, 2, 6]], [2, 2]);
  check('clean done at 175, all Easy: 180', T(r, 'power_clean').weight === 180, T(r, 'power_clean'));

  // the one-time pass on saved sessions
  const rec = (id, start, sets, before) => ({ id, sessionId: 'lift3', week: 4, phase: { id: 'build' }, startedAt: start, endedAt: start.replace('T16', 'T17'), status: 'complete', sets, targetsBefore: before, whatChanged: [] });
  const dec11 = rec('d11', '2026-12-11T16:00:00Z', [hold(25, 9), hold(25, 9), hold(25, 9), ...[1, 2, 3].map(() => ws('rope_pushdown', 90, 10, 9, [10, 15], U)), ...[1, 2, 3].map(() => ws('calf_raise', 105, 12, 9, [10, 15]))],
    { side_plank: { weight: null, reps: null, stall: 0 }, rope_pushdown: { weight: 90, reps: 10, stall: 0 }, calf_raise: { weight: 105, reps: 12, stall: 0 } });
  const tg = { side_plank: {}, rope_pushdown: { weight: 90, reps: 10, source: 'engine', updated: '2026-12-11T17:00:00Z' }, calf_raise: { weight: 105, reps: 13, source: 'engine', updated: '2026-12-11T17:00:00Z' } };
  const up = upgrade1285({ targets: tg, sessions: [dec11], rules, plan, settings });
  check('upgrade: side plank 30 s, rope pushdown 90 x 11; the rated calf raise is left alone', up.targets.side_plank.reps === 30 && up.targets.rope_pushdown.reps === 11 && up.targets.calf_raise.reps === 13 && up.lifts.length === 2, up.lifts);
  check('... the session\'s lines say it was worked out again', /Dec 11 progress rule/.test(up.sessions[0].whatChanged.find(l => l.exerciseId === 'side_plank').text));
  const again = upgrade1285({ targets: up.targets, sessions: up.sessions, rules, plan, settings });
  check('... a second run changes nothing', again.lifts.length === 0);
  const coach = upgrade1285({ targets: { ...tg, rope_pushdown: { weight: 95, reps: 8, source: 'coach', updated: '2026-12-11T20:00:00Z' } }, sessions: [dec11], rules, plan, settings });
  check('... a target the coach set since that session stays', coach.targets.rope_pushdown.weight === 95 && coach.targets.rope_pushdown.reps === 8);
  const noTarget = rerunProgressBias({ sessions: [dec11], targets: {}, plan, rules, settings });
  check('... a hold with no target stored yet still gets one', noTarget.targets.side_plank && noTarget.targets.side_plank.reps === 30, noTarget.targets);
}


// ---- v1.31.0: the home core session (Cameron, Dec 12: no Pallof press, planned for Thursday and free to float, a moving
// figure for every move, "Confrim we have a progression plan for this") ----
console.log('\nv1.31.0: home core session');
{
  const core = JSON.parse(readFileSync(new URL('../data/core.json', import.meta.url)));
  const text = JSON.stringify({ ...core, source: '', swap: '' }).toLowerCase();
  check('no Pallof press is left in the session; the twist ladder asks for the plank arm reach', !/pal+of/.test(text) && core.ladders.twist.levels[1].move === 'plank_arm_reach' && core.ladders.twist.levels.every(l => !/band/.test(JSON.stringify(l))));
  check('the swap rests on three sources', ['Okubo', 'Vera-Garcia', 'Stevens'].every(n => core.swap.note.includes(n)));
  check('planned for Thursday, and it floats', core.plannedDow === 4 && core.floats === true);
  check('A, B, C take turns from week 4; no light week since v1.40.0 (it was week 7)', [4, 5, 6, 7, 8, 9, 10, 11, 12].map(w => versionForWeek(core, w)).join('') === 'ABCABCABC' && ![4, 5, 6, 7, 8, 9, 10, 11, 12].some(w => isLightWeek(core, w)) && isLightWeek({ ...core, lightWeeks: [7] }, 7) && !coreActive(core, 3) && coreActive(core, 4) && coreActive(core, 13));
  const pd = w => { const d = plannedDate(core, '2026-11-16', w); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}-${d.getDay()}`; };
  check('the planned day of week 5 is Thursday Dec 17, of week 12 Thursday Feb 4', pd(5) === '2026-12-17-4' && pd(12) === '2027-2-4-4', [pd(5), pd(12)]);

  // every move he can meet has words and a figure, and the figure stays in its frame and above the floor
  const used = new Set(core.warmup.map(w => w.move));
  Object.values(core.ladders).forEach(l => l.levels.forEach(lv => { if (lv.move) used.add(lv.move); if (lv.else) used.add(lv.else.move); }));
  Object.values(core.versions).forEach(v => ((v.circuit || {}).stations || []).forEach(s => { if (s.move) used.add(s.move); }));
  core.tests.items.forEach(t => used.add(t.move));
  check('every move in the session has a name, how-to and a moving figure', [...used].every(id => core.moves[id] && core.moves[id].name && core.moves[id].how && hasAnim(id)), [...used].filter(id => !core.moves[id] || !hasAnim(id)));
  check('no figure is drawn for a move that is not in the session data', animIds().every(id => core.moves[id]), animIds().filter(id => !core.moves[id]));
  const out = [];
  for (const id of animIds()) {
    const { values, keyTimes } = moveCycle(id);
    if (keyTimes[0] !== 0 || keyTimes[keyTimes.length - 1] !== 1 || keyTimes.some((t, i) => i && t < keyTimes[i - 1])) out.push(`${id}: times`);
    values.forEach((j, fi) => {
      const pts = [j.hip, j.sh, j.head, ...j.armN, ...j.armF, ...j.legN, ...j.legF];
      pts.forEach(([x, y]) => { if (!(x >= 3 && x <= VIEW.w - 3 && y >= VIEW.top + 2 && y <= VIEW.floor - 1.5 + 0.01)) out.push(`${id} frame ${fi}: ${Math.round(x)},${Math.round(y * 10) / 10}`); });
    });
  }
  check('every figure keeps its joints inside the frame and on or above the floor', out.length === 0, out.slice(0, 8));

  // the three versions run 12 to 17 minutes since v1.34.0 took the long rests out, with and without gear
  const gears = [{}, { wheel: true, weight: true }];
  const mins = (g, o) => buildSession(core, { gear: g }, o).seconds / 60;
  check('A, B and C run 12 to 17 minutes', gears.every(g => ['A', 'B', 'C'].every(v => mins(g, { version: v }) >= 12 && mins(g, { version: v }) <= 17)), gears.map(g => ['A', 'B', 'C'].map(v => mins(g, { version: v }).toFixed(1))));
  check('the short versions run under 13 minutes; the light week has fewer rounds', gears.every(g => ['A', 'B', 'C'].every(v => mins(g, { version: v, short: true }) < 13 && mins(g, { version: v, light: true }) < mins(g, { version: v }))));
  check('crunch-type reps start at 60 or fewer a session', gears.every(g => ['A', 'B', 'C'].every(v => buildSession(core, { gear: g }, { version: v }).flexionReps <= core.flexionCapReps)));
  const A = buildSession(core, {}, { version: 'A' });
  check('A without gear: plank saw, Copenhagen, long-arm crunch, bird dog and a plank finisher', A.items.map(i => i.move).join() === 'plank_saw,copenhagen_short,long_arm_crunch,bird_dog,front_plank', A.items.map(i => i.move));
  check('A with an ab wheel starts on the wheel from the knees', buildSession(core, { gear: { wheel: true } }, { version: 'A' }).items[0].move === 'wheel_knees');
  check('B with a weight carries it; without, the side plank with the top leg up', buildSession(core, { gear: { weight: true } }, { version: 'B' }).items[3].move === 'suitcase_carry' && buildSession(core, {}, { version: 'B' }).items[3].move === 'side_plank_leg_raise');
  check('a hold a side is two timed steps, left then right, with a 5 s switch', (() => { const s = A.steps.filter(x => x.move === 'copenhagen_short'); return s.length === 6 && s[0].side === 'left' && s[1].side === 'right' && s[1].ready === 5 && s[0].mode === 'timed'; })());
  check('bird dog comes down a rung each round: 4, 3, 2 a side', A.steps.filter(x => x.move === 'bird_dog').map(x => x.reps).join() === '4,3,2');
  const C = buildSession(core, {}, { version: 'C' });
  check('C is 3 rounds of 5 stations at 45 s with 10 s to change, the side plank one level under the ladder', C.steps.filter(x => x.kind === 'work' && x.circuit).length === 15 && C.steps.find(x => x.circuit).seconds === 45 && C.steps.filter(x => x.circuit)[1].ready === 10 && C.steps.filter(x => x.circuit)[1].move === 'side_plank' && C.steps.filter(x => x.circuit)[1].side === 'left');
  const T = buildSession(core, {}, { version: 'A', test: true });
  check('a test day has the three plank tests after the warm-up and no finisher', T.steps.filter(x => x.mode === 'test').map(x => x.testId).join() === 'plank,sideLeft,sideRight' && !T.items.some(i => i.finisher) && T.steps.findIndex(x => x.mode === 'test') === 3);
  check('plank tests are due at the first session, then again in week 12 only', testDue(core, {}, 4) && !testDue(core, { tests: [{ week: 4, plank: 100 }] }, 5) && testDue(core, { tests: [{ week: 4, plank: 100 }] }, 12) && !testDue(core, { tests: [{ week: 12 }, { week: 4 }] }, 12));

  // the progression plan
  const rec = (version, over = {}, opts = {}) => { const s = buildSession(core, opts.state || {}, { version, ...(opts.o || {}) }); s.items.forEach((it, i) => { it.done = Array(it.rounds).fill(it.circuit ? 40 : it.target == null ? it.rounds : it.target); it.rpe = 8; Object.assign(it, (over[it.ladderId] || {})); }); return { id: 'r1', version, week: 4, date: '2026-12-10', light: !!(opts.o && opts.o.light), items: s.items, tests: {}, status: 'complete', endedAt: 1 }; };
  const next = (version, over, opts) => { const r = rec(version, over, opts); const out2 = applyResult(core, (opts && opts.state) || {}, r); return { ...out2, slot: id => resolve(core, out2.state, id) }; };
  let n = next('A', { crunch: { rpe: 6 }, front: { rpe: 9 }, side: { rpe: 10 } });
  check('Easy moves up a level, Hard adds 1 rep, Maxed none', n.slot('crunch').level === 3 && n.slot('crunch').target === 15 && n.slot('front').target === 11 && n.slot('side').target === 15, [n.slot('crunch').level, n.slot('crunch').target, n.slot('front').target, n.slot('side').target]);
  n = next('A', { crunch: { rpe: null }, side: { rpe: 6 }, plank_finish: { rpe: 8 } });
  check('unrated counts as Solid (+2 reps); an Easy hold moves to the harder hold; the finisher adds 10 s on Solid', n.slot('crunch').target === 14 && n.slot('side').entry.move === 'copenhagen_long' && n.slot('side').target === 10 && n.slot('plank_finish').target === 70, [n.slot('crunch').target, n.slot('side').entry.move, n.slot('side').target, n.slot('plank_finish').target]);
  n = next('A', { crunch: { done: [15, 14, 13], rpe: 8 } });
  check('beating the target counts: 13 was the least he did, so 15 next', n.slot('crunch').target === 15 && n.slot('crunch').level === 2, n.slot('crunch').target);
  n = next('A', { crunch: { done: [10, 10, 8], rpe: 8 } });
  check('a set short of the target repeats it', n.slot('crunch').target === 12 && n.changes.find(c => c.ladderId === 'crunch').kind === 'same');
  n = next('A', {}, { state: { slots: { crunch: { level: 1, target: 14 } } } });
  check('past the top of the range: up a level, at the bottom of its range', n.slot('crunch').level === 2 && n.slot('crunch').target === 10 && n.slot('crunch').entry.move === 'long_arm_crunch' && n.changes.find(c => c.ladderId === 'crunch').kind === 'level', n.changes);
  n = next('A', {}, { state: { slots: { side: { level: 3, target: 25 } } } });
  check('a hold past its range moves to the harder hold, not a longer one', n.slot('side').level === 4 && n.slot('side').entry.move === 'copenhagen_long' && n.slot('side').target === 10);
  const s1 = next('A', { side: { done: [12, 10, 9] } });
  const s2 = next('A', { side: { done: [12, 10, 9] } }, { state: s1.state });
  check('two sessions short of the bottom of the range: down a level', s1.slot('side').level === 3 && s1.slot('side').short === 1 && s2.slot('side').level === 2 && s2.slot('side').entry.move === 'side_plank' && s2.changes.find(c => c.ladderId === 'side').kind === 'down', s2.changes);
  n = next('A', {}, { o: { light: true } });
  check('a light week moves nothing', n.slot('crunch').target === 12 && n.changes.length === 1 && /Light week/.test(n.changes[0].text));
  n = next('A', { bird_dog: { rpe: 6 } });
  check('bird dog moves to 5, 4, 3 holds after a good day', n.slot('bird_dog').entry.holds.join() === '5,4,3');
  n = next('B', {}, { state: { gear: { weight: true } } });
  check('the carry adds 5 lb after a Solid day (25 to 30)', n.state.carryLb === 30 && resolve(core, n.state, 'carry').weightLb === 30);
  n = next('C', {});
  check('the circuit goes from 45 to 50 s on, still 10 s to change over', n.slot('circuit').entry.workSeconds === 50 && n.slot('circuit').entry.switchSeconds === 10 && buildSession(core, n.state, { version: 'C' }).steps.find(x => x.circuit).seconds === 50);
  n = next('B', {}, { state: { slots: { v_up: { level: 3, target: 10 }, reverse_crunch: { level: 1, target: 10 } } } });
  check('crunch-type reps stay at 60 or fewer: the tuck-up moves up a level instead of adding reps', n.slot('v_up').entry.move === 'v_up' && buildSession(core, n.state, { version: 'B' }).flexionReps <= 60, [n.slot('v_up').entry.move, n.slot('v_up').target, n.slot('reverse_crunch').target, buildSession(core, n.state, { version: 'B' }).flexionReps]);
  // over the block: three rounds of A at Solid end higher than they started on every ladder
  let st = {};
  for (const w of [4, 10]) st = commitSession(core, st, { ...rec('A', {}, { state: st }), id: 'w' + w, week: w, endedAt: w }).state;
  check('two Solid A sessions: long-arm crunch 12 to 15 a level up, plank saw 10 to 14, Copenhagen 15 to 25 s, plank 60 to 80 s', resolve(core, st, 'crunch').level === 3 && resolve(core, st, 'crunch').target === 15 && resolve(core, st, 'front').target === 14 && resolve(core, st, 'side').target === 25 && resolve(core, st, 'plank_finish').target === 80, ['crunch', 'front', 'side', 'plank_finish'].map(k => resolve(core, st, k).target));
  check('the log holds both, newest first, and the week finds its session', st.log.length === 2 && st.log[0].id === 'w10' && doneInWeek(st, 10).id === 'w10' && doneInWeek(st, 5) === null);
  const rr = rerate(core, st, 'w10', st.log[0].items.map(() => 6));
  check('changing the ratings later works the session out again from where it started (plank saw at 12, rated Easy, goes up a level)', resolve(core, rr.state, 'front').entry.move === 'plank_saw_long' && resolve(core, rr.state, 'front').target === 8 && /rated Easy/.test(rr.record.changes.find(c => c.ladderId === 'front').text), [resolve(core, rr.state, 'front').entry.move, resolve(core, rr.state, 'front').target]);
  check('an older session cannot be rated again', resolve(core, rerate(core, st, 'w4', st.log[1].items.map(() => 10)).state, 'front').target === 14);
  const hand = setByHand(core, {}, 'side', { level: 2 });
  check('set by hand: side plank level 2 at 25 s, then 35 s; a target past the range is held to it', resolve(core, hand, 'side').entry.move === 'side_plank' && resolve(core, hand, 'side').target === 25 && resolve(core, setByHand(core, hand, 'side', { target: 35 }), 'side').target === 35 && resolve(core, setByHand(core, hand, 'side', { target: 90 }), 'side').target === 45);
  check('the words for a dose', doseText(resolve(core, {}, 'crunch'), 3) === '3 × 12' && doseText(resolve(core, {}, 'side'), 3) === '3 × 15 s a side' && doseText(resolve(core, {}, 'bird_dog'), 3) === '4, 3, 2 a side, 10 s holds' && doseText(resolve(core, {}, 'plank_finish')) === 'up to 60 s', [doseText(resolve(core, {}, 'crunch'), 3), doseText(resolve(core, {}, 'side'), 3), doseText(resolve(core, {}, 'bird_dog'), 3), doseText(resolve(core, {}, 'plank_finish'))]);
  const geared = setGear(core, { slots: { front: { level: 2, target: 9 }, crunch: { level: 1, target: 12 } } }, 'wheel', true);
  check('switching the ab wheel on re-seats the front ladder at the wheel from the knees and leaves the others', resolve(core, geared, 'front').entry.move === 'wheel_knees' && resolve(core, geared, 'front').target === 6 && resolve(core, geared, 'crunch').target === 12 && resolve(core, setGear(core, geared, 'wheel', false), 'front').entry.move === 'plank_saw');
  const tlines = testLines(core, { plank: 165, sideLeft: 80, sideRight: 70 });
  check('plank test lines: 2:45 is in the top 20%; sides 13% apart is flagged', /top 20%/.test(tlines[0]) && /13% apart/.test(tlines[1]) && /even side to side/.test(testLines(core, { sideLeft: 80, sideRight: 78 })[0]), tlines);

  // ---- v1.34.0 (Cameron, Dec 13: "Overall there was too much breaks and downtime. This ab workout should be high-tempo
  // back to back workouts, limited rest. Overall too easy too. Increase intensity. I did not like plant walks either.
  // Switch. Should function similar to workout app where I start it and it goes") ----
  console.log('\nv1.34.0: home core runs by itself, back to back, harder, no plank walkouts');
  {
    const all = gears.flatMap(g => ['A', 'B', 'C'].flatMap(v => [{}, { short: true }, { light: true }].map(o => buildSession(core, { gear: g }, { version: v, ...o }))));
    check('there are no rest steps: every step is work with a clock, so the timer never waits for a tap', all.every(x => x.steps.every(st2 => st2.kind === 'work' && st2.mode !== 'test' && st2.seconds > 0 && st2.ready > 0)));
    check('the longest count before a move is 20 s (a new block); inside a block it is 10 s, and 5 s to switch sides', all.every(x => x.steps.every(st2 => st2.ready <= 20)) && A.steps.filter(x => x.section === 'Block 1 of 2').map(x => x.ready).join() === '20,10,5,10,10,5,10,10,5' && A.steps.find(x => x.section === 'Finisher').ready === 20, A.steps.map(x => x.ready));
    check('at least 70% of every session is work (v1.31.0 was about 60%)', all.every(x => x.workSeconds / x.seconds >= 0.7), all.map(x => (x.workSeconds / x.seconds).toFixed(2)));
    check('a set of reps gets its time on the clock: 10 plank saws at 3 s is 30 s; 12 long-arm crunches at 4 s is 48 s', A.steps.find(x => x.move === 'plank_saw').seconds === 30 && A.steps.find(x => x.move === 'plank_saw').mode === 'reps' && A.steps.find(x => x.move === 'long_arm_crunch').seconds === 48);
    const Bs = buildSession(core, {}, { version: 'B' });
    check('reps that are short holds get a beep to switch on: bird dog every 12 s, the plank arm and leg lift every 5 s', A.steps.find(x => x.move === 'bird_dog').pace === 12 && A.steps.find(x => x.move === 'bird_dog').seconds === 96 && Bs.steps.find(x => x.move === 'plank_bird_dog').pace === 5 && Bs.steps.find(x => x.move === 'plank_bird_dog').seconds === 50);
    check('a test day rests 1 minute between plank tests, not 2.5', Math.max(...T.steps.map(x => x.ready)) === 60 && T.steps.filter(x => x.mode === 'test').map(x => x.ready).join() === '10,60,60', T.steps.map(x => x.ready));
    const laddersText = JSON.stringify(core.ladders) + JSON.stringify(core.versions) + JSON.stringify(core.warmup);
    check('no plank walkout is left on any ladder, with or without gear; the old moves stay only so his Dec 13 record can name them', !/walkout/.test(laddersText) && ['walkout_knees', 'walkout_toes', 'walkout_long'].every(id => core.moves[id].retired && hasAnim(id)));
    check('without an ab wheel the front ladder is RKC plank, long-lever plank, plank saw, long-lever plank saw', [1, 2, 3, 4].map(l => resolve(core, setByHand(core, {}, 'front', { level: l }), 'front').entry.move).join() === 'rkc_plank,long_lever_plank,plank_saw,plank_saw_long');
    check('each change rests on three sources', ['Klika', 'Iversen', 'ACSM'].every(x => core.format.note.includes(x)) && ['Schoenfeld', 'McGill', 'Cugliari'].every(x => core.frontSwap.note.includes(x)) && ['Refalo', 'ACSM', 'Lum'].every(x => core.harder.note.includes(x)));
    check('harder starts: B opens on the plank arm and leg lift, straight-leg reverse crunch and the side plank with the top leg up at 20 s', Bs.items.map(i => `${i.move} ${i.target}`).join() === 'tuck_up 8,plank_bird_dog 5,reverse_crunch_straight 8,side_plank_leg_raise 20,hollow_hold 60', Bs.items.map(i => `${i.move} ${i.target}`));
    check('the start above the bottom of the range is only for a ladder nobody has touched: by hand, level 1 starts at 10', resolve(core, {}, 'crunch').target === 12 && resolve(core, setByHand(core, {}, 'crunch', { level: 1 }), 'crunch').target === 10);
    n = next('A', { front: { rpe: 6 } }, { state: { slots: { front: { level: 4, target: 10 } } } });
    check('rated Easy at the top level: 3 more reps', n.slot('front').level === 4 && n.slot('front').target === 13, [n.slot('front').level, n.slot('front').target]);
    // his own state on Dec 13: walkout from the knees at level 2, Copenhagen earned up to 25 s
    const his = { gear: {}, slots: { front: { level: 2, target: 5, short: 0 }, side: { level: 3, target: 25, short: 0 } }, log: [{ id: 'old', week: 4 }], tests: [{ week: 4, plank: 62 }] };
    const up = migrate(core, his);
    check('his state moves over: the front ladder restarts at the plank saw, 10 reps; his 25 s Copenhagen and his log stay', resolve(core, up, 'front').entry.move === 'plank_saw' && resolve(core, up, 'front').target === 10 && resolve(core, up, 'side').target === 25 && up.log.length === 1 && up.v === core.coreVersion && his.slots.front.level === 2);
    const later = migrate(core, setByHand(core, up, 'front', { level: 4 }));
    check('moving over happens once: a level set afterwards is kept', resolve(core, later, 'front').entry.move === 'plank_saw_long');
    check('the session carries the version of its data, so one left part-way under the old shape is not picked up', A.coreVersion === '2.0');
  }
}

// ---- v1.32.0: the VO2 max ring (was Hard efforts) and the Abs ring (Cameron, Dec 13: "Lets name it VO2 max or
// something if thats what its doing. Add abs section in here too") ----
console.log('\nv1.32.0: VO2 max and Abs rings');
{
  const st = { ...settings, startDate: '2026-11-16' };
  // his week 4 as synced on Dec 12: Lift 2 on Wed Dec 9 with 12 Engine minutes, the long run Sat Dec 12 (max HR 177)
  const sessions = [
    { id: 's1', sessionId: 'lift1', week: 4, date: '2026-12-07', status: 'complete', engineMinutes: 0 },
    { id: 's2', sessionId: 'lift2', week: 4, date: '2026-12-09', status: 'complete', engineMinutes: 12 },
    { id: 's3', sessionId: 'lift3', week: 4, date: '2026-12-11', status: 'complete', engineMinutes: 0 }
  ];
  const long = { id: 'g-1', date: '2026-12-12', type: 'Long run', planId: 'run2', typeLocked: true, distance: 4.01, minutes: 40, hr: 152, maxHr: 177, week: 4, source: 'garmin' };
  const sun = new Date(2026, 11, 13, 12, 14);
  const rings1 = weekRings({ plan, rules, settings: st, sessions, runs: [long], week: 4, today: sun });
  const v = rings1.find(r => r.key === 'hard');
  check('the ring is called VO2 max and keeps its key', v.label === 'VO2 max' && rings1.map(r => r.key).join() === 'lifts,runs,hard', rings1.map(r => r.label));
  check('his week 4: 1 of 2, the Engine (Wed Dec 9, 12 min); the long run does not count', v.done === 1 && v.items[0].done && v.items[0].date === '2026-12-09' && v.items[0].minutes === 12 && !v.items[1].done, v.items);
  check('the intervals were planned Tue Dec 8; Sun Dec 13 is the last day of the week', v.items[1].date === '2026-12-08' && v.items[1].status === 'open' && v.weekEnd === '2026-12-13' && v.today === '2026-12-13', v.items[1]);
  const iv = { id: 'g-2', date: '2026-12-13', type: 'Intervals', planId: 'run1', typeLocked: true, distance: 3, minutes: 31, hr: 165, week: 4, source: 'garmin' };
  const v2 = weekRings({ plan, rules, settings: st, sessions, runs: [long, iv], week: 4, today: sun }).find(r => r.key === 'hard');
  check('today\'s intervals, counted, make it 2 of 2 and show today\'s date', v2.done === 2 && v2.items[1].done && v2.items[1].date === '2026-12-13' && v2.detail === 'Engine, Intervals', v2);
  const cut = sessions.map(s => (s.sessionId === 'lift2' ? { ...s, engineMinutes: 0 } : s));
  const v3 = weekRings({ plan, rules, settings: st, sessions: cut, runs: [long], week: 4, today: sun }).find(r => r.key === 'hard');
  check('an Engine cut short of every minute does not count; its planned day is Wed Dec 9', v3.done === 0 && !v3.items[0].done && v3.items[0].date === '2026-12-09' && v3.items[0].minutes === null, v3.items[0]);
  check('Abs ring: none before week 4, 0 of 1 to come, 1 of 1 once done', coreRing(null) === null
    && coreRing({ version: 'A', done: null }).done === 0 && coreRing({ version: 'A', done: null }).of === 1 && coreRing({ version: 'A', done: null }).label === 'Abs'
    && coreRing({ version: 'A', done: { date: '2026-12-10', status: 'complete' } }).done === 1);
}

// ---- v1.32.1: every file the app loads carries its version (Dec 13: v1.32.0 showed a black screen on his phone and
// computer; a new app.js with an old rings.js gives exactly that, so no file may be fetched without the version) ----
console.log('\nv1.32.1: versioned files');
{
  const { readdirSync } = await import('node:fs');
  const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const html = read('index.html'), sw = read('sw.js'), dataJs = read('js/data.js');
  const ver = (dataJs.match(/APP_VERSION = '([\d.]+)'/) || [])[1];
  const mods = readdirSync(new URL('../js/', import.meta.url)).filter(f => f.endsWith('.js')).sort();
  const map = JSON.parse((html.match(/<script type="importmap">([\s\S]*?)<\/script>/) || [])[1] || '{}').imports || {};
  check('sw.js VERSION is the app version', sw.includes(`const VERSION = 'v${ver}';`), ver);
  check('the import map gives every module in js/ the app version, and nothing else', Object.keys(map).length === mods.length && mods.every(m => map[`./js/${m}`] === `./js/${m}?v=${ver}`), mods.filter(m => map[`./js/${m}`] !== `./js/${m}?v=${ver}`));
  check('the import map comes before the first module script', html.indexOf('type="importmap"') < html.indexOf('type="module"'));
  check('index.html loads app.js, the CSS and xlsx with the version', html.includes(`src="js/app.js?v=${ver}"`) && html.includes(`href="css/app.css?v=${ver}"`) && html.includes(`href="css/polish.css?v=${ver}"`) && html.includes(`src="vendor/xlsx.mini.min.js?v=${ver}"`));
  const listed = (sw.match(/const VERSIONED = \[([\s\S]*?)\];/) || [])[1] || '';
  check('the service worker caches every module under its versioned URL', mods.every(m => listed.includes(`'./js/${m}'`)), mods.filter(m => !listed.includes(`'./js/${m}'`)));
  const dataFiles = readdirSync(new URL('../data/', import.meta.url)).filter(f => /\.(json|yml)$/.test(f));
  check('the service worker caches every data file the app reads', dataFiles.every(f => listed.includes(`'./data/${f}'`)), dataFiles.filter(f => !listed.includes(`'./data/${f}'`)));
  const unversioned = mods.map(m => [m, read('js/' + m)]).filter(([, t]) => /fetch\((['"`])(data|js|css)\//.test(t) && !/fetch\(`(data|js|css)\/[^`]*\?v=\$\{APP_VERSION\}`/.test(t));
  check('no module fetches one of the app\'s files without the version', unversioned.length === 0, unversioned.map(x => x[0]));
  check('the start-up check is in index.html and boot() tells it the modules loaded', html.includes('The app did not start') && html.includes('boot-reload') && read('js/app.js').includes('window.__appStarted = true'));
}

// ---- v1.33.0: interval paces follow the fast parts and how they felt (Cameron, Dec 13: "I Just left a note saying
// that the interval run was easy and I could go for 7:30 pace next time. Ensure that logic is in moving forward"),
// run check-ins, the Plan tab's last-week line and past weeks on the lift chart, the Progress tab's runs ----
console.log('\nv1.33.0: interval paces from the fast parts, run check-ins, last week, past weeks, run progress');
{
  const st = { ...settings, startDate: '2026-11-16' };
  const run1 = plan.runs.find(r => r.intervals);
  const run2 = plan.runs.find(r => r.distance);
  const MI = 1609.344;
  // Garmin's split for his Dec 13 watch workout: 5 fast parts of 2:00 at 7:25 a mile (444.8 s)
  const act = { splitSummaries: [{ splitType: 'INTERVAL_ACTIVE', noOfSplits: 5, duration: 600.2, averageSpeed: MI / 444.8 }, { splitType: 'INTERVAL_RECOVERY', noOfSplits: 5, duration: 450 }] };
  const fs = fastSplit(act);
  check('fastSplit reads Garmin\'s interval split: 5 reps, 600 s, 7:25 a mile', fs.fastReps === 5 && fs.fastSeconds === 600 && Math.round(fs.fastPace * 60) === 445, fs);
  check('a run with no workout on the watch (one split, the whole run) has no fast parts', fastSplit({ splitSummaries: [{ splitType: 'INTERVAL_ACTIVE', noOfSplits: 1, duration: 1600, averageSpeed: 3.3 }] }).fastPace === null && fastSplit({}).fastReps === null);
  const dec13 = { id: 'garmin-25387870393', date: '2026-12-13', type: 'Intervals', planId: 'run1', typeLocked: true, distance: 2.76, minutes: 27.28, hr: 163, maxHr: 186, week: 4, source: 'garmin', ...fs };
  const nov26 = { id: 'garmin-nov26', date: '2026-11-26', type: 'Intervals', planId: 'run1', typeLocked: true, distance: 2.6, minutes: 28, hr: 160, maxHr: 186, week: 2, source: 'garmin', fastReps: 5, fastSeconds: 600, fastPace: 7.38 };
  const fp = fastParts(run1, dec13);
  check('fastParts: 2-minute reps matched to the 2-minute stage', fp.reps === 5 && fp.hardMin === 2 && fp.pace === 445 && fp.stage && fp.stage.pace === '7:45-8:15', fp);
  check('paceRange and vdotForFastEnd agree: the VDOT for a 7:30 fast end gives 7:30 again', paceRange(vdotForFastEnd(450, 3, run1.paceFrom5k), 3, run1.paceFrom5k).fast === 450);
  check('parsePaceRange reads "7:45-8:15"', JSON.stringify(parsePaceRange('7:45-8:15')) === JSON.stringify({ fast: 465, slow: 495 }));

  const wk5 = (runs) => prescription(run1, 5, runs, '2026-12-14');
  const easy = { ...dec13, feel: 'easy' };
  const p5 = wk5([nov26, easy]);
  check('his Dec 13 run, rated Easy: Tue Dec 15 is 5 × 3 min at 7:30-7:45, aim 7:30', p5.pace === '7:30-7:45' && p5.reps === 5 && p5.hardMin === 3 && p5.aim === 450 && p5.paceRun && p5.paceRun.id === dec13.id && !p5.paceFrom, p5);
  check('the lines say where the pace came from, the aim and the heart-rate check (186 > 180, so no extra step)', /from your Dec 13 intervals: fast parts 7:25/.test(p5.lines[0]) && p5.lines.some(l => l === 'Aim: 7:30, the fast end, since your last intervals felt easy.') && p5.lines.some(l => /reached 186\. If it passes 180 before the last 30 s of a fast part, ease toward 7:45/.test(l)), p5.lines);
  const a = paceAnchors(run1, [nov26, easy]);
  check('the Nov 26 run is before the rule started (paceFromRuns.from) and moves nothing', a.events.length === 1 && a.events[0].id === dec13.id && a.events[0].moved === 'faster' && !a.events[0].flagged && a.events[0].hrOver, a.events);
  const unrated = wk5([dec13]);
  check('unrated: the range still moves to the pace he ran, with no aim line', unrated.pace === '7:30-7:45' && unrated.aim === null && !unrated.lines.some(l => /^Aim/.test(l)), unrated);
  const cool = wk5([{ ...easy, maxHr: 178 }]);
  check('Easy with heart rate in range starts 5 s faster still: 7:25 on 3-minute reps', cool.range.fast === 445 && cool.aim === 445, cool.range);
  const hard = wk5([{ ...dec13, feel: 'hard' }]);
  check('rated Hard: the range holds at the plan\'s 8:00-8:25 for week 5, aim the slow end', hard.pace === '8:00-8:25' && !hard.paceRun && hard.aim === 505 && hard.lines.some(l => l === 'Aim: 8:25, the slow end, since your last intervals felt hard.'), hard.lines);
  const slowHard = paceAnchors(run1, [{ ...dec13, fastPace: 8.5, feel: 'hard' }]).events[0];
  check('Hard and short of the pace (8:30 vs 7:45-8:15): the range eases 5 s', slowHard.moved === 'slower' && slowHard.to.fast === 470, slowHard);
  const slowOk = paceAnchors(run1, [{ ...dec13, fastPace: 8.5, feel: 'solid' }]).events[0];
  check('short of the pace but not Hard: holds', slowOk.moved === null && /holds/.test(slowOk.why), slowOk);
  const fast = { ...dec13, fastPace: 400 / 60, feel: 'easy' };
  const ev = paceAnchors(run1, [fast]).events[0];
  check('a fast part 14% faster than asked waits for his OK and moves nothing', ev.flagged && ev.moved === null && /14% faster than the 7:45-8:15 asked/.test(ev.why) && wk5([fast]).pace === '8:00-8:25', ev);
  check('"The pace is right" (paceOk) lets it count', paceAnchors(run1, [{ ...fast, paceOk: 400 }]).events[0].moved === 'faster');
  const fiveK = { id: 'g-5k', date: '2026-12-29', type: '5K test', planId: 'run1', typeLocked: true, distance: 3.11, minutes: 24, week: 7 };
  const p8 = prescription(run1, 8, [easy, fiveK], '2027-01-04');
  check('a 5K check-in after the run sets the range from the 5K and drops the aim', p8.paceFrom && p8.paceFrom.id === 'g-5k' && !p8.paceRun && p8.aim === null && p8.pace === paceFrom5k(fiveKSeconds(fiveK), 3, run1.paceFrom5k), p8);
  const p9 = prescription(run1, 9, [easy, fiveK, { ...dec13, id: 'g-jan5', date: '2027-01-05', feel: 'easy', fastSeconds: 900, fastReps: 5, fastPace: 7.2 }], '2027-01-11');
  check('an interval run after the 5K moves the range again (3-minute reps at 7:12 on 4-minute week)', p9.paceRun && p9.paceRun.id === 'g-jan5', p9);

  // the weeks ahead (Runs tab)
  const sun = new Date(2026, 11, 14, 9, 0);
  const ip = intervalPlan(plan, st, [nov26, easy], run1, sun);
  const w = n => ip.find(x => x.week === n);
  check('weeks ahead: weeks 5 and 6 ask 7:30-7:45, aim 7:30; week 7 is the 5K check-in', w(5).pace === '7:30-7:45' && w(6).pace === '7:30-7:45' && w(5).aim === 450 && w(7).kind === 'test', [w(5), w(6), w(7)].map(x => x.pace || x.kind));
  check('after the check-in, estimates at the steady rate: week 8 ~7:25-7:40, week 9 (4 min) ~7:30-7:45', w(8).pace === null && w(8).waitsFor === 7 && w(8).est.text === '7:25-7:40' && w(9).est.text === '7:30-7:45' && w(9).hardMin === 4, [w(8).est, w(9).est]);
  const lp = longRunPlan(plan, st, [{ id: 'lr', date: '2026-12-12', type: 'Long run', planId: 'run2', typeLocked: true, distance: 4.01, minutes: 43.9, hr: 152 }], run2, sun);
  check('long runs ahead: 4.25 mi Dec 19, then 4.5, 4.75, 5, 5.5, 6, 6.5, 7 mi by week 12', lp.slice(4).map(x => x.miles).join() === '4.25,4.5,4.75,5,5.5,6,6.5,7' && lp[4].date === '2026-12-19', lp.slice(4).map(x => x.miles));

  // run check-ins
  check('isPacedRun: his Dec 13 intervals yes; Nov 26 (before the rule) and a long run no', isPacedRun(plan, dec13) && !isPacedRun(plan, nov26) && !isPacedRun(plan, { ...dec13, type: 'Long run', planId: 'run2' }));
  const nx = nextIntervals(plan, st, [nov26, easy], sun);
  check('nextIntervals on Mon Dec 14: week 5, Tue Dec 15', nx.week === 5 && nx.date === '2026-12-15' && nx.ask.pace === '7:30-7:45', nx && { week: nx.week, date: nx.date });
  check('paceEventFor finds the run\'s event', paceEventFor(plan, [easy], easy).moved === 'faster' && paceEventFor(plan, [easy], nov26) === null);
  const say = runCheckinSay(plan, st, [nov26, easy], easy, sun);
  check('the check-in answer: fast parts vs the ask, the next intervals with the aim, and the heart rate', /rated Easy/.test(say) && /Fast parts 7:25 a mile against 7:45-8:15 asked/.test(say) && /Next intervals Tue, Dec 15: 5 × 3 min at 7:30-7:45, aim 7:30/.test(say) && /Heart rate reached 186/.test(say), say);
  const lsay = runCheckinSay(plan, st, [{ id: 'lr', date: '2026-12-12', type: 'Long run', planId: 'run2', typeLocked: true, distance: 4.01, minutes: 43.9, hr: 152 }], { id: 'lr', date: '2026-12-12', type: 'Long run', planId: 'run2', typeLocked: true, distance: 4.01, minutes: 43.9, hr: 152 }, sun);
  check('a long run check-in says the next long run and its heart rate', /Next long run 4\.25 mi, week 5, heart rate 130-150/.test(lsay), lsay);
  check('FEELS: Easy, Solid, Hard', FEELS.map(f => f.id).join() === 'easy,solid,hard');
  const ch = changesFor({ tags: ['run_easy'], runId: dec13.id }, { plan, rules, targets: {}, restAdjust: {}, runs: [dec13] });
  check('a check-in with Run felt easy rates the run', ch.length === 1 && ch[0].kind === 'runFeel' && ch[0].to === 'easy' && ch[0].from === null, ch);
  check('the same rating again changes nothing', changesFor({ tags: ['run_easy'], runId: dec13.id }, { plan, rules, targets: {}, restAdjust: {}, runs: [easy] }).length === 0);
  const rep = replyFor({ tags: ['run_easy'], runId: dec13.id }, ch, plan, { runSay: say });
  check('the reply carries the run answer', rep.includes('Next intervals Tue, Dec 15'), rep);

  // the one-time upgrade for his Dec 13 note
  const note = { id: 'chk_mxmhv6os_p7hrv', date: '2026-12-13', text: 'Run felt pretty good actually. Think I could probably shoot for 7:30 pace basleine next time', tags: [] };
  const up = upgrade1330({ runs: [nov26, dec13], checkins: [note], plan });
  const tied = up.checkins.find(c => c.id === note.id);
  check('upgrade1330 ties his Dec 13 note to the run and rates it Easy', up.runs.length === 1 && up.runs[0].feel === 'easy' && up.runs[0].feelFrom === 'checkin' && tied.runId === dec13.id && tied.reply === DEC13_NOTE.reply, up);
  const after = nextIntervals(plan, st, [nov26, up.runs[0]], sun);
  check('the upgrade\'s reply matches what the app now asks (pace, aim, the 5K date)', DEC13_NOTE.reply.includes(`5 × 3 min at ${after.ask.pace}, aim ${fmtSeconds(after.ask.aim)}`) && DEC13_NOTE.reply.includes('Tue Dec 15') && runDay(plan, st, 'run1', 7) === '2026-12-29', after.ask.pace);
  check('a note already tied, or a run he rated himself, is left alone', upgrade1330({ runs: [dec13], checkins: [{ ...note, runId: 'x' }], plan }).checkins === null
    && upgrade1330({ runs: [{ ...dec13, feel: 'solid' }], checkins: [note], plan }).runs.length === 0);

  // Plan tab: the faint last-week line
  const s1 = plan.sessions.find(x => x.id === 'lift1');
  const blk = s1.blocks.find(b => (b.items || []).some(i => i.exercise === 'back_squat'));
  const it = blk.items.find(i => i.exercise === 'back_squat');
  const squatSets = (wt, n, tw) => Array.from({ length: n }, (_, k) => ({ exerciseId: 'back_squat', set: k + 1, weight: wt, reps: 5, done: true, target: { weight: tw, reps: 5 } }));
  const last = [{ id: 'w4', sessionId: 'lift1', week: 4, date: '2026-12-07', startedAt: '2026-12-07T17:00', sets: squatSets(195, 3, 195) }];
  const dataL = { plan, rules, settings: st, sessions: last };
  check('vsLast: 200 after 195 reads "↑ 5 lb from last week"', vsLast(dataL, it, blk, { weight: 200, reps: 5 }, 'build', 5).text === '↑ 5 lb from last week');
  check('vsLast: the same weight and reps reads "Same as last week"', vsLast(dataL, it, blk, { weight: 195, reps: 5 }, 'build', 5).dir === 'same');
  check('vsLast: it reads the weight he lifted on most sets (115 done on a 110 ask, next 115 is the same)', vsLast({ ...dataL, sessions: [{ ...last[0], sets: squatSets(115, 3, 110) }] }, it, blk, { weight: 115, reps: 5 }, 'build', 5).dir === 'same');
  check('vsLast: two weeks back says the week; nothing logged says nothing', vsLast(dataL, it, blk, { weight: 200, reps: 5 }, 'build', 6).text === '↑ 5 lb from week 4' && vsLast({ ...dataL, sessions: [] }, it, blk, { weight: 200, reps: 5 }, 'build', 5) === null);

  // the lift chart's past weeks
  const past = pastColumns({ sessions: [{ week: 1, date: '2026-11-17', sets: [...squatSets(185, 1, 185), { exerciseId: 'back_squat', weight: 195, reps: 4, done: true }, { exerciseId: 'back_squat', weight: 135, reps: 5, done: true, ramp: true }] }], exerciseId: 'back_squat', ex: plan.exercises.back_squat, settings: st, rules, firstWeek: 3 });
  check('pastColumns: a column a week before the projection, the heaviest work set (ramp-ups left out), a week with none empty', past.length === 2 && past[0].past.weight === 195 && past[0].past.reps === 4 && past[0].past.max === roundEst(epley(195, 4), rules) && past[1].past === null, past);
  check('pastColumns: none for a lift never logged, and none before its first week', pastColumns({ sessions: [], exerciseId: 'back_squat', ex: plan.exercises.back_squat, settings: st, rules, firstWeek: 5 }).length === 0);
  const pu = pastColumns({ sessions: [{ week: 2, date: '2026-11-25', sets: [{ exerciseId: 'weighted_pullup', weight: 30, reps: 5, done: true }] }], exerciseId: 'weighted_pullup', ex: plan.exercises.weighted_pullup, settings: { ...st, bodyweightLb: 165 }, rules, firstWeek: 3 });
  check('pastColumns: a weighted pull-up\'s max counts bodyweight, then takes it off (week 1 not logged, so it starts at week 2)', pu.length === 1 && pu[0].past.max === roundEst(epley(195, 5) - 165, rules), pu);

  // Progress tab: runs
  const rp = runProgress([nov26, easy, { id: 'lr', date: '2026-12-12', type: 'Long run', planId: 'run2', typeLocked: true, distance: 4.01, minutes: 43.9, hr: 152 }, { id: 'old', date: '2026-10-26', type: 'Intervals', fastPace: 7, fastReps: 5 }], plan, st, rules);
  check('runProgress: fast parts by date from the plan start (7:23, 7:25), the long run, no 5K yet', rp.intervals.map(x => x.pace).join() === '443,445' && rp.longs.length === 1 && rp.longs[0].miles === 4.01 && rp.tests.length === 0 && rp.cap === 7, rp);
}


// ---- v1.35.0: Cameron's notes after Lift 1 on Dec 14 ("I accidentally pressed trim and couldnt undo", "I want to see
// last week lift on the screen", "break between standing dumbell curl and tricep extension is weirdly long first set",
// "play a fun little ding or song at workout completion"). Made-up records shaped like his (his log never goes in the
// app repo). ----
{
  console.log('\nv1.35.0: undo a trim, last week on the set, even finisher set-ups, a finish tune');
  const tg = { ...targets, back_squat: { weight: 205, reps: 5 }, rdl: { weight: 195, reps: 8 }, calf_raise: { weight: 105, reps: 13 }, bss: { weight: 70, reps: 9 }, leg_curl: { weight: 100, reps: 12 }, curl: { weight: 60, reps: 11 }, oh_tri_ext: { weight: 90, reps: 11 }, ab_wheel: { weight: null, reps: 11 } };

  // 1. set-up times that could only grow
  const rec = (ex, at, lead) => ({ exerciseId: ex, done: true, at, lead, weight: 90, reps: 9, target: { weight: 90, reps: 9 } });
  const sess = (date, sets) => ({ date, startedAt: `${date}T23:00:00Z`, sets });
  const hist = [
    sess('2026-11-24', [rec('oh_tri_ext', 'a', { plan: 30, setup: 30, took: 96, paused: 0, by: 'tap', tap: 95 }), rec('ab_wheel', 'b', { plan: 15, setup: 15, took: 90, paused: 0, by: 'tap', tap: 89, ext: 30 })]),
    sess('2026-11-25', [rec('oh_tri_ext', 'c', { plan: 30, setup: 30, took: 131, paused: 0, by: 'tap', tap: 126 })]),
    sess('2026-12-07', [rec('oh_tri_ext', 'd', { plan: 115, setup: 115, took: 115, paused: 0, by: 'timer' }), rec('ab_wheel', 'd2', { plan: 15, setup: 15, took: 45, paused: 0, by: 'timer', ext: 30 })]),
    sess('2026-12-14', [rec('oh_tri_ext', 'e', { plan: 115, setup: 115, took: 115, paused: 0, by: 'timer' })])
  ];
  const oldRules = { ...rules, pacing: { ...rules.pacing, setup: { ...rules.pacing.setup, dropOldTaps: false, maxSeconds: 300 } } };
  const now = learnPacing({ sessions: hist, plan, rules, settings: {} });
  const was = learnPacing({ sessions: hist, plan, rules: oldRules, settings: {} });
  check('setupStartsItself: dumbbells, machines and the ab wheel start by themselves; barbells wait; Settings off means all do', setupStartsItself(rules, plan.exercises.oh_tri_ext) && setupStartsItself(rules, plan.exercises.ab_wheel) && !setupStartsItself(rules, plan.exercises.rdl) && setupStartsItself(rules, plan.exercises.rdl, { confirmSetup: false }));
  check('the triceps extension\'s Set-up done taps from Nov 24-25 no longer count: back to the dumbbell\'s 30 s', !(now.oh_tri_ext && now.oh_tri_ext.setupSeconds) && was.oh_tri_ext.setupSeconds === 115, [now.oh_tri_ext, was.oh_tri_ext]);
  const bb = [sess('2026-11-24', [{ ...rec('rdl', 'f', { plan: 60, setup: 60, took: 175, paused: 0, by: 'tap', tap: 170 }) }]), sess('2026-11-26', [{ ...rec('rdl', 'g', { plan: 60, setup: 60, took: 180, paused: 0, by: 'tap', tap: 176 }) }])];
  check('a barbell lift still asks for the tap, so its taps still teach it', learnPacing({ sessions: bb, plan, rules, settings: {} }).rdl.setupSeconds > 60);
  const ext = [sess('2026-12-07', [rec('leg_curl', 'h', { plan: 65, setup: 35, took: 95, paused: 0, by: 'timer', ext: 30 })]), sess('2026-12-14', [rec('leg_curl', 'i', { plan: 50, setup: 35, took: 80, paused: 0, by: 'timer', ext: 30 })])];
  check('two +30 s on a set-up that starts by itself still teach more time (the leg curl\'s 1:05 stays)', learnPacing({ sessions: ext, plan, rules, settings: {} }).leg_curl.setupSeconds === 65);
  const skip = [sess('2026-12-16', [rec('leg_curl', 'j', { plan: 65, setup: 65, took: 25, paused: 0, by: 'skip' })]), sess('2026-12-21', [rec('leg_curl', 'k', { plan: 65, setup: 65, took: 22, paused: 0, by: 'skip' })])];
  check('... and Start now on it twice teaches less', learnPacing({ sessions: [...ext, ...skip], plan, rules, settings: {} }).leg_curl == null || !(learnPacing({ sessions: [...ext, ...skip], plan, rules, settings: {} }).leg_curl.setupSeconds >= 65));
  const gaps = pacing => {
    const tl = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 5, targets: tg, pacing });
    const at = r => tl.steps.findIndex(x => x.kind === 'set' && x.exerciseId === 'oh_tri_ext' && x.round === r);
    const ab = r => tl.steps.findIndex(x => x.kind === 'set' && x.exerciseId === 'ab_wheel' && x.round === r);
    return [tl.steps[at(1) - 1].seconds, tl.steps[at(2) - 1].seconds, tl.steps[ab(1) - 1].seconds, tl.steps[ab(2) - 1].seconds];
  };
  check('Lift 1 finisher: curl to triceps 30 s in round 1 (was 1:55) and 12 s after; triceps to ab wheel 15 s (was 1:10), then 12 s', gaps(now).join() === '30,12,15,12' && gaps(was).join() === '115,12,70,12', [gaps(now), gaps(was)]);

  // 2. last week on the set
  const last = { date: '2026-12-09', week: 4, sets: [{ weight: 95, reps: 5, rpe: 8 }, { weight: 95, reps: 6 }, { weight: 95, reps: 6, rpe: 9 }, { weight: 95, reps: 5 }], target: { weight: 95, reps: 5 } };
  const up = lastWeekLine(last, { target: { weight: 100, reps: 5 } }, 5);
  check('last week 95 lb × 5, 6, 6, 5 and today 100 × 5: "Last week", ↑ 5 lb', up.label === 'Last week' && up.text === '95 lb × 5, 6, 6, 5' && up.dir === 'up' && up.change === '5 lb', up);
  check('the same weight with a rep more: ↑ 1 rep; the same: Same; lighter: ↓ 5 lb', lastWeekLine(last, { target: { weight: 95, reps: 6 } }, 5).change === '1 rep' && lastWeekLine(last, { target: { weight: 95, reps: 5 } }, 5).dir === 'same' && lastWeekLine(last, { target: { weight: 90, reps: 5 } }, 5).dir === 'down');
  check('done earlier this week it names the day; two weeks back, the week', lastWeekLine({ ...last, week: 5, date: '2026-12-14' }, { target: { weight: 95, reps: 5 } }, 5).label === 'Monday' && lastWeekLine({ ...last, week: 3 }, { target: { weight: 95, reps: 5 } }, 5).label === 'Week 3');
  check('a hold reads in seconds (side plank 30 s, today 35 s: ↑ 5 s); the ab wheel in reps', (() => { const h = lastWeekLine({ week: 4, sets: [{ weight: null, reps: 30 }, { weight: null, reps: 30 }], target: { weight: null, reps: 30 } }, { holdSeconds: 35, target: { weight: null, reps: 35 } }, 5); return h.text === '30, 30 s' && h.change === '5 s'; })()
    && lastWeekLine({ week: 4, sets: [{ weight: null, reps: 11 }, { weight: null, reps: 11 }], target: { weight: null, reps: 11 } }, { target: { weight: null, reps: 12 } }, 5).text === '11, 11 reps');
  check('weights that changed part-way read in runs: 165 × 2, 2 / 175 × 2, 3', lastWeekLine({ week: 4, sets: [{ weight: 165, reps: 2 }, { weight: 165, reps: 2 }, { weight: 175, reps: 2 }, { weight: 175, reps: 3 }], target: { weight: 165, reps: 2 } }, { target: { weight: 165, reps: 2 } }, 5).text === '165 × 2, 2 / 175 × 2, 3');
  check('it reads the weight he lifted on most sets (115 done on a 110 ask, today 115: Same)', lastWeekLine({ week: 4, sets: [{ weight: 115, reps: 5 }, { weight: 115, reps: 5 }, { weight: 110, reps: 5 }], target: { weight: 110, reps: 5 } }, { target: { weight: 115, reps: 5 } }, 5).dir === 'same');
  check('no line on a ramp-up, or with nothing logged', lastWeekLine(last, { ramp: true, target: { weight: 45, reps: 5 } }, 5) === null && lastWeekLine(null, { target: { weight: 100, reps: 5 } }, 5) === null);
  const lr = lastResults([{ date: '2026-12-14', week: 5, sessionName: 'Lift 1', sets: [{ exerciseId: 'curl', done: true, weight: 60, reps: 11, target: { weight: 60, reps: 11 }, round: 1 }, { exerciseId: 'curl', done: true, weight: 60, reps: 10, target: { weight: 60, reps: 11 }, round: 2 }] }]);
  check('lastResults keeps the week and the first set\'s ask', lr.curl.week === 5 && lr.curl.target.weight === 60 && lr.curl.target.reps === 11 && lr.curl.sets.length === 2);
  const withHist = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 6, targets: tg, history: lr });
  const fc = withHist.steps.find(x => x.kind === 'set' && x.exerciseId === 'curl' && x.round === 1);
  check('a finisher\'s sets carry last time now (the curl: 60 lb × 11, 10)', fc.last && lastWeekLine(fc.last, fc, 6).text === '60 lb × 11, 10' && lastWeekLine(fc.last, fc, 6).label === 'Last week', fc.last);

  // 3. Undo trim
  const mk = (tl0, st) => {
    const tl = tl0 || buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 5, targets: tg });
    const p = new Player({ timeline: tl, plan, rules, settings: st || settings, targets: tg, container: null, onFinish: () => {} });
    p.renderStep = () => {}; p.persist = () => {}; p.cue = () => {}; p.scheduleNotification = () => {};
    p.s.sessionStart = Date.now();
    return p;
  };
  const sig = st => `${st.uid}|${st.kind}|${st.seconds}|${st.name}|${st.setCount}|${st.roundCount}`;
  const p = mk();
  check('every built step has a uid (its place in the plan)', p.steps.every((x, i) => x.uid === i));
  const full = p.steps.map(sig);
  const at = p.steps.findIndex(x => x.blockId === 'C' && x.kind === 'set' && !x.ramp);
  for (let i = 0; i < at; i++) p.steps[i].done = true;
  p.s.idx = at; p.beginStep();
  p.trimTo({ rests: true, 'rounds:finisher': 2 });
  const r3 = q => q.steps.filter(x => x.blockType === 'finisher' && x.kind === 'set' && x.round === 3).length;
  check('his Dec 14 trim: shorter rests and finisher round 3 dropped', p.s.trims.some(n => /rests/.test(n)) && p.s.trims.some(n => /2 rounds instead of 3/.test(n)) && r3(p) === 0 && p.s.untrim && p.canUntrim(), p.s.trims);
  // further on, in the first rest that the trim made shorter
  const rk = p.steps.findIndex((x, i) => i > at && x.kind === 'rest' && x.trimmed);
  for (let i = at; i < rk; i++) p.steps[i].done = true;
  p.steps[at].record = { done: true }; p.s.idx = rk; p.beginStep(); p._untrimKey = null;
  const restNow = p.step;
  check('in a shorter rest later on, Undo trim is still on offer', p.canUntrim() && restNow.kind === 'rest' && restNow.trimmed);
  check('Undo trim puts it all back', p.untrim() === true);
  check('... every step from here is as it was before the trim (round 3 back, rests full length, names and counts)', p.steps.slice(at + 1).map(sig).join('\n') === full.slice(at + 1).join('\n') && r3(p) === 3);
  check('... the rest under way has its full time again, the steps done stay done', p.step.seconds === Number(full[rk].split('|')[2]) && p.step.seconds > restNow.seconds - 1 && p.steps.slice(0, rk).every(x => x.done), [p.step.seconds, full[rk]]);
  check('... and the record no longer says it was trimmed, with nothing left to undo', p.s.trims.length === 0 && p.s.untrim === null && !p.canUntrim() && p.s.timeline.plannedSeconds === buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 5, targets: tg }).plannedSeconds);

  // a trim undone once part of it is behind him
  const q = mk();
  const qa = q.steps.findIndex(x => x.blockId === 'C' && x.kind === 'set' && !x.ramp);
  for (let i = 0; i < qa; i++) q.steps[i].done = true;
  q.s.idx = qa; q.beginStep();
  const qo = shortOptions({ steps: q.steps, fromIdx: q.s.idx, rules, plan, nowSeconds: 0 });
  const fast = qo[qo.length - 1];
  q.trimTo(fast.res.cuts);
  check('Short on time, fastest, from block C: the stretch and two finisher rounds go', !q.steps.some(x => x.blockType === 'stretch') && q.s.short && q.s.short.when === 'during', q.s.trims);
  const last1 = q.steps.map((x, i) => [x, i]).filter(([x]) => x.blockType === 'finisher' && x.kind === 'set').pop()[1];
  for (let i = qa; i < last1; i++) q.steps[i].done = true;
  q.s.idx = last1; q.beginStep(); q._untrimKey = null;
  check('on the last set of the one round left: the cut sets of block C are behind him, rounds 2 and 3 and the stretch still ahead', q.canUntrim());
  q.untrim();
  check('... Undo brings back finisher rounds 2 and 3 and the stretch, not the split squat and leg curl sets he has gone past', r3(q) === 3 && q.steps.some(x => x.blockType === 'stretch' && x.kind === 'stretch') && q.steps.filter(x => x.kind === 'set' && x.exerciseId === 'bss').length === 2, q.steps.filter(x => x.kind === 'set' && x.exerciseId === 'bss').length);
  check('... in order after the set under way: round 1\'s rest, rounds 2 and 3, then the stretch', q.steps[q.s.idx + 1].name === 'Rest, round 1 of 3 done' && q.steps[q.steps.length - 1].kind === 'stretch' && q.steps.findIndex(x => x.round === 3 && x.kind === 'set') < q.steps.findIndex(x => x.kind === 'stretch'), q.steps.slice(q.s.idx + 1).map(x => x.kind + ':' + x.name));
  check('... the record keeps only what stayed cut (v1.39.0: no longer the stretch and rounds that came back)', q.s.trims.some(n => /2 sets instead of 3/.test(n)) && !q.s.trims.some(n => /Stretch|Finisher/.test(n)) && q.s.short && q.s.untrim === null, q.s.trims);

  // a short version picked on the start page
  const fullTl = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 5, targets: { ...tg, strict_press: { weight: 100, reps: 5 }, weighted_pullup: { weight: 35, reps: 5 }, incline_db_press: { weight: 120, reps: 8 }, cs_row: { weight: 65, reps: 6 }, lateral_raise: { weight: 30, reps: 14 }, incline_curl: { weight: 50, reps: 11 } } });
  const so = shortOptions({ steps: fullTl.steps, rules, plan });
  const pickS = so[so.length - 1];
  const shortTl = { ...fullTl, steps: pickS.res.steps, plannedSeconds: pickS.res.remainingSeconds, fullSteps: fullTl.steps, short: { minutes: pickS.minutes, fullSeconds: fullTl.plannedSeconds, notes: pickS.res.lines, cuts: pickS.res.cuts } };
  const s1 = mk(shortTl);
  check('the fastest Upper picked on the start page can be undone from the first step', s1.canUntrim() && !('fullSteps' in s1.s.timeline) && s1.s.untrim.steps.length === fullTl.steps.length);
  s1.untrim();
  check('... back to the full Upper: every step, the full plan time, no short version, no trims', s1.steps.map(sig).join('\n') === fullTl.steps.map(sig).join('\n') && s1.s.timeline.plannedSeconds === fullTl.plannedSeconds && s1.s.short === null && s1.s.trims.length === 0);

  // the trim sheet with nothing ticked puts everything back
  const t = mk();
  const ta = t.steps.findIndex(x => x.blockId === 'C' && x.kind === 'set' && !x.ramp);
  for (let i = 0; i < ta; i++) t.steps[i].done = true;
  t.s.idx = ta; t.beginStep();
  t.trimTo({ rests: true, 'rounds:finisher': 2 });
  check('unticking every cut undoes the trim', (t.trimTo({}), t.s.untrim === null && r3(t) === 3));

  // 4. the finish tune
  const tones = rules.cues.tones.done;
  const end = Math.max(...tones.map(([, dt, dur]) => dt + dur));
  const chord = tones.filter(([, dt]) => dt === Math.max(...tones.map(x => x[1])));
  check('the tune: four notes up, one back, a three-note chord, under 2 s, the chord quiet enough not to clip', tones.length === 8 && end <= 2 && chord.length === 3 && chord.reduce((a, x) => a + (x[3] || 1), 0) * rules.cues.chime.gain <= 1, { end, chord });
  const starts = [], waves = [];
  const node = () => ({ connect() {}, frequency: { value: 0 }, Q: { value: 0 }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
  const audio = { currentTime: 5, state: 'running', destination: {}, createBiquadFilter: node, createGain: node, createOscillator: () => { const o = { ...node(), start: x => starts.push(x), stop() {} }; Object.defineProperty(o, 'type', { set: v => waves.push(v) }); return o; } };
  const mkDone = cues => {
    const f = new Player({ timeline: buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 5, targets: tg }), plan, rules, settings: { ...settings, cues: { ...(settings.cues || {}), ...cues } }, targets: tg, container: null, onFinish: () => {} });
    f.audio = audio; f.teardown = () => {}; f.s.sessionStart = Date.now() - 3000; f.s.startedISO = new Date().toISOString();
    return f;
  };
  const g = mkDone({ beep: true, loud: true });
  g.timer = 1; g.s.idx = g.steps.length;
  try { g.finish('complete'); } catch (e) { /* setPendingReview needs IndexedDB */ }
  check('a workout finished on its last step plays the tune, in the chime voice (triangle) even with Loud beeps on', starts.length === 8 && waves.every(w => w === 'triangle'), { starts: starts.length, waves });
  starts.length = 0;
  const h = mkDone({ beep: true }); h.timer = 1;
  try { h.finish('ended_early'); } catch (e) { /* ignore */ }
  check('an early end plays nothing', starts.length === 0);
  const k = mkDone({ beep: false }); k.timer = 1; k.s.idx = k.steps.length;
  try { k.finish('complete'); } catch (e) { /* ignore */ }
  check('Beeps off: no tune', starts.length === 0);
  const r = mkDone({ beep: true }); r.timer = null; r.s.idx = r.steps.length;
  try { r.finish('complete'); } catch (e) { /* ignore */ }
  check('a session saved later from the resume card plays nothing', starts.length === 0);
}

// ---- v1.36.0: each rep (Cameron, Dec 17: "Yes, lets add that in. Then when coach reviews the data you set goals for the
// next session", about Garmin's rep-by-rep paces: warm-up 4:13 at 8:26, then 2:00 reps at 7:25, 7:15, 7:22) ----
console.log('\nv1.36.0: each rep from the watch\'s laps, the check on rep pace, the next session from the reps');
{
  const st = { ...settings, startDate: '2026-11-16' };
  const run1 = plan.runs.find(r => r.intervals);
  const cfg = run1.paceFromReps;
  check('since plan 1.14: run1.paceFromReps from Dec 17, GPS margin 3%, fade 5%, flag 10%, with its sources', Number(plan.planVersion) >= 1.14 && cfg && cfg.on && cfg.from === '2026-12-17' && cfg.gpsTol === 0.03 && cfg.fadeMax === 0.05 && cfg.flagOff === 0.1
    && ['Gilgen-Ammann', 'Nielsen', 'Rawstorn', 'TrainingPeaks', 'COROS', 'Daniels', 'ACSM', 'Kunz', 'McConkey', 'Girard'].every(w => cfg.why.includes(w)), cfg && cfg.why.slice(0, 80));
  const MI = 1609.344;
  const L = (intensity, seconds, meters, hr, maxHr, step) => ({ intensity, seconds, meters, speed: meters / seconds, hr, maxHr, step });
  // his Dec 17 watch workout: warm-up 0.5 mi in 4:13 (8:26), 5 x 2:00 (7:25, 7:15, 7:22, then two that average 7:17),
  // 2:00 easy between, cool-down, and a lap after the workout ended
  const lapsOf = (meters, hrs = [[160, 172], [166, 177], [168, 179], [171, 183], [173, 185]]) => {
    const out = [L('WARMUP', 253.0, 804.67, 140, 155, 0)];
    meters.forEach((m, i) => { out.push(L('ACTIVE', 120, m, hrs[i][0], hrs[i][1], 2)); if (i < meters.length - 1) out.push(L('RECOVERY', 120, 165, 150, 168, 3)); });
    return out.concat([L('COOLDOWN', 412.7, 883.05, 150, 176, 4), L('ACTIVE', 30.6, 60, 140, 150, null)]);
  };
  const REAL = [434.0, 444.0, 437.0, 448.0, 436.5];
  const gl = garminLaps({ laps: lapsOf(REAL) });
  check('garminLaps: warm-up, 5 reps with 4 easy parts between, cool-down; the lap after the cool-down is not a rep', gl.map(l => l.kind).join() === 'warm,fast,easy,fast,easy,fast,easy,fast,easy,fast,cool,other', gl.map(l => l.kind));
  check('garminLaps: the warm-up reads 4:13 at 8:26 a mile, as Garmin shows it', gl[0].sec === 253 && Math.round(gl[0].pace * 60) === 506 && fmtSeconds(Math.round(gl[0].pace * 60)) === '8:26', gl[0]);
  check('garminLaps: rep 1, 2:00 at 7:25, HR 160 avg, 172 max', gl[1].sec === 120 && fmtSeconds(Math.round(gl[1].pace * 60)) === '7:25' && gl[1].hr === 160 && gl[1].maxHr === 172, gl[1]);
  const split = garminLaps({ laps: [L('WARMUP', 300, 900, 140, 150, 0), L('ACTIVE', 70, 260, 165, 175, 2), L('ACTIVE', 50, 180, 170, 180, 2), L('RECOVERY', 120, 160, 150, 160, 3), L('ACTIVE', 120, 440, 168, 182, 2), L('COOLDOWN', 300, 700, 150, 160, 4)] });
  check('garminLaps: a lap button pressed mid-rep (same workout step twice in a row) is one rep, time added, max HR kept', split.filter(l => l.kind === 'fast').length === 2 && split[1].sec === 120 && split[1].maxHr === 180 && Math.abs(split[1].mi - 440 / MI) < 0.0001, split.slice(0, 3));
  check('garminLaps: no laps, null', garminLaps({}) === null && garminLaps({ laps: [] }) === null);

  const base = { date: '2026-12-17', type: 'Intervals', planId: 'run1', typeLocked: true, distance: 2.82, minutes: 29.1, hr: 163, maxHr: 185, week: 5, source: 'garmin', fastReps: 5, fastSeconds: 600, fastPace: 7.317, startTime: '14:52' };
  const dec13 = { id: 'garmin-25387870393', date: '2026-12-13', type: 'Intervals', planId: 'run1', typeLocked: true, distance: 2.76, minutes: 27.28, hr: 163, maxHr: 186, week: 4, source: 'garmin', fastReps: 5, fastSeconds: 600, fastPace: 7.414, feel: 'easy', startTime: '16:00' };
  const mk = (meters, extra = {}) => ({ id: 'garmin-25428801724', ...base, laps: garminLaps({ laps: lapsOf(meters) }), fastReps: meters.length, fastSeconds: 120 * meters.length, ...extra });
  const dec17 = mk(REAL);
  check('lapReps: the 5 reps in order, s/mi', lapReps(dec17).map(x => x.paceSec).join() === '445,435,442,431,442', lapReps(dec17).map(x => x.paceSec));
  check('lapReps: laps that don\'t line up with the watch\'s count of fast parts are not used', lapReps({ ...dec17, fastReps: 6 }) === null && lapReps({ laps: null }) === null);

  const rc = repCheck(run1, [dec13, dec17], dec17);
  check('repCheck: 2-min reps against the 2-min range asked after Dec 13 (7:25-7:45), all 5 at pace, average 7:19, no fade', rc.hardMin === 2 && rc.range.fast === 445 && rc.range.slow === 465 && rc.atPace === 5 && rc.avg === 439 && !rc.faded && rc.flagged.length === 0, { hardMin: rc.hardMin, range: rc.range, atPace: rc.atPace, avg: rc.avg, fade: rc.fade });
  check('repCheck: heart rate first passed 180 on rep 4 of 5', rc.hrFirst === 4 && rc.hrTop === 180, rc.hrFirst);
  check('rangeBefore: what the app asked just before the run, for any rep length (3 min: 7:30-7:45)', JSON.stringify(rangeBefore(run1, [dec13, dec17], dec17, 3)) === JSON.stringify({ fast: 450, slow: 465 }));
  check('weekStage: week 5 asks 5 × 3 min', weekStage(run1, 5).reps === 5 && weekStage(run1, 5).hardMin === 3);
  const vs = repStats(run1, mk(REAL), { fast: 450, slow: 465 }).reps.map(x => x.vs);
  check('repStats: against 7:30-7:45, 7:25 and 7:22 are in, 7:15 and 7:11 faster (past the GPS margin)', vs.join() === 'in,fast,in,fast,in', vs);
  const slow = repStats(run1, mk([434, 444, 437, 448, 420]), { fast: 445, slow: 465 }).reps.map(x => x.vs);
  check('repStats: 7:40 against 7:25-7:45 is in; 7:39.9 slower than 7:45 by under 3% is near, more is slow', repStats(run1, mk([434, 444, 437, 448, 412]), { fast: 445, slow: 465 }).reps[4].vs === 'near' && repStats(run1, mk([434, 444, 437, 448, 395]), { fast: 445, slow: 465 }).reps[4].vs === 'slow' && slow[4] === 'in', slow);

  // the plan check is on the reps, not the whole run's minutes
  const chk = planCheck(plan, rules, st, [dec13, dec17], dec17);
  check('planCheck: 5 × 2:00 when 5 × 3 min was asked is 10 of 15 fast minutes, a bit short, all 5 reps at pace', chk.unit === 'fast min' && chk.level === 'near' && chk.label === 'A bit short' && chk.detail === '5 × 2:00 at 7:19 avg · 10 of 15 fast min · 5 of 5 reps at pace', [chk.level, chk.label, chk.detail]);
  const full = { ...mk([650, 666, 655, 672, 655].map(m => m)), laps: garminLaps({ laps: lapsOf([650, 666, 655, 672, 655]).map(l => (l.intensity === 'ACTIVE' && l.step === 2 ? { ...l, seconds: 180 } : l)) }), fastSeconds: 900 };
  const fchk = planCheck(plan, rules, st, [dec13, full], full);
  check('planCheck: 5 × 3:00 at 7:23-7:42 against 7:30-7:45 is on plan', fchk.level === 'good' && fchk.label === 'On plan' && /15 of 15 fast min · 5 of 5 reps at pace/.test(fchk.detail), [fchk.label, fchk.detail]);
  const slowRun = mk([390, 392, 388, 391, 389]);
  const schk = planCheck(plan, rules, st, [dec13, slowRun], slowRun);
  check('planCheck: every rep slower than 7:45 by more than 3% reads Pace slow, well off', schk.level === 'off' && /Pace slow/.test(schk.label) && /0 of 5 reps at pace/.test(schk.detail), [schk.level, schk.label, schk.detail]);
  const noLaps = { ...dec17, laps: null };
  const nchk = planCheck(plan, rules, st, [dec13, noLaps], noLaps);
  check('planCheck: without laps it uses the watch\'s fast-part average (5 × 2:00 at 7:19, 10 of 15 min)', nchk.unit === 'fast min' && nchk.label === 'A bit short' && /5 × 2:00 at 7:19 avg · 10 of 15 fast min · 5 of 5 reps at pace/.test(nchk.detail), nchk.detail);
  const hand = { id: 'h1', date: '2026-12-17', type: 'Intervals', planId: 'run1', typeLocked: true, distance: 3, minutes: 33, week: 5, source: 'manual' };
  check('planCheck: a run typed by hand (no fast parts) is still checked on its minutes', planCheck(plan, rules, st, [dec13, hand], hand).unit === 'min');

  // the next session from the reps
  const ev = rs => paceAnchors(run1, [dec13, rs]).events.find(e => e.id === rs.id);
  const e17 = ev(dec17);
  check('reps even and at pace: the range starts at the reps\' average, as before (7:20-7:40 at 2 min)', e17.moved === 'faster' && e17.fast === 439 && e17.to.fast === 440 && e17.to.slow === 460 && !e17.short && !e17.faded, e17);
  const p6 = prescription(run1, 6, [dec13, dec17], '2026-12-21');
  check('Tue Dec 22 asks 5 × 3 min at 7:25-7:40, and names the rep where heart rate passed 180', p6.reps === 5 && p6.hardMin === 3 && p6.pace === '7:25-7:40' && p6.lines.some(l => l === 'Last time heart rate passed 180 on rep 4 of 5. If it passes 180 before the last 30 s of a fast part, ease toward 7:40.'), p6.lines);
  const fade = mk([455, 450, 440, 420, 415]);
  const ef = ev(fade);
  check('a fade (last two reps 8% slower than the first two) counts as Hard: the range holds', ef.faded && ef.moved === null && /8% slower than the first, so the range holds/.test(ef.why) && ef.to.fast === 445, ef);
  check('…so Dec 22 stays at 7:30-7:45', prescription(run1, 6, [dec13, fade], '2026-12-21').pace === '7:30-7:45');
  const fadeSlow = mk([440, 430, 410, 395, 390]);
  const efs = ev(fadeSlow);
  check('a fade short of the pace eases the range 5 s', efs.faded && efs.moved === 'slower' && /eases 5 s/.test(efs.why), [efs.fast, efs.why]);
  const short = { ...mk([434, 444, 437]), fastSeconds: 360 };
  const es = ev(short);
  check('3 of the 5 reps asked: the range holds until a full session', es.short && es.moved === null && es.why === '3 of 5 reps, so the range holds until a full session', es);
  const glitch = mk([434.0, 444.0, 520.0, 448.0, 436.5]);
  const eg = ev(glitch);
  check('a rep 15% faster than the others (GPS) waits for his OK: the range does not move', eg.flagged && eg.repsFlag && eg.moved === null && eg.why === 'rep 3 at 6:11 is 15% faster than your other reps (7:19)', eg);
  check('…and the plan check says Check reps', planCheck(plan, rules, st, [dec13, glitch], glitch).label === 'Check reps');
  check('…Dec 22 stays where Dec 13 left it (7:30-7:45)', prescription(run1, 6, [dec13, glitch], '2026-12-21').pace === '7:30-7:45');
  const ok = { ...glitch, repsOk: true };
  check('"The numbers are right": the rep counts and the range moves on all 5 (7:03, under 5% past the ask)', ev(ok).moved === 'faster' && !ev(ok).flagged && ev(ok).fast === 423, [ev(ok).fast, ev(ok).why]);
  const out = { ...glitch, repsOut: [3] };
  check('"Leave rep 3 out": the range moves on the other 4 (7:18)', ev(out).moved === 'faster' && ev(out).fast === 438 && ev(out).reps === 5, ev(out));
  const hrBad = { ...mk(REAL), laps: garminLaps({ laps: lapsOf(REAL, [[160, 172], [166, 177], [230, 240], [171, 178], [173, 179]]) }) };
  const hb = repCheck(run1, [dec13, hrBad], hrBad);
  check('a heart rate that can\'t be right (230 avg) is marked but doesn\'t hold the pace; it doesn\'t count as over 180', hb.reps[2].flag === 'hr' && hb.flagged.length === 0 && hb.hrFirst === null && ev(hrBad).moved === 'faster', [hb.reps[2].flag, hb.hrFirst]);
  const before = { ...dec13, laps: garminLaps({ laps: lapsOf([455, 450, 440, 420, 415]) }) };
  check('runs before Dec 17 keep the v1.33.0 rule (a fade on Dec 13 changes nothing it asked)', paceAnchors(run1, [before]).events[0].moved === 'faster' && !paceAnchors(run1, [before]).events[0].faded);

  // words
  check('repLine: the reps, the average, even, and where heart rate passed 180', repLine(plan, [dec13, dec17], dec17) === 'Reps 7:25, 7:15, 7:22, 7:11 and 7:22 a mile (average 7:19), even. Heart rate passed 180 on rep 4 of 5 (max 185).', repLine(plan, [dec13, dec17], dec17));
  const rv = intervalReview(plan, rules, st, [dec13, dec17], dec17, new Date(2026, 11, 17, 21));
  check('intervalReview: what was asked, 2-min reps against the 2-min range and the watch workout to fix, each rep, the check, the next session', rv.next.date === '2026-12-22' && rv.next.pace === '7:25-7:40' && rv.next.reps === 5 && rv.next.hardMin === 3
    && /^Intervals Thu, Dec 17: 5 × 2:00 fast, asked 5 × 3 min at 7:30-7:45\./.test(rv.text) && /Set the watch workout to 5 × 3 min\./.test(rv.text) && /Reps 7:25, 7:15, 7:22, 7:11 and 7:22/.test(rv.text) && /Plan check: A bit short/.test(rv.text)
    && /Next intervals Tue, Dec 22: 5 × 3 min at 7:25-7:40 a mile, heart rate 170-180 by the end of each rep\./.test(rv.text), rv.text);
  const rg = intervalReview(plan, rules, st, [dec13, glitch], glitch, new Date(2026, 11, 17, 21));
  check('intervalReview: a rep that looks wrong is named and the pace waits for his OK', rg.flagged.length === 1 && /Check it on the run's page: rep 3 at 6:11 is 15% faster/.test(rg.text) && /7:30-7:45/.test(rg.text), rg.text);
  const say = runCheckinSay(plan, st, [dec13, dec17], dec17, new Date(2026, 11, 17, 21));
  check('the check-in answer lists the reps too', /Reps 7:25, 7:15, 7:22, 7:11 and 7:22 a mile/.test(say) && /Next intervals Tue, Dec 22: 5 × 3 min at 7:25-7:40/.test(say), say);

  // Garmin: the laps come in and update a run already in the log
  const g = { activityId: 25428801724, activityName: 'Lakewood - Interval (6X) run', startTimeLocal: '2026-12-17 14:52:33', activityType: { typeKey: 'running' }, distance: 4544.6, duration: 1745.8, averageHR: 163, maxHR: 185,
    splitSummaries: [{ splitType: 'INTERVAL_ACTIVE', noOfSplits: 5, duration: 600, distance: 2199.5, averageSpeed: 3.666 }] };
  const known = { ...garminToRun(g, { rules }), type: 'Intervals', planId: 'run1', typeLocked: true, week: 5, autoType: false };
  check('garminToRun: no laps from the job yet, laps null', known.laps === null);
  const m = mergeGarmin([known], [{ ...g, laps: lapsOf(REAL) }], { plan, rules, settings: st, appVersion: '1.36.0' });
  check('mergeGarmin: the run already in the log takes its laps; its type and count stay', m.updated === 1 && m.put[0].laps.length === 12 && m.put[0].type === 'Intervals' && m.put[0].planId === 'run1', [m.updated, m.put[0] && m.put[0].type]);
  const m2 = mergeGarmin(m.put, [{ ...g, laps: lapsOf(REAL) }], { plan, rules, settings: st, appVersion: '1.36.0' });
  check('mergeGarmin: the same laps again change nothing', m2.updated === 0 && m2.put.length === 0, m2.updated);

  // set-up link: the job with laps is too long to fill in through GitHub's page address
  const job = readFileSync(new URL('../data/garmin-job.yml', import.meta.url), 'utf8');
  const links = garminLinks('cam/training-data', 'main', job);
  check('the job asks for laps (lap list, then the FIT file) only for interval workouts and keeps no positions', /activity-service\/activity\/%s\/splits/.test(job) && /download-service\/files\/activity\/%s/.test(job) && /INTERVAL_ACTIVE/.test(job) && /garmin-fit-sdk==21\.223\.0/.test(job));
  check('the set-up link opens garmin.yml by name when the job is too long to fill in', !links.jobFilled && links.job === 'https://github.com/cam/training-data/new/main?filename=.github%2Fworkflows%2Fgarmin.yml' && JOB_LINK_MAX === 7500);
}

// ---- v1.37.0 (Cameron, Dec 21): "Give me more time in-between deadhangs and incline dumbell press, ask me if im set up
// first" and "for trimmed sets and workouts keep a log of that and allow me to do a 'catch-up' workout that hits all these
// sets. For example i skipped engine last workout, this should be added next time" ----
console.log('\nv1.37.0: set-up before the incline press; what was trimmed or skipped is logged, owed and made up');
{
  const st = { ...settings, startDate: '2026-11-16' };
  const tgt = { ...targets, strict_press: { weight: 100, reps: 5 }, weighted_pullup: { weight: 35, reps: 5 }, incline_db_press: { weight: 120, reps: 9 }, cs_row: { weight: 65, reps: 7 }, lateral_raise: { weight: 30, reps: 15 }, incline_curl: { weight: 50, reps: 12 } };
  const build = (id, week, extra = {}) => buildTimeline({ plan, rules, settings: st, ...(typeof id === 'string' ? { sessionId: id } : { session: id }), week, targets: tgt, ...extra });
  const player = (tl, extra = {}) => new Player({ timeline: { ...tl, steps: tl.steps.map(s => ({ ...s })) }, plan, rules, settings: st, targets: tgt, container: null, onFinish: () => {}, ...extra });

  // the set-up
  const l2 = build('lift2', 6);
  const at = l2.steps.findIndex(s => s.kind === 'set' && s.exerciseId === 'incline_db_press') - 1;
  check('2:00 to set up the incline press (after the Engine since v1.38.0), and it waits for Set-up done', l2.steps[at - 1].blockId === 'engine' && l2.steps.some(s => s.name === 'Dead hang') && l2.steps[at].kind === 'transition' && l2.steps[at].seconds === 120 && player(l2).needsConfirm(at) === true, l2.steps[at]);
  check('only the first set asks; the sets after it do not', (() => { const p = player(l2); p.steps.forEach(x => { if (x.kind === 'set') x.record = { done: true }; }); return p.steps.filter((x, i) => x.kind === 'set' && x.exerciseId === 'incline_db_press' && p.needsConfirm(i - 1)).length === 1; })());

  // finishing a session with a trim: what the record says
  const finish = (tl, skip = () => false, status = 'complete') => {
    const p = player(tl); let draft = null; p.onFinish = d => { draft = d; }; p.teardown = () => {};
    p.s.startedISO = '2026-12-21T23:30:00.000Z';
    p.steps.forEach(s => { if (skip(s)) { s.skipped = true; s.done = false; } else { s.done = true; } });
    p.s.idx = p.steps.length;
    try { p.finish(status); } catch (e) { /* no page here */ }
    return draft;
  };
  const opts = shortOptions({ steps: l2.steps, rules, plan });
  const cutTl = o => ({ ...l2, steps: o.res.steps, plannedSeconds: o.res.remainingSeconds, fullSteps: l2.steps, short: { minutes: o.minutes, fullSeconds: l2.plannedSeconds, notes: o.res.lines, cuts: o.res.cuts } });
  const fastest = finish(cutTl(opts[opts.length - 1]));
  const eng = c => (c || []).find(x => x.kind === 'engine');
  check('the fastest Upper writes down the Engine (12 min), the stretch and every set it cut', eng(fastest.cut) && eng(fastest.cut).minutes === 12 && eng(fastest.cut).why === 'trim' && fastest.cut.some(c => c.kind === 'stretch') && fastest.cut.some(c => c.kind === 'set' && c.sets >= 1), fastest.cut);
  const count = (steps, pred) => steps.filter(s => s.kind === 'set' && !s.ramp && !s.iftime && pred(s)).length;
  check('its sets add up: full = done + cut', fastest.cut.filter(c => c.kind === 'set').reduce((a, c) => a + c.sets, 0) === count(l2.steps, () => true) - count(opts[opts.length - 1].res.steps, () => true));
  const half = opts.find(o => o.res.cuts['engine:engine'] === 'half');
  check('an Engine cut to half owes the other 6 minutes', eng(finish(cutTl(half)).cut).minutes === 6 && eng(finish(cutTl(half)).cut).of === 12);
  check('a full session writes no cut', finish(l2).cut === undefined);
  const skippedEngine = finish(l2, s => s.blockType === 'emom');
  check('an Engine skipped without a trim is written down as skipped', eng(skippedEngine.cut).minutes === 12 && eng(skippedEngine.cut).why === 'skip');
  check('a rest that a trim shortened is not work, so it is not in it', workOf(l2.steps).every(w => ['set', 'engine', 'stretch'].includes(w.kind)));

  // sessions from before 1.37.0, from their notes (the lines the app wrote on Dec 14, 16 and 21)
  const setsOf = (tl, o = {}) => tl.steps.filter(s => s.kind === 'set').map(s => ({ exerciseId: s.exerciseId, name: s.name, blockId: s.blockId, setIndex: s.setIndex, round: s.round, ramp: s.ramp, weight: 50, reps: 8, rpe: 8, done: true, skipped: false, ...(o.skip && o.skip(s) ? { done: false, skipped: true } : {}) }));
  const rec = (id, sessionId, date, week, o = {}) => ({ id, sessionId, sessionName: sessionId, date, week, status: 'complete', startedAt: `${date}T${o.at || '16'}:00:00.000Z`, endedAt: `${date}T${o.at || '16'}:59:00.000Z`, engineMinutes: 0, trims: [], sets: setsOf(build(sessionId, week), o), ...(o.rec || {}) });
  const noEngine = [{ kind: 'engine', blockId: 'engine', name: 'Engine', minutes: 12, of: 12, why: 'trim' }];
  const old21 = rec('d21', 'lift2', '2026-12-21', 6, { rec: { trims: ['Short on time with 20 min left', 'Stretch moved to later: do the 6 min at home (saves 6 min)', 'Engine left out today (saves 13 min)'] } });
  const old14 = rec('d14', 'lift1', '2026-12-14', 5, { rec: { trims: ['Short on time with 15 min left', 'Dropped finisher round 3 (saves 5 min)'] } });
  const c21 = cutFromNotes(plan, old21), c14 = cutFromNotes(plan, old14);
  check('Dec 21 from its notes: Engine 12 min and the stretch, 6 min', c21.length === 2 && eng(c21).minutes === 12 && c21.some(c => c.kind === 'stretch' && c.minutes === 6), c21);
  check('Dec 14 from its notes: one finisher round, a set of each exercise in it', c14.length === 3 && c14.every(c => c.kind === 'set' && c.sets === 1 && c.blockId === 'finisher'), c14);
  check('a trim that was undone leaves nothing', cutFromNotes(plan, { ...old14, trims: [...old14.trims, 'Trim undone at 5:10 PM: the rest of the workout is back to full'] }) === null);
  const up = upgrade1370({ targets: tgt, sessions: [old21, old14, rec('c', 'lift3', '2026-12-18', 5), { ...old14, id: 'k', cut: [] }], plan });
  check('the upgrade adds cut to those two only and moves no target', up.targets === tgt && up.sessions.map(s => s.id).join() === 'd21,d14' && up.runs.length === 0, up.sessions.map(s => s.id));

  // what is owed, and for how long
  const day = (y, m, d) => new Date(y, m - 1, d, 12);
  const s21 = { ...old21, cut: c21 };
  const owed = (sessions, today, week, x = {}) => owedNow({ plan, rules, sessions, week, today, ...x });
  const text = o => owedLines(o).map(l => `${l.short}: ${l.text}`).join(' | ');
  const mon = owed([s21], day(2026, 12, 21), 6);
  check('Dec 21: 12 Engine minutes are owed until Sunday Dec 27; the stretch is not', text(mon) === 'Upper: Engine 12 min' && mon.lifts[0].until === '2026-12-27' && owedSize(mon) === '12 Engine minutes', owedLines(mon));
  check('it is there on the 7th day and gone on the 8th', owed([s21], day(2026, 12, 27), 6).engineMinutes === 12 && owed([{ ...s21, week: 5 }], day(2026, 12, 28), 6).engineMinutes === 0);
  check('nothing from the week before is added to a lighter week; week 7 is not one any more, so an Engine cut on Dec 25 is still owed (v1.40.0)', owed([{ ...s21, date: '2026-12-25' }], day(2026, 12, 28), 7, { plan: planLight }).engineMinutes === 0 && owed([{ ...s21, date: '2026-12-25' }], day(2026, 12, 28), 7).engineMinutes === 12);
  const w4 = { ...rec('w4', 'lift3', '2026-12-11', 4, { skip: s => s.blockId === 'finisher' }) };
  check('a Friday\'s skipped sets are still there on Monday (they went on Sunday night before)', owed([w4], day(2026, 12, 14), 5).totalSets > 0 && owed([w4], day(2026, 12, 18), 5).totalSets === 0);
  const s16 = { ...rec('d16', 'lift2', '2026-12-16', 5), cut: noEngine };
  check('two Engines in a row left out: one is owed, never two', owed([s16, s21], day(2026, 12, 21), 6).engineMinutes === 12);
  check('Upper done again with its Engine: nothing owed', owed([s16, { ...s21, cut: undefined, engineMinutes: 12 }], day(2026, 12, 21), 6).lifts.filter(l => !l.missed).length === 0);
  check('Drop these takes off what was saved before it, not what comes after', owed([s21], day(2026, 12, 22), 6, { clearedAt: '2026-12-22T15:00:00.000Z' }).engineMinutes === 0 && owed([s21], day(2026, 12, 22), 6, { clearedAt: '2026-12-20T15:00:00.000Z' }).engineMinutes === 12);
  check('Progress still counts the trimmed lift as whole', weekOwed({ plan, sessions: [s21], week: 6 }).totalSets === 0);

  // the catch-up workout
  const s14 = { ...old14, date: '2026-12-21', week: 6, cut: c14 };
  const both = owed([s14, s21], day(2026, 12, 22), 6);
  const cu = buildCatchUpSession(plan, rules, both);
  const engine = engineTargets({ plan, rules, sessions: [], week: 6 });
  const cuTl = build(cu, 6, { engine });
  const cuEng = cuTl.steps.filter(s => s.blockType === 'emom' && s.kind === 'timed');
  check('the catch-up has every trimmed set, then the Engine, then the stretch', count(cuTl.steps, () => true) === 3 && cuEng.length === 12 && cu.blocks.map(b => b.type).join() === 'warmup,finisher,emom,stretch', cu.blocks.map(b => b.type));
  check('its Engine has the stations and targets of the week it came from', cuEng.map(s => s.name).join() === build('lift2', 6, { engine }).steps.filter(s => s.blockType === 'emom' && s.kind === 'timed').map(s => s.name).join());
  const cuDraft = finish(cuTl);
  check('done, it says whose Engine it was', JSON.stringify(cuDraft.madeUpEngine) === JSON.stringify({ lift: 'lift2', week: 6, minutes: 12 }), cuDraft.madeUpEngine);
  const cuRec = { id: 'cu', sessionId: 'catchup', catchUp: true, catchUpFrom: cu.catchUpFrom, date: '2026-12-24', week: 6, status: 'complete', startedAt: '2026-12-24T16:00:00.000Z', endedAt: '2026-12-24T16:40:00.000Z', engineMinutes: 12, madeUpEngine: cuDraft.madeUpEngine, sets: cuTl.steps.filter(s => s.kind === 'set').map(s => ({ exerciseId: s.exerciseId, blockId: s.blockId, done: true, skipped: false })) };
  check('after it nothing is owed', owed([s14, s21, cuRec], day(2026, 12, 24), 6).lifts.filter(l => !l.missed).length === 0);
  const rounds6 = { ...cuRec, engineMinutes: 6, madeUpEngine: { lift: 'lift2', week: 6, minutes: 6 }, sets: [] };
  check('half the Engine made up leaves the other half', owed([s21, rounds6], day(2026, 12, 24), 6).engineMinutes === 6);
  const nextWeek = { ...cuRec, week: 5, catchUpFrom: { lift3: 4 }, date: '2026-12-14', madeUpEngine: undefined, sets: w4.sets.filter(x => x.skipped).map(x => ({ exerciseId: x.exerciseId, blockId: `lift3:${x.blockId}`, done: true, skipped: false })) };
  check('sets made up in the next week count for the week they came from', owed([w4, nextWeek], day(2026, 12, 14), 5).totalSets === 0);

  const cell = ss => adherence(ss, plan, st, day(2026, 12, 14)).rows.find(r => r.id === 'lift3').cells[3].status;
  check('and Progress shows that week\'s lift as made whole', cell([{ ...w4, status: 'ended_early' }]) === 'partial' && cell([{ ...w4, status: 'ended_early' }, nextWeek]) === 'done');

  // "this should be added next time"
  const lift = id => plan.sessions.find(l => l.id === id);
  const add = (id, runs = [], today = day(2026, 12, 25)) => engineAddOn({ plan, session: lift(id), owed: owed([s21], today, 6), runs, today });
  check('the next lift without an Engine gets Monday\'s, by default', add('lift3').on === true && add('lift3').from === 'Monday' && add('lift3').minutes === 12 && add('lift1').on === true);
  check('Upper has its own Engine, so none is added', add('lift2') === null);
  check('not by default on the day of the interval run', add('lift3', [{ date: '2026-12-25', type: 'Intervals' }]).on === false && add('lift3', [{ date: '2026-12-24', type: 'Intervals' }]).on === true && add('lift3', [{ date: '2026-12-25', type: 'Long run' }]).on === true);
  const plus = withOwedEngine(plan, lift('lift3'), add('lift3').lift);
  const order = plus.blocks.map(b => b.type);
  check('it goes after the lifts, before the Extra and the stretch', order.indexOf('emom') === order.findIndex(t => t === 'iftime' || t === 'stretch') - 1 && order.filter(t => t === 'emom').length === 1, order);
  const plusTl = build(plus, 6, { engine }), l3 = build('lift3', 6, { engine });
  check('it changes nothing else in the workout', JSON.stringify(plusTl.steps.filter(s => s.kind === 'set').map(s => [s.exerciseId, s.setIndex, s.target])) === JSON.stringify(l3.steps.filter(s => s.kind === 'set').map(s => [s.exerciseId, s.setIndex, s.target])) && plusTl.plannedSeconds - l3.plannedSeconds >= 720 && plusTl.plannedSeconds - l3.plannedSeconds <= 900, (plusTl.plannedSeconds - l3.plannedSeconds) / 60);
  const d25 = finish(plusTl);
  const r25 = { ...rec('d25', 'lift3', '2026-12-25', 6), engineMinutes: d25.engineMinutes, madeUpEngine: d25.madeUpEngine };
  check('done on Friday, Monday\'s Engine is off the list and Friday owes nothing', d25.madeUpEngine.minutes === 12 && d25.cut === undefined && owed([s21, r25], day(2026, 12, 25), 6).engineMinutes === 0);
  const trimmed25 = finish({ ...plusTl, steps: plusTl.steps.filter(s => s.blockType !== 'emom'), fullSteps: plusTl.steps, short: { minutes: 50, fullSeconds: 1, notes: [] } });
  check('trimmed off again on Friday, it is not Friday\'s: it stays owed from Monday', !eng(trimmed25.cut) && trimmed25.madeUpEngine === undefined);
  const ring = weekRings({ plan, rules, settings: st, sessions: [s21, r25], runs: [], week: 6, today: day(2026, 12, 25) }).find(r => r.key === 'hard');
  check('the VO2 max ring counts it', ring.done === 1 && weekRings({ plan, rules, settings: st, sessions: [s21], runs: [], week: 6, today: day(2026, 12, 25) }).find(r => r.key === 'hard').done === 0, ring);

  // the log
  const log = (sessions, today = day(2026, 12, 24), x = {}) => leftOutLog({ plan, rules, sessions, week: 6, today, ...x });
  const all = log([{ ...s16 }, { ...s21 }, { ...old14, cut: c14 }]);
  check('the log: newest first, with what became of each', all.map(e => `${e.date} ${e.state}`).join() === '2026-12-21 open,2026-12-16 again,2026-12-14 expired', all.map(e => `${e.date} ${e.state}`));
  check('it names what was left out, in the order of the workout', all[0].items.join() === 'Engine 12 min,Stretch 6 min' && all[2].items.length === 3 && all[2].items.every(t => / 1 set$/.test(t)), all.map(e => e.items));
  check('made up, partly made up, dropped', log([s21, cuRec])[0].state === 'made' && log([s21, cuRec])[0].on === '2026-12-24' && log([s21, rounds6])[0].state === 'part' && log([s21], day(2026, 12, 24), { clearedAt: '2026-12-22T19:00:00.000Z' })[0].state === 'dropped');
  check('only the stretch left out is logged, never owed', log([{ ...s21, engineMinutes: 12, cut: c21.filter(c => c.kind === 'stretch') }])[0].state === 'none');
  check('a workout opened and closed with nothing done is not in the log', log([{ ...rec('x', 'lift1', '2026-11-16', 1, { skip: () => true }) }]).length === 0);
  const er = engineRecord(plan, [s16, s21, { ...s16, id: 'a', date: '2026-12-09', startedAt: '2026-12-09T16:00:00.000Z', week: 4, engineMinutes: 12, cut: undefined }, r25]);
  check('how often the Engine happened counts one made up on another day', er.of === 3 && er.done === 2, er);
}

// ---- v1.36.1: his first real laps (Dec 18): the watch's auto laps are not reps; no "Check reps" on runs before Dec 17 ----
console.log('\nv1.36.1: auto laps, runs before the rep rules');
{
  const st = { ...settings, startDate: '2026-11-16' };
  const run1 = plan.runs.find(r => r.intervals);
  const L = (intensity, seconds, meters, hr, maxHr, step = null) => ({ intensity, seconds, meters, speed: meters / seconds, hr, maxHr, step });
  // his Nov 18 run, logged as Intervals before the watch workout: the FIT file's laps are the watch's 0.5 mi auto laps, marked INTERVAL
  const nov18Laps = [L('INTERVAL', 297.4, 804.7, 135, 154), L('INTERVAL', 284.3, 804.7, 148, 175), L('INTERVAL', 271.1, 804.7, 178, 183), L('INTERVAL', 288.4, 804.7, 176, 181), L('INTERVAL', 314.7, 804.7, 172, 179), L('INTERVAL', 185.4, 504.4, 174, 184)];
  const gl = garminLaps({ laps: nov18Laps });
  check('garminLaps: auto laps (INTERVAL, no workout step) are not reps', gl.length === 6 && gl.every(l => l.kind === 'other'), gl.map(l => l.kind));
  const nov18 = { id: 'garmin-25126760362', date: '2026-11-18', type: 'Intervals', planId: 'run1', typeLocked: true, distance: 2.81, minutes: 27.37, hr: 163, maxHr: 184, week: 1, source: 'garmin', fastReps: null, laps: gl, startTime: '20:18' };
  check('lapReps: no reps without the watch\'s interval count, so Nov 18 is checked on the whole run as before', lapReps(nov18) === null && lapReps({ ...nov18, laps: garminLaps({ laps: nov18Laps.map((l, i) => ({ ...l, intensity: 'ACTIVE', step: i })) }) }) === null);
  const c18 = planCheck(plan, rules, st, [nov18], nov18);
  check('…and its plan check has no reps in it', c18 && c18.unit !== 'fast min' && !c18.reps, c18 && [c18.label, c18.detail]);
  // his Nov 26 watch workout: 5 x 2:00, the last rep at 6:40 with max HR 185 (a hard finish)
  const nov26Laps = [L('WARMUP', 545.0, 804.7, 104, 149, 0), L('ACTIVE', 120, 403.5, 154, 159, 1), L('RECOVERY', 120, 158.8, 122, 146, 2), L('ACTIVE', 120, 433.7, 143, 161, 3), L('RECOVERY', 120, 145.5, 140, 159, 4),
    L('ACTIVE', 120, 416.8, 164, 179, 5), L('RECOVERY', 120, 124.7, 158, 176, 6), L('ACTIVE', 120, 443.2, 163, 170, 7), L('RECOVERY', 120, 158.0, 157, 171, 8), L('ACTIVE', 120, 483.2, 169, 185, 9),
    L('COOLDOWN', 647.7, 800.0, 142, 186, 10), L('COOLDOWN', 421.7, 804.7, 156, 184), L('COOLDOWN', 1097.8, 490.7, 121, 144)];
  const nov26 = { id: 'garmin-25209630454', date: '2026-11-26', type: 'Intervals', planId: 'run1', typeLocked: true, distance: 3.9, minutes: 63.2, hr: 150, maxHr: 186, week: 2, source: 'garmin', fastReps: 5, fastSeconds: 600, laps: garminLaps({ laps: nov26Laps }), startTime: '11:43' };
  const rc = repCheck(run1, [nov26], nov26);
  check('Nov 26 (before Dec 17): rep 5 at 6:40 is shown, not flagged; all 5 count', rc && rc.flagged.length === 0 && rc.reps[4].paceSec === 400 && !rc.reps[4].flag && rc.used.length === 5, rc && rc.reps.map(x => [x.paceSec, x.flag]));
  check('…so its plan check is not Check reps', planCheck(plan, rules, st, [nov26], nov26).label !== 'Check reps', planCheck(plan, rules, st, [nov26], nov26).label);
  const after = { ...nov26, id: 'x', date: '2026-12-17', week: 5 };
  check('the same reps from Dec 17 on still wait for his OK (rep 5, 12% faster)', repCheck(run1, [after], after).flagged.map(x => x.n).join() === '5', repCheck(run1, [after], after).flagged.map(x => x.why));
  const bad = { ...nov26, laps: garminLaps({ laps: nov26Laps.map((l, i) => (i === 3 ? { ...l, meters: 0, speed: 0 } : l)) }) };
  const cl = garminLaps({ laps: nov26Laps });
  check('cool-down laps in a row are one cool-down (Nov 26: 3 laps, 36:07 in all)', cl.filter(l => l.kind === 'cool').length === 1 && cl[cl.length - 1].kind === 'cool' && cl[cl.length - 1].sec === 2167.2, cl.slice(-2));
  check('a rep that can\'t be right (no distance) is still flagged before Dec 17', repCheck(run1, [bad], bad).flagged.map(x => x.n).join() === '2', repCheck(run1, [bad], bad).flagged.map(x => x.why));
}

// ---- v1.38.0 (Cameron, Dec 23): "I definitely think it's lactic threshold, which is keeping me back. Let's really focus
// on this for the workout"; "It should be increasing or adding reps every time"; "I can easily do 36 inches" ----
console.log('\nv1.38.0: ski legs: long split squats, the ski Engine after the press and pull-ups, box jumps by height');
{
  const st = { ...settings, startDate: '2026-11-16' };
  const build = (id, week, extra = {}) => buildTimeline({ plan, rules, settings: st, sessionId: id, week, targets, ...extra });
  const engNames = (w, engine) => build('lift2', w, engine ? { engine } : {}).steps.filter(s => s.blockId === 'engine' && s.kind === 'timed').map(s => s.name.replace(/^Min \d+ of \d+: /, ''));

  // the Engine
  check('weeks 6 to 11: Echo bike, box step-overs, wall balls, with the box and the ball (v1.41.0)', [6, 7, 8, 9, 10, 11].every(w => engNames(w).slice(0, 3).join('|') === 'Echo bike, 11 cal|Box step-overs, 20 in × 12|Wall balls, 20 lb × 12'), engNames(8).slice(0, 3));
  check('weeks 1 to 5 keep what he did (row, bell and sled in week 4)', engNames(4).slice(0, 3).join('|') === 'Row, 14 cal|Kettlebell swings, 35 lb × 12|Sled push, 90 lb, 2 lengths' && /Leg raises/.test(engNames(5)[2]), engNames(4).slice(0, 3));
  check('12 minutes in weeks 6 to 11 (v1.40.0: week 7 too, 6 before)', [6, 7, 8, 9, 10, 11].map(w => engNames(w).length).join() === '12,12,12,12,12,12');
  const l2 = build('lift2', 8);
  const firstOf = b => l2.steps.findIndex(s => s.blockId === b && (s.kind === 'set' || s.kind === 'timed'));
  check('it comes after the press and pull-ups and before the rows and arms', firstOf('A') < firstOf('engine') && firstOf('engine') < firstOf('B') && firstOf('B') < firstOf('finisher'));
  const lead = l2.steps[firstOf('engine') - 1];
  check('the set-up says what to have ready: the box and the ball', /20 in box/.test(lead.cue) && /20 lb wall ball/.test(lead.cue), lead.cue);
  check('the incline press after it still gets its 2:00 set-up', (() => { const i = l2.steps.findIndex(s => s.exerciseId === 'incline_db_press' && s.kind === 'set'); return l2.steps[i - 1].kind === 'transition' && l2.steps[i - 1].seconds === 120; })());

  // it grows every time
  const ses = (week, day, result, tg, minutes = 12) => ({ id: `e${week}`, sessionId: 'lift2', week, date: day, endedAt: `${day}T23:00:00.000Z`, engineMinutes: minutes, engine: { week, minutes, plannedMinutes: minutes, stations: ['bike', 'step_over', 'wall_ball'].map(id => ({ id, target: tg[id], planned: minutes / 3, rounds: minutes / 3, result })) } });
  const T = (sessions, week) => { const e = engineTargets({ plan, rules, sessions, week }); return Object.fromEntries(['bike', 'step_over', 'wall_ball'].map(id => [id, e[id].target])); };
  const w6 = ses(6, '2026-12-24', 'spare', T([], 6));
  const w7 = ses(7, '2026-12-30', 'spare', T([w6], 7), 6);
  const w8 = ses(8, '2027-01-06', 'made', T([w6, w7], 8));
  const nums = t => [t.bike.cal, t.step_over.reps, t.wall_ball.reps].join();
  check('time to spare: one more calorie, step-over and wall ball, also after a 6-minute one', nums(T([w6], 7)) === '12,13,13' && nums(T([w6, w7], 8)) === '13,14,14', [nums(T([w6], 7)), nums(T([w6, w7], 8))]);
  check('just made it holds', nums(T([w6, w7, w8], 9)) === '13,14,14', nums(T([w6, w7, w8], 9)));
  check('the old stations keep their targets from his log', engineTargets({ plan, rules, sessions: [{ id: 'o', sessionId: 'lift2', week: 4, date: '2026-12-09', endedAt: '2026-12-09T23:00:00.000Z', engine: { week: 4, minutes: 12, stations: [{ id: 'sled', target: { weight: 90, lengths: 2 }, planned: 4, rounds: 4, result: 'spare' }] } }], week: 9 }).sled.target.weight === 100);

  // short on time: the Engine goes last
  const opts = shortOptions({ steps: build('lift2', 8).steps, rules, plan });
  const keeps = opts.filter(o => o.res.steps.filter(s => s.blockType === 'emom' && s.kind === 'timed').length === 12);
  check('short on time keeps all 12 Engine minutes down to under 45 min', keeps.length && Math.min(...keeps.map(o => o.minutes)) < 45, opts.map(o => [o.minutes, o.res.steps.filter(s => s.blockType === 'emom' && s.kind === 'timed').length]));

  // split squats
  const bss = build('lift1', 8, { targets: upgrade1380({ targets: { ...targets, bss: { weight: 70, reps: 10, source: 'engine', sessionId: 'x' } } }).targets }).steps.filter(s => s.exerciseId === 'bss');
  check('split squats: 3 x 12-15 a leg, two 25s, no lockout', bss.length === 3 && bss[0].repRange.join() === '12,15' && bss[0].target.weight === 50 && bss[0].target.reps === 12 && /short of straight/.test(bss[0].cue), bss[0] && [bss.length, bss[0].repRange, bss[0].target]);
  const u = upgrade1380({ targets: { bss: { weight: 70, reps: 10, short: 1, sessionId: 'x', bestWeight: 70 }, rdl: { weight: 195, reps: 9 } } });
  check('the one-time change moves only the split squat and keeps its best', u.zeroed === 1 && u.targets.bss.weight === 50 && u.targets.bss.reps === 12 && u.targets.bss.bestWeight === 70 && u.targets.bss.short === undefined && u.targets.rdl.reps === 9);
  check('... and leaves a target already at 12 or more reps, or none at all', upgrade1380({ targets: { bss: { weight: 60, reps: 13 } } }).zeroed === 0 && upgrade1380({ targets: {} }).zeroed === 0);

  // box jumps
  const l3 = build('lift3', 8);
  const jumps = l3.steps.filter(s => s.exerciseId === 'box_jump');
  check('box jumps: 3 x 5 at 36 in, before the first clean', jumps.length === 3 && jumps.every(s => s.target.height === 36 && s.target.reps === 5 && s.target.weight == null) && l3.steps.indexOf(jumps[2]) < l3.steps.findIndex(s => s.exerciseId === 'power_clean' && s.kind === 'set'));
  const jump = (tg, o = {}) => applyProgression({ session: { id: 'j', sessionId: 'lift3', week: o.week || 8, phase: o.week === 7 ? { id: 'light' } : { id: 'heavy' }, endedAt: '2027-01-08T23:00:00.000Z', sets: [1, 2, 3].map(k => ({ exerciseId: 'box_jump', setIndex: k, repRange: [5, 5], target: { reps: 5, height: (tg.box_jump && tg.box_jump.height) || 36 }, weight: null, reps: o.reps && k === 3 ? o.reps : 5, height: o.at || (tg.box_jump && tg.box_jump.height) || 36, rpe: o.rpe || 8, done: true, ...(o.unrated ? { unconfirmed: true } : {}) })) }, targets: tg, plan, rules, settings: st });
  const H = r => r.targets.box_jump.height;
  let tg = {}; const seen = []; for (let i = 0; i < 4; i++) { tg = jump(tg).targets; seen.push(tg.box_jump.height); }
  check('every jump made: 38, 40, 42, 44 in', seen.join() === '38,40,42,44', seen);
  check('Maxed, a missed jump and the lighter week hold', H(jump({}, { rpe: 10 })) === 36 && H(jump({}, { reps: 4 })) === 36 && H(jump({}, { week: 7 })) === 36, [H(jump({}, { rpe: 10 })), H(jump({}, { reps: 4 })), H(jump({}, { week: 7 }))]);
  check('a box he set himself counts: jumped 40, next 42', H(jump({}, { at: 40 })) === 42);
  let un = {}; const us = []; for (let i = 0; i < (rules.progressBias.unratedInARow + 1); i++) { un = jump(un, { unrated: true }).targets; us.push(un.box_jump.height); }
  check('left unrated it still goes up, until the plan\'s limit of guesses in a row', us[0] === 38 && us[us.length - 1] === us[us.length - 2], us);
  const line = jump({}).lines.find(l => l.exerciseId === 'box_jump');
  check('it says so in inches, and makes no lb record or estimated max', /36 in × 5, 5, 5\. Next time 38 in/.test(line.text) && !jump({}).prs.length && jump({}).targets.box_jump.bestE1rm == null, line.text);
  const last = lastResults([{ date: '2027-01-08', week: 8, sets: [1, 2, 3].map(k => ({ exerciseId: 'box_jump', setIndex: k, weight: null, reps: 5, height: 36, done: true, target: { reps: 5, height: 36 } })) }]).box_jump;
  const wl = lastWeekLine(last, { target: { reps: 5, height: 38 } }, 9);
  check('the last-week line reads the box', wl.text === '36 in × 5, 5, 5' && wl.dir === 'up' && wl.change === '2 in', wl);
}

// ---- v1.39.0 (Cameron, Dec 23): "Lets make the trim feature more intuitive. Explain more simply what we ate cutting for
// example, today i want to cut engine, i should have that option and then it shows how much that saves" ----
console.log('\nv1.39.0: Trim, he picks what to cut and sees what each part saves');
{
  const st = { ...settings, startDate: '2026-11-16' };
  const build = (session, week = 6) => buildTimeline({ plan, rules, settings: st, ...(typeof session === 'string' ? { sessionId: session } : { session }), week, targets: {} });
  const mins = s => Math.round(s / 60);
  // his Dec 23: Legs with Monday's Engine on the end
  const owedEngine = { id: 'lift2', short: 'Upper', week: 6, date: '2026-12-21', engine: { blockId: 'engine', name: 'Engine', minutes: 12, test: false } };
  const legs = build(withOwedEngine(plan, plan.sessions[0], owedEngine));
  const own = build('lift1');
  const choices = cutChoices({ steps: legs.steps, rules, plan });
  check('Legs with Monday\'s Engine lists: the Engine, the stretch, the finisher, a set off the smaller lifts, rests', choices.map(c => c.kind).join() === 'engine,stretch,rounds,sets,rests', choices.map(c => c.id));
  check('in plain words', choices.map(c => c.levels[0].title).join(' | ') === 'Skip the Engine | Skip the stretch | Drop a finisher round | Drop a set of each | Shorten the rests' && choices[0].levels[0].sub === 'Left over from Monday: Echo bike, box step-overs, wall balls.', choices.map(c => [c.levels[0].title, c.levels[0].sub]));
  check('the Engine can go or be cut to 6 min; the finisher to 2, 1 or no rounds', choices[0].levels.map(l => l.value).join() === 'all,half' && choices[2].levels.map(l => l.value).join() === '2,1,0');
  const E = 'engine:lift2:engine';
  const noEngine = applyCuts({ steps: legs.steps, cuts: { [E]: 'all' }, rules, plan });
  check('cutting the Engine takes out only the Engine: the same workout as Legs on its own', noEngine.steps.map(s => `${s.kind}|${s.name}|${s.seconds}|${s.blockId}`).join('\n') === own.steps.map(s => `${s.kind}|${s.name}|${s.seconds}|${s.blockId}`).join('\n') && noEngine.remainingSeconds === own.plannedSeconds);
  check('and says so', noEngine.lines.join() === "Monday's Engine skipped (saves 12 min)", noEngine.lines);
  const time = steps => c => applyCuts({ steps, cuts: c, rules, plan }).remainingSeconds;
  const m1 = minutesOf({ choices, cuts: { [E]: 'all' }, order: [E], secondsWith: time(legs.steps) });
  check('the row shows what the time on top goes down by', m1.rows[E] === m1.full - m1.now && m1.rows[E] >= 12 && m1.full === mins(legs.plannedSeconds) && m1.now === mins(own.plannedSeconds), m1);

  // every combination of cuts, before the start and part-way, on every lift
  const combos = list => list.reduce((acc, c) => acc.flatMap(a => [a, ...c.levels.map(l => ({ ...a, [c.id]: l.value }))]), [{}]);
  const isMain = s => s.ramp || (plan.exercises[s.exerciseId] || {}).mainLift;
  const setUp = s => s.kind === 'transition' && !s.lead && !s.change && !s.iftime;
  const wrong = [];
  let tried = 0;
  for (const tl of [legs, build('lift2'), build('lift3'), build('lift2', 7), build('lift2', 12)]) for (const part of [-1, 0.45, 0.8]) {
    const from = part < 0 ? -1 : Math.floor(tl.steps.length * part);
    const steps = tl.steps.map((s, i) => ({ ...s, done: i < from }));
    const env = { steps, fromIdx: from, rules, plan };
    const list = cutChoices(env);
    for (const cuts of combos(list)) {
      tried += 1;
      const r = applyCuts({ ...env, cuts });
      const say = why => wrong.push(`${tl.sessionName} from ${from} ${JSON.stringify(cuts)}: ${why}`);
      if (r.steps.filter(s => s.kind === 'set' && isMain(s)).length !== steps.filter(s => s.kind === 'set' && isMain(s)).length) say('a main-lift set is gone');
      if (r.steps.some((s, i) => i > from && ((s.kind === 'rest' || setUp(s)) && (!r.steps[i + 1] || setUp(r.steps[i + 1]))))) say('a rest or set-up leads nowhere');
      if (r.steps.some((s, i) => i > from && setUp(s) && /stretch block/.test(s.name) !== (r.steps[i + 1].blockType === 'stretch'))) say('a set-up names the wrong part');
      const m = minutesOf({ choices: list, cuts, order: Object.keys(cuts).reverse(), secondsWith: c => applyCuts({ ...env, cuts: c }).remainingSeconds });
      if (Object.keys(cuts).reduce((a, k) => a + m.rows[k], 0) !== m.full - m.now) say('the rows do not add up');
      const back = cutsBetween({ full: steps, now: r.steps, fromIdx: from, rules, plan });
      if (Object.keys(cuts).some(k => k !== 'rests' && back[k] !== cuts[k]) || Object.keys(back).some(k => !(k in cuts))) say(`reads back as ${JSON.stringify(back)}`);
    }
  }
  check('every mix of cuts keeps the main lifts, leads somewhere, adds up and reads back', tried > 500 && !wrong.length, [tried, wrong.length, wrong[0]]);

  // the workout
  const player = tl => {
    const p = new Player({ timeline: { ...tl, steps: tl.steps.map(s => ({ ...s })) }, plan, rules, settings: st, targets: {}, container: null, onFinish: () => {} });
    p.renderStep = () => {}; p.persist = () => {}; p.cue = () => {}; p.say = () => {}; p.announce = () => {}; p.scheduleNotification = () => {}; p.cancelScheduledNotification = () => {};
    p.goTo = i => { p.s.idx = i; p.beginStep(); };
    p.s.sessionStart = Date.now(); p.beginStep();
    return p;
  };
  const at = (p, i) => { for (let k = 0; k < i; k++) p.steps[k].done = true; p.s.idx = i; p.beginStep(); };
  const sig = p => p.steps.map(s => `${s.uid}|${s.kind}|${s.name}|${s.seconds}|${s.setCount}|${s.blockId}`).join('\n');
  const p = player(legs);
  const whole = sig(p);
  p.trimTo({ [E]: 'all' });
  check('in the workout: the Engine is gone, on time, and the sheet opens with it ticked', !p.steps.some(s => s.blockType === 'emom') && Math.abs(p.projection().deltaSeconds) <= 1 && sameCuts(p.trimBase().cuts, { [E]: 'all' }) && p.s.trims.length === 1, p.s.trims);
  p.trimTo({ stretch: true, 'rounds:finisher': 0 });
  check('other cuts instead: the Engine is back, the stretch and the finisher are out', p.steps.filter(s => s.blockType === 'emom' && s.kind === 'timed').length === 12 && !p.steps.some(s => ['stretch', 'finisher'].includes(s.blockType)) && /^Stretch left for home \(saves 6 min\),Finisher skipped \(saves 1\d min\)$/.test(p.s.trims.join()), p.s.trims);
  p.trimTo({});
  check('nothing ticked: the full workout, nothing on the record', sig(p) === whole && !p.s.trims.length && !p.s.short && !p.s.untrim && Math.abs(p.projection().deltaSeconds) <= 1);
  // on the set-up into the Engine, when he decides to leave it out
  const up = build('lift2');
  const e = player(up);
  const into = e.steps.findIndex(s => s.kind === 'transition' && /engine/.test(s.name));
  at(e, into);
  e.trimTo({ 'engine:engine': 'all' });
  check('on the set-up into the Engine: cut it, and the screen goes on to the set-up for the incline press', e.steps[into].skipped && e.step.kind === 'transition' && /Incline dumbbell press/.test(e.step.name), e.step.name);
  // in the Engine
  const g = player(up);
  const min4 = g.steps.findIndex(s => /^Min 4 of 12/.test(s.name));
  at(g, min4);
  const stop = g.trimBase().choices.find(c => c.kind === 'engine');
  check('four minutes into the Engine he can stop it there', stop.levels[0].title === 'Stop the Engine here');
  g.trimTo({ 'engine:engine': 'all' });
  check('the minute under way is the last one, "Min 4 of 4", then the set-up for the press', g.step.name.startsWith('Min 4 of 4') && g.steps[min4 + 1].kind === 'transition', g.step.name);
  g.trimTo({});
  check('unticked, the other eight minutes come back', g.step.name.startsWith('Min 4 of 12') && g.steps.filter(s => s.blockType === 'emom' && s.kind === 'timed').length === 12, g.step.name);
  // behind
  const late = player(own);
  late.s.sessionStart -= 5 * 60000;
  late.trimTo({ rests: true });
  const d = late.projection().deltaSeconds;
  check('5 min behind and only rests cut: still behind by the rest of it, and not a short version', d > 60 && d < 300 && late.s.short === null && late.s.trims[0].startsWith('Shorter rests'), [d, late.s.trims]);
  late.trimTo({ rests: true, stretch: true });
  check('then the stretch too: on time', Math.abs(late.projection().deltaSeconds) <= 1 && late.s.short && late.s.short.when === 'during', late.projection().deltaSeconds);
  check('the week 12 row test can be skipped by him, never by the app', cutChoices({ steps: build('lift2', 12).steps, rules, plan })[0].levels[0].title === 'Skip the 2,000 m row retest' && shortenToFit({ steps: build('lift2', 12).steps, budgetSeconds: 0, rules, plan }).cuts['engine:engine'] === undefined);
}

// ---- v1.39.1 (Cameron, Dec 23): "I only have incriments of 10lbs for overhead tricept extension. Update plan. I did 100lb
// today for 10, felt fine" and "Make sure to still compare lbs lifted at end of workout even if its a short day" ----
console.log('\nv1.39.1: the triceps extension in 10s, and pounds compared on a short day');
{
  const T = 'oh_tri_ext', ex = plan.exercises[T];
  const set = (weight, reps, o = {}) => ({ exerciseId: T, name: ex.name, done: true, weight, reps, rpe: 9, target: { weight: 100, reps: 10 }, repRange: [10, 12], ...o });
  const day = (sets, o = {}) => ({ id: 's1', sessionId: 'lift1', week: 5, phase: { id: 'build' }, date: '2026-12-14', startedAt: '2026-12-15T01:00:00Z', endedAt: '2026-12-15T02:00:00Z', actualSeconds: 3600, sets, ...o });
  const run = (target, sets) => applyProgression({ session: day(sets), targets: { [T]: target }, rules, plan, settings }).targets[T];

  check('it steps by 10; other dumbbells keep 5 a hand', incrementFor(rules, T, ex) === 10 && incrementFor(rules, 'curl', plan.exercises.curl) === 10 && incrementFor(rules, 'rope_pushdown', plan.exercises.rope_pushdown) === 5);
  check('95 is never asked for: 95 reads 90, 96 reads 100, 100 stays', [95, 96, 100, 105, 106].map(w => snapLoad(rules, ex, w)).join() === '90,100,100,100,110');
  check('the curl and the rope pushdown keep their 5s (30 a hand, 85 on the rope)', snapLoad(rules, plan.exercises.curl, 60) === 60 && snapLoad(rules, plan.exercises.rope_pushdown, 85) === 85);
  const tl = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 5, targets: { [T]: { weight: 95, reps: 9 } } });
  check('a stored 95 is not asked for in the workout', tl.steps.filter(s => s.kind === 'set' && s.exerciseId === T).every(s => s.target.weight === 90));
  let t = run({ weight: 100, reps: 12 }, [1, 2, 3].map(() => set(100, 12, { rpe: 8 })));
  check('100 x 12 on every set: next 110 x 8, the reps it predicts', t.weight === 110 && t.reps === 8, t);
  // Lift 2's range starts at 8, Lift 1's at 10: a jump made on Lift 2 is still 8 reps on Lift 1
  const up = run({ weight: 100, reps: 12 }, [1, 2, 3].map(() => set(100, 12, { rpe: 8, repRange: [8, 12] })));
  const l1 = buildTimeline({ plan, rules, settings, sessionId: 'lift1', week: 5, targets: { [T]: up } });
  check('jumped on Lift 2, Lift 1 asks 110 x 8 as well, not x 10', up.weight === 110 && l1.steps.filter(s => s.kind === 'set' && s.exerciseId === T).every(s => s.target.weight === 110 && s.target.reps === 8), up);
  t = run(up, [1, 2, 3].map(() => set(110, 8, { rpe: 8 })));
  check('then the reps build back at 110', t.weight === 110 && t.reps === 10, t);
  const typed = w => checkTarget({ rules, plan, settings, exerciseId: T, current: { weight: 100, reps: 10 }, weight: w, reps: 10, range: [10, 12] });
  check('a next target typed as 105 is stopped and says 100 or 110', typed(105).level === 'block' && /10 lb steps at your gym: 100 or 110 lb/.test(typed(105).text) && typed(110).level !== 'block', typed(105));

  // his Dec 23: 95 x 10 logged by the timer, 100 x 10 he typed and rated Solid, 100 x 10 logged by the timer
  const dec23 = day([set(95, 10, { unconfirmed: true, target: { weight: 95, reps: 10 } }), set(100, 10, { rpe: 8, target: { weight: 95, reps: 10 } }), set(100, 10, { unconfirmed: true })],
    { id: 'd23', week: 6, date: '2026-12-23', startedAt: '2026-12-24T00:50:05Z', endedAt: '2026-12-24T02:01:32Z', targetsBefore: { [T]: { weight: 95, reps: 9, stall: 0 } }, whatChanged: [] });
  const saved = { [T]: { weight: 100, reps: 11, stall: 0, source: 'engine', updated: dec23.endedAt, sessionId: 'd23' } };
  const env = { rules, plan, settings };
  const u = upgrade1391({ targets: saved, sessions: [dec23], ...env });
  check('"felt fine": his last set reads Solid, so next is 100 x 12 (was 11)', u.zeroed === 1 && u.targets[T].weight === 100 && u.targets[T].reps === 12 && u.sessions[0].sets[2].rpe === 8 && !u.sessions[0].sets[2].unconfirmed, u.targets[T]);
  check('... said on the session, and the input is not changed', /last set Solid/.test(u.sessions[0].whatChanged[0].text) && dec23.sets[2].unconfirmed && saved[T].reps === 11);
  const rated = JSON.parse(JSON.stringify(dec23)); delete rated.sets[2].unconfirmed;
  check('a set he rated himself since stays', !upgrade1391({ targets: saved, sessions: [rated], ...env }).sessions.length);
  const own = { [T]: { weight: 110, reps: 8, source: 'you', updated: '2026-12-24T12:00:00Z' } };
  check('a target he set himself since stays', upgrade1391({ targets: own, sessions: [dec23], ...env }).targets[T].weight === 110);
  check('nobody else\'s log is touched', !upgrade1391({ targets: {}, sessions: [day([set(100, 10, { unconfirmed: true })])], ...env }).sessions.length);

  // v1.39.2 ("It was all 100"): the 95 the timer logged that evening reads 100
  const all100 = upgrade1392({ targets: u.targets, sessions: u.sessions, ...env });
  check('v1.39.2: all three sets read 100 x 10, next is still 100 x 12, and the line says 3 x 10 at 100', all100.sessions[0].sets.every(s => s.weight === 100 && s.reps === 10) && all100.targets[T].weight === 100 && all100.targets[T].reps === 12 && /3 x 10 at 100 lb, last set Solid/.test(all100.sessions[0].whatChanged[0].text), [all100.targets[T], all100.sessions[0].whatChanged[0]]);
  check('... once, only that day, and a target he set since stays', !upgrade1392({ targets: all100.targets, sessions: all100.sessions, ...env }).sessions.length && !upgrade1392({ targets: {}, sessions: [day([set(95, 8)], { sessionId: 'lift2', date: '2026-12-21' })], ...env }).sessions.length && upgrade1392({ targets: own, sessions: u.sessions, ...env }).targets[T].weight === 110 && u.sessions[0].sets[0].weight === 95);

  // the pounds: only the Engine cut, then a set short, then the same again
  const sq = (w, r, n) => Array.from({ length: n }, () => ({ exerciseId: 'back_squat', done: true, weight: w, reps: r }));
  const before = { id: 'a', sessionId: 'lift1', date: '2026-12-14', startedAt: '2026-12-15T01:00:00Z', actualSeconds: 3600, sets: sq(200, 5, 3) };
  const noEngine = { id: 'b', sessionId: 'lift1', date: '2026-12-23', startedAt: '2026-12-24T01:00:00Z', actualSeconds: 3600, sets: sq(205, 5, 3), short: { minutes: 63 }, cut: [{ kind: 'engine' }] };
  check('only the Engine cut: compared, in percent and in pounds', sessionNumbers(noEngine, before).change === 3 && volumeLine(noEngine, before) === '75 lb more than last time (3,000 lb on Mon, Dec 14).', volumeLine(noEngine, before));
  check('a set cut: less, and it says one set fewer', volumeLine({ ...noEngine, sets: sq(205, 5, 2) }, before) === '950 lb less than last time, with 1 fewer set (3,000 lb on Mon, Dec 14).', volumeLine({ ...noEngine, sets: sq(205, 5, 2) }, before));
  check('the same pounds, and nothing to compare with', volumeLine({ ...noEngine, sets: sq(200, 5, 3) }, before) === 'The same as last time (3,000 lb on Mon, Dec 14).' && volumeLine(noEngine, null) === '');
  const opened = { ...before, id: 'c', date: '2026-12-20', startedAt: '2026-12-20T01:00:00Z', sets: [{ exerciseId: 'back_squat', done: false, skipped: true, weight: null, reps: null }] };
  const list = [noEngine, opened, { ...before, id: 'd', sessionId: 'lift2', startedAt: '2026-12-21T01:00:00Z' }, { ...before, id: 'e', catchUp: true, startedAt: '2026-12-22T01:00:00Z' }, before];
  check('last time is the same lift with weight on it: not one opened and closed, another lift or a catch-up', lastSame(list, noEngine).id === 'a' && lastSame([...list].reverse(), noEngine).id === 'a' && lastSame(list, before) === null);
}

console.log('v1.39.3: set-up time stops at 2:00, the row test shows no minute count');
{
  // his front squat: Dec 2 (tap at 5:49) and Dec 11 (2:41) had taught 3:55
  const day = (date, tap) => ({ id: date, sessionId: 'lift3', date, startedAt: `${date}T23:00:00Z`, sets: [{ exerciseId: 'front_squat', setIndex: 1, done: true, weight: 155, reps: 5, target: { weight: 155, reps: 5 }, at: `${date}T23:30:00Z`, lead: { plan: 60, setup: 60, took: tap + 2, paused: 0, by: 'tap', tap } }] });
  const his = [day('2026-12-02', 348.7), day('2026-12-11', 160.8)];
  const was = { ...rules, pacing: { ...rules.pacing, setup: { ...rules.pacing.setup, maxSeconds: 300 } } };
  const learned = (r, more = []) => learnPacing({ sessions: [...his, ...more], plan, rules: r, settings }).front_squat.setupSeconds;
  check('the front squat gets 2:00 to set up (3:55 before)', learned(rules) === 120 && learned(was) === 235, [learned(rules), learned(was)]);
  const slowAgain = { ...day('2026-12-25', 200) }; slowAgain.sets[0].lead = { plan: 120, setup: 120, took: 202, paused: 0, by: 'tap', tap: 200 };
  check('... and stays there after another slow one', learned(rules, [slowAgain]) === 120);
  check('no exercise in the plan asks for more set-up than the app may learn', Object.values(plan.exercises).every(e => !e.setupSeconds || e.setupSeconds <= rules.pacing.setup.maxSeconds));
  const lead = buildTimeline({ plan, rules, settings, sessionId: 'lift3', week: 6, targets, pacing: learnPacing({ sessions: his, plan, rules, settings }) }).steps.find(s => s.setupExercise === 'front_squat');
  check('... on the countdown in the workout too', lead.setupSeconds === 120, lead);
  const row = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 12, targets }).steps.filter(s => s.blockType === 'emom' && s.kind === 'timed');
  check('week 12: the 2,000 m row is one step with no minutes to count', row.length === 1 && row[0].seconds === 600 && row[0].setCount == null, row);
  const src = readFileSync(new URL('../js/player.js', import.meta.url), 'utf8');
  check('... so both screens that count minutes ask first', (src.match(/`Minute \$\{/g) || []).length === 2 && (src.match(/emom && [xs]\.setCount \? `Minute/g) || []).length === 2);
}

console.log('v1.39.4: swapped lift days, and the weights of last time');
{
  const { liftForDay, liftDoneOn, nextLift, liftDone } = await import('../js/catchup.js');
  const { weightRunsText, lastWeekLine } = await import('../js/builder.js');
  const at = iso => new Date(`${iso}T18:00:00`);
  const did = (sessionId, date, week = 6, more = {}) => ({ id: `${sessionId}-${date}`, sessionId, date, week, startedAt: `${date}T23:00:00Z`, status: 'complete', sets: [{ exerciseId: 'x', done: true, weight: 100, reps: 5 }], ...more });
  const on = (iso, sessions) => { const l = liftForDay(plan, sessions, at(iso), 6); return l ? `${l.id}${l.from ? ` ${l.early ? 'early' : 'from'} ${l.from}` : ''}` : null; };
  const next = (iso, sessions) => { const n = nextLift(plan, plan, sessions, at(iso)); return n && `${n.id} ${n.iso}`; };
  // his week 6: Upper on Monday Dec 21, Legs on Wednesday Dec 23
  const mon = did('lift2', '2026-12-21'), wed = did('lift1', '2026-12-23');
  check('an ordinary week: each lift on its own day', on('2026-12-21', []) === 'lift1' && on('2026-12-23', [did('lift1', '2026-12-21')]) === 'lift2' && on('2026-12-25', [did('lift1', '2026-12-21'), did('lift2', '2026-12-23')]) === 'lift3');
  check('Upper done on Monday: Wednesday is for Legs, moved from Monday (it said Upper again)', on('2026-12-23', [mon]) === 'lift1 from Monday', on('2026-12-23', [mon]));
  check('... and once Legs is done that evening, that is the lift of the day and Friday is next', liftDoneOn(plan, [wed, mon], at('2026-12-23')) === wed && next('2026-12-23', [wed, mon]) === 'lift3 2026-12-25', next('2026-12-23', [wed, mon]));
  check('Friday is Full body as planned', on('2026-12-25', [wed, mon]) === 'lift3');
  // his week 3: Full body on Wednesday, nothing on Monday
  check('Full body done on Wednesday: Friday is for the first lift still open, Legs', on('2026-12-25', [did('lift3', '2026-12-23')]) === 'lift1 from Monday');
  check('a day whose own lift is open keeps it, also with an earlier one missed', on('2026-12-23', []) === 'lift2');
  check('two done early: Wednesday takes Friday\'s, and says it is early', on('2026-12-23', [did('lift1', '2026-12-21'), did('lift2', '2026-12-22')]) === 'lift3 early Friday');
  const all = [did('lift3', '2026-12-23'), did('lift2', '2026-12-22'), did('lift1', '2026-12-21')];
  check('all three done: nothing for Friday, next is Monday\'s Legs', on('2026-12-25', all) === null && next('2026-12-25', all) === 'lift1 2026-12-28', next('2026-12-25', all));
  check('a day without a lift stays one', on('2026-12-22', [mon]) === null && on('2026-12-24', [mon]) === null);
  check('last week\'s lifts do not count for this one', on('2026-12-23', [did('lift2', '2026-12-16', 5)]) === 'lift2');
  const opened = did('lift2', '2026-12-21', 6, { status: 'ended_early', sets: [{ exerciseId: 'x', done: false, skipped: true }, { exerciseId: 'x', ramp: true, done: true, weight: 45, reps: 5 }] });
  check('a lift opened and closed with no work set is still to do; one ended early is done', on('2026-12-23', [opened]) === 'lift2' && !liftDone([opened], 'lift2', 6) && liftDone([did('lift2', '2026-12-21', 6, { status: 'ended_early' })], 'lift2', 6) && liftDoneOn(plan, [opened], at('2026-12-21')) === null);
  check('a catch-up is not one of the lifts', liftDoneOn(plan, [did('catchup', '2026-12-24')], at('2026-12-24')) === null);

  const w = (weight, reps) => ({ weight, reps });
  const dec11 = [w(165, 2), w(165, 2), w(175, 2), w(175, 3)];
  check('last time\'s doubles read 165 × 2, 2 / 175 × 2, 3 (the start page said 175 × 2, 2, 2, 3)', weightRunsText(dec11) === '165 × 2, 2 / 175 × 2, 3', weightRunsText(dec11));
  check('... the same words as in the workout, and one weight reads once', lastWeekLine({ sets: dec11, week: 4 }, { target: { weight: 165, reps: 2 } }, 6).text === weightRunsText(dec11) && weightRunsText([w(100, 6), w(100, 5)]) === '100 × 6, 5' && weightRunsText([w(null, 8), w(25, 5)]) === 'bw × 8 / 25 × 5');
}

console.log('v1.39.5: the Plan tab\'s minutes are the start page\'s, and week 12\'s max tests');
{
  const { liftTime, nextWeekOf } = await import('../js/lift-goal.js');
  const { engineTargets } = await import('../js/engine.js');
  const { isBodyweight, exerciseName, fmtMinutes } = await import('../js/data.js');
  const at = iso => new Date(`${iso}T18:00:00`), S = { ...settings, startDate: plan.startDate };
  const lift = id => plan.sessions.find(l => l.id === id);
  const did = (sessionId, date, week, more = {}) => ({ id: `${sessionId}-${date}`, sessionId, date, week, startedAt: `${date}T23:00:00Z`, endedAt: `${date}T23:59:00Z`, status: 'complete', sets: [{ exerciseId: 'x', done: true, weight: 100, reps: 5 }], ...more });
  const noEngine = { engineMinutes: 0, cut: [{ kind: 'engine', blockId: 'engine', name: 'Engine', minutes: 12, of: 12, why: 'trim' }] };
  const env = (sessions, runs = []) => ({ plan, rules, settings: S, targets, sessions, runs });
  const start = (id, week, sessions) => buildTimeline({ plan, rules, settings: S, sessionId: id, week, targets, pacing: learnPacing({ sessions, plan, rules, settings: S }), engine: engineTargets({ plan, rules, sessions, week }) }).plannedSeconds;
  let off = [];
  for (const l of plan.sessions) for (let w = 1; w <= 12; w++) { const t = liftTime(env([]), l, w, at('2026-11-16')); if (t.seconds !== start(l.id, w, []) || t.addOn) off.push(`${l.id} week ${w}`); }
  check('every lift in every week takes the minutes its workout is built with', off.length === 0, off);
  const mins = (id, w) => Math.round(liftTime(env([]), lift(id), w, at('2026-11-16')).seconds / 60);
  check('week 7 takes as long as week 6 (v1.40.0); a lighter week is shorter, on every lift', plan.sessions.every(l => mins(l.id, 7) === mins(l.id, 6) && Math.round(liftTime({ ...env([]), plan: planLight }, planLight.sessions.find(x => x.id === l.id), 7, at('2026-11-16')).seconds / 60) < mins(l.id, 6) - 8), plan.sessions.map(l => [mins(l.id, 6), mins(l.id, 7)]));
  const t0 = liftTime(env([]), lift('lift1'), 6, at('2026-11-16'));
  check('warm-up and stretch have their own minutes, and all blocks add up to the lift', fmtMinutes(t0.blocks.warmup) === '6 min' && t0.blocks[lift('lift1').blocks.find(b => b.type === 'stretch').id] > 0 && Object.values(t0.blocks).reduce((a, b) => a + b, 0) === t0.seconds, t0);

  // his week 6: Upper on Monday without the Engine, Legs on Wednesday, Friday to come
  const mon = did('lift2', '2026-12-21', 6, noEngine), wed = did('lift1', '2026-12-23', 6);
  const fri = liftTime(env([wed, mon]), lift('lift3'), 6, at('2026-12-24')), plain = start('lift3', 6, [wed, mon]);
  check('Friday counts Monday\'s Engine, as its start page does', fri.addOn && fri.addOn.from === 'Monday' && fri.addOn.name === 'Engine' && fri.addOn.minutes === 12 && fri.seconds >= plain + 12 * 60, [fri.addOn, fri.seconds, plain]);
  const ran = [{ id: 'r', date: '2026-12-24', type: plan.runs.find(r => /interval/i.test(r.type)).type }];
  check('... also when he runs his intervals the day before; on the day of the run it is left out', !!liftTime(env([wed, mon], ran), lift('lift3'), 6, at('2026-12-24')).addOn && !liftTime(env([wed, mon], [{ ...ran[0], date: '2026-12-25' }]), lift('lift3'), 6, at('2026-12-25')).addOn);
  check('... only on the next lift: with Legs still open on Tuesday it goes there, not on Friday too', !!liftTime(env([mon]), lift('lift1'), 6, at('2026-12-22')).addOn && !liftTime(env([mon]), lift('lift3'), 6, at('2026-12-22')).addOn);
  check('... and not on a lift of another week', !liftTime(env([wed, mon]), lift('lift1'), 7, at('2026-12-24')).addOn);

  const wk = (id, iso, sessions) => nextWeekOf(plan, S, sessions, id, at(iso));
  check('Upper done on Monday: Legs on Wednesday is this week\'s, from Monday evening on (it showed week 7)', wk('lift1', '2026-12-21', [mon]) === 6 && wk('lift1', '2026-12-23', [mon]) === 6, [wk('lift1', '2026-12-21', [mon]), wk('lift1', '2026-12-23', [mon])]);
  check('... then next week\'s once it is done, and the others as before', wk('lift1', '2026-12-23', [wed, mon]) === 7 && wk('lift2', '2026-12-23', [wed, mon]) === 7 && wk('lift3', '2026-12-23', [wed, mon]) === 6);
  check('a plain week, and a lift missed on its day, as before', wk('lift1', '2026-12-21', []) === 6 && wk('lift1', '2026-12-22', []) === 7 && wk('lift3', '2026-12-22', []) === 6);

  const up = buildTimeline({ plan, rules, settings, sessionId: 'lift2', week: 12, targets }).steps;
  const groups = []; for (const st of up) if (groups[groups.length - 1] !== st.blockId) groups.push(st.blockId);
  check('week 12\'s Upper: every block comes once (a second, empty Block B sat under the tests)', new Set(groups).size === groups.length && groups.includes('retest'), groups);
  const tests = up.filter(s => s.blockId === 'retest' && s.kind === 'set');
  check('... and the two max tests are bodyweight, without being in the plan\'s exercises', tests.length === 2 && tests.every(s => !plan.exercises[s.exerciseId] && isBodyweight(plan.exercises[s.exerciseId], s)));
  check('... and they have names wherever an exercise is named by its id', tests.map(s => exerciseName(plan, s.exerciseId)).join() === 'Max strict pull-ups,Max unbroken toes-to-bar' && tests.every(s => s.name === exerciseName(plan, s.exerciseId)));
  check('a retested barbell lift still has its weight, and an unknown old exercise too', !isBodyweight(plan.exercises.back_squat, { retest: true }) && !isBodyweight(undefined, { exerciseId: 'gone' }) && isBodyweight(plan.exercises.ab_wheel, {}));
}

console.log('v1.39.6: a run has the same minutes everywhere');
{
  const { runDayLine, runMinutesRange } = await import('../js/runs.js');
  const [run1, run2] = ['run1', 'run2'].map(id => plan.runs.find(r => r.id === id));
  const line = (run, w) => runDayLine(run, prescription(run, w, [], '2026-11-16'));
  const off = [];
  for (let w = 1; w <= 12; w++) {
    const blocks = workoutBlocks(run1, prescription(run1, w, []));   // what the Runs tab adds up
    const want = blocks ? `Tuesday · about ${Math.round(blocks.reduce((m, b) => m + b.min, 0))} min` : 'Tuesday';
    if (line(run1, w) !== want) off.push([w, line(run1, w), want]);
  }
  check('the intervals\' line has the Runs tab\'s minutes in every week, none in a check-in week', off.length === 0, off);
  check('week 6 is 33 min (its page said 35), week 7 is the check-in', line(run1, 6) === 'Tuesday · about 33 min' && line(run1, 7) === 'Tuesday', [line(run1, 6), line(run1, 7)]);
  check('a long run goes by miles, so its line is the day alone; so is a run with nothing left to ask', line(run2, 6) === 'Weekend' && runDayLine(run1, null) === 'Tuesday', line(run2, 6));
  check('over the 12 weeks the intervals take 28 to 34 min', runMinutesRange(run1) === '28 to 34 min' && runMinutesRange(run2) === '', runMinutesRange(run1));
}

console.log('v1.39.7: the pages after a workout');
{
  const { setText, loadOf } = await import('../js/data.js');
  const { unratedText } = await import('../js/logger.js');
  const ex = id => plan.exercises[id];
  check('a box jump shows its box, not "bw"', setText(ex('box_jump'), { height: 36, weight: null, reps: 5 }) === '36 in × 5', setText(ex('box_jump'), { height: 36, reps: 5 }));
  check('the other sets read as before: a barbell, two dumbbells, bodyweight, a hold', setText(ex('back_squat'), { weight: 205, reps: 5 }) === '205 lb × 5' && setText(ex('bss'), { weight: 50, reps: 12 }) === '50 lb (2 × 25) × 12'
    && setText(ex('bss'), { weight: 50, reps: 12 }, { pair: false }) === '50 lb × 12' && setText(ex('ab_wheel'), { weight: null, reps: 13 }) === 'bw × 13' && setText(ex('side_plank'), { weight: null, reps: 30, holdSeconds: 30 }) === '30 s');
  check('a set with something missing, and an exercise the plan no longer has', setText(ex('back_squat'), { weight: null, reps: null }) === '? lb × ?' && setText(undefined, { weight: null, reps: 8 }) === 'bw × 8');
  check('a higher box is the bigger set', loadOf({ height: 38 }) > loadOf({ height: 36 }) && loadOf({ weight: 95 }) === 95 && loadOf({}) === 0);
  const jump = (date, height) => ({ id: date, date, sets: [36, height].map((h, i) => ({ exerciseId: 'box_jump', setIndex: i + 1, done: true, weight: null, height: h, reps: 5 })) });
  const row = accessoryRows([jump('2027-01-08', 40), jump('2026-12-25', 38)], plan).find(r => r.id === 'box_jump');
  check('Progress keeps the highest box of the first and the latest day', row.first.height === 38 && row.last.height === 40, row);
  // what Review says about an unrated last set is what the engine does (it said the target stays, wrong since v1.28.5)
  const said = unratedText(rules);
  check('Review: unrated counts as Hard, and waits after 3 in a row', /counts as Hard, the smaller step; after 3 times in a row/.test(said) && !/keeps its target/.test(said), said);
  const done = (assumed, phase = 'build', week = 6) => applyProgression({ plan, rules, settings, sessions: [], targets: { rdl: { weight: 200, reps: 6, stall: 0, ...(assumed ? { assumed } : {}) } },
    session: { id: 's', sessionId: 'lift1', week, phase: { id: phase }, endedAt: '2026-12-23T01:00:00Z', sets: [1, 2, 3].map(i => ({ exerciseId: 'rdl', name: 'Romanian deadlift', setIndex: i, repRange: [6, 8], target: { weight: 200, reps: 6 }, weight: 200, reps: 6, rpe: 8, done: true, unconfirmed: true })) } }).targets.rdl;
  check('... and so it is: a rep more, held after the third', done(0).reps === 7 && done(3).reps === 6, [done(0), done(3)]);
  check('without that rule it says the lift keeps its target; the lighter week holds either way', /keeps its target/.test(unratedText({ ...rules, progressBias: null })) && /lighter week every target stays/.test(unratedText(rules, true)) && done(0, 'light', 7).reps === 6, done(0, 'light', 7));
}

// ---- v1.40.0: no lighter week (Cameron, Dec 27: "Okay lets skip the lighter weak. Just continue building") ----
console.log('v1.40.0 week 7 builds');
{
  const all = Array.from({ length: 12 }, (_, i) => i + 1);
  check('every week 1 to 12 is in one phase; week 7 is Build and nothing is a lighter week', all.every(w => plan.phases.filter(p => p.weeks.includes(w)).length === 1) && plan.phases.find(p => p.weeks.includes(7)).id === 'build' && !plan.phases.some(p => p.id === 'light') && !rules.phases.light.weeks.length && plan.phases.map(p => `${p.id} ${p.weeks[0]}-${p.weeks[p.weeks.length - 1]}`).join() === 'baseline 1-2,build 3-7,heavy 8-11,retest 12-12', plan.phases);
  const tg = { back_squat: { weight: 210, reps: 5 }, rdl: { weight: 200, reps: 7 }, strict_press: { weight: 100, reps: 6 }, weighted_pullup: { weight: 40, reps: 5 }, front_squat: { weight: 160, reps: 5 }, push_press: { weight: 120, reps: 5 } };
  const shape = (id, w) => { const c = {}; for (const s of buildTimeline({ plan, rules, settings, sessionId: id, week: w, targets: tg }).steps) if (!s.iftime && (s.kind === 'set' || (s.kind === 'timed' && s.blockId === 'engine'))) { const k = s.exerciseId || 'engine'; c[k] = (c[k] || 0) + 1; } return JSON.stringify(c); };
  check('week 7 has the sets, rounds and Engine minutes of week 6, on every lift', plan.sessions.every(l => shape(l.id, 7) === shape(l.id, 6)), plan.sessions.map(l => [shape(l.id, 6), shape(l.id, 7)]));
  check('home core: week 7 runs all the rounds of its version', (() => { const c = JSON.parse(readFileSync(new URL('../data/core.json', import.meta.url))); const v = versionForWeek(c, 7); return buildSession(c, {}, { version: v, light: isLightWeek(c, 7) }).steps.length === buildSession(c, {}, { version: v }).steps.length; })());
  const lift = (week, w, reps, rpe, t) => applyProgression({ session: { id: `s${week}`, sessionId: 'lift1', week, phase: { id: plan.phases.find(p => p.weeks.includes(week)).id }, endedAt: '2026-12-31T01:00:00Z', sets: [1, 2, 3].map(i => ({ exerciseId: 'back_squat', name: 'Back squat', setIndex: i, repRange: week >= 8 ? [3, 5] : [4, 6], target: { weight: w, reps }, weight: w, reps, rpe, done: true })) }, targets: { back_squat: t }, rules, plan, settings }).targets.back_squat;
  const clean = lift(7, 210, 5, 8, { weight: 210, reps: 5, stall: 0 }), maxed = lift(7, 210, 5, 10, { weight: 210, reps: 5, stall: 0 });
  check('week 7 moves the target: 210 x 5 made, 215 x 5 next; a Maxed day holds 210', clean.weight === 215 && clean.reps === 5 && maxed.weight === 210 && maxed.reps === 5, [clean, maxed]);
  const start = t => effectiveTarget({ rules, plan, settings, exerciseId: 'back_squat', target: t, phaseId: 'heavy' });
  check('the heavier weeks still start on Jan 4, 5% over what week 7 left: 225 x 3 from 215 (220 x 3 from 210)', plan.phases.find(p => p.id === 'heavy').weeks[0] === 8 && start(clean).weight === 225 && start(clean).reps === 3 && start(maxed).weight === 220, [start(clean), start(maxed)]);
  check('the 5K check-ins stay in weeks 3, 7 and 12', plan.runs[0].tests.map(t => t.week).join() === '3,7,12' && !/lighter/i.test(JSON.stringify(plan.runs[0].tests)));
}

// ---- v1.41.0: go up or hold (Cameron, Dec 27: "at the end of workout summery it asks if we should keep or hold weight
// or reps. Add this into the logic for the plan. For example, I could probably go up in weight for front squat") ----
console.log('\nv1.41.0: go up or hold after a workout, and the Engine sizes');
{
  const S = { ...settings, startDate: plan.startDate, bodyweightLb: 165 };
  const phaseOf = w => ({ id: plan.phases.find(p => p.weeks.includes(w)).id });
  const RANGE = { front_squat: [5, 6], push_press: [3, 5], back_squat: [4, 6], db_row: [8, 10], calf_raise: [10, 15], lateral_raise: [12, 15], power_clean: [2, 2], rope_pushdown: [10, 15] };
  // sets: 'weight x reps @ effort' (no effort: the timer logged it)
  const sets = (id, ask, list, extra = {}) => list.map((t, i) => {
    const [, w, r, e] = t.match(/^(?:([\d.]+)x)?(\d+)(?:@([\d.]+))?$/);
    return { exerciseId: id, name: plan.exercises[id].name, setIndex: i + 1, done: true, repRange: RANGE[id], target: ask, ...(w ? { weight: Number(w) } : {}), reps: Number(r), rpe: e ? Number(e) : 8, ...(e ? {} : { unconfirmed: true }), ...extra };
  });
  const rec = (date, sessionId, week, list, before, more = {}) => ({ id: `s-${date}`, sessionId, sessionName: sessionId, date, week, phase: phaseOf(week), startedAt: `${date}T18:00:00`, endedAt: `${date}T20:00:00`, status: 'complete', sets: list, targetsBefore: before, whatChanged: [], ...more });
  const save = (record, targets) => { const r = applyProgression({ session: record, targets, rules, plan, settings: S }); return { record: { ...record, whatChanged: r.lines, targetsBefore: r.before }, targets: r.targets }; };
  const day = d => new Date(`${d}T21:00:00`);
  const ask = (record, targets, sessions = [record], today = day(record.date)) => liftQuestions({ record, sessions, targets, plan, rules, settings: S, today });
  const say = q => q.options.map(o => `${o.on ? '[' : ''}${o.nums} ${o.label}${o.plan ? ' P' : ''}${o.on ? ']' : ''}`).join(' | ');
  const W = { weight: 160, reps: 5 };

  // his Dec 27 front squat
  const dec27 = rec('2026-12-27', 'lift3', 6, sets('front_squat', W, ['160x5', '165x6@8', '165x5']));
  const a = save(dec27, { front_squat: { ...W, stall: 0 } });
  check('Dec 27 front squat, 160 x 5, 165 x 6 Solid, 165 x 5 on a 160 target: 170 x 5 next (165 x 5 before)', a.targets.front_squat.weight === 170 && a.targets.front_squat.reps === 5 && a.record.whatChanged[0].ramped === true, a.targets.front_squat);
  const fs = list => save(rec('2026-12-27', 'lift3', 6, sets('front_squat', W, list)), { front_squat: { ...W, stall: 0 } }).targets.front_squat;
  check('not with nothing rated, a Hard or Maxed set, a set under the target or a missed rep', [['160x5', '165x5', '165x5'], ['160x5', '165x5@8', '165x5@10'], ['155x5', '165x5@8', '165x5@8'], ['160x5', '165x5@8', '165x4@8']].every(l => fs(l).weight <= 165), [['160x5', '165x5', '165x5'], ['160x5', '165x5@8', '165x5@10'], ['155x5', '165x5@8', '165x5@8'], ['160x5', '165x5@8', '165x4@8']].map(fs));
  const up = upgrade1410({ targets: { front_squat: { weight: 165, reps: 5, stall: 0, source: 'engine', updated: dec27.endedAt } }, sessions: [a.record], rules, plan, settings: S });
  check('the one-time pass moves the saved 165 x 5 to 170 x 5 and says why; run again it does nothing', up.targets.front_squat.weight === 170 && up.zeroed === 1 && /170 lb x 5.*Dec 27 rule/.test(up.sessions[0].whatChanged[0].text) && upgrade1410({ targets: up.targets, sessions: up.sessions, rules, plan, settings: S }).zeroed === 0, up);
  check('a target he set himself since stays', upgrade1410({ targets: { front_squat: { weight: 165, reps: 6, source: 'you', updated: '2026-12-27T21:00:00' } }, sessions: [a.record], rules, plan, settings: S }).targets.front_squat.weight === 165);

  // the question
  const q = ask(a.record, a.targets)[0];
  check('front squat: hold 165 x 5, a rep, 5 lb; the plan\'s 170 x 5 is on', say(q) === '165 × 5 Hold | 165 × 6 +1 rep | [170 × 5 +5 lb P]' && q.did === '160 × 5 / 165 × 6, 5' && q.main && q.dir === 1, say(q));
  const pick = (record, targets, qq, label) => pickLift({ record, exerciseId: qq.id, t: qq.options.find(o => o.label === label).t, targets, plan, rules, settings: S, now: '2026-12-28T04:30:00Z' });
  const held = pick(a.record, a.targets, q, 'Hold');
  check('Hold sets 165 x 5 as his own target and the session says so', held.target.weight === 165 && held.target.reps === 5 && held.target.source === 'you' && held.record.picks.front_squat.plan === false && /You picked 165 lb x 5 for next time\.$/.test(held.record.whatChanged[0].text) && held.record.whatChanged[0].verdict === 'you' && a.record.picks === undefined, [held.target, held.record.whatChanged]);
  check('the page then shows Hold on and the plan\'s pick still marked', say(ask(held.record, { front_squat: held.target })[0]) === '[165 × 5 Hold] | 165 × 6 +1 rep | 170 × 5 +5 lb P');
  const rated = rateSavedSet({ sessions: [held.record], targets: { front_squat: held.target }, recordId: held.record.id, index: 2, rpe: 6, plan, rules, settings: S });
  check('rating a set afterwards leaves his pick alone', rated.why === 'hand' && !rated.retargeted);
  const back = pick(held.record, { front_squat: held.target }, ask(held.record, { front_squat: held.target })[0], '+5 lb');
  check('tapping the plan\'s pick puts the plan\'s target back', back.target.weight === 170 && back.target.source === 'engine' && back.record.picks.front_squat.plan === true && !/You picked/.test(back.record.whatChanged[0].text), back.target);
  // his pick runs through the plan's rules the next week, as any target does
  const rep = pick(a.record, a.targets, q, '+1 rep').target;
  const wk7 = save(rec('2027-01-01', 'lift3', 7, sets('front_squat', { weight: 165, reps: 6 }, ['165x6@8', '165x6@8', '165x6@8'])), { front_squat: rep });
  check('165 x 6 picked and made: 170 x 5 the week after; held at 165 x 5 and made: 170 x 5 too', wk7.targets.front_squat.weight === 170 && wk7.targets.front_squat.reps === 5 && save(rec('2027-01-01', 'lift3', 7, sets('front_squat', { weight: 165, reps: 5 }, ['165x5@8', '165x5@8', '165x5@8'])), { front_squat: held.target }).targets.front_squat.weight === 170, wk7.targets.front_squat);

  // the heavier weeks: the buttons show what week 8 will ask, one button a number
  const q7 = ask(wk7.record, wk7.targets)[0];
  const starts = w => effectiveTarget({ rules, plan, settings: S, exerciseId: 'front_squat', target: { weight: w, reps: 5 }, phaseId: 'heavy' }).weight;
  check('after week 7 the choices are week 8\'s: 3 reps, 5% up, and no two buttons alike', q7.heavyStart && q7.week === 8 && q7.options.every(o => / × 3$/.test(o.nums)) && new Set(q7.options.map(o => o.nums)).size === q7.options.length && q7.options.find(o => o.on).nums === `${starts(170)} × 3`, say(q7));
  const heavyHold = pick(wk7.record, wk7.targets, q7, 'Hold').target;
  check('a pick there is stored before the 5%, so it is added once', heavyHold.weight === 165 && !heavyHold.heavyStart && starts(165) === Number(q7.options.find(o => o.label === 'Hold').nums.split(' ')[0]), heavyHold);
  const wk8 = save(rec('2027-01-08', 'lift3', 8, sets('front_squat', { weight: 180, reps: 3 }, ['180x3@8', '180x3@8', '180x3@8']).map(s => ({ ...s, repRange: [3, 5] }))), wk7.targets);
  check('in week 8: hold 180 x 3, 180 x 4 or 185 x 3', say(ask(wk8.record, wk8.targets)[0]) === '180 × 3 Hold | 180 × 4 +1 rep | [185 × 3 +5 lb P]', say(ask(wk8.record, wk8.targets)[0]));
  const wk11 = save(rec('2027-01-29', 'lift3', 11, [...sets('front_squat', { weight: 195, reps: 3 }, ['195x3@8', '195x3@8', '195x3@8']).map(s => ({ ...s, repRange: [3, 5] })), ...sets('db_row', { weight: 70, reps: 8 }, ['70x8@9', '70x8@9', '70x8@9'])]), { front_squat: { weight: 195, reps: 3, heavyStart: { week: 8 } }, db_row: { weight: 70, reps: 8 } });
  check('before the retest a main lift asks nothing; the smaller lifts still do', ask(wk11.record, wk11.targets).map(x => x.id).join() === 'db_row', ask(wk11.record, wk11.targets).map(x => x.id));
  check('after week 12 nothing is asked', ask(rec('2027-02-05', 'lift3', 12, sets('db_row', { weight: 70, reps: 8 }, ['70x8@9'])), { db_row: { weight: 70, reps: 8 } }).length === 0);

  // the other lifts of that night
  const more = save(rec('2026-12-27', 'lift3', 6, [...sets('push_press', { weight: 120, reps: 5 }, ['120x5', '120x5', '120x5']), ...sets('db_row', { weight: 60, reps: 10 }, ['60x10', '60x10', '60x10']), ...sets('lateral_raise', { weight: 30, reps: 16 }, ['30x16@8', '30x16@8', '30x16@10']), ...sets('power_clean', { weight: 175, reps: 2 }, ['165x2@6', '175x2@7', '185x2@8', '185x2@8']),
    ...[36, 36, 36].map((h, i) => ({ exerciseId: 'box_jump', name: 'Box jump', setIndex: i + 1, done: true, repRange: [5, 5], target: { height: 36, reps: 5 }, height: h, reps: 5, rpe: 7 })), ...[30, 30, 30].map((s, i) => ({ exerciseId: 'side_plank', name: 'Side plank', setIndex: i + 1, done: true, holdSeconds: 30, reps: s, rpe: 8, perSide: true, target: { reps: 30 } }))]),
  { push_press: { weight: 120, reps: 5 }, db_row: { weight: 60, reps: 10 }, lateral_raise: { weight: 30, reps: 16 }, power_clean: { weight: 175, reps: 2 }, box_jump: { height: 36, reps: 5 }, side_plank: { reps: 30 } });
  const by = Object.fromEntries(ask(more.record, more.targets).map(x => [x.id, say(x)]));
  check('push press at its top reps: hold or 5 lb', by.push_press === '[120 × 5 Hold P] | 125 × 5 +5 lb', by.push_press);
  check('dumbbell row: hold, a rep, or 65 at the reps the sets predict', by.db_row === '60 × 10 Hold | 60 × 11 +1 rep | [65 × 6 +5 lb P]', by.db_row);
  check('a Maxed last set also offers a step back, a rep where the next dumbbells are far off; 40 lb is too far too', by.lateral_raise === '30 × 15 −1 rep | [30 × 16 Hold P] | 30 × 17 +1 rep', by.lateral_raise);
  check('power clean: the plan\'s middle weight, 5 lb, or the 185 he worked up to', by.power_clean === '[175 × 2 Hold P] | 180 × 2 +5 lb | 185 × 2 +10 lb', by.power_clean);
  check('box jump by height, side plank by seconds', by.box_jump === '36 in Hold | [38 in +2 in P]' && by.side_plank === '30 s Hold | [35 s +5 s P]', [by.box_jump, by.side_plank]);
  const jump = pickLift({ record: more.record, exerciseId: 'box_jump', t: { weight: null, reps: 5, height: 36 }, targets: more.targets, plan, rules, settings: S, now: '2026-12-28T04:30:00Z' });
  check('box jump held at 36 in', jump.target.height === 36 && jump.target.reps === 5 && jump.target.source === 'you' && /You picked 36 in x 5/.test(jump.record.whatChanged.find(l => l.exerciseId === 'box_jump').text), jump.target);
  const all = ask(more.record, more.targets);
  check('every choice of every lift can be loaded (5 lb steps, real dumbbells) and one is on', all.every(x => x.options.filter(o => o.on).length === 1 && x.options.filter(o => o.plan).length === 1 && x.options.length >= 2 && x.options.length <= 4 && x.options.every(o => o.t.weight == null || snapLoad(rules, plan.exercises[x.id], o.t.weight) === o.t.weight)), all.map(say));
  check('every choice, picked, is what the page then shows as on', all.every(x => x.options.every(o => { const r = pickLift({ record: more.record, exerciseId: x.id, t: o.t, targets: more.targets, plan, rules, settings: S, now: '2026-12-28T04:30:00Z' }); const on = ask(r.record, { ...more.targets, [x.id]: r.target }).find(y => y.id === x.id).options.find(y => y.on); return on && on.nums === o.nums && sameTarget(r.target, o.t); })));
  const later = rec('2027-01-01', 'lift3', 7, sets('db_row', { weight: 65, reps: 6 }, ['65x6@9']));
  check('no question about a lift done again since, made up on another day, or with a number to check', !ask(more.record, more.targets, [more.record, later], day('2027-01-01')).some(x => x.id === 'db_row')
    && !ask({ ...more.record, catchUpInfo: { db_row: { hadDone: true } } }, more.targets).some(x => x.id === 'db_row')
    && !ask({ ...more.record, sets: more.record.sets.map(s => (s.exerciseId === 'db_row' ? { ...s, weight: 5 } : s)) }, more.targets).some(x => x.id === 'db_row'));
  const guard = pickLift({ record: more.record, exerciseId: 'db_row', t: all.find(x => x.id === 'db_row').options.find(o => o.plan).t, targets: { db_row: { ...more.targets.db_row, assumed: 3 } }, plan, rules, settings: S, now: '2026-12-28T04:30:00Z' });
  check('an answer counts as a rating: the three-unrated-in-a-row wait is over', guard.target.assumed === undefined && guard.target.source === 'engine', guard.target);
  check('calf raises come up next in Lift 1 on Monday, not a week later in Lift 3', nextPlace(plan, S, [more.record], 'calf_raise', day('2026-12-27')).session.id === 'lift1');

  // from the independent check, Dec 28
  const wk7sq = save(rec('2026-12-28', 'lift1', 7, sets('back_squat', { weight: 210, reps: 5 }, ['210x5@8', '210x5@8', '210x5@8'])), { back_squat: { weight: 210, reps: 5 } });
  const typed = { back_squat: { ...wk7sq.targets.back_squat, weight: 225, reps: 3, source: 'you', updated: '2026-12-28T22:00:00', heavyStart: { week: 8, from: { weight: 215, reps: 5 } } } };
  const tq = ask(wk7sq.record, typed)[0], tap = pickLift({ record: wk7sq.record, exerciseId: 'back_squat', t: tq.options.find(o => o.on).t, targets: typed, plan, rules, settings: S, now: '2026-12-28T23:00:00Z' });
  const wk8asks = t => effectiveTarget({ rules, plan, settings: S, exerciseId: 'back_squat', target: t, phaseId: 'heavy' });
  check('a week 8 weight he typed on the lift page is not raised 5% again, on the button or by tapping it', tq.options.find(o => o.on).nums === '225 × 3' && wk8asks(tap.target).weight === 225 && tq.options.filter(o => o.on).length === 1, [say(tq), tap.target]);
  const triWed = save(rec('2027-01-06', 'lift2', 8, sets('oh_tri_ext', { weight: 110, reps: 8 }, ['110x8@9', '110x8@9', '110x8@9']).map(s => ({ ...s, repRange: [8, 12] }))), { oh_tri_ext: { weight: 110, reps: 8, jumpedTo: 110 } });
  check('the triceps extension after a Wednesday comes up next on Monday, with Monday\'s reps', nextPlace(plan, S, [triWed.record], 'oh_tri_ext', day('2027-01-06')).session.id === 'lift1' && ask(triWed.record, triWed.targets).every(x => x.options.every(o => { const r = pickLift({ record: triWed.record, exerciseId: x.id, t: o.t, targets: triWed.targets, plan, rules, settings: S, now: '2027-01-07T04:00:00Z' }); const tl = buildTimeline({ plan, rules, settings: S, sessionId: 'lift1', week: 9, targets: { oh_tri_ext: r.target } }).steps.find(s => s.exerciseId === 'oh_tri_ext' && !s.ramp); return o.nums === `${tl.target.weight} × ${tl.target.reps}`; })), ask(triWed.record, triWed.targets).map(say));
  const jumps = save(rec('2027-01-01', 'lift3', 7, [1, 2, 3].map(i => ({ exerciseId: 'box_jump', name: 'Box jump', setIndex: i, done: true, repRange: [5, 5], target: { height: 38, reps: 5 }, height: 38, reps: 5, rpe: 8, unconfirmed: true }))), { box_jump: { height: 38, reps: 5 } });
  const late = rateSavedSet({ sessions: [jumps.record], targets: jumps.targets, recordId: jumps.record.id, index: 2, rpe: 10, plan, rules, settings: S });
  check('box jumps rated Maxed after saving go back to 38 in (40 stayed the target)', jumps.targets.box_jump.height === 40 && late.target.height === 38, late.target);
  const rows3 = rec('2026-12-30', 'lift2', 7, sets('cs_row', { weight: 65, reps: 8 }, ['65x8', '65x8', '65x8']).map(s => ({ ...s, repRange: [8, 10] })));
  const capped = save(rows3, { cs_row: { weight: 65, reps: 8, assumed: 3 } });
  const there = pickLift({ record: capped.record, exerciseId: 'cs_row', t: { weight: 65, reps: 9 }, targets: capped.targets, plan, rules, settings: S, now: '2026-12-31T04:00:00Z' });
  const andBack = pickLift({ record: there.record, exerciseId: 'cs_row', t: { weight: 65, reps: 8 }, targets: { cs_row: there.target }, plan, rules, settings: S, now: '2026-12-31T04:01:00Z' });
  check('back to the plan\'s choice after a hold for no ratings: a late rating still moves it', there.target.source === 'you' && andBack.target.source === 'engine' && rateSavedSet({ sessions: [andBack.record], targets: { cs_row: andBack.target }, recordId: rows3.id, index: 2, rpe: 6, plan, rules, settings: S }).retargeted, andBack.target);
  const press = save(rec('2026-12-30', 'lift2', 7, sets('strict_press', { weight: 100, reps: 5 }, ['100x5@9', '100x5@9', '100x5@9', '100x5@9']).map(s => ({ ...s, repRange: [4, 6] }))), { strict_press: { weight: 100, reps: 5 } });
  check('into the heavier weeks the button that holds says Hold', say(ask(press.record, press.targets)[0]) === '[105 × 3 Hold P] | 110 × 3 +5 lb', say(ask(press.record, press.targets)[0]));
  const odd = ask(save(rec('2026-12-30', 'lift2', 7, sets('oh_tri_ext', { weight: 90, reps: 10 }, ['95x10@8', '95x10@8', '95x10@8']).map(s => ({ ...s, repRange: [8, 12] }))), { oh_tri_ext: { weight: 90, reps: 10 } }).record, { oh_tri_ext: { weight: 90, reps: 12 } });
  check('a weight the stack does not have is never offered', odd.every(x => x.options.every(o => o.t.weight % 10 === 0)), odd.map(say));
  const light = save(rec('2026-12-28', 'lift1', 7, sets('back_squat', { weight: 210, reps: 5 }, ['195x5@8', '195x5@8', '195x5@8'])), { back_squat: { weight: 210, reps: 5 } });
  check('a day lighter than asked offers that weight or the one asked, nothing harder', ask(light.record, light.targets)[0].options.every(o => o.t.weight <= 210), say(ask(light.record, light.targets)[0]));

  const miss = save(rec('2026-12-28', 'lift1', 7, sets('back_squat', { weight: 210, reps: 5 }, ['210x5@9', '210x4@9', '210x3@9'])), { back_squat: { weight: 210, reps: 5 } });
  check('reps missed at the weight asked: hold or a step back, nothing harder', ask(miss.record, miss.targets).every(x => x.options.every(o => o.dir <= 0 || o.plan)), ask(miss.record, miss.targets).map(say));
  const upperMon = rec('2026-12-28', 'lift2', 7, sets('oh_tri_ext', { weight: 100, reps: 12 }, ['100x12@8']));
  const swapped = nextPlace(plan, S, [upperMon], 'oh_tri_ext', day('2026-12-28')), legsWed = nextPlace(plan, S, [upperMon, rec('2026-12-30', 'lift1', 7, [])], 'oh_tri_ext', day('2026-12-30'));
  check('Upper on Monday, Legs on Wednesday: the next one is this week\'s Legs, then next Monday', swapped.session.id === 'lift1' && swapped.week === 7 && legsWed.session.id === 'lift1' && legsWed.week === 8, [swapped.session.id, swapped.week, legsWed.session.id, legsWed.week]);

  // the Engine
  const st = (id, target, result, more2 = {}) => ({ id, name: stationSpec(plan, id).name, target, rounds: 4, planned: 4, result, ...more2 });
  const over = stationSpec(plan, 'step_over'), ball = stationSpec(plan, 'wall_ball');
  check('the box and the ball stand next to the reps', stationLabel(over, { reps: 13 }) === 'Box step-overs, 20 in × 13' && stationLabel(ball, { reps: 13, size: 20 }) === 'Wall balls, 20 lb × 13' && targetText(over, { reps: 13, size: 24 }) === '24 in × 13');
  check('the set-up names them too', engineGear([{ spec: over, target: { reps: 12, size: 24 } }, { spec: ball, target: { reps: 12, size: 20 } }]) === 'Set out a 24 in box. Grab a 20 lb wall ball.', engineGear([{ spec: over, target: { reps: 12, size: 24 } }]));
  check('read aloud as inches', speakable('Min 2 of 12: Box step-overs, 20 in × 13') === 'Minute 2 of 12. Box step-overs, 20 inches, 13 reps' && speakable('Wall balls, 20 lb × 13') === 'Wall balls, 20 pounds, 13 reps', speakable('Min 2 of 12: Box step-overs, 20 in × 13'));
  check('a bigger box brings the reps down to the same climb: 20 in × 13 is 24 in × 11', JSON.stringify(nextSize(over, { size: 20, reps: 13 })) === JSON.stringify({ size: 24, reps: 11 }) && nextSize(ball, { size: 20, reps: 13 }) === null);
  check('at the most reps the step up is the next box', stepTarget(over, { size: 20, reps: over.max }, 1, rules).size === 24 && stepTarget(ball, { size: 20, reps: ball.max }, 1, rules).reps === ball.max, stepTarget(over, { size: 20, reps: over.max }, 1, rules));
  check('a size that cannot be right is refused, an odd one flagged', engineNumberCheck(over, { size: 20, reps: 12 }, 80, { rules, weight: true }).refuse && engineNumberCheck(ball, { size: 20, reps: 12 }, 2, { rules, weight: true }).flag && engineNumberCheck(ball, { size: 20, reps: 12 }, 14, { rules, weight: true }) === null);
  const eng = rec('2026-12-27', 'lift1', 6, [], {}, { engineMinutes: 12, engine: { minutes: 12, week: 6, stations: [st('bike', { cal: 11 }, null), st('step_over', { reps: 12 }, 'spare'), st('wall_ball', { reps: 12 }, 'made')] } });
  const sq = stationQuestions({ record: eng, sessions: [eng], plan, rules });
  const sby = Object.fromEntries(sq.map(x => [x.id, say(x)]));
  check('step-overs: hold, a rep, or the 24 in box; wall balls: hold or a rep', sby.step_over === '20 in × 12 Hold | [20 in × 13 +1 rep P] | 24 in × 10 +4 in' && sby.wall_ball === '[20 lb × 12 Hold P] | 20 lb × 13 +1 rep', sby);
  const bigBox = pickStation({ record: eng, id: 'step_over', t: { reps: 10, size: 24 } });
  const next = engineTargets({ plan, rules, sessions: [bigBox], week: 7 });
  check('his pick is next week\'s target: 24 in × 10; the others follow the plan', targetText(over, next.step_over.target) === '24 in × 10' && next.step_over.last === '20 in × 12' && next.wall_ball.target.reps === 12 && eng.engine.stations[1].pick === undefined, next);
  const wk7e = rec('2026-12-30', 'lift1', 7, [], {}, { engine: { minutes: 12, week: 7, stations: [st('step_over', { reps: 10, size: 24 }, 'spare')] } });
  check('and it goes on from there: 24 in × 11 the week after', targetText(over, engineTargets({ plan, rules, sessions: [bigBox, wk7e], week: 8 }).step_over.target) === '24 in × 11');
  check('once the station was done again, the older session asks nothing', !stationQuestions({ record: bigBox, sessions: [bigBox, wk7e], plan, rules }).some(x => x.id === 'step_over'));
  const cutShort = rec('2026-12-30', 'lift2', 7, [], {}, { engine: { minutes: 6, week: 7, stations: [{ id: 'step_over', target: { reps: 13, size: 20 }, size: 24, rounds: 2, planned: 4, result: null }] } });
  const cq = stationQuestions({ record: cutShort, sessions: [eng, cutShort], plan, rules }).find(x => x.id === 'step_over');
  check('cut short and not answered: what is on is what the next Engine asks', !cq || cq.options.find(o => o.on).nums === targetText(over, engineTargets({ plan, rules, sessions: [eng, cutShort], week: 8 }).step_over.target), cq && say(cq));
  check('missing rounds at the fewest reps on the 24 in box goes back to the 20', JSON.stringify(stepTarget(over, { size: 24, reps: over.min || 1 }, -1, rules)) === JSON.stringify({ size: 20, reps: Math.round((over.min || 1) * 24 / 20) }), stepTarget(over, { size: 24, reps: over.min || 1 }, -1, rules));
  const madeUp = { ...eng, id: 'mu', week: 11, date: '2027-01-25', sessionId: 'lift1', startedAt: '2027-01-25T18:00:00', endedAt: '2027-01-25T20:00:00' };
  check('an Engine made up on Monday asks about Wednesday\'s, in the last week too', stationQuestions({ record: madeUp, sessions: [madeUp], plan, rules }).every(x => x.week === 11) && stationQuestions({ record: madeUp, sessions: [madeUp], plan, rules }).length === 3 && stationQuestions({ record: { ...madeUp, sessionId: 'lift2' }, sessions: [], plan, rules }).length === 0);
  const road = stationAhead(engineBlock(plan), over, { size: 20, reps: 13 }, 7, rules);
  check('the road to week 11 on the Plan tab', aheadText(over, road) === 'up to 20 in × 14 in week 8, 20 in × 17 by week 11' && aheadText(over, road.slice(-1)) === '', aheadText(over, road));
}

console.log('\nv1.41.1: what an unrated set says when the lift holds');
{
  const push = (reps, want) => applyProgression({ session: { ...mkSession(6, [1, 2, 3].map(() => ws('push_press', 120, reps, 8, [3, 5], { unconfirmed: true, target: { weight: 120, reps: want } }))), phase: { id: 'build' } }, targets: { push_press: { weight: 120, reps: want, stall: 0 } }, rules, plan, settings });
  const held = push(5, 5), line = held.lines.find(l => l.exerciseId === 'push_press');
  check('his Dec 27 push press, 3 x 5 at 120 with no rating: it holds, counted as Hard, and claims no step', held.targets.push_press.weight === 120 && held.targets.push_press.reps === 5 && / so it counts as Hard \(1 left\)\.$/.test(line.text) && !/smaller step/.test(line.text) && line.assumed, line);
  const curl = applyProgression({ session: { ...mkSession(6, [1, 2, 3].map(() => ws('machine_preacher_curl', 55, 11, 8, [8, 12], { unconfirmed: true, target: { weight: 55, reps: 11 } }))), phase: { id: 'build' } }, targets: { machine_preacher_curl: { weight: 55, reps: 11 } }, rules, plan, settings });
  const cl = curl.lines.find(l => l.exerciseId === 'machine_preacher_curl');
  check('a lift that takes the step still says so (preacher curl 55 x 11 to x 12)', curl.targets.machine_preacher_curl.reps === 12 && /counts as Hard \(1 left\): the smaller step\.$/.test(cl.text), cl);
}

console.log('\nv1.41.2: the badge on Review says what the card after Save says');
{
  const run = (id, target, reps, sets2) => { const session = { ...mkSession(6, sets2.map(x => ws(id, x[0], x[1], x[2] == null ? 8 : x[2], reps, { target, ...(x[2] == null ? { unconfirmed: true } : {}), ...(x[3] || {}) }))), phase: { id: 'build' } };
    const r = applyProgression({ session, targets: { [id]: { ...target, stall: 0 } }, rules, plan, settings }), line = r.lines.find(l => l.exerciseId === id);
    return { badge: nextBadge({ record: session, line, target: r.targets[id], plan, rules }), t: r.targets[id], line, session }; };
  const three = (w, r, rpe) => [1, 2, 3].map(() => [w, r, rpe]);
  const rdl = run('rdl', { weight: 200, reps: 6 }, [6, 8], three(200, 6));
  check('his Dec 23 deadlift, 200 x 6 to 200 x 7: "Up +1 rep", not "Hold"', rdl.t.reps === 7 && rdl.badge.text === '↑ Up +1 rep' && rdl.badge.cls === 'up' && rdl.line.verdict === 'hold', [rdl.badge, rdl.t]);
  const leg = run('leg_curl', { weight: 100, reps: 12 }, [8, 12], three(100, 12));
  check('more weight reads "Up +5 lb"', leg.t.weight === 105 && leg.badge.text === '↑ Up +5 lb', [leg.badge, leg.t]);
  const clean = run('power_clean', { weight: 165, reps: 2 }, [2, 2], [[165, 2, 8], [175, 2, 8], [185, 2, 9], [185, 2, 9]]);
  check('his Dec 27 clean, 165 / 175 / 185 / 185 to 175: "Hold", never "Up -10"', clean.t.weight === 175 && clean.badge.text === '→ Hold' && clean.badge.cls === 'hold', [clean.badge, clean.t]);
  const maxed = run('curl', { weight: 60, reps: 12 }, [10, 12], [[60, 12, 9], [60, 12, 9], [60, 12, 10]]);
  check('the same numbers again still say "Hold"', maxed.t.weight === 60 && maxed.t.reps === 12 && maxed.badge.text === '→ Hold', [maxed.badge, maxed.t]);
  const drop = nextBadge({ record: maxed.session, line: { exerciseId: 'curl', verdict: 'drop', next: { weight: 50, reps: 12 } }, target: { weight: 50, reps: 12 }, plan, rules });
  check('a step back has its unit', drop.text === '↓ Drop -10 lb' && drop.cls === 'drop', drop);
  const late = { ...rdl.session, catchUpInfo: { rdl: { hadDone: true } } };
  check('sets made up from an earlier day leave the target as it is: "Hold"', nextBadge({ record: late, line: { exerciseId: 'rdl', verdict: 'hold', next: { weight: 200, reps: 7 } }, target: { weight: 200, reps: 7 }, plan, rules }).text === '→ Hold');
  check('a set with no number yet does not break the page', nextBadge({ record: { ...rdl.session, sets: rdl.session.sets.map(x => ({ ...x, reps: null })) }, line: rdl.line, target: rdl.t, plan, rules }).text === '→ Hold');
  check('nothing to say, no badge', nextBadge({ record: rdl.session, line: { exerciseId: 'rdl', verdict: 'none', next: {} }, target: {}, plan, rules }) === null);
}

console.log('\nv1.41.3: the last-week line on the Plan tab reads a box jump by its height');
{
  const s3 = plan.sessions.find(x => x.id === 'lift3');
  const blk = s3.blocks.find(b => (b.items || []).some(i => i.exercise === 'box_jump')), it = blk.items.find(i => i.exercise === 'box_jump');
  const jumps = hs => [{ id: 'w6', sessionId: 'lift3', week: 6, date: '2026-12-27', startedAt: '2026-12-27T17:00', sets: hs.map((h, k) => ({ exerciseId: 'box_jump', setIndex: k + 1, weight: null, reps: 5, height: h, done: true, target: { weight: null, reps: 5, height: 36 } })) }];
  const line = (hs, next, week = 7) => vsLast({ plan, rules, settings, sessions: jumps(hs) }, it, blk, { weight: null, reps: 5, height: next }, 'build', week);
  check('his Dec 27 jumps, 36 in to 38: "↑ 2 in from last week", not "Same as last week"', line([36, 36, 36], 38).text === '↑ 2 in from last week' && line([36, 36, 36], 38).dir === 'up', line([36, 36, 36], 38));
  check('the same box says so', line([36, 36, 36], 36).text === 'Same as last week', line([36, 36, 36], 36));
  check('a lower box reads as a step down, against the last set jumped', line([36, 38, 38], 36).text === '↓ 2 in from last week', line([36, 38, 38], 36));
  const set = { target: { weight: null, reps: 5, height: 38 } }, inWorkout = lastWeekLine(lastResults(jumps([36, 36, 36])).box_jump, set, 7);
  check('the Plan tab and the workout screen say the same', inWorkout.dir === 'up' && inWorkout.change === '2 in', inWorkout);
}

// ---- v1.41.4 (daily check, Jan 1 2027): two lines that did not match the log ----
{
  console.log('\nv1.41.4: reps past the top of the range, and the long run line after a longer run this week');
  const rdl = (reps, rpe) => {
    const sets = [1, 2, 3].map(n => ({ exerciseId: 'rdl', name: 'Romanian deadlift', setIndex: n, repRange: [6, 8], target: { weight: 200, reps }, weight: 200, reps, rpe, done: true }));
    const session = { id: 's', sessionId: 'lift1', week: 8, phase: plan.phases.find(p => p.weeks.includes(8)), date: '2027-01-04', endedAt: '2027-01-05T02:00:00Z', sets };
    return applyProgression({ session, targets: { rdl: { weight: 200, reps } }, rules, plan, settings: {} });
  };
  const nine = rdl(9, 8), eight = rdl(8, 8);
  check('3 x 9 on a 6-8 lift reads "every set at 8 or more"; 3 x 8 still "every set at 8"',
    /3 x 9 at 200 lb, every set at 8 or more\./.test(nine.lines[0].text) && /all sets at 8 or more/.test(nine.lines[0].reason) && /3 x 8 at 200 lb, every set at 8\./.test(eight.lines[0].text), [nine.lines[0], eight.lines[0]]);
  check('the words change no target: both go to the same next weight and reps', nine.targets.rdl.weight === eight.targets.rdl.weight && nine.targets.rdl.weight > 200, [nine.targets.rdl, eight.targets.rdl]);
  const rr = [{ id: 'a', date: '2026-12-12', type: 'Long run', planId: 'run2', distance: 4.01, minutes: 44 }, { id: 'b', date: '2026-12-30', type: 'Easy run', distance: 4.34, minutes: 42.5 }];
  const wk = weekRuns({ plan, settings: { startDate: '2026-11-16' }, runs: rr, week: 7, today: new Date('2027-01-01T12:00:00') }).find(x => x.id === 'run2').plan;
  check('his Dec 30 run (4.34 mi) does not make the long run line wrong: 4 mi is the longest before this week', wk.miles === 4.25 && /longest run in the 30 days before this week: 4 mi/.test(wk.detail), wk);
}

console.log(failures ? `\n${failures} FAILED` : '\nAll tests passed');
process.exit(failures ? 1 : 0);

// core-anim.js (v1.31.0; long-lever plank and plank saws added in v1.34.0) - a small moving stick figure for every move of the home core session. Cameron, Dec 12:
// "Lets add a feature for ab workout that shows a simple animation of the type of workout. Ab workouts can be
// confusing with all the names and I want to see which ones Im doing."
// Each move is two to four poses. A pose is angles, not coordinates: where one joint sits (the hip unless `anchor`
// says knee, foot or sh, the shoulders) and which way the torso, arms and legs point (degrees, 0 = right, 90 = up). The figure
// is drawn as SVG and moved by the browser (SMIL), so it costs nothing while it plays and needs no images.
// Near-side limbs are bright, far-side limbs dim. A nose shows which way a side view faces; two eyes mean the figure
// faces you (the side planks and the carry).

const NS = 'http://www.w3.org/2000/svg';
const LEN = { torso: 30, upper: 15, fore: 14, thigh: 21, shin: 21, neck: 9, head: 6 };
export const VIEW = { w: 160, h: 94, top: 18, floor: 88 };
const G = 85; // where a joint resting on the floor sits (the line is 5 thick)
const rad = d => (d * Math.PI) / 180;
const step = ([x, y], angle, len) => [x + len * Math.cos(rad(angle)), y - len * Math.sin(rad(angle))];
const back = ([x, y], angle, len) => [x - len * Math.cos(rad(angle)), y + len * Math.sin(rad(angle))];
const r1 = n => Math.round(n * 10) / 10;

/** Every joint of a pose: { hip, sh, head, nose, mid, armN: [sh, elbow, hand], armF, legN: [hip, knee, foot], legF }. */
export function joints(p) {
  const legN = p.legN || [270, 270], legF = p.legF || legN, armN = p.armN || [270, 270], armF = p.armF || armN;
  let hip;
  const a = p.anchor || 'hip';
  if (a === 'hip') hip = p.at;
  else if (a === 'knee') hip = back(p.at, legN[0], LEN.thigh);
  else if (a === 'foot') hip = back(back(p.at, legN[1], LEN.shin), legN[0], LEN.thigh);
  else if (a === 'sh') hip = back(p.at, p.torso, LEN.torso);
  const sh = step(hip, p.torso, LEN.torso);
  const headA = p.head != null ? p.head : p.torso;
  const head = step(sh, headA, LEN.neck);
  // the torso's bend: a control point pushed off the straight line (positive = to the left of hip -> shoulder)
  const b = p.bend || 0;
  const mx = (hip[0] + sh[0]) / 2, my = (hip[1] + sh[1]) / 2;
  const mid = [mx - Math.sin(rad(p.torso)) * b * 2, my - Math.cos(rad(p.torso)) * b * 2];
  const limb = (from, [a1, a2], l1, l2) => { const j = step(from, a1, l1); return [from, j, step(j, a2, l2)]; };
  const face = p.face != null ? p.face : headA - 90; // the way the nose points
  return {
    hip, sh, head, mid,
    nose: [step(head, face, LEN.head - 1), step(head, face, LEN.head + 2.5)],
    armN: limb(sh, armN, LEN.upper, LEN.fore), armF: limb(sh, armF, LEN.upper, LEN.fore),
    legN: limb(hip, legN, LEN.thigh, LEN.shin), legF: limb(hip, legF, LEN.thigh, LEN.shin)
  };
}

// ---- the poses ----
const deg = r => (r * 180) / Math.PI;
const BODY = LEN.thigh + LEN.shin + LEN.torso, ARM = LEN.upper + LEN.fore;
const SH = [48, 82];                     // where the shoulders lie in the moves done on the back (head to the left)
/** On the back, head to the left. Anchored at the shoulders, so the hips can curl off the floor. */
const sup = (o = {}) => ({ anchor: 'sh', at: SH, torso: 180, face: 90, legN: [50, 290], armN: [0, 0], ...o });
/** Forearm plank from the hip (so either leg can lift): elbows under the shoulders, forearms along the floor. */
const PLANK_A = deg(Math.asin(LEN.upper / BODY));
const plank = (o = {}) => ({ at: step([24, G], PLANK_A, LEN.thigh + LEN.shin), torso: PLANK_A, legN: [180 + PLANK_A, 180 + PLANK_A], armN: [270, 0], face: 270, ...o });
/**
 * Forearm plank with the elbows fixed on the floor at ELBOW_X and the upper arms pointing `arm` degrees (270 = elbows
 * under the shoulders, 310 = elbows well ahead): the long-lever plank holds one angle, the plank saw moves between two.
 */
const ELBOW_X = step(step([24, G], PLANK_A, BODY), 270, LEN.upper)[0];
const lever = (arm = 270, o = {}) => {
  const a = deg(Math.asin((LEN.upper * Math.sin(rad(360 - arm))) / BODY));
  const footX = ELBOW_X - BODY * Math.cos(rad(a)) - LEN.upper * Math.cos(rad(arm));
  return { anchor: 'foot', at: [footX, G], torso: a, legN: [180 + a, 180 + a], armN: [arm, 0], face: 270, ...o };
};
/** Push-up position with the arms pointing `arm` degrees (270 = straight down): the further the hands, the lower the body. */
const high = (arm = 270, o = {}) => { const a = deg(Math.asin((ARM * Math.sin(rad(360 - arm))) / BODY)); return { anchor: 'foot', at: [22, G], torso: a, legN: [180 + a, 180 + a], armN: [arm, arm], face: 285, ...o }; };
/** Hands and knees, from the hip. */
const quad = (o = {}) => ({ at: [58, G - LEN.thigh], torso: 15.5, legN: [270, 180], armN: [270, 270], face: 270, ...o });
/** Kneeling behind the ab wheel: the knees stay put, `thigh` is how far the hips have gone forward (270 = over the knees). */
const kneel = (kneeX, thigh, torso, o = {}) => {
  const hip = back([kneeX, G], thigh, LEN.thigh), sh = step(hip, torso, LEN.torso);
  const arm = 360 - deg(Math.asin(Math.min(1, (VIEW.floor - 6.5 - sh[1]) / ARM)));   // the hands on the wheel's axle
  return { at: hip, torso, legN: [thigh, 180], armN: [arm, arm], face: 285, ...o };
};
/** Side plank seen from the front: feet to the right, the elbow under the shoulder. `hips`: 1 = a straight line, 0 = on the floor. */
// The top arm points at the ceiling while the hips are up and lies along the body while they are down.
const topArm = (up, torso) => (up ? [90, 90] : [torso + 180, torso + 180]);
const side = (hip, torso, legN, up, o = {}) => ({ at: hip, torso, legN, armN: [270, 180], armF: topArm(up, torso), front: true, ...o });
const toShoulder = hip => 180 - deg(Math.asin((hip[1] - (G - LEN.upper)) / LEN.torso));   // the torso's angle with the shoulder over the elbow
const sidePlank = (hips = 1, o = {}) => {
  const leg = 360 - deg(Math.asin(LEN.upper / BODY)) * hips - 1 * (1 - hips);
  const hip = back([128, G], leg, LEN.thigh + LEN.shin);
  return side(hip, toShoulder(hip), [leg, leg], hips, o);
};
const sidePlankKnees = (hips = 1) => {
  const leg = 360 - deg(Math.asin(LEN.upper / (LEN.thigh + LEN.torso))) * hips - 2 * (1 - hips);
  const hip = back([104, G], leg, LEN.thigh);
  return side(hip, toShoulder(hip), [leg, 0], hips);
};
/** Copenhagen side plank: `at` is the top leg's knee (short lever) or ankle (long) on the couch; the other leg is tucked under. */
const copen = (at, long, hips, o = {}) => {
  const len = long ? LEN.thigh + LEN.shin : LEN.thigh;
  const level = deg(Math.asin((G - LEN.upper - at[1]) / (len + LEN.torso)));         // the body's slope with the hips in line
  const leg = hips ? level : level + (long ? 20 : 24);
  const hip = back(at, leg, len);
  const under = 360 - deg(Math.asin(Math.min(1, (G - (hips ? 4 : 0.5) - hip[1]) / LEN.thigh)));   // the lower knee: just off the floor, or on it
  return side(hip, toShoulder(hip), long ? [leg, leg] : [leg, 0], hips, { legF: [Math.max(under, 300), 180], ...o });
};
const COUCH_TOP = VIEW.floor - 22;
/** On the back with the hips as the fixed point, so the shoulders can curl up (crunches, hollow holds, V-ups). */
const HIP = [78, 82];
const lie = (o = {}) => ({ at: HIP, torso: 180, face: 90, legN: [50, 290], armN: [0, 0], ...o });
const curl = (o = {}) => lie({ torso: 160, bend: -4, head: 138, face: 55, ...o });
const hollow = (o = {}) => lie({ torso: 166, bend: -3.5, head: 150, face: 65, legN: [14, 14], armN: [158, 158], ...o });

const MOVES = {
  cat_camel: { dur: 4, frames: [quad({ bend: 4, head: -30, face: 250 }), quad({ bend: -3.5, head: 40, face: 300 })] },
  dead_bug: { dur: 4.8, hold: 0.35, frames: [
    sup({ legN: [90, 0], legF: [90, 0], armN: [90, 90], armF: [90, 90] }),
    sup({ legN: [8, 8], legF: [90, 0], armN: [90, 90], armF: [172, 172] }),
    sup({ legN: [90, 0], legF: [90, 0], armN: [90, 90], armF: [90, 90] }),
    sup({ legN: [90, 0], legF: [8, 8], armN: [172, 172], armF: [90, 90] })
  ] },
  glute_bridge: { dur: 3.4, hold: 0.4, frames: [
    { anchor: 'foot', at: [112, G], torso: 180, face: 90, legN: [48, 292], armN: [0, 0] },
    { anchor: 'foot', at: [112, G], torso: 203, face: 95, head: 185, legN: [18, 282], armN: [0, 0] }
  ] },
  rkc_plank: { dur: 2.2, frames: [plank({ armN: [288, 0], bend: 1.2 }), plank({ armN: [288, 0], bend: 2.4 })] },
  front_plank: { dur: 2.8, frames: [plank(), plank({ bend: 0.7 })] },
  long_lever_plank: { dur: 2.2, frames: [lever(306, { bend: 1.2 }), lever(306, { bend: 2.4 })] },
  plank_saw: { dur: 3, hold: 0.15, frames: [lever(272), lever(312)] },
  plank_saw_long: { dur: 3.2, hold: 0.15, frames: [lever(296, { bend: 1.2 }), lever(326, { bend: 1.2 })] },
  wheel_short: { dur: 4.2, prop: 'wheel', wall: 119, frames: [kneel(52, 270, 22, { bend: 2 }), kneel(52, 240, 14, { bend: 1 })] },
  wheel_knees: { dur: 5, prop: 'wheel', frames: [kneel(42, 270, 22, { bend: 2 }), kneel(42, 205, 5)] },
  wheel_toes: { dur: 5.4, prop: 'wheel', frames: [
    { anchor: 'foot', at: [28, G], torso: 310, bend: -2, legN: [255, 255], armN: [330, 330], head: 320, face: 240 },
    { anchor: 'foot', at: [28, G], torso: 8, legN: [190, 190], armN: [344, 344], face: 285 }
  ] },
  walkout_knees: { dur: 5.4, back: true, frames: [
    quad(),
    { at: back([58, G], 235, LEN.thigh), torso: 12, legN: [235, 180], armN: [306, 306], face: 285 },
    { at: back([58, G], 205, LEN.thigh), torso: 8, legN: [205, 180], armN: [333, 333], face: 285 }
  ] },
  walkout_toes: { dur: 5.4, back: true, frames: [high(270), high(305), high(328)] },
  walkout_long: { dur: 6, back: true, hold: 0.2, frames: [high(270), high(315), high(346)] },
  side_plank_knees: { dur: 3.4, hold: 0.8, frames: [sidePlankKnees(0), sidePlankKnees(1)] },
  side_plank: { dur: 3.4, hold: 0.8, frames: [sidePlank(0), sidePlank(1)] },
  side_plank_leg_raise: { dur: 3.4, hold: 0.7, frames: [sidePlank(1), sidePlank(1, { legF: [16, 16] })] },
  copenhagen_short: { dur: 3.6, hold: 0.8, couch: [94, COUCH_TOP, 62, 22], frames: [copen([100, COUCH_TOP - 2.5], false, 0), copen([100, COUCH_TOP - 2.5], false, 1)] },
  copenhagen_long: { dur: 3.6, hold: 0.8, couch: [118, COUCH_TOP, 38, 22], frames: [copen([126, COUCH_TOP - 2.5], true, 0), copen([126, COUCH_TOP - 2.5], true, 1)] },
  crunch: { dur: 3.6, hold: 0.45, frames: [lie({ armN: [125, 235] }), curl({ armN: [105, 215] })] },
  long_arm_crunch: { dur: 3.6, hold: 0.45, frames: [lie({ armN: [178, 178] }), curl({ head: 145, face: 60, armN: [150, 150] })] },
  weighted_crunch: { dur: 3.6, hold: 0.45, prop: 'weight', weightAt: 'chest', frames: [lie({ armN: [50, 165] }), curl({ armN: [30, 145] })] },
  bird_dog: { dur: 6, hold: 0.6, frames: [
    quad(),
    quad({ armN: [12, 12], legF: [188, 188], head: 20, face: 290 }),
    quad(),
    quad({ armF: [12, 12], legN: [188, 188], legF: [270, 180], head: 20, face: 290 })
  ] },
  tuck_hold: { dur: 2.4, frames: [curl({ legN: [92, 0], armN: [12, 12] }), curl({ torso: 157, legN: [95, 3], armN: [15, 15] })] },
  hollow_hold: { dur: 2.4, frames: [hollow(), hollow({ torso: 164, legN: [16, 16], armN: [156, 156] })] },
  hollow_rock: { dur: 2.2, frames: [
    hollow({ torso: 175, legN: [25, 25], armN: [168, 168], head: 160 }),
    hollow({ torso: 155, legN: [4, 4], armN: [147, 147], head: 138 })
  ] },
  tuck_up: { dur: 3.2, hold: 0.3, frames: [
    hollow(),
    { at: HIP, torso: 122, bend: -2.5, head: 112, face: 25, legN: [62, 325], armN: [350, 350] }
  ] },
  v_up: { dur: 3.4, hold: 0.3, frames: [
    hollow(),
    { at: HIP, torso: 124, bend: -2, head: 116, face: 30, legN: [56, 56], armN: [22, 22] }
  ] },
  shoulder_taps: { dur: 4, hold: 0.4, frames: [high(270), high(270, { armN: [300, 150] }), high(270), high(270, { armF: [300, 150] })] },
  plank_arm_reach: { dur: 5.6, hold: 0.6, frames: [plank(), plank({ armN: [PLANK_A, PLANK_A] }), plank(), plank({ armF: [PLANK_A, PLANK_A] })] },
  plank_bird_dog: { dur: 5.6, hold: 0.6, frames: [
    plank(),
    plank({ armN: [PLANK_A, PLANK_A], legF: [176, 176] }),
    plank(),
    plank({ armF: [PLANK_A, PLANK_A], legN: [176, 176], legF: [180 + PLANK_A, 180 + PLANK_A] })
  ] },
  reverse_crunch: { dur: 3.6, hold: 0.35, frames: [
    sup({ legN: [84, 352] }),
    sup({ torso: 200, bend: 2.5, legN: [118, 25] })
  ] },
  reverse_crunch_straight: { dur: 3.6, hold: 0.35, frames: [
    sup({ legN: [90, 90] }),
    sup({ torso: 200, bend: 2.5, legN: [97, 97] })
  ] },
  leg_raise_hip_lift: { dur: 5, frames: [
    sup({ legN: [8, 8] }),
    sup({ legN: [90, 90] }),
    sup({ torso: 200, bend: 2.5, legN: [97, 97] }),
    sup({ legN: [90, 90] })
  ] },
  suitcase_carry: { dur: 1.5, prop: 'weight', weightAt: 'hand', scale: 0.74, frames: [
    { at: [78, 44], torso: 90, face: 0, legN: [246, 262], legF: [296, 274], armN: [271, 270], armF: [256, 275] },
    { at: [78, 44], torso: 90, face: 0, legN: [296, 274], legF: [246, 262], armN: [269, 270], armF: [284, 292] }
  ] }
};

export const hasAnim = id => !!MOVES[id];
/** A move's timeline as it is drawn (a standing figure scaled into the frame): { values, keyTimes }. The tests check it. */
export function moveCycle(id) {
  const def = MOVES[id];
  if (!def) return null;
  const c = cycle(def), k = def.scale || 1;
  if (k === 1) return c;
  const sc = ([x, y]) => [VIEW.w / 2 + (x - VIEW.w / 2) * k, VIEW.floor + (y - VIEW.floor) * k];
  return { keyTimes: c.keyTimes, values: c.values.map(j => ({ ...j, hip: sc(j.hip), sh: sc(j.sh), head: sc(j.head), mid: sc(j.mid), armN: j.armN.map(sc), armF: j.armF.map(sc), legN: j.legN.map(sc), legF: j.legF.map(sc) })) };
}
export const animIds = () => Object.keys(MOVES);

const node = (tag, attrs = {}, kids = []) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, String(v));
  kids.forEach(k => k && n.appendChild(k));
  return n;
};
const pts = a => a.map(p => `${r1(p[0])},${r1(p[1])}`).join(' ');

/**
 * The timeline of a move: its poses in order and back to the first, each held for `hold` of its share. Returns
 * { values: [pose joints...], keyTimes } with the first pose repeated at the end so it loops.
 */
export function cycle(def) {
  let frames = def.frames.slice();
  if (def.back) frames = frames.concat(frames.slice(1, -1).reverse()); // out through the middle poses and back
  const n = frames.length;
  const hold = def.hold || 0;
  const js = [], times = [];
  frames.forEach((f, i) => {
    const t0 = i / n, j = joints(f);
    js.push(j); times.push(t0);
    if (hold) { js.push(j); times.push(t0 + hold / n); }
  });
  js.push(js[0]); times.push(1);
  return { values: js, keyTimes: times };
}

/**
 * The moving figure for a move: an <svg> element, or null when the move has none. opts.still: no motion, the pose
 * with the most to show (the second one), for a small picture in a list.
 */
export function moveFigure(id, opts = {}) {
  const def = MOVES[id];
  if (!def || typeof document === 'undefined') return null;
  const { values, keyTimes } = cycle(def);
  const first = opts.still ? values[Math.min(def.hold ? 2 : 1, values.length - 1)] : values[0];
  const front = !!def.frames[0].front;
  const svg = node('svg', { viewBox: `0 ${VIEW.top} ${VIEW.w} ${VIEW.h - VIEW.top}`, class: 'core-fig' + (opts.still ? ' still' : ''), role: 'img', 'aria-label': opts.label || id, 'data-move': id });
  const anim = (attr, get) => (opts.still ? null : node('animate', {
    attributeName: attr, dur: `${def.dur}s`, repeatCount: 'indefinite', calcMode: 'spline',
    keyTimes: keyTimes.map(t => Math.round(t * 1000) / 1000).join(';'), keySplines: keyTimes.slice(1).map(() => '0.45 0 0.55 1').join(';'),
    values: values.map(get).join(';')
  }));
  const line = (cls, get) => node('polyline', { class: cls, points: get(first) }, [anim('points', get)]);
  const torsoD = j => `M${r1(j.hip[0])} ${r1(j.hip[1])} Q${r1(j.mid[0])} ${r1(j.mid[1])} ${r1(j.sh[0])} ${r1(j.sh[1])}`;
  const far = front ? 'cf-limb' : 'cf-limb far';   // seen from the front, both sides are as near as each other

  svg.appendChild(node('line', { class: 'cf-floor', x1: 4, y1: VIEW.floor, x2: VIEW.w - 4, y2: VIEW.floor }));
  if (def.wall) svg.appendChild(node('line', { class: 'cf-floor', x1: def.wall, y1: VIEW.top + 14, x2: def.wall, y2: VIEW.floor }));
  if (def.couch) { const [x, y, w, h] = def.couch; svg.appendChild(node('rect', { class: 'cf-couch', x, y, width: w, height: h, rx: 5 })); }
  // a standing figure is drawn smaller, from the floor up, so it fits the same frame as the floor moves
  const k = def.scale || 1;
  const fig = node('g', k !== 1 ? { transform: `translate(${VIEW.w / 2} ${VIEW.floor}) scale(${k}) translate(${-VIEW.w / 2} ${-VIEW.floor})` } : {});
  svg.appendChild(fig);
  fig.appendChild(line(far, j => pts(j.legF)));
  fig.appendChild(line(far, j => pts(j.armF)));
  fig.appendChild(node('path', { class: 'cf-limb', d: torsoD(first) }, [anim('d', torsoD)]));
  fig.appendChild(line('cf-limb', j => pts(j.legN)));
  fig.appendChild(node('circle', { class: 'cf-head', r: LEN.head, cx: r1(first.head[0]), cy: r1(first.head[1]) }, [anim('cx', j => r1(j.head[0])), anim('cy', j => r1(j.head[1]))]));
  if (front) {
    for (const dx of [-2.2, 2.2]) fig.appendChild(node('circle', { class: 'cf-eye', r: 1, cx: r1(first.head[0] + dx), cy: r1(first.head[1] - 0.5) }, [anim('cx', j => r1(j.head[0] + dx)), anim('cy', j => r1(j.head[1] - 0.5))]));
  } else {
    fig.appendChild(line('cf-nose', j => pts(j.nose)));
  }
  if (def.prop === 'weight') {
    const where = j => (def.weightAt === 'chest' ? [(j.sh[0] + j.mid[0]) / 2 + 3, (j.sh[1] + j.mid[1]) / 2 - 9] : [j.armN[2][0], j.armN[2][1] + 8]);
    const w = where(first);
    fig.appendChild(node('rect', { class: 'cf-prop', width: 14, height: 14, rx: 3, x: r1(w[0] - 7), y: r1(w[1] - 7) }, [anim('x', j => r1(where(j)[0] - 7)), anim('y', j => r1(where(j)[1] - 7))]));
  }
  fig.appendChild(line('cf-limb', j => pts(j.armN)));
  if (def.prop === 'wheel') {
    const cx = j => r1(j.armN[2][0]);
    fig.appendChild(node('circle', { class: 'cf-wheel', r: 6, cx: cx(first), cy: VIEW.floor - 6.5 }, [anim('cx', cx)]));
  }
  if (front && !opts.still) svg.appendChild(node('text', { class: 'cf-note', x: VIEW.w - 6, y: VIEW.top + 9, 'text-anchor': 'end' }, [document.createTextNode('seen from the front')]));
  return svg;
}

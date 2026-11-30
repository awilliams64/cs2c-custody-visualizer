// Event-driven retasking feed: launches, phase changes, maneuvers, custody changes and every retask with its cause.
// CS2C decisions (task, retask, hold, band switch) are flagged `dec` and carry a `sub` line with the reasoning:
// the score against the runner-up it passed over, the stereo angle, the band fit, and what the baseline rule would do.
import { DT, HOLD_MIN, R2D, SWITCH_GAIN } from './constants';
import { PHASE_LABEL, bandSuit, phaseClass } from './config';
import { MODEL, S, sim } from './state';
import { isOut } from './tasking';
import { hgvLatRate } from './threats';
import { fmtN } from './format';
import { SYS } from './systems';
import { mergeDefense } from './mda';
import type { Assessment, Band, Phase, Priority, StepRec, Threat } from './types';

const PHASE_EVT: Partial<Record<Phase, string>> = {
  mid: 'Burnout · RV in midcourse', reentry: 'Re-entry heating begins', glide: 'Pull-up · glide phase', terminal: 'Terminal dive',
};

type Snap = Pick<StepRec, 'best' | 'partner' | 'bandP' | 'bandQ' | 'phase' | 'status' | 'theta' | 'lit'> & { prio: Priority | null; held: string | null; edge: number };
const deg = (rad: number) => Math.round(rad * R2D);
/** Hold state for the snapshot: the passed-over alternative while CS2C is holding, else null. */
// r.why is the simulated feed's breakdown; it can be stale under other sources, so only read it in sim mode
const whyOf = (r: StepRec) => MODEL.src === 'sim' ? r.why : null;
const heldKey = (r: StepRec) => { const w = whyOf(r); return w && w.held && w.alt ? w.alt.join() : null; };
/** +1 when CS2C has better custody than the baseline rule at this step, -1 when worse, 0 when the same. */
const edgeOf = (r: StepRec) => MODEL.src === 'base' || (r.assess && r.assess.priority === 'Low') ? 0 : Math.sign(r.status - r.b.status);
const snap = (r: StepRec): Snap => ({
  best: r.best, partner: r.partner, bandP: r.bandP, bandQ: r.bandQ, phase: r.phase, status: r.status, theta: r.theta, lit: r.lit,
  prio: r.assess ? r.assess.priority : null, held: heldKey(r), edge: edgeOf(r),
});
const STATUS_TXT = ['no custody', 'mono', 'stereo'];

const round = (km: number, to: number) => fmtN(Math.round(km / to) * to);
function priorityText(th: Threat, a: Assessment): string {
  const v = a.value.toFixed(2);
  if (a.priority === 'Low') return `IPP ${th.errant ? 'in open ocean' : 'clear'}, ~${round(a.nearestKm, 100)} km from ${a.nearest} (±${round(a.alongKm, 10)} × ${round(a.crossKm, 10)} km) · value → ${v}, monitor only`;
  if (a.priority === 'Medium') return `IPP refining, ~${round(a.nearestKm, 100)} km from ${a.nearest} (±${round(a.alongKm, 50)} × ${round(a.crossKm, 50)} km) · value → ${v}`;
  return `IPP could reach ${a.nearest} · value → ${v}`;
}

export function buildEvents(): void {
  const events = sim.events = [] as typeof sim.events;
  const id = (x: number) => x >= 0 ? sim.sats[x].id : '—';
  const bandTxt = (b: Band | null) => b ? ` ${b}` : '';
  const baseMode = MODEL.src === 'base';
  const pairTxt = (a: number, b: number) => b >= 0 ? `${id(a)} + ${id(b)}` : id(a);
  /** Why the simulated feed chose this pair: its score against the best pair it passed over ([short, long]). */
  const scoreTxt = (r: StepRec): [string, string] | null => {
    const w = whyOf(r); if (!w || w.monitor) return null;
    if (!w.alt || w.second <= 0) return ['only option in view', 'only option in view'];
    return [`score ${w.score.toFixed(2)} vs ${w.second.toFixed(2)} next best`, `score ${w.score.toFixed(2)} vs ${w.second.toFixed(2)} for ${pairTxt(w.alt[0], w.alt[1])}`];
  };
  /** What the baseline rule would task instead, when it differs ([short, long]). */
  const baseTxt = (r: StepRec): [string, string] | null => {
    if (baseMode) return null;
    if ([r.best, r.partner].sort().join() === [r.b.best, r.b.partner].sort().join()) return null;
    const long = r.b.best < 0 ? 'baseline rule: no SV' : `baseline rule: ${pairTxt(r.b.best, r.b.partner)} (${r.b.status === 2 ? `${deg(r.b.theta)}° stereo` : STATUS_TXT[r.b.status]})`;
    if (whyOf(r)?.monitor && r.b.status === 2) return ['frees the pair the baseline rule would hold', long];
    return ['differs from baseline rule', long];
  };
  type Part = string | [string, string] | null | undefined | false;
  /** Short reasoning for the feed row and the long form (runner-up and baseline named) for the tooltip. */
  const sub = (...parts: Part[]): { sub?: string; more?: string } => {
    const ps = parts.filter((x): x is string | [string, string] => !!x);
    if (!ps.length) return {};
    return { sub: ps.map(x => typeof x === 'string' ? x : x[0]).join(' · '), more: ps.map(x => typeof x === 'string' ? x : x[1]).join(' · ') };
  };
  sim.threats.forEach((th, j) => {
    let prev: Snap | null = null, lastMan = -1e9, lastHold = -1e9, lastEdge = -1e9;
    sim.thrRec[j].forEach((r, k) => {
      const t = k * DT;
      if (!r) { if (prev) { events.push({ t, j, kind: 'impact', text: th.errant ? `Impact in open ocean (${th.impactName})` : `Impact near ${th.target}` }); prev = null; } return; }
      const tasking = () => r.best >= 0 ? `${id(r.best)}${bandTxt(r.bandP)}${r.partner >= 0 ? ` + ${id(r.partner)}${bandTxt(r.bandQ)}` : r.assess && r.assess.priority === 'Low' ? ' (monitor)' : ' (mono)'}` : 'no SV available';
      const fallback = r.picked === 'none' ? 'no CS2C pick, baseline rule used' : null;
      const blind = r.sunX.length ? `${r.sunX.length} SV${r.sunX.length > 1 ? 's' : ''} sun-blinded` : null;
      const geomTxt = () => whyOf(r)?.monitor ? 'monitor only, impact clear of defended areas' : r.status === 2 ? `${deg(r.theta)}° stereo` : r.status === 1 ? 'mono' : null;
      if (!prev) {
        events.push({ t, j, kind: 'launch', text: `${th.sys ? SYS[th.sys].m.launchTxt + ' · ' : 'Launch detected from '}${th.sys ? 'from ' : ''}${th.siteName} · ${r.vis.length} SVs in view` });
        events.push({ t: t + 0.1, j, kind: 'task', sv: r.best, dec: true, text: `tasks ${tasking()}`,
          ...sub(fallback, r.reason, !r.reason && geomTxt(), scoreTxt(r), baseTxt(r), blind) });
        prev = snap(r); return;
      }
      let cause: string | null = null;
      const phaseText = PHASE_EVT[r.phase];
      if (th.flight) {
        // named systems narrate their own profile (burnout, glide, scripted maneuver, dive)
        th.flight.ev.forEach(e => { const te = th.tL + e.t; if (te > t - DT && te <= t) { events.push({ t: te, j, kind: e.kind, text: e.txt }); if (e.kind === 'maneuver') lastMan = t; } });
        if (r.phase !== prev.phase) cause = `${PHASE_LABEL[r.phase].toLowerCase()} phase`;
      } else if (r.phase !== prev.phase && phaseText) { events.push({ t, j, kind: 'phase', text: phaseText }); cause = `${PHASE_LABEL[r.phase].toLowerCase()} phase`; }
      if (r.assess && prev.prio && r.assess.priority !== prev.prio) {
        events.push({ t, j, kind: 'priority', text: priorityText(th, r.assess) });
        cause = r.assess.priority === 'Low' ? 'deprioritized, impact clear of defended areas' : 'priority raised';
      }
      // lighting changes in midcourse change which band can see a cold RV
      if (r.lit !== null && prev.lit !== null && r.lit !== prev.lit && phaseClass(r.phase) === 'mid') {
        events.push({ t, j, kind: 'sun', text: r.lit ? 'RV leaves Earth\'s shadow · sunlit' : 'RV enters Earth\'s shadow' });
        cause = r.lit ? 'RV now sunlit' : 'RV entered Earth\'s shadow';
      }
      const lr0 = hgvLatRate(th, t - DT), lr1 = hgvLatRate(th, t);
      if (!th.flight && lr0 && lr1 && Math.sign(lr0) !== Math.sign(lr1) && t - lastMan > 60) { events.push({ t, j, kind: 'maneuver', text: 'Cross-range maneuver detected' }); lastMan = t; }
      // a swap of primary and partner roles is not a retask
      const setNow = [r.best, r.partner].sort().join(), setPrev = [prev.best, prev.partner].sort().join();
      const bandOf = (sv: number, s: { best: number; partner: number; bandP: Band | null; bandQ: Band | null }) => sv === s.best ? s.bandP : sv === s.partner ? s.bandQ : null;
      let decided = false;
      if (setNow !== setPrev) {
        const p = prev;
        const outHit = [p.best, p.partner].find(s => s >= 0 && isOut(s, t) && !isOut(s, t - DT));
        const left = [p.best, p.partner].find(s => s >= 0 && !r.vis.some(v => v.s === s) && !isOut(s, t));
        const why = outHit !== undefined ? `${id(outHit)} outage` : left !== undefined ? `${id(left)} ${r.sunX.includes(left) ? 'blinded by the Sun' : 'leaving view'}` : cause ? cause
          : t - lastMan <= 40 ? 're-acquire after maneuver'
            : r.status === 2 && p.status !== 2 ? 'stereo pair available' : whyOf(r) ? 'higher overall score' : 'better geometry';
        const geom = r.status === 2 && p.status === 2 && deg(r.theta) !== deg(p.theta) ? `stereo ${deg(p.theta)}°→${deg(r.theta)}°` : geomTxt();
        // CS2C's own rationale, when the picks come from the model, replaces the simulated cause
        events.push({ t, j, kind: outHit !== undefined ? 'retask-out' : 'retask', sv: r.best, dec: true, text: `retasks → ${tasking()}`,
          ...sub(fallback, r.reason || why, geom, scoreTxt(r), baseTxt(r), blind) });
        decided = true;
      } else {
        // same SVs, new band: the band lever on its own
        [r.best, r.partner].filter(sv => sv >= 0).forEach(sv => {
          const b0 = bandOf(sv, prev!), b1 = bandOf(sv, r);
          if (!b0 || !b1 || b0 === b1) return;
          const v = r.vis.find(x => x.s === sv), pc = phaseClass(r.phase);
          const fit = v ? `fit ${bandSuit(pc, b0, v.bth, v.lit).toFixed(1)} → ${bandSuit(pc, b1, v.bth, v.lit).toFixed(1)} for ${v.lit === null || pc !== 'mid' ? '' : v.lit ? 'sunlit ' : 'shadowed '}${PHASE_LABEL[r.phase].toLowerCase()}${v.bth ? ' against Earth' : ' against space'}` : null;
          events.push({ t, j, kind: 'band', sv, dec: true, text: `switches ${id(sv)} ${b0} → ${b1}`, ...sub(r.reason || cause, fit) });
          decided = true;
        });
      }
      // holding a pair when a better-scoring one is in view is a decision too (simulated feed only; rate-limited)
      const hk = heldKey(r), w = whyOf(r);
      if (!decided && w && hk && !w.monitor && w.alt && w.score > 0 && (hk !== prev.held) && t - lastHold >= 60) {
        const gain = w.second / w.score - 1;
        if (gain >= 0.05) {
          const rule = gain < SWITCH_GAIN - 1 ? `below the ${Math.round((SWITCH_GAIN - 1) * 100)}% handover threshold` : `still inside the ${HOLD_MIN / 60}-min minimum hold`;
          events.push({ t, j, kind: 'hold', dec: true, text: `holds ${pairTxt(r.best, r.partner)}`,
            ...sub([`next best +${Math.round(gain * 100)}%, ${rule}`, `${pairTxt(w.alt[0], w.alt[1])} scores +${Math.round(gain * 100)}%, ${rule}`], geomTxt()) });
          lastHold = t;
        }
      }
      if (r.status === 0 && prev.status !== 0) events.push({ t, j, kind: 'gap', text: 'Custody lost · no SV can see it' });
      if (r.status !== 0 && prev.status === 0) events.push({ t, j, kind: 'regain', text: 'Custody regained' });
      // where CS2C and the baseline rule part ways on custody quality (both directions, rate-limited)
      const edge = edgeOf(r);
      if (edge !== 0 && edge !== prev.edge && t - lastEdge >= 60) {
        events.push(edge > 0
          ? { t, j, kind: 'edge', text: `keeps ${STATUS_TXT[r.status]} · baseline rule would ${r.b.status === 0 ? 'lose custody' : 'drop to mono'} here`, dec: true }
          : { t, j, kind: 'edge-neg', text: `Baseline rule would hold ${STATUS_TXT[r.b.status]} here · CS2C has ${STATUS_TXT[r.status]}` });
        lastEdge = t;
      }
      prev = snap(r);
    });
  });
  // missile defense: tracks, fire-control solutions, shots and intercepts; custody events end at the kill
  sim.events = mergeDefense(events);
}

/** Queue globe pulses for events crossed during forward playback (focused threat and launches only). */
export function fireEvents(t0: number, t1: number): void {
  if (t1 < t0 || t1 - t0 > DT * 3) return; // not on big scrubs
  const fj = S.focus && S.focus.kind === 'threat' ? S.focus.i : -1;
  const now = performance.now();
  sim.events.forEach(e => {
    if (e.t > t0 && e.t <= t1 && (e.j === fj || e.kind === 'launch')) {
      if (e.kind === 'hold' || e.kind.startsWith('edge')) return; // no globe pulse for holds and baseline comparisons
      if (e.sv !== undefined && e.sv >= 0 && (e.kind === 'task' || e.kind === 'band' || e.kind.startsWith('retask'))) sim.pulses.push({ kind: 'sv', s: e.sv, start: now });
      sim.pulses.push({ kind: e.kind, j: e.j, start: now });
    }
  });
}

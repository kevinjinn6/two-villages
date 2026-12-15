// THE HEADSET'S REPORT, AS TEXT (r24, 2026-12-08; note_by: claude; the author's Quest r23: casting was unreliable during play, and
// the recovered report was hard to inspect while the scene began loading again). A DIAGNOSTIC: it reads what this browser kept
// and writes it out; it changes nothing and says nothing about causes.
//   the loads       bootlog.js's records mirrored on this browser (localStorage gpnt.boot.mirror.v1): how each ended (as far
//                   as the record shows), its stages, its measured times, which assets it took, its last VR summary
//   the game's log  xr.js's XRLog (gpnt.xrlog.v1): the session's and the input's events, the films' records, the raw trace
//   the viewer's    view360.js's XRLog (gpnt.view360.xrlog.v1)
// Newest first. Used by game/test/xrreport.html and by the game's loading card (Copy / Save before loading goes on).
import { readMirror, classify } from './bootlog.js?v=20261208r25';
import { XRLog, storeChars } from './xrsession.js?v=20261208r28';

const LOGS = [['the game in the headset', 'gpnt.xrlog.v1'], ['the 360 viewer', 'gpnt.view360.xrlog.v1']];
const readLog = (key) => { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const utc = (t) => (t ? new Date(t).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '-');
const s1 = (ms) => `${((ms || 0) / 1000).toFixed(1)} s`;
const snapText = (X) => (X ? `${X.kind === 'exit' ? 'at its VR exit' : 'its last 10 s in VR'} (${utc(X.at)}): session ${X.session ?? '-'}${X.rate ? ' · ' + X.rate + ' Hz' : ''}`
  + (X.whole ? `\n      whole: ${X.whole.frames} frames in ${X.whole.s} s, ${X.whole.fps} fps · work p50 ${X.whole.work?.p50 ?? '-'} p95 ${X.whole.work?.p95 ?? '-'} ms · ${X.whole.draws} draws · ${((X.whole.tris || 0) / 1e6).toFixed(2)} M tris` : '')
  + (X.last10s ? `\n      last 10 s: ${X.last10s.frames} frames in ${X.last10s.s} s, ${X.last10s.fps} fps · work p50 ${X.last10s.work?.p50 ?? '-'} p95 ${X.last10s.work?.p95 ?? '-'} ms · ${X.last10s.draws} draws` : '')
  + (X.last10s?.slow?.length ? `\n      its slowest frames: ${X.last10s.slow.join(' | ')}` : '')
  + (X.state ? `\n      state ${X.state}${X.pos ? ' · at ' + X.pos.join(', ') : ''}` : '') + (X.first_error ? `\n      first error ${X.first_error}` : '') : '');

export function loadsText() {
  // the browser's copy, with this tab's own records over it (by id: the tab's are the newer copies)
  let tab = []; try { const v = JSON.parse(sessionStorage.getItem('gpnt.boot.v1') || '[]'); if (Array.isArray(v)) tab = v; } catch (e) { /* blocked */ }
  const ids = new Set(tab.map((r) => r && r.id));
  const recs = [...readMirror().filter((r) => r && !ids.has(r.id)), ...tab.filter(Boolean)].sort((a, b) => (b.t0 || 0) - (a.t0 || 0));
  if (!recs.length) return ['(no loads kept on this browser)'];
  const L = [];
  for (const r of recs) {
    const C = classify(r, r.nextDiscarded ?? null), T = r.times || {}, A = r.assets;
    L.push(`- ${utc(r.t0)} · ${r.build || '-'} src ${r.src || '-'} · ${r.scene} · ${r.xr ? 'headset page' : 'desktop'} · ${r.nav || '-'}`);
    L.push(`    ended: ${C.kind}: ${C.text}`);
    if (A) L.push(`    assets: ${A.kind} (${A.env}) · asked ${A.asked}${A.fallback ? ' · FALLBACK: ' + A.fallback : ''}${A.people_lo ? ' · ' + A.people_lo : ''}`);
    const st = (r.stages || []).map(([k, t]) => `${k} ${s1(t)}`).join(' > ');
    if (st) L.push(`    stages: ${st}${r.started ? ` > play ${s1(r.playT - r.t0)}` : ''}`);
    const ff = T['first frame'];
    if (ff) L.push(`    first frame ${ff.ms ?? ff} ms${ff.steps ? ': ' + ff.steps.map(([k, t]) => `${k} ${t}`).join(', ') : ''}`);
    const other = Object.entries(T).filter(([k]) => k !== 'first frame').map(([k, v]) => `${k} ${v?.ms ?? v}`).join(' · ');
    if (other) L.push(`    times (ms): ${other}`);
    if (r.started) L.push(`    played ${s1((r.beatT || r.playT) - r.playT)}${r.presenting ? ' · a VR session ran' : ''} · frames ${r.frames || 0}`);
    if (r.exitSnap) L.push(`    summary ${snapText(r.exitSnap)}`);
    if (r.recent && (!r.exitSnap || r.recent.at > r.exitSnap.at)) L.push(`    summary ${snapText(r.recent)}`);
    const ev = (r.ev || []).filter((e) => e[0] !== 'visible').map(([k, t, stg]) => `${k} ${s1(t)}${stg ? ' (' + stg + ')' : ''}`).join(', ');
    if (ev) L.push(`    events: ${ev}`);
  }
  return L;
}

export function reportText({ build = null } = {}) {
  const L = [`KWU TUNG NORTH: HEADSET REPORT · made ${utc(Date.now())}${build ? ' · page build ' + build : ''}`,
    `browser: ${navigator.userAgent}`, 'A record of what this browser kept; it does not say what caused a fault.', '', '== LOADS (newest first)', ...loadsText()];
  // (r27, 2026-12-08; note_by: claude) THE STORE ITSELF: what this address keeps (the game's keys by name and size; other sites' on
  // the same address counted only) and any write the logs had refused (gpnt.storefail.v1), so a missing log can be told apart
  // from a log never written
  const SC = storeChars(); let SF = {}; try { SF = JSON.parse(localStorage.getItem('gpnt.storefail.v1') || '{}'); } catch (e) { /* */ }
  L.push('', '== STORAGE ON THIS BROWSER (localStorage of this address)',
    SC.err ? `(not readable: ${SC.err})` : `${SC.keys} keys, ${(SC.chars / 1000).toFixed(0)} k characters in all; the game's: ${Object.entries(SC.gpnt).map(([k, n]) => `${k} ${(n / 1000).toFixed(0)} k`).join(', ') || 'none'}`
      + `${SC.keys > Object.keys(SC.gpnt).length ? ` · other keys on this address: ${SC.keys - Object.keys(SC.gpnt).length}, ${((SC.chars - Object.values(SC.gpnt).reduce((a, b) => a + b, 0)) / 1000).toFixed(0)} k characters` : ''}`,
    ...(Object.keys(SF).length ? Object.entries(SF).map(([k, f]) => `REFUSED WRITE ${k}: ${f.n} time(s), last ${utc(f.t)}: ${f.what}${f.err ? ' (' + f.err + ')' : ''}${f.used?.chars ? ` · store then ${(f.used.chars / 1000).toFixed(0)} k characters` : ''}`) : ['no refused write recorded']));
  for (const [name, key] of LOGS) {
    const runs = readLog(key).slice().sort((a, b) => (b.t0 || 0) - (a.t0 || 0));
    L.push('', `== ${name.toUpperCase()}: ${runs.length} run${runs.length === 1 ? '' : 's'} kept (newest first)`);
    if (!runs.length) L.push('(nothing kept)');
    for (const r of runs) L.push('', XRLog.text(r));
  }
  return L.join('\n');
}

// copy / save / share: each returns a short word for its button
export async function copyReport(text) {
  try { await navigator.clipboard.writeText(text); return 'Copied'; } catch (e) { /* the old way below */ }
  try { const ta = Object.assign(document.createElement('textarea'), { value: text }); document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok ? 'Copied' : 'Copy refused'; } catch (e) { return 'Copy refused'; }
}
export function saveReport(text) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: `kwutung_headset_report_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.txt` });
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return 'Saved (Downloads)';
}
export async function shareReport(text) {
  if (!navigator.share) return 'No share here';
  try { await navigator.share({ title: 'Kwu Tung North headset report', text }); return 'Shared'; } catch (e) { return e?.name === 'AbortError' ? 'Not shared' : 'Share refused'; }
}

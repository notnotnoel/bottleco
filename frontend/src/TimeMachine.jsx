// Time machine: the app's clock as a separate device above the app window.
// Same controls as the old time drawer (scrub, play, jumps, speeds, warnings, moments, pause at warnings), in one compact row.
import { useEffect, useRef, useState } from 'react';
import { SPEEDS, near, fmtRate } from './Drawer.jsx';
import { SHIFTS, dlabel, dt, full, hhmm, shiftOf } from './lib.js';
import { Ico } from './ui.jsx';

const SEG = { a: [2.6, 0, 6.8, 1.7], b: [9.7, 1.9, 1.7, 7.2], c: [9.7, 10.9, 1.7, 7.2], d: [2.6, 18.3, 6.8, 1.7], e: [.6, 10.9, 1.7, 7.2], f: [.6, 1.9, 1.7, 7.2], g: [2.6, 9.15, 6.8, 1.7] };
const MAP = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', A: 'abcefg', B: 'cdefg', C: 'adef' };
const KEYS = Object.keys(SEG);
const Seg = ({ s }) => <span className="vg">{[...s].map((ch, i) => <svg key={i} className="seg7" viewBox="-1 0 14 20" aria-hidden="true"><g transform="skewX(-7) translate(1.2 0)">
  {KEYS.map(k => { const [x, y, w, h] = SEG[k]; return <rect key={k} className={(MAP[ch] || '').includes(k) ? 'son' : 'sof'} x={x} y={y} width={w} height={h} rx=".85" />; })}</g></svg>)}</span>;
const p2 = n => String(n).padStart(2, '0');
const WD = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const A = Math.log10(1 / 60), B = Math.log10(360);
const rateOf = v => Math.pow(10, A + (B - A) * v / 100), posOf = r => (Math.log10(r) - A) / (B - A) * 100;
const TICKS = Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6, r1 = i % 3 ? 9.6 : 8.4; return [16 + Math.sin(a) * r1, 16 - Math.cos(a) * r1, 16 + Math.sin(a) * 10.9, 16 - Math.cos(a) * 10.9]; });

function Dial({ now }) {
  const d = dt(now), m = d.getUTCHours() * 60 + d.getUTCMinutes();
  return <svg className="dial" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="14.6" className="rim" /><circle cx="16" cy="16" r="12" className="face" />
    {TICKS.map((t, i) => <line key={i} x1={t[0]} y1={t[1]} x2={t[2]} y2={t[3]} className="tick" />)}
    <line x1="16" y1="16" x2="16" y2="10.2" className="hh" transform={'rotate(' + (m / 2 % 360) + ' 16 16)'} />
    <line x1="16" y1="16" x2="16" y2="6.8" className="mh" transform={'rotate(' + (m * 6 % 360) + ' 16 16)'} />
    <circle cx="16" cy="16" r="1.5" className="hub" />
  </svg>;
}

export default function TimeMachine({ meta, now, t, clock, playing, rate, incidents, watchInc, pauseOnAlert, setPauseOnAlert, onToggle, onSeek, onRate, toast }) {
  const N = meta.N, [menu, setMenu] = useState(null), [fold, setFold] = useState(() => { try { return !!localStorage.getItem('tmFold'); } catch (e) { return false; } });
  const [hover, setHover] = useState(null), tape = useRef(null), drag = useRef(false), root = useRef(null);
  const d = dt(now), s = shiftOf(now), live = now >= N - 2, pct = t / (N - 1) * 100;
  const spdName = (SPEEDS.find(([, r]) => near(r, rate)) || ['Custom'])[0];
  useEffect(() => { try { localStorage.setItem('tmFold', fold ? '1' : ''); } catch (e) { /* private mode */ } }, [fold]);
  useEffect(() => {
    const key = e => { if ((e.key === 't' || e.key === 'T') && !e.target.closest('input,textarea,select') && !e.metaKey && !e.ctrlKey && !e.altKey && !document.querySelector('.scrim')) setFold(f => !f); if (e.key === 'Escape') setMenu(null); };
    const off = e => { if (root.current && !e.target.closest('.dd')) setMenu(null); };
    document.addEventListener('keydown', key); document.addEventListener('pointerdown', off);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', off); };
  }, []);
  // wire speed follows the clock
  useEffect(() => { document.documentElement.style.setProperty('--flow', Math.max(.3, 1.5 - Math.log10(Math.max(1, rate)) * .45).toFixed(2) + 's'); }, [rate]);
  const jump = m => { const from = clock.current.t, to = Math.max(0, Math.min(N - 1, from + m)); if (to === from) { toast(m > 0 ? 'This is the end of the data.' : 'This is the start of the data.'); return; } onSeek(to); };
  const jumpWarn = dir => { const L = incidents.map(i => i.start).sort((a, b) => a - b), x = dir > 0 ? L.find(v => v > now) : [...L].reverse().find(v => v < now - 1); if (x == null) { toast(dir > 0 ? 'No later warning in the data.' : 'No earlier warning.'); return; } onSeek(x); setMenu(null); };
  const pos = e => { const r = tape.current.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  const open = k => setMenu(m => m === k ? null : k);
  const days = Array.from({ length: meta.days }, (_, i) => i);
  return (
    <section ref={root} className={'tm' + (fold ? ' folded' : '') + (playing ? ' run' : '') + (live ? ' islive' : '')} aria-label="Time machine">
      <div className="plate"><i className="led" /><span>Time machine</span></div>
      <div className="tmrow">
        <Dial now={now} />
        <div className="vw" role="timer" aria-label={'Time machine set to ' + full(now) + ', shift ' + SHIFTS[s]}>
          <span className="wd">{WD[d.getUTCDay()]}</span><Seg s={p2(d.getUTCDate())} /><i className="vdot" /><Seg s={p2(d.getUTCMonth() + 1)} />
          <b className="gap" /><Seg s={p2(d.getUTCHours())} /><span className="colon"><i /><i /></span><Seg s={p2(d.getUTCMinutes())} />
          <b className="gap vsh" /><span className="shl vsh">SHIFT</span><span className="vsh"><Seg s={SHIFTS[s]} /></span>
        </div>
        <div className="tmt">
          <button className="key stp" onClick={() => jump(-10)} aria-label="Back 10 minutes" title="Back 10 minutes (←)">−10m</button>
          <button className="playk" onClick={() => onToggle()} aria-label={playing ? 'Pause' : 'Play'} title="Play or pause (Space)"><Ico n={playing ? 'pause' : 'play'} /></button>
          <button className="key stp" onClick={() => jump(10)} aria-label="Forward 10 minutes" title="Forward 10 minutes (→)">+10m</button>
        </div>
        <div className="dd">
          <button className="key spdk" aria-haspopup="menu" aria-expanded={menu === 'spd'} onClick={() => open('spd')} title="Speed (↑ ↓)"><span>{spdName}</span><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 5.5L7 9l3.5-3.5" /></svg></button>
          {menu === 'spd' && <div className="menu" role="menu">
            <h5>Speed</h5>
            <div className="spg">{SPEEDS.map(([n, r]) => <button key={n} role="menuitemradio" aria-checked={near(r, rate)} onClick={() => { onRate(r); setMenu(null); }}>{n}</button>)}</div>
            <div className="cust"><span>Any speed</span><b className="tn">{fmtRate(rate)}</b></div>
            <input type="range" min={0} max={100} step={1} aria-label="Any speed" value={posOf(rate)} style={{ '--p': posOf(rate) + '%' }} onChange={e => onRate(rateOf(+e.target.value))} />
          </div>}
        </div>
        <div className="dd">
          <button className="key" aria-haspopup="menu" aria-expanded={menu === 'more' || menu === 'mom'} aria-label="More time controls" title="More" onClick={() => open('more')}><Ico n="more" /></button>
          {menu === 'more' && <div className="menu rt" role="menu">
            <div className="pair"><button onClick={() => jump(-60)} aria-label="Back 1 hour">−1 h</button><button onClick={() => jump(-10)} aria-label="Back 10 minutes">−10m</button><button onClick={() => jump(10)} aria-label="Forward 10 minutes">+10m</button><button onClick={() => jump(60)} aria-label="Forward 1 hour">+1 h</button></div>
            <button className="mi" onClick={() => jumpWarn(-1)}><Ico n="back" /><span>Previous warning</span></button>
            <button className="mi" onClick={() => jumpWarn(1)}><Ico n="fwd" /><span>Next warning</span></button>
            <button className="mi" onClick={() => setMenu('mom')}><Ico n="list" /><span>Story moments</span><em>›</em></button>
            <label className="mi"><Ico n="pause" /><span>Pause at warnings</span><input type="checkbox" checked={pauseOnAlert} onChange={e => setPauseOnAlert(e.target.checked)} /><i className="tg" /></label>
            <div className="mmeta">{'Day ' + (Math.floor(now / 1440) + 1) + ' of ' + meta.days + ' · ' + fmtRate(rate)}</div>
          </div>}
          {menu === 'mom' && <div className="menu rt wide" role="menu">
            <h5><button className="backl" onClick={() => setMenu('more')}>‹ More</button>Jump to a moment (45 min before)</h5>
            <div className="moms">{meta.moments.map(m => <button key={m.id} onClick={() => { onSeek(m.at - 45); setMenu(null); }}><em>{dlabel(m.at) + ' ' + hhmm(m.at)}</em><span><b>{meta.names[m.line] + ' · ' + m.name}</b><small>{m.text}</small></span></button>)}</div>
          </div>}
        </div>
        <button className="key fold" onClick={() => setFold(f => !f)} aria-expanded={!fold} aria-label={fold ? 'Show the tape (T)' : 'Hide the tape (T)'} title={fold ? 'Show the tape (T)' : 'Hide the tape (T)'}><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 8.5L7 5l3.5 3.5" /></svg></button>
      </div>
      <div className="bodyw"><div className="tmbody">
        <div className="tape" ref={tape} role="slider" tabIndex={0} aria-label="Time tape. Arrow keys move 10 minutes, Shift plus arrow 1 hour." aria-valuemin={0} aria-valuemax={N - 1} aria-valuenow={now} aria-valuetext={full(now)}
          onPointerDown={e => { drag.current = true; tape.current.setPointerCapture(e.pointerId); onSeek(pos(e) * (N - 1)); }}
          onPointerMove={e => { const p = pos(e); setHover(p); if (drag.current) onSeek(p * (N - 1)); }}
          onPointerUp={() => { drag.current = false; }} onPointerCancel={() => { drag.current = false; }} onPointerLeave={() => setHover(null)}
          onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); onSeek(t + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 60 : 10)); } }}>
          <div className="lane">
            <div className="tplayed" style={{ width: pct + '%' }} />
            {watchInc.map(i => <div key={i.id} className="tmk" style={{ left: (i.t0 / (N - 1) * 100) + '%', width: (Math.max(2, Math.min(i.end, now) - i.t0) / (N - 1) * 100) + '%' }} />)}
            {meta.moments.map(m => <div key={m.id} className="mo" style={{ left: (m.at / (N - 1) * 100) + '%' }} />)}
            {days.map(i => <div key={i} className="dt" style={{ left: (i * 1440 / (N - 1) * 100) + '%' }} />)}
            {days.map(i => <div key={'l' + i} className="dlab" style={{ left: ((i * 1440 + 720) / (N - 1) * 100) + '%' }}>{dt(i * 1440).getUTCDate()}<span> Sep</span></div>)}
            <div className="needle" style={{ left: pct + '%' }} />
          </div>
          {hover != null && <div className="ttip tn" style={{ left: (hover * 100) + '%' }}>{full(Math.round(hover * (N - 1)))}</div>}
        </div>
      </div></div>
      <button className="tgrab" onClick={() => setFold(f => !f)} aria-label={fold ? 'Show the tape' : 'Hide the tape'}><i /></button>
      <span className="jack" aria-hidden="true" />
    </section>
  );
}

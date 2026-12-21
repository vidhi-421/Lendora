'use client'
import { useState } from 'react';
import { inr } from '../lib/finance';

const compact = (n: number) => { const a = Math.abs(n); return (n < 0 ? '−' : '') + '₹' + (a >= 1e7 ? (a / 1e7).toFixed(1) + 'Cr' : a >= 1e5 ? (a / 1e5).toFixed(1) + 'L' : a >= 1e3 ? (a / 1e3).toFixed(0) + 'k' : a.toFixed(0)); };

export type Series = { name: string; color: string; values: number[]; dashed?: boolean };
export function LineChart({ series, xLabel = 'Month', height = 220, label }: { series: Series[]; xLabel?: string; height?: number; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = height, L = 52, R = 12, T = 12, B = 28;
  const n = Math.max(...series.map(s => s.values.length), 2);
  const max = Math.max(...series.flatMap(s => s.values), 1);
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const ticks = [0, .25, .5, .75, 1].map(t => t * max);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={label}
        onMouseLeave={() => setHover(null)}
        onMouseMove={e => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1))))); }}>
        {ticks.map(t => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#DCE8EF" /><text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#617486">{compact(t)}</text></g>)}
        {[0, Math.floor((n - 1) / 2), n - 1].map(i => <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#617486">{xLabel} {i + 1}</text>)}
        {series.map(s => {
          const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
          return <g key={s.name}>
            {!s.dashed && <path d={`${d}L${x(s.values.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={s.color} opacity=".08" />}
            <path d={d} fill="none" stroke={s.color} strokeWidth="2.2" strokeDasharray={s.dashed ? '5 5' : undefined} strokeLinejoin="round" />
          </g>;
        })}
        {hover !== null && <g><line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#447F98" strokeDasharray="3 3" />
          {series.map(s => s.values[hover] !== undefined && <circle key={s.name} cx={x(hover)} cy={y(s.values[hover])} r="4" fill="#fff" stroke={s.color} strokeWidth="2" />)}</g>}
      </svg>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-slate">
        {series.map(s => <span key={s.name} className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5" style={{ background: s.color }} />{s.name}{hover !== null && s.values[hover] !== undefined && <b className="text-ink font-medium tabular-nums">{inr(s.values[hover])}</b>}</span>)}
        {hover !== null && <span className="ml-auto">{xLabel} {hover + 1}</span>}
      </figcaption>
    </figure>
  );
}

export type Seg = { label: string; value: number; color: string };
/** Horizontal stacked bars, one per row. */
export function StackBars({ rows, label }: { rows: { name: string; segs: Seg[] }[]; label: string }) {
  const max = Math.max(...rows.map(r => r.segs.reduce((s, x) => s + Math.max(x.value, 0), 0)), 1);
  const legend = rows[0]?.segs ?? [];
  return (
    <figure role="img" aria-label={label}>
      <div className="space-y-3">
        {rows.map(r => {
          const total = r.segs.reduce((s, x) => s + Math.max(x.value, 0), 0);
          return <div key={r.name}>
            <div className="flex justify-between text-[12.5px] mb-1"><span className="font-medium truncate pr-2">{r.name}</span><span className="tabular-nums text-slate">{inr(total)}</span></div>
            <div className="h-3 bg-cloud overflow-hidden flex" style={{ width: `${(total / max) * 100}%`, minWidth: 8 }}>
              {r.segs.map(s => <span key={s.label} title={`${s.label}: ${inr(s.value)}`} style={{ width: `${(Math.max(s.value, 0) / (total || 1)) * 100}%`, background: s.color }} />)}
            </div>
          </div>;
        })}
      </div>
      <figcaption className="flex flex-wrap gap-4 mt-3 text-xs text-slate">{legend.map(s => <span key={s.label} className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</span>)}</figcaption>
    </figure>
  );
}

export function Donut({ parts, center, sub, label }: { parts: Seg[]; center: string; sub: string; label: string }) {
  const total = parts.reduce((s, p) => s + Math.max(p.value, 0), 0) || 1;
  let acc = 0; const R = 54, C = 2 * Math.PI * R;
  return (
    <figure className="flex flex-col sm:flex-row items-center gap-6" role="img" aria-label={label}>
      <svg viewBox="0 0 140 140" className="w-40 h-40 shrink-0 -rotate-90">
        <circle cx="70" cy="70" r={R} fill="none" stroke="#F3F8FD" strokeWidth="16" />
        {parts.map(p => { const len = (Math.max(p.value, 0) / total) * C; const el = <circle key={p.label} cx="70" cy="70" r={R} fill="none" stroke={p.color} strokeWidth="16" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} />; acc += len; return el; })}
        <g className="rotate-90 origin-center"><text x="70" y="68" textAnchor="middle" fontSize="15" fontWeight="600" fill="#223A5E">{center}</text><text x="70" y="85" textAnchor="middle" fontSize="9.5" fill="#617486">{sub}</text></g>
      </svg>
      <figcaption className="space-y-2 text-[13px] w-full">
        {parts.map(p => <div key={p.label} className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: p.color }} /><span className="text-slate flex-1">{p.label}</span><span className="font-medium tabular-nums">{inr(p.value)}</span><span className="text-slate w-11 text-right tabular-nums">{((Math.max(p.value, 0) / total) * 100).toFixed(0)}%</span></div>)}
      </figcaption>
    </figure>
  );
}

/** Paired vertical bars (e.g. baseline vs stressed). */
export function PairBars({ groups, a, b, label }: { groups: { name: string; a: number; b: number }[]; a: Seg; b: Seg; label: string }) {
  const max = Math.max(...groups.flatMap(g => [Math.abs(g.a), Math.abs(g.b)]), 1);
  return (
    <figure role="img" aria-label={label}>
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0,1fr))` }}>
        {groups.map(g => <div key={g.name} className="text-center">
          <div className="h-40 flex items-end justify-center gap-1 border-b border-ink/30">
            {[{ v: g.a, c: a.color }, { v: g.b, c: b.color }].map((x, i) => <div key={i} className="w-5 sm:w-7 transition-all" title={inr(x.v)} style={{ height: `${(Math.abs(x.v) / max) * 100}%`, background: x.v < 0 ? '#C0504D' : x.c, minHeight: 2 }} />)}
          </div>
          <p className="text-[11.5px] text-slate mt-2 leading-tight">{g.name}</p>
          <p className="text-[11px] tabular-nums mt-0.5"><span className="text-slate">{compact(g.a)}</span> → <span className={g.b < 0 ? 'text-bad font-medium' : 'text-ink font-medium'}>{compact(g.b)}</span></p>
        </div>)}
      </div>
      <figcaption className="flex gap-4 mt-3 text-xs text-slate"><span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: a.color }} />{a.label}</span><span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: b.color }} />{b.label}</span><span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-bad" />Negative</span></figcaption>
    </figure>
  );
}

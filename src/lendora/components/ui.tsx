'use client'
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { X, CircleCheck, TriangleAlert, OctagonAlert, type LucideIcon } from 'lucide-react';
import type { Level } from '../lib/finance';

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

export function Glass({ className, children, strong, tint }: { className?: string; children: ReactNode; strong?: boolean; tint?: boolean }) {
  return <div className={cx(strong ? 'glass-strong' : tint ? 'glass-tint' : 'glass', 'rounded-md', className)}>{children}</div>;
}
export function Card({ className, children, title, action, id }: { className?: string; children: ReactNode; title?: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <section id={id} className={cx('bg-white rounded-md border border-line', className)}>
      {title && <div className="flex items-center justify-between gap-3 px-4 md:px-5 py-3 border-b border-line bg-[#FAFCFE]"><h2 className="font-semibold text-[15px]">{title}</h2>{action}</div>}
      <div className="p-4 md:p-5">{children}</div>
    </section>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; icon?: LucideIcon; size?: 'sm' | 'md' };
export function Button({ variant = 'primary', icon: I, size = 'md', className, children, ...p }: BtnProps) {
  const v = {
    primary: 'bg-steel text-white hover:bg-ink',
    secondary: 'bg-white/80 text-ink border border-line hover:border-teal',
    ghost: 'text-steel hover:bg-ice/60 border border-transparent',
    danger: 'bg-white text-bad border border-bad/30 hover:bg-bad/5',
  }[variant];
  return (
    <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-2 rounded font-medium transition disabled:opacity-50 disabled:cursor-not-allowed', size === 'sm' ? 'px-3 py-1.5 text-[13px]' : 'px-4 py-2 text-sm', v, className)}>
      {I && <I className="w-4 h-4" aria-hidden />}{children}
    </button>
  );
}

export function PageHeader({ eyebrow, title, desc, actions }: { eyebrow?: string; title: string; desc: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 pb-5 border-b border-line">
      <div className="max-w-2xl">
        {eyebrow && <p className="text-[11px] font-medium tracking-[.2em] uppercase text-teal">{eyebrow}</p>}
        <h1 className="font-display text-[26px] md:text-[36px] leading-[1.15] mt-1">{title}</h1>
        <p className="text-slate text-[14px] md:text-[15px] mt-2 leading-relaxed">{desc}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2 no-print">{actions}</div>}
    </header>
  );
}

export function TypeBadge({ t }: { t: 'Calculated' | 'User-provided' | 'Demo candidate' | 'Estimated' | 'Demo data' }) {
  const c = t === 'Demo candidate' || t === 'Demo data' ? 'bg-warn/10 text-[#8a5c14]' : t === 'Estimated' ? 'bg-mist/50 text-steel' : 'bg-ice text-steel';
  return <span className={cx('inline-block text-[10.5px] font-medium px-1.5 py-0.5 rounded-md align-middle', c)}>{t}</span>;
}

type FieldP = { id: string; label: string; value: string; onChange: (v: string) => void; prefix?: string; suffix?: string; error?: string; hint?: string; badge?: ReactNode; placeholder?: string };
export function NumberField({ id, label, value, onChange, prefix, suffix, error, hint, badge, placeholder }: FieldP) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="flex items-center gap-2 text-[13px] font-medium">{label}{badge}</label>
      <div className={cx('mt-1.5 flex items-center rounded border bg-white px-3 transition', error ? 'border-bad ring-2 ring-bad/10' : 'border-line focus-within:border-teal focus-within:ring-2 focus-within:ring-teal/15')}>
        {prefix && <span className="text-slate text-sm mr-1.5">{prefix}</span>}
        <input id={id} inputMode="decimal" value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={`${id}-m`} className="w-full min-w-0 py-2.5 text-sm outline-none bg-transparent tabular-nums" />
        {suffix && <span className="text-slate text-[13px] ml-1.5 whitespace-nowrap">{suffix}</span>}
      </div>
      {(error || hint) && <p id={`${id}-m`} className={cx('mt-1 text-xs', error ? 'text-bad' : 'text-slate')}>{error ?? hint}</p>}
    </div>
  );
}
export function TextField({ id, label, value, onChange, error, hint }: Omit<FieldP, 'prefix' | 'suffix'>) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-[13px] font-medium">{label}</label>
      <input id={id} value={value} onChange={e => onChange(e.target.value)} aria-invalid={!!error} className={cx('mt-1.5 w-full rounded border bg-white px-3 py-2.5 text-sm outline-none', error ? 'border-bad' : 'border-line focus:border-teal')} />
      {(error || hint) && <p className={cx('mt-1 text-xs', error ? 'text-bad' : 'text-slate')}>{error ?? hint}</p>}
    </div>
  );
}
export function SelectField({ id, label, value, onChange, options, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; options: [string, string][]; hint?: string }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-[13px] font-medium">{label}</label>
      <select id={id} value={value} onChange={e => onChange(e.target.value)} className="mt-1.5 w-full rounded border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-teal">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {hint && <p className="mt-1 text-xs text-slate">{hint}</p>}
    </div>
  );
}
export function Slider({ id, label, value, onChange, min, max, step = 1, format }: { id: string; label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; format: (v: number) => string }) {
  return (
    <div>
      <div className="flex justify-between items-baseline"><label htmlFor={id} className="text-[13px] font-medium">{label}</label><output htmlFor={id} className="text-sm font-semibold text-steel tabular-nums">{format(value)}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(+e.target.value)} className="w-full mt-2" />
      <div className="flex justify-between text-[11px] text-slate"><span>{format(min)}</span><span>{format(max)}</span></div>
    </div>
  );
}

const lv = { ok: { c: 'text-ok bg-ok/10', I: CircleCheck }, warn: { c: 'text-[#9a6619] bg-warn/12', I: TriangleAlert }, bad: { c: 'text-bad bg-bad/10', I: OctagonAlert } };
export function Status({ level, children }: { level: Level; children: ReactNode }) {
  const { c, I } = lv[level];
  return <span className={cx('inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-xs font-medium', c)}><I className="w-3.5 h-3.5" aria-hidden />{children}</span>;
}
export const levelText: Record<Level, string> = { ok: 'Comfortable', warn: 'Tight', bad: 'Shortfall' };

export function Stat({ label, value, sub, tone, badge }: { label: string; value: string; sub?: ReactNode; tone?: Level; badge?: ReactNode }) {
  const t = tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-[#9a6619]' : tone === 'ok' ? 'text-ok' : 'text-ink';
  return (
    <div className="min-w-0">
      <p className="text-[12.5px] text-slate flex items-center gap-1.5 flex-wrap">{label}{badge}</p>
      <p className={cx('text-[22px] md:text-[26px] font-semibold leading-tight tabular-nums mt-0.5 break-words', t)}>{value}</p>
      {sub && <p className="text-xs text-slate mt-0.5">{sub}</p>}
    </div>
  );
}

export function Empty({ icon: I, title, desc, action }: { icon: LucideIcon; title: string; desc: string; action?: ReactNode }) {
  return (
    <div className="rounded border border-dashed border-line bg-cloud/60 px-6 py-9 text-center">
      <span className="mx-auto w-11 h-11 rounded bg-ice text-teal grid place-items-center"><I className="w-5 h-5" aria-hidden /></span>
      <p className="mt-3 font-medium text-[15px]">{title}</p>
      <p className="text-[13px] text-slate mt-1 max-w-sm mx-auto">{desc}</p>
      {action && <div className="mt-5 flex justify-center gap-2 flex-wrap">{action}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    ref.current?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4 no-print">
      <div className="absolute inset-0 bg-ink/25 backdrop-blur-sm" onClick={onClose} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="bg-white border border-line shadow-xl relative rounded-md w-full max-w-lg max-h-[90vh] overflow-auto outline-none">
        <div className="flex items-center justify-between px-6 pt-5"><h2 className="font-semibold text-lg">{title}</h2><button aria-label="Close" onClick={onClose} className="p-1.5 rounded hover:bg-white"><X className="w-5 h-5" /></button></div>
        <div className="px-6 py-4 text-sm text-slate">{children}</div>
        {footer && <div className="px-6 pb-6 flex justify-end gap-2 flex-wrap">{footer}</div>}
      </div>
    </div>
  );
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'bad' }) {
  const c = tone === 'bad' ? 'border-bad/30 bg-bad/5' : tone === 'warn' ? 'border-warn/30 bg-warn/5' : 'border-line bg-ice/40';
  return <div className={cx('rounded border px-4 py-3 text-[13px] text-slate leading-relaxed', c)}>{children}</div>;
}

export function Assumptions({ items }: { items: ReactNode[] }) {
  return (
    <details className="group rounded border border-line bg-cloud/60 px-4 py-3 text-[13px]">
      <summary className="cursor-pointer font-medium text-ink">Assumptions & method</summary>
      <ul className="mt-2 space-y-1.5 text-slate list-disc pl-4">{items.map((i, k) => <li key={k}>{i}</li>)}</ul>
    </details>
  );
}

export function Table({ head, rows, caption }: { head: string[]; rows: ReactNode[][]; caption?: string }) {
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-sm tabular-nums min-w-[520px]">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead><tr className="text-left text-[12px] text-slate border-b border-line bg-cloud">{head.map((h, i) => <th key={h} scope="col" className={cx('py-2.5 px-2 font-medium', i > 0 && 'text-right')}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line/70 last:border-0">{r.map((c, j) => <td key={j} className={cx('py-2.5 px-2', j > 0 && 'text-right')}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

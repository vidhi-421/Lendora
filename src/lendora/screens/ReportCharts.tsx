'use client'
import { useState, useId } from 'react'
import { inr } from '../lib/finance'
const colors = ['#263144', '#64627D', '#B6A8C9', '#D8C3B5']
const shades = ['#515d74', '#908ba6', '#d9cce4', '#f1e6df']
export const short = (v: number) =>
  Math.abs(v) >= 1e7
    ? '₹' + (v / 1e7).toFixed(1) + 'Cr'
    : Math.abs(v) >= 1e5
      ? '₹' + (v / 1e5).toFixed(2) + 'L'
      : Math.abs(v) >= 1000
        ? '₹' + (v / 1000).toFixed(1) + 'k'
        : inr(v)
function Fills({ id }: { id: string }) {
  return (
    <defs>
      {colors.map((c, i) => (
        <linearGradient id={id + i} key={i} x2=".65" y2="1">
          <stop stopColor={shades[i]} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
      ))}
    </defs>
  )
}
export function Wheel({
  labels,
  values,
  pie = false,
}: {
  labels: string[]
  values: number[]
  pie?: boolean
}) {
  const id = useId()
  const [selected, set] = useState(-1),
    [hover, H] = useState(-1)
  const total = values.reduce((a, b) => a + b, 0)
  if (!(total > 0)) return <p>No positive amounts to allocate.</p>
  const active = hover < 0 ? selected : hover
  const pick = (i: number) => set(i === selected ? -1 : i)
  const point = (v: number, r: number) =>
    [110 + r * Math.sin(v * 2 * Math.PI), 110 - r * Math.cos(v * 2 * Math.PI)].join(',')
  return (
    <div className="rw">
      <div>
        <svg viewBox="0 0 220 220" aria-label={labels.join(', ')}>
          <Fills id={id} />
          {values.map((v, i) => {
            if (!v) return null
            const a = values.slice(0, i).reduce((x, y) => x + y, 0) / total,
              b = Math.min(a + v / total, 0.9999999999999)
            const arc = (r: number, back = false) =>
              ' A ' +
              r +
              ' ' +
              r +
              ' 0 ' +
              (b - a > 0.5 ? 1 : 0) +
              ' ' +
              (back ? 0 : 1) +
              ' ' +
              point(back ? a : b, r)
            return (
              <path
                key={i}
                role="button"
                tabIndex={0}
                aria-pressed={selected === i}
                aria-label={labels[i] + ' ' + inr(v)}
                d={
                  'M ' +
                  point(a, 101) +
                  arc(101) +
                  (pie ? ' L110 110' : ' L' + point(b, 67) + arc(67, true)) +
                  'Z'
                }
                fill={'url(#' + id + i + ')'}
                stroke="white"
                strokeWidth={v / total < 0.01 ? 0 : 2}
                opacity={active >= 0 && active !== i ? 0.55 : 1}
                style={{ transform: active === i ? 'scale(1.045)' : '' }}
                onClick={() => pick(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    pick(i)
                  }
                }}
                onPointerEnter={() => H(i)}
                onPointerLeave={() => H(-1)}
              >
                <title>
                  {labels[i]} · {inr(v, 2)}
                </title>
              </path>
            )
          })}
        </svg>
        {(!pie || active >= 0) && (
          <div className={pie ? 'floating' : ''}>
            <small>{labels[active] || 'Total'}</small>
            <strong>
              {active >= 0 ? ((100 * values[active]) / total).toFixed(1) + '%' : short(total)}
            </strong>
          </div>
        )}
      </div>
      <section>
        {labels.map((name, i) => (
          <button
            key={name}
            aria-pressed={i === selected}
            onClick={() => pick(i)}
            onMouseEnter={() => H(i)}
            onMouseLeave={() => H(-1)}
          >
            <i style={{ background: colors[i] }} />
            <span>
              {name}
              <b>{inr(values[i])}</b>
            </span>
            <small>{+((values[i] * 100) / total).toFixed(1)}%</small>
          </button>
        ))}
      </section>
    </div>
  )
}
export function Plot({
  data,
  names,
  kind = 'bars',
}: {
  data: { label: string; values: number[] }[]
  names: string[]
  kind?: 'line' | 'stack' | 'bars'
}) {
  const id = useId(),
    [idx, I] = useState(-1),
    [off, O] = useState<number[]>([])
  const line = kind === 'line',
    stack = kind === 'stack'
  const values = data.map((d) => d.values.map((v, i) => (off.includes(i) ? 0 : v)))
  const totals = values.map((a) => a.reduce((s, v) => s + v, 0))
  const max = Math.max(1, ...(stack ? totals : values.flat())),
    min = Math.min(0, ...values.flat())
  const y = (n: number) => 15 + (158 * (max - n)) / (max - min)
  const dx = 480 / (line ? Math.max(1, data.length - 1) : data.length)
  const x = (i: number) => 55 + (i + (line ? 0 : 0.5)) * dx
  const path = values.map((v, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v[0])).join(' ')
  const item = data[idx]
  const step = Math.ceil(data.length / 6)
  return (
    <div className="rp">
      <svg
        viewBox="0 0 545 204"
        tabIndex={0}
        aria-label={names.join(' and ') + '. Use arrow keys to explore'}
        onKeyDown={(e) => {
          if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
            e.preventDefault()
            I(Math.min(data.length - 1, Math.max(0, idx + (e.key === 'ArrowRight' ? 1 : -1))))
          }
        }}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          I(
            Math.max(
              0,
              Math.min(
                data.length - 1,
                Math.round(
                  (((e.clientX - rect.left) * 545) / rect.width - 55) / dx - (line ? 0 : 0.5),
                ),
              ),
            ),
          )
        }}
        onPointerLeave={() => I(-1)}
        onBlur={() => I(-1)}
      >
        <Fills id={id} />
        <defs>
          <linearGradient id={id + 'a'} x2="0" y2="1">
            <stop stopColor="#9688ac" stopOpacity=".63" />
            <stop offset="1" stopColor="#d8c3b5" stopOpacity=".07" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => {
          const n = min + ((max - min) * i) / 4
          return (
            <g key={i}>
              <path d={'M55 ' + y(n) + ' h480'} stroke="#eae7ed" strokeDasharray="4 4" />
              <text x="46" y={y(n) + 4} textAnchor="end">
                {short(n)}
              </text>
            </g>
          )
        })}
        {min < 0 && <path d={'M55 ' + y(0) + 'h480'} stroke="#64627D" />}
        {line && (
          <>
            <path d={path + ' L535 ' + y(0) + ' H55Z'} fill={'url(#' + id + 'a)'} />
            <path d={path} stroke="#64627D" strokeWidth="3" fill="none" strokeLinejoin="round" />
          </>
        )}
        {values.map((row, i) => (
          <g key={i}>
            {!line &&
              row.map((n, j) => {
                const w = Math.min(42, dx * 0.72) / (stack ? 1 : row.length),
                  base = stack ? row.slice(0, j).reduce((a, b) => a + b, 0) : 0
                return (
                  <rect
                    key={j}
                    x={x(i) - w * (stack ? 0.5 : row.length / 2 - j)}
                    y={Math.min(y(base + n), y(base))}
                    width={w * 0.93}
                    height={Math.abs(y(base) - y(base + n))}
                    rx={Math.min(5, w * 0.16)}
                    fill={'url(#' + id + (j ? 2 : 0) + ')'}
                    opacity={idx < 0 || idx === i ? 1 : 0.56}
                  />
                )
              })}
            {(i === 0 ||
              i === data.length - 1 ||
              (i % step === 0 && data.length - 1 - i >= step * 0.65)) && (
              <text
                x={x(i)}
                y="197"
                textAnchor={line && !i ? 'start' : line && i === data.length - 1 ? 'end' : 'middle'}
              >
                {data[i].label}
              </text>
            )}
          </g>
        ))}
        {item && line && (
          <circle
            cx={x(idx)}
            cy={y(values[idx][0])}
            r="6"
            fill="#263144"
            stroke="white"
            strokeWidth="2"
          />
        )}
      </svg>
      {item && (
        <output style={{ left: Math.min(66, Math.max(0, x(idx) / 5.45 - 15)) + '%' }}>
          {item.label}
          {names.map((s, i) => (
            <div key={s}>
              {s} {inr(item.values[i], 2)}
            </div>
          ))}
        </output>
      )}
      {names.length > 1 && (
        <footer>
          {names.map((s, i) => (
            <button
              key={s}
              aria-pressed={!off.includes(i)}
              onClick={() => O(off.includes(i) ? [] : [i])}
            >
              <i style={{ background: colors[i ? 2 : 0] }} />
              {s}
            </button>
          ))}
        </footer>
      )}
    </div>
  )
}

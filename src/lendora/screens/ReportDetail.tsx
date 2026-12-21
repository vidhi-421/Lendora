'use client'
import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Volume2,
  Square,
  Printer,
  Download,
  Wallet,
  ReceiptText,
  Landmark,
  PiggyBank,
  Coins,
} from 'lucide-react'
import {indiaDay} from '../lib/dates'
import { api, useApp, type HistoryItem } from '../lib/store'
import {
  analyzeLoan,protectedExpenses,
  compareDocuments,
  LOCK_LABELS,
  LOCK_ENFORCEMENT,
  SCENARIO_LABELS,
  TERM_LABEL,
  presetScenario,
  timeMachine,
  type ScenarioId,
  type Profile,
} from '../lib/engine'
import { education, inr, stress } from '../lib/finance'
import { allocation, options, payments, record, numberOf, savedLoan } from '../lib/report-model'
import { banks, checked, schemes } from '../lib/discovery'
import { Plot, Wheel } from './ReportCharts'
import './reports.css'

const date = (n: number) =>
  new Date(n).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const icons = [Wallet, ReceiptText, Landmark, PiggyBank, Coins]
function Panel({
  title,
  children,
  wide = false,
}: {
  title: string
  children: ReactNode
  wide?: boolean
}) {
  const { toast } = useApp()
  const [playing, P] = useState(false)
  return (
    <section className={'rc ' + (wide ? 'wide' : '')}>
      <header>
        <h2>{title}</h2>
        <button
          className="no-print"
          aria-label={(playing ? 'Stop ' : 'Explain ') + title}
          onClick={(e) => {
            if (!window.speechSynthesis)
              return toast('Speech is unavailable in this browser.', 'bad')
            const speech = window.speechSynthesis
            speech.cancel()
            if (playing) {
              P(false)
              return
            }
            const body = e.currentTarget.closest('section')!
            const u = new SpeechSynthesisUtterance(
              (body.dataset.narration || body.innerText).replaceAll('₹', ' rupees ').slice(0, 550),
            )
            u.lang = 'en-IN'
            u.onend = () => P(false)
            u.onerror = () => P(false)
            P(true)
            speech.speak(u)
          }}
        >
          {playing ? <Square size={15} /> : <Volume2 size={16} />}
        </button>
      </header>
      {children}
    </section>
  )
}
function Documents() {
  const [findings, F] = useState<ReturnType<typeof compareDocuments>['discrepancies']>()
  return (
    <Panel title="Promise vs Reality" wide>
      <details>
        <summary>Compare the original offer with your agreement</summary>
        <p>
          Paste the relevant terms only. This comparison runs in the tab. Raw text is excluded from
          storage and export.
        </p>
        <form
          className="no-print"
          onChange={() => F(undefined)}
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            F(
              compareDocuments([
                { name: 'Offer', kind: 'offer', text: String(f.get('offer')) },
                { name: 'Agreement', kind: 'agreement', text: String(f.get('agreement')) },
              ]).discrepancies,
            )
          }}
        >
          {['offer', 'agreement'].map((k) => (
            <textarea
              required
              maxLength={12000}
              key={k}
              name={k}
              placeholder={'Paste ' + k + ' terms'}
              aria-label={k}
            />
          ))}
          <button className="cta">Compare terms</button>
        </form>
        {findings?.length === 0 && (
          <p>No readable differences detected. Verify all terms manually.</p>
        )}
        {findings?.map((x, i) => (
          <p key={i}>
            {TERM_LABEL[x.key]} · {x.reference.value ?? 'unclear'} → {x.found.value ?? 'unclear'} ·{' '}
            {x.status === 'confirmed' ? 'Difference found' : 'Needs clarification'} · {x.impactNote}
          </p>
        ))}
      </details>
    </Panel>
  )
}
function Budget({ p, payment, monthly }: { p: Profile; payment: number; monthly: number }) {
  const a = allocation(p, payment, monthly)
  return (
    <>
      <div className="metrics wide">
        {['Income', 'Expenses', 'Loan payments', 'Savings target', 'Available'].map((s, i) => {
          const Icon = icons[i]
          return (
            <div key={s}>
              <small>
                <Icon size={16} />
                {s}
              </small>
              <strong>{inr([p.income, p.expenses, a.debt, monthly, a.free][i])}</strong>
            </div>
          )
        })}
      </div>
      <Panel title="Monthly allocation">
        <Wheel labels={['Expenses', 'Debt', 'Savings', 'Available']} values={a.parts} />
        {a.free < 0 && <p>Funding gap of {inr(-a.free)}. Shares use total commitments.</p>}
      </Panel>
    </>
  )
}
function Watch({months,count}:{months:number[],count:number}){
 const {mode,settings,toast}=useApp()
 const enabled=mode==='account'&&settings.assistantEnabled
 const [next,set]=useState<{due:string,ready:number|null}|null>()
 const [first,date]=useState(indiaDay())
 const url='/app-api/reminders?watch=risk'
 useEffect(()=>{
 if(!enabled)return
 let live=true
 const refresh=()=>api<{next:typeof next}>(url).then(data=>{if(live)set(data.next)}).catch(()=>{})
 void refresh()
 const t=setInterval(refresh,60000)
 return ()=>{live=false;clearInterval(t)}
 },[enabled])
 if(!enabled)return null
 async function change(method:string){
 try{const r=await api<{next:typeof next}>(url,{method,headers:{'x-lendora-action':'reminder'},body:method==='POST'?JSON.stringify({consent:true,first,count,months}):undefined})
 set(r.next);toast(method==='POST'?'Risk dates saved.':'Risk monitoring stopped.')}
 catch{toast('Unable to change the schedule. Check the date and try again.','bad')}
 }
 return <div className="no-print">
 {next&&<p><b>{next.ready?'Upcoming projected shortfall':'Next projected shortfall'}</b> · {next.due} · saved account scenario <button onClick={()=>change('DELETE')}>Stop monitoring</button></p>}
 {months.length>0&&<details><summary>Monitor projected shortfalls</summary><p>Save only the projected shortfall dates from this scenario. The server flags dates 30 days ahead in Reports. Changes require saving again. This replaces your account’s previous risk schedule and leaves EMI reminders unchanged.</p>
 <label>First month’s payment date<input type="date" value={first} min={indiaDay()} onChange={e=>date(e.target.value)}/></label>
 <button className="cta" disabled={!first||first<indiaDay()} onClick={()=>change('POST')}>Save and monitor these dates</button></details>}
 </div>
}
function LoanPanels({ item }: { item: HistoryItem }) {
  const d = record(item.inputs),
    s = savedLoan(d)
  const [year, Y] = useState(true),
    [extra, E] = useState(0)
  const [scenario, S] = useState<ScenarioId>(s?.agent.scenario ?? 'salary_cut')
  const [profile, B] = useState(s?.agent.f.income && s.agent.f.expenses ? s.profile : undefined)
  const [monthly, M] = useState(0)
  if (!s) return null
  const { loan, agent } = s
  const a = analyzeLoan(loan),
    due = a.rows[0].payment,
    h = payments(a.rows, year)
  const alts = options(loan)
  const sim = profile
    ? timeMachine(
        { ...profile, expenses: profile.expenses + monthly },
        loan,
        presetScenario(scenario, profile),
      )
    : null
  const next = analyzeLoan(loan, { extraMonthly: extra })
  const offers = agent.offers.map((o) => ({
    name: o.name,
    ...analyzeLoan({ ...o, structure: 'emi' }),
  }))
  return (
    <>
      {profile ? (
        <Budget p={profile} monthly={monthly} payment={due} />
      ) : (
        <Panel title="Monthly allocation">
          <p>Add your monthly budget to see the income split and test financial shocks.</p>
        </Panel>
      )}
      <Panel title="Cost of borrowing">
        <Wheel
          pie
          labels={['Principal', 'Interest', 'Processing', 'Other fees']}
          values={[
            loan.principal,
            a.totalInterest,
            loan.processingFeePct != null
              ? (loan.principal * loan.processingFeePct) / 100
              : (loan.processingFee ?? 0),
            loan.otherFees ?? 0,
          ]}
        />
        <p>
          Total repayment <b>{inr(a.totalRepayment)}</b> · {loan.rate}% p.a.
        </p>
      </Panel>
      <Panel title="Outstanding balance">
        <strong>{inr(loan.principal)}</strong>
        <p>Opening principal · {a.months} months</p>
        <Plot
          kind="line"
          names={['Balance']}
          data={[loan.principal, ...a.rows.map((r) => r.balance)].map((n, i) => ({
            label: 'M' + i,
            values: [n],
          }))}
        />
      </Panel>
      <Panel title="Repayment breakdown">
        <div className="toggle">
          {['Yearly', 'Monthly'].map((t, i) => (
            <button aria-pressed={year === !i} key={t} onClick={() => Y(!i)}>
              {t}
            </button>
          ))}
        </div>
        <Plot
          kind="stack"
          names={['Principal', 'Interest']}
          data={h.map((r) => ({
            label: (year ? 'Y' : 'M') + r.period,
            values: [r.principal, r.interest],
          }))}
        />
        <details>
          <summary>
            View {h.length} payments by {year ? 'year' : 'month'}
          </summary>
          <section className="scroll">
            <table>
              <thead>
                <tr>
                  {['Period', 'Principal', 'Interest', 'Balance'].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {h.map((r) => (
                  <tr key={r.period}>
                    <td>{r.period}</td>
                    <td>{inr(r.principal, 2)}</td>
                    <td>{inr(r.interest, 2)}</td>
                    <td>{inr(r.balance, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </details>
      </Panel>
      <Panel title="Debt-free timeline">
        <strong>Month {next.months}</strong>
        <p>Final payment {inr(next.finalPayment)} · this loan only</p>
        {loan.structure === 'emi' && (
          <>
            <label>
              Extra principal per month · {inr(extra)}
              <input
                aria-label="Extra principal"
                type="range"
                value={extra}
                max={Math.ceil(a.regularPayment)}
                onChange={(e) => E(+e.target.value)}
              />
            </label>
            <p>
              {a.months - next.months} months earlier · {inr(a.totalInterest - next.totalInterest)}{' '}
              interest saved before any prepayment charges.
            </p>
          </>
        )}
        <details>
          <summary>Personalised insight</summary>
          <p>
            {profile
              ? allocation(profile, due, monthly).free < extra
                ? 'The selected payment exceeds your opening monthly surplus. Reduce the extra payment or borrow less.'
                : 'Check later instalments and preserve an emergency reserve before committing extra cash.'
              : 'Confirm your budget to check affordability.'}{' '}
            {loan.structure !== 'emi' && 'The first payment may differ from the maturity payment.'}
          </p>
        </details>
      </Panel>
      <Panel title="Loan alternatives">
        <p>Illustrative terms at {loan.rate}% with the same fees</p>
        <Plot
          names={['Interest', 'Fees']}
          data={alts.map((o) => ({
            label: o.loan.tenure + ' mo',
            values: [o.totalInterest, o.fees],
          }))}
        />
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Term / offer</th>
                <th>Regular</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {[...alts.map((o) => ({ ...o, name: o.loan.tenure + ' months' })), ...offers].map(
                (o, i) => (
                  <tr key={i}>
                    <td>{o.name}</td>
                    <td>{inr(o.regularPayment)}</td>
                    <td>{inr(o.totalRepayment)}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Loan Time Machine" wide>
        <details open={!profile}>
          <summary>{profile ? 'Adjust monthly budget' : 'Confirm monthly budget'}</summary>
          <form
            className="rf"
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              const v = (i: number) => Number(f.get('v' + i))
              B({
                income: v(0),
                expenses: Math.max(
                  v(1),
                  protectedExpenses(0,agent.locks).sumLocked,
                ),
                existingEmi: v(2),
                savings: v(3),
                minBuffer: 0,
                emergencyMonths: 0,
              })
              M(v(4))
            }}
          >
            {['Income', 'Expenses', 'Other EMIs', 'Savings balance', 'Monthly savings target'].map(
              (k, i) => (
                <label key={k}>
                  {k}
                  <input
                    type="number"
                    min="0"
                    max="10000000000"
                    step=".01"
                    name={'v' + i}
                    required
                    defaultValue={
                      [
                        profile?.income,
                        profile?.expenses,
                        profile?.existingEmi,
                        profile?.savings,
                        monthly,
                      ][i]
                    }
                  />
                </label>
              ),
            )}
            <button className="cta">Confirm budget</button>
          </form>
        </details>
        <p>
          Scenario changes stay in this view. Opening payments use month one. Unspecified savings
          targets and fees are excluded.
        </p>
        {sim && (
          <>
            <select
              aria-label="Financial scenario"
              value={scenario}
              onChange={(e) => S(e.target.value as ScenarioId)}
            >
              {Object.entries(SCENARIO_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <p>
              Hypothetical stress test · {sim.months.length} months · {sim.shortfallMonths} monthly
              shortfalls · lowest monthly balance {inr(sim.worstNet)} · additional reserve needed{' '}
              {inr(sim.extraSavingsNeeded)}. {sim.rateChange?.note}
            </p>
            <Plot
              kind="line"
              names={['Monthly surplus']}
              data={sim.months.map((m) => ({ label: 'M' + m.month, values: [m.net] }))}
            /><Watch count={sim.months.length} months={sim.months.filter(m=>m.net<0).map(m=>m.month)}/>
          </>
        )}
      </Panel>
      <Panel title="Life Priority Lock">
        {agent.locks.length ? (
          agent.locks.map((l) => (
            <p key={l.id}>
              {LOCK_LABELS[l.id]} {l.amount ? inr(l.amount) : ''} · {LOCK_ENFORCEMENT[l.id]}
            </p>
          ))
        ) : (
          <p>
            No protected commitments were saved. Set priorities in Autopilot before saving your next
            analysis.
          </p>
        )}
      </Panel>
      <Panel title="Bank & scheme comparison">
        <details>
          <summary>Personal loan references · {checked}</summary>
          <p>
            Published starting rates only. Confirm current eligibility, fees and terms with the
            lender.
          </p>
          {banks.map((b) => (
            <p key={b.name}>
              <a href={b.url} target="_blank" rel="noreferrer">
                {b.name} ↗
              </a>{' '}
              · {b.range} · {b.fee}
            </p>
          ))}
        </details>
        <details>
          <summary>Government & Gujarat schemes</summary>
          {schemes.map((x) => (
            <p key={x.name}>
              <a href={x.source} target="_blank" rel="noreferrer">
                {x.name} ↗
              </a>{' '}
              · {x.criteria} {x.ceiling && 'Family income ceiling ' + inr(x.ceiling)}
            </p>
          ))}
        </details>
      </Panel>
      <Documents />
    </>
  )
}
function Other({ item }: { item: HistoryItem }) {
  const f = record(item.inputs),
    n = (k: string) => numberOf(f[k]) ?? 0
  if (item.tool === 'stress' || item.tool === 'buffer') {
    const p = {
      income: n('income'),
      existingEmi: n('existingEmi'),
      expenses:
        item.tool === 'stress' ? n('expenses') : n('essential') + n('discretionary') + n('other'),
      minBuffer: 0,
      emergencyMonths: 0,
      savings: 0,
    }
    const r = stress({
      ...p,
      proposedEmi: n('proposedEmi'),
      incomeDrop: n('incomeDrop'),
      expenseRise: n('expenseRise'),
      shock: n('shock'),
    })
    return (
      <>
        <Budget p={p} monthly={0} payment={n('proposedEmi')} />
        <Panel title="Income and commitments">
          <Plot
            names={['Income', 'Expenses + debt']}
            data={[
              { label: 'Current', values: [p.income, p.expenses + r.emis] },
              ...(item.tool === 'stress'
                ? [{ label: 'Stressed', values: [r.sIncome, r.sExp + r.emis] }]
                : []),
            ]}
          />
          <p>Opening monthly balance {inr(r.base)}</p>
        </Panel>
      </>
    )
  }
  const items =
    item.tool === 'compare' && Array.isArray(item.inputs)
      ? item.inputs.flatMap((x) => {
          const s = savedLoan(x)
          if (!s) return []
          const a = analyzeLoan(s.loan)
          return [
            {
              name: String(record(x).name),
              emi: a.regularPayment,
              total: a.totalRepayment,
              interest: a.totalInterest,
            },
          ]
        })
      : item.tool === 'education' && savedLoan(f) && n('moratorium') <= 84
        ? education({
            principal: n('principal'),
            rate: n('rate'),
            tenure: n('tenure'),
            moratorium: n('moratorium'),
            moratoriumPayment: n('moratoriumPayment'),
            prepayAmount: n('prepayAmount'),
            prepayAfter: n('prepayAfter'),
          }).map((a) => ({
            name: a.name,
            emi: a.emi,
            total: a.totalPaid,
            interest: a.totalInterest,
          }))
        : []
  return items.length ? (
    <Panel wide title="Repayment options">
      <Plot
        names={['Total', 'Interest']}
        data={items.map((x, i) => ({ label: String(i + 1), values: [x.total, x.interest] }))}
      />
      {items.map((x, i) => (
        <p key={i}>
          {i + 1}. {x.name} · EMI {inr(x.emi)} · total {inr(x.total)}
        </p>
      ))}
    </Panel>
  ) : null
}
export function ReportDetail({
  item,
  back,
  edit,
}: {
  item: HistoryItem
  back: () => void
  edit: () => void
}) {
  const { settings, history, toast } = useApp()
  const others = history.filter(
    (x) => x.id !== item.id && x.tool === item.tool && x.createdAt <= item.createdAt,
  )
  const [prior, select] = useState(others[0]?.id)
  const previous = others.find((x) => x.id === prior)
  useEffect(() => {
    window.scrollTo(0, 0)
    return () => window.speechSynthesis?.cancel()
  }, [])
  return (
    <article className="report">
      <nav className="no-print">
        <button onClick={back}>
          <ArrowLeft size={16} /> All reports
        </button>
        <button onClick={edit}>
          Open & edit <ArrowUpRight size={15} />
        </button>
        <button onClick={() => window.print()}>
          <Printer size={16} /> Print
        </button>
        <button
          className="cta"
          onClick={async () => {
            try {
              await (await import('./report-export')).downloadReport()
            } catch {
              toast('Unable to export. Try Print.', 'bad')
            }
          }}
        >
          <Download size={16} /> Download PDF
        </button>
      </nav>
      <div className="intro">
        <small>
          LENDORA &nbsp; / &nbsp; FINANCIAL REPORT &nbsp; · &nbsp; {date(item.createdAt)}
        </small>
        <h1>{settings.name ? settings.name + '’s financial overview' : 'Financial overview'}</h1>
        <p>
          {item.title}
          {record(item.inputs).source === 'demo' ? ' · Demo data' : ''}
        </p>
      </div>
      <div className="rg">
        {item.tool === 'decoder' ? <LoanPanels item={item} /> : <Other item={item} />}
        <Panel title="Saved figures" wide>
          {others.length > 0 && (
            <select
              aria-label="Compare previous report"
              value={prior}
              onChange={(e) => select(e.target.value)}
            >
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {date(o.createdAt)} · {o.title}
                </option>
              ))}
            </select>
          )}
          <table>
            <thead>
              <tr>
                <th>Measure</th>
                <th>Current</th>
                {previous && <th>Previous · {date(previous.createdAt)}</th>}
              </tr>
            </thead>
            <tbody>
              {item.summary.map(([k, v], i) => (
                <tr key={i}>
                  <td>{k}</td>
                  <td>{v}</td>
                  {previous && <td>{previous.summary.find(([t]) => t === k)?.[1] ?? '—'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
      <p>
        Based on saved inputs and labelled scenarios. Estimates only. Verify the lender’s Key Facts
        Statement before borrowing.
      </p>
    </article>
  )
}


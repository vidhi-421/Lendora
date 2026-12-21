'use client'
import {useEffect,useState} from 'react'
import {bankIllustration,banks,checked,matchSchemes} from '../lib/discovery'
import {inr,LOAN_TYPES,schedule,type LoanType} from '../lib/engine'
import type {PipelineResult} from '../lib/agent'
import {api,useApp} from '../lib/store'
import {dueDates,indiaDay} from '../lib/dates'

const link='text-steel underline underline-offset-2'
const field='min-w-0 max-w-full rounded border border-line bg-white p-1.5'
const block='rounded-md border border-line bg-white p-3 text-[12px] leading-relaxed space-y-2'
const url='/app-api/reminders'
const headers={'x-lendora-action':'reminder'}

export function Sources({result,focus,location,initialPurpose}:{initialPurpose?:LoanType;result:PipelineResult|null;focus:'banks'|'schemes';location:boolean}){
  const [purpose,setPurpose]=useState<LoanType>(initialPurpose ?? result?.loanType ?? 'education')
  const [gujarat,setGujarat]=useState(location)
  const [income,setIncome]=useState('')
  const list=matchSchemes(purpose,gujarat,income===''?undefined:Number(income))
  return <section className={block}>
    <p className="font-medium text-ink">Official sources · checked {checked}</p>
    <p>Saved information. Confirm current terms with the provider. These are starting points, not personal offers or eligibility decisions.</p>
    {focus==='banks' ? <>
      <strong>Personal loans</strong>
      <p>{result?.loanType==='personal' ? 'Illustrations use your confirmed amount and term at the low end of each published rate, held constant, with the stated fee ceiling. Taxes and other charges are excluded.' : 'Confirm a personal loan in chat to see estimates. For other loan types, enter comparable offers from your lender.'}</p>
      {banks.map(b=>{
        const a=result?.loanType==='personal' ? bankIllustration(b,result.loan.principal,result.loan.tenure):null
        return <div key={b.name} className="pt-2 border-t border-line">
          <a className={link} href={b.url} target="_blank" rel="noreferrer">{b.name} ↗</a>
          {b.terms && <> · <a className={link} href={b.terms} target="_blank" rel="noreferrer">Terms ↗</a></>}
          <p>{b.range} yearly · {b.months ? (b.name.startsWith('Bank of')?'Up to 84':b.months.join('–'))+' months':'Verify tenure'} · {b.fee}</p>
          <p>{b.criteria}</p>
          {a?<p className="font-medium text-ink">EMI {inr(a.regularPayment,2)} · Interest {inr(a.totalInterest,2)} · {b.feeMax?'Cost including fee':'Cost excluding unknown fees'} {inr(a.effectiveCost,2)} · Total {inr(a.totalRepayment,2)}</p>:result?.loanType==='personal'&&<p>Outside the listed amount or term.</p>}
        </div>
      })}
    </>:<>
      <label className="block">Loan purpose <select className={field} value={purpose} onChange={e=>setPurpose(e.target.value as LoanType)}>{Object.entries(LOAN_TYPES).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></label>
      <label className="block"><input type="checkbox" checked={gujarat} onChange={e=>setGujarat(e.target.checked)}/> Gujarat resident</label>
      <label className="block">Annual family income in ₹ <input type="number" min="0" placeholder="Optional" className={field} value={income} onChange={e=>setIncome(e.target.value)}/></label>
      {Number(income)<0?<p>Enter a non-negative income.</p>:list.length?list.map(s=><div className="border-t border-line pt-2" key={s.name}>
        <strong>{s.name}</strong><p>{s.ceiling ? 'Annual family income up to '+inr(s.ceiling)+'. ':''}{s.criteria}</p>
        <a href={s.source} target="_blank" rel="noreferrer" className={link}>Official criteria ↗</a> · <a href={s.apply} target="_blank" rel="noreferrer" className={link}>Application portal ↗</a>
      </div>):<p>No matching entry in this limited list. Check the official directories below.</p>}
      <p><a className={link} href="https://www.myscheme.gov.in/" target="_blank" rel="noreferrer">myScheme ↗</a> · <a className={link} href="https://www.jansamarth.in/" target="_blank" rel="noreferrer">JanSamarth ↗</a></p>
    </>}
  </section>
}

type Inbox={next:{due:string;ready:number|null}|null}
export function ReminderBanner(){
  const {toast}=useApp()
  const [next,set]=useState<Inbox['next']>(null)
  useEffect(()=>{
    let live=true
    const refresh=()=>void api<Inbox>(url).then(x=>{if(live)set(x.next)}).catch(()=>{if(live)set(null)})
    refresh()
    const timer=setInterval(refresh,60000)
    window.addEventListener('lendora-reminders',refresh)
    return ()=>{live=false;clearInterval(timer);window.removeEventListener('lendora-reminders',refresh)}
  },[])
  if(!next)return null
  return <aside role="status" className={block+' mb-3'}>{next.ready?'Payment due soon':'Next scheduled payment'} · {next.due} IST
    <button type="button" className={link+' ml-3'} onClick={async()=>{try {await api(url,{method:'DELETE',headers});set(null)}catch{toast('Could not stop reminders.','bad')}}}>Stop reminders</button></aside>
}

export function Schedule({r}:{r:PipelineResult}){
  const {mode,toast}=useApp()
  const [date,setDate]=useState('')
  const [consent,setConsent]=useState(false)
  const payments=schedule(r.loan).filter(p=>p.payment>0)
  const dates=dueDates(date,payments.length)
  return <details className={block}>
    <summary className="cursor-pointer text-steel font-medium">Repayment schedule and reminders</summary>
    <p>Confirm the first payment date with your lender. Zero-payment months are excluded. Dates follow the original day or the last day of shorter months.</p>
    <label>First payment <input className={field} type="date" value={date} min={indiaDay()} onChange={e=>{setDate(e.target.value);setConsent(false)}}/></label>
    <div className="max-h-48 overflow-auto"><table className="w-full text-right tabular-nums"><thead><tr><th>Due</th><th>Interest</th><th>Payment</th><th>Balance</th></tr></thead>
    <tbody>{payments.map((p,i)=><tr key={p.month}><td>{dates[i]??'Month '+p.month}</td><td>{inr(r.loan.structure==='bullet'?r.analysis.totalInterest:p.interest)}</td><td>{inr(p.payment)}</td><td>{inr(p.balance)}</td></tr>)}</tbody></table></div>
    {mode==='account'?<>
      <label className="block"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> Save these dates and replace my in-app reminder schedule. Show a reminder three days before payment, including when I return. No email or SMS.</label>
      <button className={link+' disabled:opacity-40'} disabled={!consent||!dates.length||date<indiaDay()} onClick={async()=>{
        try{await api(url,{method:'POST',headers,body:JSON.stringify({first:date,count:payments.length,consent})});setConsent(false);window.dispatchEvent(new Event('lendora-reminders'));toast('Reminder dates saved.')}
        catch(e){toast((e as Error).message,'bad')}
      }}>Enable reminders</button>
    </>:<p>Sign in to schedule account reminders.</p>}
  </details>
}

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {runTurn,initialState} from '../src/lendora/lib/agent.ts'
import {LOAN_TYPES,compareDocuments,type LoanType} from '../src/lendora/lib/engine.ts'
import {banks,bankIllustration,matchSchemes} from '../src/lendora/lib/discovery.ts'
import {dueDates,indiaDay} from '../src/lendora/lib/dates.ts'
import {openInbox,startClock} from '../src/lib/reminder-store.ts'
import {reservePaid,type SlotStore} from '../src/lib/usage-limiter.ts'

test('all nine conversations require confirmation and recalculate after income changes',()=>{
  for(const loanType of Object.keys(LOAN_TYPES) as LoanType[]){
    const first=runTurn(initialState(),{loanType,edits:{amount:500000,tenure:24,rate:12,income:60000,expenses:20000}})
    assert.equal(first.awaiting,'confirm')
    const approved=runTurn(first.state,{action:'confirm'})
    assert.equal(approved.result?.loanType,loanType)
    assert.ok(approved.result!.report.sections.length)
    const change=runTurn(approved.state,{text:'income 15000'})
    assert.equal(change.awaiting,'confirm')
    const recalculated=runTurn(change.state,{action:'confirm'}).result!
    assert.ok(recalculated.outcome.residual<0)
    assert.ok(recalculated.timeMachine.depletionMonth)
    assert.ok(recalculated.alternatives.alternatives.length)
  }
})
test('Gujarati digits, amounts and confirmation produce a regional summary',()=>{
  const a=runTurn(initialState(),{text:'લોન ૫ લાખ, ૧૨ ટકા, ૬૦ મહિના, આવક ૫૦૦૦૦, ખર્ચ ૨૦૦૦૦'})
  const b=runTurn(a.state,{text:'હા'})
  assert.equal(b.result?.analysis.totalInterest,167333.43)
  assert.match(b.reply,/કુલ વ્યાજ/)
})
test('catalog respects product limits and Gujarat income boundaries',()=>{
  assert.equal(banks.length,6)
  for(const bank of banks)assert.ok(bankIllustration(bank,500000,60)!.totalRepayment>500000)
  assert.equal(bankIllustration(banks[0],500000,90),null)
  assert.equal(matchSchemes('education',false,200000).length,0)
  assert.equal(matchSchemes('education',true,300000).length,2)
  assert.equal(matchSchemes('education',true,600000).length,1)
  assert.equal(matchSchemes('education',true,600001).length,0)
  assert.ok(matchSchemes('business',false).length)
})
test('unconfirmed ambiguous processing fee has no impact estimate',()=>{
  const result=compareDocuments([{kind:'offer',name:'A',text:'Processing fee Rs 1500 or 2000'},{kind:'agreement',name:'B',text:'Processing fee Rs 3200'}])
  assert.equal(result.discrepancies[0].status,'needs_clarification')
  assert.equal(result.discrepancies[0].impact,null)
})
test('India due dates clamp month end without changing later due dates',()=>{
  assert.deepEqual(dueDates('2028-01-31',3),['2028-01-31','2028-02-29','2028-03-31'])
  assert.deepEqual(dueDates('2027-02-29',1),[])
  assert.equal(indiaDay(Date.parse('2027-02-05T18:31Z')),'2027-02-06')
})
test('background clock marks a due reminder with no website or browser open and persists it',async()=>{
  const file=join(mkdtempSync(join(tmpdir(),'lendora-reminder-')),'test.db')
  process.env.LENDORA_REMINDER_DB=file
  const db=openInbox(file)
  db.replace('a',[indiaDay(Date.now()+86400000)],Date.now()-7*86400000)
  assert.equal(db.next('a')?.ready,null)
  db.close()
  const timer=startClock(30)
  await new Promise(resolve=>setTimeout(resolve,100))
  clearInterval(timer)
  const reopened=openInbox(file)
  assert.ok(reopened.next('a')?.ready)
  assert.equal(reopened.next('b'),null)
  assert.equal(reopened.tick(),0)
  reopened.clear('a')
  assert.equal(reopened.next('a'),null)
  reopened.close()
})
test('durable unique slots enforce the shared cap across connections and daily cleanup',async()=>{
  const file=join(mkdtempSync(join(tmpdir(),'lendora-budget-')),'ledger.db')
  const connect=()=>{
    const db=new DatabaseSync(file)
    db.exec('CREATE TABLE IF NOT EXISTS slots(k TEXT PRIMARY KEY,day TEXT,service TEXT,subject TEXT)')
    const store:SlotStore={
      async count(day,service,subject){return Number(db.prepare('SELECT count(*) AS n FROM slots WHERE day=? AND service=? AND subject=?').get(day,service,subject)?.n)},
      async create(k,d,s,u){db.prepare('INSERT INTO slots VALUES (?,?,?,?)').run(k,d,s,u);return k},
      async remove(k){db.prepare('DELETE FROM slots WHERE k=?').run(k)}
    }
    return {store,db}
  }
  const a=connect(),b=connect(), daily=[{subject:'*',limit:10}]
  const outcomes=await Promise.all(Array.from({length:6},(_,i)=>reservePaid(i%2?a.store:b.store,i%2?'stt':'tts',daily,2,'2025-04-01')))
  assert.equal(outcomes.filter(Boolean).length,2)
  a.db.exec("DELETE FROM slots WHERE day<'2026-01-01'")
  a.db.close();b.db.close()
  const c=connect()
  assert.equal(await reservePaid(c.store,'llm',daily,2),false)
  c.db.close()
})

test('risk dates persist independently of EMI reminders and flag 30 days ahead',()=>{
 const file=join(mkdtempSync(join(tmpdir(),'lendora-test-')),'schedule.db')
 const now=Date.UTC(2027,1,1)
 const a=openInbox(file)
 a.watch('alpha',['2027-03-15'],now);a.replace('alpha',['2027-03-15'],now)
 assert.equal(a.risk('alpha')?.ready,null);a.close()
 const b=openInbox(file);b.tick(Date.UTC(2027,1,18))
 assert.ok(b.risk('alpha')?.ready);assert.equal(b.risk('beta'),null)
 assert.equal(b.next('alpha')?.ready,null)
 b.clearRisks('alpha');assert.equal(b.risk('alpha'),null);assert.ok(b.next('alpha'));b.close()
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {payments,allocation,savedLoan,options} from '../src/lendora/lib/report-model.ts'
import {analyzeLoan} from '../src/lendora/lib/engine.ts'
import {parseMessage} from '../src/lendora/lib/agent.ts'
for(const structure of ['emi','bullet','interest_only','moratorium'] as const){
 test('report totals for '+structure,()=>{
 const loan={structure,principal:500000,rate:12,tenure:60,moratorium:6,processingFee:2500}
 const a=analyzeLoan(loan)
 for(const annual of [false,true]){
 const r=payments(a.rows,annual)
 assert.ok(Math.abs(r.reduce((a,b)=>a+b.principal,0)-loan.principal)<0.01)
 assert.ok(Math.abs(r.reduce((a,b)=>a+b.interest,0)-a.totalInterest)<0.01)
 assert.ok(Math.abs(r.at(-1)!.balance)<.01)
 if(!annual&&structure==='moratorium')assert.equal(r[0].interest,0)
 }
 assert.equal(options(loan)[1].totalRepayment,a.totalRepayment)
 })
}
test('budget totals include shortfalls without negative slices',()=>{
 for(const income of [20000,50000]){
 const a=allocation({income,expenses:15000,savings:5000,existingEmi:3000,minBuffer:0,emergencyMonths:0},7500,1500)
 assert.equal(a.parts.reduce((a,b)=>a+b),a.total)
 assert.equal(a.free,income-27000)
 }
})
test('only confirmed saved terms used and invalid records excluded',()=>{
 assert.equal(savedLoan({form:{principal:'9000'},confirmed:{principal:'40,000',tenure:12,rate:0}})?.loan.principal,40000)
 assert.equal(savedLoan({principal:5000,tenure:1e9,rate:5}),undefined)
})
test('Gujarati local units and loan category',()=>{
 const p=parseMessage('ગૃહ લોન ૧ કરોડ, આવક ૮૦ હજાર')
 assert.equal(p.values.amount,10000000);assert.equal(p.values.income,80000);assert.equal(p.loanType,'home')
})

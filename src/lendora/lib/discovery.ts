import { analyzeLoan, type LoanType } from './engine.ts'

export const checked = '20 Dec 2026'
type Bank = {
  name: string; url: string; terms?: string; rate: number; range: string; fee: string
  feeMax?: (principal: number) => number; months?: [number,number]; amount?: [number,number]; criteria: string
}
const pct2 = (p:number) => p * 0.02
// Manual snapshots of the products linked below. Never added to personal offers or ranked.
export const banks: Bank[] = [
  {name:'SBI · Xpress Credit', url:'https://sbi.bank.in/web/interest-rates/interest-rates/loan-schemes-interest-rates/personal-loans-schemes',
    terms:'https://sbi.bank.in/web/personal-banking/loans/personal-loans/real-time-xpress-credit',
    rate:10, range:'10–15%', fee:'Up to 1.5%, ₹1,000–15,000 plus GST', feeMax:p=>Math.min(15000,Math.max(1000,p*.015)), months:[6,84], amount:[100000,5000000],criteria:'SBI salary package account. Income and EMI limits apply.'},
  {name:'HDFC Bank · salaried',url:'https://www.hdfc.bank.in/personal-loan/loan-for-salaried',
    rate:10.25,range:'10.25–24% fixed',fee:'Up to ₹6,500 plus GST',feeMax:()=>6500,months:[3,72],criteria:'Salaried applicants. Income proof and KYC may be required. Check the current rate card.'},
  {name:'ICICI Bank',url:'https://www.icicibank.com/personal-banking/loans/personal-loan/interest-rates',
    rate:10.25,range:'10.25–16.5%',fee:'Up to 2% plus tax',feeMax:pct2,criteria:'Pricing depends on income and credit profile. Confirm the available term with the bank.'},
  {name:'Axis Bank · digital',url:'https://www.axis.bank.in/digital-lending-applications',
    rate:9.99,range:'From 9.99%',fee:'Up to 2% plus GST',feeMax:pct2,months:[6,72],amount:[50000,4000000],criteria:'Age 21–60. Check channel and income requirements.'},
  {name:'Bank of Baroda · government salary',url:'https://bankofbaroda.bank.in/loans/personal-loan/baroda-personal-loan',
    rate:10.9,range:'10.90–11.40% floating',fee:'Nil for qualifying government salary accounts',feeMax:()=>0,months:[1,84],amount:[100000,2000000],criteria:'Example for government employees with a qualifying salary account (SB 182 or 186) and one year of continuous service. Check retirement and branch limits.'},
  {name:'PNB · pre-approved employee loan',url:'https://pnb.bank.in/downloadprocess.aspx?fid=A19sxasyH4MqFLs9Dq7xdw%3D%3D#page=18',
    rate:12.35,range:'12.35% fixed for the 800+ tier',fee:'Confirm in the Key Facts Statement',criteria:'Pre-approved government, PSU or private employee with CIBIL or equivalent score of at least 800. Verify tenure and fees.'}
]
export function bankIllustration(bank:Bank, principal:number, tenure:number) {
  if (!Number.isFinite(principal) || principal<1000 || principal>1e9 || !Number.isInteger(tenure) || tenure<1 || tenure>480) return null
  if (bank.months && (tenure<bank.months[0] || tenure>bank.months[1])) return null
  if (bank.amount && (principal<bank.amount[0] || principal>bank.amount[1])) return null
  return analyzeLoan({principal,tenure,structure:'emi',rate:bank.rate,processingFee:bank.feeMax?.(principal)})
}

type Scheme = {name:string; purpose:LoanType; gujarat?:boolean; ceiling?:number; criteria:string; source:string; apply:string}
export const schemes:Scheme[] = [
  {name:'PM MUDRA Yojana',purpose:'business',criteria:'For micro-enterprise activities such as non-farm manufacturing, trade and services. Check the loan category and credit assessment.',
   source:'https://ncs.gov.in/pmMudraYojna',apply:'https://www.jansamarth.in/'},
  {name:'Gujarat education loan interest subsidy',purpose:'education',gujarat:true,ceiling:600000,
   criteria:'Class 12 at or above the 60th percentile, scheduled-bank higher education loan from 4 July 2017 and no other government scheme benefit. Verify the application window.',
   source:'https://kcg.gujarat.gov.in/interest-subsidy-scheme-education-loan',apply:'https://kcg.gujarat.gov.in/education_loan/'},
  {name:'Gujarat GBCDC educational loan',purpose:'education',gujarat:true,ceiling:300000,
   criteria:'Gujarat resident from a socially and educationally backward class, approved professional or technical admission, at least 50% qualifying marks. Management quota excluded.',
   source:'https://www.myscheme.gov.in/schemes/elgbcdc',apply:'https://gbcdconline.gujarat.gov.in/'}
]
export const matchSchemes = (purpose:LoanType,gujarat:boolean,income?:number) =>
  schemes.filter(s=>s.purpose===purpose && (!s.gujarat || gujarat) && (s.ceiling===undefined || income===undefined || income<=s.ceiling))

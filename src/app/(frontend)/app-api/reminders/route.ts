import { requireUser, fail, ok, rateLimit } from '@/lib/api'
import { readJson, TooLarge } from '@/lib/request-body'
import { ownerKey, openInbox } from '@/lib/reminder-store'
import { dueDates, indiaDay } from '@/lendora/lib/dates'

async function handle(req:Request) {
  const user=await requireUser()
  if (!user) return fail(401,'Sign in for reminders.')
  if (!process.env.LENDORA_REMINDER_DB || !process.env.LENDORA_SQLITE_URL) return fail(503,'Reminder scheduling is unavailable.')
  if (req.method!=='GET' && req.headers.get('x-lendora-action')!=='reminder') return fail(403,'Use the reminder controls.')
  if (req.method!=='DELETE' && user.preferences?.assistantEnabled===false) return fail(403,'Assistant is off.')
  const owner=ownerKey(user)
  if (!rateLimit('reminder:'+owner,60,60000)) return fail(429,'Please wait a minute.')
  const risk=new URL(req.url).searchParams.get('watch')==='risk'
  let dates:string[]=[]
  if(req.method==='POST'){
    const b=await readJson(req,2000).catch(e=>e instanceof TooLarge ? null : undefined)
    if(!b) return fail(413,'Cannot read schedule.')
    if(b.consent!==true || typeof b.first!=='string' || b.first<indiaDay() || typeof b.count!=='number') return fail(400,'Confirm a future repayment schedule.')
    dates=dueDates(b.first,b.count)
    if(risk){
      if(!Array.isArray(b.months)||b.months.length>120||!b.months.every(m=>Number.isInteger(m)&&m>0&&m<=dates.length))return fail(400,'Confirm risk months.')
      dates=[...new Set(b.months.map(m=>dates[m-1]))]
    }
    if(!dates.length) return fail(400,'Invalid schedule.')
  }
  const inbox=openInbox()
  try {
    if(risk){
      if(req.method==='POST')inbox.watch(owner,dates)
      if(req.method==='DELETE')inbox.clearRisks(owner)
      return ok({next:inbox.risk(owner)})
    }
    if(req.method==='POST') inbox.replace(owner,dates)
    if(req.method==='DELETE') inbox.clear(owner)
    return ok({next:inbox.next(owner)})
  } finally { inbox.close() }
}
export {handle as GET, handle as POST, handle as DELETE}

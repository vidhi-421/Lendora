import { DatabaseSync } from 'node:sqlite'
import { createHmac } from 'node:crypto'
import { indiaDay } from '../lendora/lib/dates.ts'

export function ownerKey(user: {id:string|number; createdAt:string}) {
  const key=process.env.PAYLOAD_SECRET
  if (!key) throw Error('Signing secret required')
  return createHmac('sha256',key).update(JSON.stringify([process.env.LENDORA_SQLITE_URL ?? 'managed',user.id,user.createdAt])).digest('hex')
}
// Separate from Payload. No loan figures, names, emails or document text.
export function openInbox(file=process.env.LENDORA_REMINDER_DB || './lendora-reminders.db') {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS reminders (
      owner TEXT NOT NULL, due TEXT NOT NULL, consent INTEGER NOT NULL, ready INTEGER,
      PRIMARY KEY(owner,due)
    ) STRICT; CREATE TABLE IF NOT EXISTS risk_dates (owner TEXT NOT NULL,due TEXT NOT NULL,ready INTEGER,PRIMARY KEY(owner,due)) STRICT;`)
  const clearRisks=(owner:string)=>db.prepare("DELETE FROM risk_dates WHERE owner=?").run(owner)
  const clear = (owner:string)=>db.prepare('DELETE FROM reminders WHERE owner=?').run(owner)
  const tick = (now=Date.now())=>{
    const today=indiaDay(now)
    db.prepare('DELETE FROM risk_dates WHERE due < ?').run(today)
    db.prepare('UPDATE risk_dates SET ready=? WHERE ready IS NULL AND due BETWEEN ? AND ?').run(now,today,indiaDay(now+30*86400000))
    db.prepare('DELETE FROM reminders WHERE due < ?').run(today)
    return db.prepare('UPDATE reminders SET ready=? WHERE ready IS NULL AND due BETWEEN ? AND ?').run(now,today,indiaDay(now+3*86400000)).changes
  }
  return { clear,tick,clearRisks,
    watch(owner:string,dates:string[],now=Date.now()){
      db.exec('BEGIN IMMEDIATE')
      try{
        clearRisks(owner)
        const add=db.prepare('INSERT INTO risk_dates(owner,due) VALUES (?,?)')
        for(const d of dates)add.run(owner,d)
        db.exec('COMMIT')
      }catch(e){db.exec('ROLLBACK');throw e}
      tick(now)
    },
    risk(owner:string){return db.prepare('SELECT due,ready FROM risk_dates WHERE owner=? ORDER BY due LIMIT 1').get(owner)??null},
    replace(owner:string,dates:string[],now=Date.now()) {
      db.exec('BEGIN IMMEDIATE')
      try {
        clear(owner)
        const add=db.prepare('INSERT INTO reminders(owner,due,consent) VALUES (?,?,?)')
        for(const day of dates) add.run(owner,day,now)
        db.exec('COMMIT')
      } catch(e){db.exec('ROLLBACK'); throw e}
      tick(now)
    },
    next(owner:string) {
      return db.prepare('SELECT due, ready FROM reminders WHERE owner=? ORDER BY due LIMIT 1').get(owner) ?? null
    },
    close(){ db.close() }
  }
}
export function startClock(interval=60000) {
  const run=()=>{
    try { const inbox=openInbox(); try { inbox.tick() } finally { inbox.close() } }
    catch { console.warn('Lendora reminder processing unavailable') }
  }
  run()
  const timer=setInterval(run,interval)
  timer.unref()
  return timer
}

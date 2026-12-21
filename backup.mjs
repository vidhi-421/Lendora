// Run under a restricted service identity with writes quiesced for a consistent pair.
// Always create a new directory. Never overwrite a backup or a live database.
import {backup,DatabaseSync} from 'node:sqlite'
import {mkdirSync,readFileSync,writeFileSync,chmodSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
const source=process.env.LENDORA_SQLITE_URL
const reminders=process.env.LENDORA_REMINDER_DB
if(!source?.startsWith('file:')||!reminders||/[?#]/.test(source))throw Error('Require two explicit file databases')
const primary=source.startsWith('file:///')?fileURLToPath(source):source.slice(5)
if(resolve(primary)===resolve(reminders))throw Error('Choose separate database paths')
const dir=join(process.env.LENDORA_BACKUP_DIR||'backups',new Date().toISOString().replaceAll(':','-'))
mkdirSync(resolve(dir,'..'),{recursive:true,mode:0o700})
mkdirSync(dir,{mode:0o700})
const manifest={}
for(const [label,input] of [['payload',primary],['reminders',reminders]]){
 const output=join(dir,label+'.db')
 const db=new DatabaseSync(resolve(input),{readOnly:true})
 try{await backup(db,output)}finally{db.close()}
 chmodSync(output,0o600)
 const copy=new DatabaseSync(output,{readOnly:true})
 try{
 if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||copy.prepare('PRAGMA foreign_key_check').get())throw Error('Integrity check failed')
 if(!copy.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').get('table',label==='payload'?'users':'reminders'))throw Error('Missing required table')
 }finally{copy.close()}
 manifest[label]=createHash('sha256').update(readFileSync(output)).digest('hex')
}
writeFileSync(join(dir,'checksums.json'),JSON.stringify(manifest),{mode:0o600,flag:'wx'})
console.log('Both database snapshots verified.',dir)

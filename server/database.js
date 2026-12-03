'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomUUID,randomBytes,createHash}=require('node:crypto');
const {F,B,apply,projection}=require('./core');
const hash=s=>createHash('sha256').update(s).digest('hex');
const now=()=>new Date().toISOString();
class HostError extends Error{constructor(message,status=400){super(message);this.status=status;}}
function openStore(filename){
 const db=new DatabaseSync(filename);db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,transfer_id TEXT NOT NULL UNIQUE,kind TEXT NOT NULL,tournament_id TEXT NOT NULL,request TEXT NOT NULL,payload TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,state TEXT NOT NULL CHECK(state IN ('active','closed')),created TEXT NOT NULL,updated TEXT NOT NULL,viewer_hash TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS active_tournament ON sessions(kind,tournament_id) WHERE state='active';
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,session_id TEXT NOT NULL REFERENCES sessions(id),revision INTEGER NOT NULL,at TEXT NOT NULL,action TEXT NOT NULL);`);
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
 function get(id){const s=db.prepare('SELECT * FROM sessions WHERE id=?').get(id);if(!s)throw new HostError('Sessão não encontrada.',404);return s;}
 function summary(s){const p=projection(JSON.parse(s.payload),s.kind);return {id:s.id,revision:s.revision,state:s.state,created:s.created,updated:s.updated,viewer:!!s.viewer_hash,...p};}
 function check(s,revision){if(!Number.isSafeInteger(revision)||revision!==s.revision)throw new HostError('Revisão desatualizada. Atualize antes de alterar.',409);if(s.state!=='active')throw new HostError('Sessão encerrada.',409);}
 const audit=(id,r,op)=>db.prepare('INSERT INTO audit(session_id,revision,at,action) VALUES(?,?,?,?)').run(id,r,now(),op);
 async function importRequest(raw){const p=await F.verifyRequest(F.parse(raw));return tx(()=>{
  const old=db.prepare('SELECT * FROM sessions WHERE transfer_id=?').get(p.transferId);if(old){if(old.request!==F.serialize(p))throw new HostError('Identificador de envio já utilizado.',409);return summary(old);}
  if(db.prepare("SELECT id FROM sessions WHERE kind=? AND tournament_id=? AND state='active'").get(p.kind,p.tournamentId))throw new HostError('Já existe uma sessão ativa desta competição.',409);
  const id=randomUUID(),ts=now();db.prepare("INSERT INTO sessions(id,transfer_id,kind,tournament_id,request,payload,state,created,updated) VALUES(?,?,?,?,?,?,'active',?,?)").run(id,p.transferId,p.kind,p.tournamentId,F.serialize(p),JSON.stringify(p.payload),ts,ts);audit(id,0,'import');return summary(get(id));});}
 function command(id,revision,cmd){return tx(()=>{const s=get(id);check(s,revision);const updated=apply(JSON.parse(s.payload),s.kind,cmd);db.prepare('UPDATE sessions SET payload=?,revision=revision+1,updated=? WHERE id=?').run(JSON.stringify(updated),now(),id);audit(id,revision+1,cmd.type);return summary(get(id));});}
 function close(id,revision){return tx(()=>{const s=get(id);check(s,revision);db.prepare("UPDATE sessions SET state='closed',viewer_hash=NULL,revision=revision+1,updated=? WHERE id=?").run(now(),id);audit(id,revision+1,'close');return summary(get(id));});}
 async function exportReturn(id){const s=get(id);if(s.state!=='closed')throw new HostError('Encerre a sessão antes de exportar o retorno.',409);return F.serialize(await F.createReturn(F.parse(s.request),JSON.parse(s.payload)));}
 function viewer(id,revision,enabled){return tx(()=>{const s=get(id);check(s,revision);const token=enabled?randomBytes(24).toString('base64url'):null;db.prepare('UPDATE sessions SET viewer_hash=?,revision=revision+1,updated=? WHERE id=?').run(token?hash(token):null,now(),id);audit(id,revision+1,enabled?'viewer-enable':'viewer-revoke');return {token,session:summary(get(id))};});}
 function view(token){if(typeof token!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(token))throw new HostError('Chave inválida ou revogada.',403);const s=db.prepare("SELECT * FROM sessions WHERE viewer_hash=? AND state='active'").get(hash(token));if(!s)throw new HostError('Chave inválida ou revogada.',403);const p=projection(JSON.parse(s.payload),s.kind);p.games.forEach(g=>{delete g.advanceChoices;});return {revision:s.revision,...p};}
 return {importRequest,command,close,exportReturn,viewer,view,get:id=>({...summary(get(id)),audit:db.prepare('SELECT revision,at,action FROM audit WHERE session_id=? ORDER BY id DESC LIMIT 100').all(id)}),list:()=>db.prepare('SELECT * FROM sessions ORDER BY created DESC').all().map(summary),stop:()=>db.close()};
}
module.exports={openStore,HostError};

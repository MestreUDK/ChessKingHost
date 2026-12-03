'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomUUID,randomBytes,createHash}=require('node:crypto');
const {F,B,apply,projection}=require('./core');
const hash=s=>createHash('sha256').update(s).digest('hex');
const now=()=>new Date().toISOString();
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const secret=()=>randomBytes(32).toString('base64url');
const deadline=hours=>new Date(Date.now()+hours*3600000).toISOString();
class HostError extends Error{constructor(message,status=400){super(message);this.status=status;}}
function openStore(filename){
 const db=new DatabaseSync(filename);db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,transfer_id TEXT NOT NULL UNIQUE,kind TEXT NOT NULL,tournament_id TEXT NOT NULL,request TEXT NOT NULL,payload TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,state TEXT NOT NULL CHECK(state IN ('active','closed')),created TEXT NOT NULL,updated TEXT NOT NULL,viewer_hash TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS active_tournament ON sessions(kind,tournament_id) WHERE state='active';
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,session_id TEXT NOT NULL REFERENCES sessions(id),revision INTEGER NOT NULL,at TEXT NOT NULL,action TEXT NOT NULL);`);
 db.exec(`CREATE TABLE IF NOT EXISTS collaborators(
 id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id), invite_hash TEXT UNIQUE, token_hash TEXT UNIQUE,
 name TEXT, first_table INTEGER, last_table INTEGER, created TEXT NOT NULL, invite_expires TEXT NOT NULL,
 joined TEXT, access_expires TEXT, revoked TEXT);
 CREATE INDEX IF NOT EXISTS collab_session ON collaborators(session_id);`);
 const columns=db.prepare('PRAGMA table_info(audit)').all().map(c=>c.name);
 if(!columns.includes('actor'))db.exec("ALTER TABLE audit ADD COLUMN actor TEXT NOT NULL DEFAULT 'Organizador (Host)'");
 if(!columns.includes('actor_id'))db.exec('ALTER TABLE audit ADD COLUMN actor_id TEXT');
 if(!columns.includes('detail'))db.exec('ALTER TABLE audit ADD COLUMN detail TEXT');
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
 function get(id){const s=db.prepare('SELECT * FROM sessions WHERE id=?').get(id);if(!s)throw new HostError('Sessão não encontrada.',404);return s;}
 function summary(s){const p=projection(JSON.parse(s.payload),s.kind);return {id:s.id,revision:s.revision,state:s.state,created:s.created,updated:s.updated,viewer:!!s.viewer_hash,...p};}
 function check(s,revision){if(!Number.isSafeInteger(revision)||revision!==s.revision)throw new HostError('Revisão desatualizada. Atualize antes de alterar.',409);if(s.state!=='active')throw new HostError('Sessão encerrada.',409);}
 const audit=(id,r,op,actor='Organizador (Host)',actorId=null,detail=null)=>db.prepare('INSERT INTO audit(session_id,revision,at,action,actor,actor_id,detail) VALUES(?,?,?,?,?,?,?)').run(id,r,now(),op,actor,actorId,detail);
 async function importRequest(raw){const p=await F.verifyRequest(F.parse(raw));return tx(()=>{
  const old=db.prepare('SELECT * FROM sessions WHERE transfer_id=?').get(p.transferId);if(old){if(old.request!==F.serialize(p))throw new HostError('Identificador de envio já utilizado.',409);return summary(old);}
  if(db.prepare("SELECT id FROM sessions WHERE kind=? AND tournament_id=? AND state='active'").get(p.kind,p.tournamentId))throw new HostError('Já existe uma sessão ativa desta competição.',409);
  const id=randomUUID(),ts=now();db.prepare("INSERT INTO sessions(id,transfer_id,kind,tournament_id,request,payload,state,created,updated) VALUES(?,?,?,?,?,?,'active',?,?)").run(id,p.transferId,p.kind,p.tournamentId,F.serialize(p),JSON.stringify(p.payload),ts,ts);audit(id,0,'import');return summary(get(id));});}
 function command(id,revision,cmd){return tx(()=>{const s=get(id);check(s,revision);const updated=apply(JSON.parse(s.payload),s.kind,cmd);db.prepare('UPDATE sessions SET payload=?,revision=revision+1,updated=? WHERE id=?').run(JSON.stringify(updated),now(),id);audit(id,revision+1,cmd.type);return summary(get(id));});}
 function close(id,revision){return tx(()=>{const s=get(id);check(s,revision);db.prepare("UPDATE sessions SET state='closed',viewer_hash=NULL,revision=revision+1,updated=? WHERE id=?").run(now(),id);db.prepare('UPDATE collaborators SET revoked=?,invite_hash=NULL,token_hash=NULL WHERE session_id=? AND revoked IS NULL').run(now(),id);audit(id,revision+1,'close');return summary(get(id));});}
 async function exportReturn(id){const s=get(id);if(s.state!=='closed')throw new HostError('Encerre a sessão antes de exportar o retorno.',409);return F.serialize(await F.createReturn(F.parse(s.request),JSON.parse(s.payload)));}
 function viewer(id,revision,enabled){return tx(()=>{const s=get(id);check(s,revision);const token=enabled?randomBytes(24).toString('base64url'):null;db.prepare('UPDATE sessions SET viewer_hash=?,revision=revision+1,updated=? WHERE id=?').run(token?hash(token):null,now(),id);audit(id,revision+1,enabled?'viewer-enable':'viewer-revoke');return {token,session:summary(get(id))};});}
 function view(token){if(typeof token!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(token))throw new HostError('Chave inválida ou revogada.',403);const s=db.prepare("SELECT * FROM sessions WHERE viewer_hash=? AND state='active'").get(hash(token));if(!s)throw new HostError('Chave inválida ou revogada.',403);const p=projection(JSON.parse(s.payload),s.kind);p.games.forEach(g=>{delete g.advanceChoices;});return {revision:s.revision,...p};}
 function members(id){get(id);return db.prepare('SELECT id,name,first_table AS firstTable,last_table AS lastTable,created,invite_expires AS inviteExpires,joined,access_expires AS accessExpires,revoked FROM collaborators WHERE session_id=? ORDER BY created DESC').all(id).map(c=>({...c,status:c.revoked?'revoked':(c.joined?c.accessExpires:c.inviteExpires)<=now()?'expired':c.joined?'joined':'pending'}));}
 function invite(id,revision,firstTable=null,lastTable=null){return tx(()=>{const s=get(id);check(s,revision);
  if((firstTable!==null||lastTable!==null)&&(!Number.isSafeInteger(firstTable)||!Number.isSafeInteger(lastTable)||firstTable<1||lastTable<firstTable||lastTable>384))throw new HostError('Intervalo de mesas inválido (1–384).');
  if(db.prepare('SELECT COUNT(*) AS n FROM collaborators WHERE session_id=?').get(id).n>=256)throw new HostError('Limite de 256 convites por sessão.',409);
  const cid=randomUUID(),token=secret(),expires=deadline(2);
  db.prepare('INSERT INTO collaborators(id,session_id,invite_hash,first_table,last_table,created,invite_expires) VALUES(?,?,?,?,?,?,?)').run(cid,id,hash(token),firstTable,lastTable,now(),expires);
  db.prepare('UPDATE sessions SET revision=revision+1,updated=? WHERE id=?').run(now(),id);audit(id,revision+1,'invite-create','Organizador (Host)',null,cid);
  return {token,id:cid,expires,session:summary(get(id))};});}
 function join(token,name){if(typeof token!=='string'||!tokenPattern.test(token))throw new HostError('Convite inválido, utilizado, expirado ou revogado.',403);
  if(typeof name!=='string'||!name.trim()||name.trim().length>60||/[\u0000-\u001f\u007f-\u009f]/u.test(name))throw new HostError('Informe um nome ou apelido de até 60 caracteres.');
  return tx(()=>{const c=db.prepare('SELECT * FROM collaborators WHERE invite_hash=? AND joined IS NULL AND revoked IS NULL AND invite_expires>?').get(hash(token),now());
   if(!c)throw new HostError('Convite inválido, utilizado, expirado ou revogado.',403);const s=get(c.session_id);if(s.state!=='active')throw new HostError('Sessão encerrada.',403);
   const access=secret(),ts=now(),expires=deadline(24);name=name.trim();
   db.prepare('UPDATE collaborators SET invite_hash=NULL,token_hash=?,name=?,joined=?,access_expires=? WHERE id=?').run(hash(access),name,ts,expires,c.id);
   audit(s.id,s.revision,'arbiter-join',name,c.id);return {token:access,expires,id:c.id,name};});}
 function authenticated(token){if(typeof token!=='string'||!tokenPattern.test(token))throw new HostError('Acesso inválido, expirado ou revogado.',403);
  const c=db.prepare('SELECT * FROM collaborators WHERE token_hash=? AND revoked IS NULL AND access_expires>?').get(hash(token),now());if(!c)throw new HostError('Acesso inválido, expirado ou revogado.',403);
  const s=get(c.session_id);if(s.state!=='active')throw new HostError('Sessão encerrada.',403);return {c,s};}
 const allowedTable=(c,g)=>!!g?.black&&Number.isSafeInteger(Number(g.table))&&(c.first_table===null||Number(g.table)>=c.first_table&&Number(g.table)<=c.last_table);
 function arbiterView(token){const {c,s}=authenticated(token),p=projection(JSON.parse(s.payload),s.kind);p.games=p.games.filter(g=>allowedTable(c,g)).map(g=>{delete g.advanceChoices;return g;});return {revision:s.revision,...p,member:{id:c.id,name:c.name,firstTable:c.first_table,lastTable:c.last_table,expires:c.access_expires}};}
 function arbiterCommand(token,revision,cmd){return tx(()=>{const {c,s}=authenticated(token);check(s,revision);
  if(!cmd||cmd.type!=='result'||cmd.confirm===true)throw new HostError('Árbitros só podem lançar resultados pendentes.',403);
  if(!Number.isSafeInteger(cmd.game)||cmd.game<0||(s.kind==='team'?(!Number.isSafeInteger(cmd.board)||cmd.board<0):cmd.board!==undefined))throw new HostError('Mesa ou tabuleiro inválido.');
  const p=projection(JSON.parse(s.payload),s.kind),g=p.games.find(g=>g.game===cmd.game&&(s.kind==='individual'||g.board===cmd.board));
  if(cmd.round!==p.round||!allowedTable(c,g))throw new HostError('Mesa ou rodada não autorizada.',403);
  if(g.result)throw new HostError('Resultado já registrado; solicite correção ao organizador.',409);
  const clean={type:'result',round:cmd.round,game:cmd.game,board:cmd.board,result:cmd.result};
  const actor=`${c.name} (Árbitro ${c.id.slice(0,8)})`;
  const updated=apply(JSON.parse(s.payload),s.kind,clean,actor);
  db.prepare('UPDATE sessions SET payload=?,revision=revision+1,updated=? WHERE id=?').run(JSON.stringify(updated),now(),s.id);
  audit(s.id,revision+1,'arbiter-result',c.name,c.id,`Rodada ${p.round} · Mesa ${g.table} · ${clean.result}`);return arbiterView(token);});}
 function revoke(id,revision,memberId){return tx(()=>{const s=get(id);check(s,revision);const c=db.prepare('SELECT * FROM collaborators WHERE id=? AND session_id=? AND revoked IS NULL').get(memberId,id);if(!c)throw new HostError('Convite ou colaborador não encontrado.',404);
  db.prepare('UPDATE collaborators SET revoked=?,invite_hash=NULL,token_hash=NULL WHERE id=?').run(now(),memberId);
  db.prepare('UPDATE sessions SET revision=revision+1,updated=? WHERE id=?').run(now(),id);audit(id,revision+1,'invite-revoke','Organizador (Host)',null,memberId);return summary(get(id));});}
 return {importRequest,command,close,exportReturn,viewer,view,invite,join,arbiterView,arbiterCommand,revoke,get:id=>({...summary(get(id)),members:members(id),audit:db.prepare('SELECT revision,at,action,actor,actor_id AS actorId,detail FROM audit WHERE session_id=? ORDER BY id DESC LIMIT 100').all(id)}),list:()=>db.prepare('SELECT * FROM sessions ORDER BY created DESC').all().map(summary),stop:()=>db.close()};
}
module.exports={openStore,HostError};

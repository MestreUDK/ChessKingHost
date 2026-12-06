'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomUUID,randomBytes,createHash}=require('node:crypto');
const {F,B,A,competition,apply,projection}=require('./core');
const P=require('./permissions');
const X=require('./exports');
const hash=s=>createHash('sha256').update(s).digest('hex');
const now=()=>new Date().toISOString();
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const alphabet='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const shortPattern=/^CK-[0-9A-HJKMNP-TV-Z]{4}-?[0-9A-HJKMNP-TV-Z]{4}$/i;
const normalizeCode=s=>typeof s==='string'&&shortPattern.test(s.trim())?'CK-'+s.trim().toUpperCase().slice(3).replace('-',''):null;
const codeHash=s=>hash('short-invite:'+s);
const newCode=()=>{const raw=Array.from(randomBytes(8),b=>alphabet[b&31]).join('');return 'CK-'+raw.slice(0,4)+'-'+raw.slice(4);};
const viewerCode=s=>typeof s==='string'&&/^CK-V-[0-9A-HJKMNP-TV-Z]{4}-?[0-9A-HJKMNP-TV-Z]{4}$/i.test(s.trim())?'CK-V-'+s.trim().toUpperCase().slice(5).replace('-',''):null;
const viewerCodeHash=s=>hash('viewer-code:'+s);
const secret=()=>randomBytes(32).toString('base64url');
const deadline=hours=>new Date(Date.now()+hours*3600000).toISOString();
class HostError extends Error{constructor(message,status=400){super(message);this.status=status;}}
function openStore(filename){
 const db=new DatabaseSync(filename);try{
 const integrity=db.prepare('PRAGMA quick_check').all();if(integrity.length!==1||integrity[0].quick_check!=='ok')throw new HostError('Banco SQLite com falha de integridade. Preserve a pasta data e restaure uma cópia verificada.',503);
 db.exec('PRAGMA trusted_schema=OFF');db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,transfer_id TEXT NOT NULL UNIQUE,kind TEXT NOT NULL,tournament_id TEXT NOT NULL,request TEXT NOT NULL,payload TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,state TEXT NOT NULL CHECK(state IN ('active','closed')),created TEXT NOT NULL,updated TEXT NOT NULL,viewer_hash TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS active_tournament ON sessions(kind,tournament_id) WHERE state='active';
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,session_id TEXT NOT NULL REFERENCES sessions(id),revision INTEGER NOT NULL,at TEXT NOT NULL,action TEXT NOT NULL);`);
 db.exec(`CREATE TABLE IF NOT EXISTS collaborators(
 id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id), invite_hash TEXT UNIQUE, token_hash TEXT UNIQUE,
 name TEXT, first_table INTEGER, last_table INTEGER, created TEXT NOT NULL, invite_expires TEXT NOT NULL,
 joined TEXT, access_expires TEXT, revoked TEXT);
 CREATE INDEX IF NOT EXISTS collab_session ON collaborators(session_id);`);
 if(!db.prepare('PRAGMA table_info(collaborators)').all().some(c=>c.name==='permissions'))db.exec(`ALTER TABLE collaborators ADD COLUMN permissions TEXT NOT NULL DEFAULT '["result"]'`);
 const collabColumns=db.prepare('PRAGMA table_info(collaborators)').all().map(c=>c.name);
 if(!collabColumns.includes('code_hash'))db.exec('ALTER TABLE collaborators ADD COLUMN code_hash TEXT');
 if(!collabColumns.includes('code_expires'))db.exec('ALTER TABLE collaborators ADD COLUMN code_expires TEXT');
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS collab_code_hash ON collaborators(code_hash) WHERE code_hash IS NOT NULL');
 const sessionColumns=db.prepare('PRAGMA table_info(sessions)').all().map(c=>c.name);
 for(const c of ['viewer_code_hash','viewer_code_expires','viewer_generation'])if(!sessionColumns.includes(c))db.exec('ALTER TABLE sessions ADD COLUMN '+c+' TEXT');
 db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS viewer_code_idx ON sessions(viewer_code_hash) WHERE viewer_code_hash IS NOT NULL;
 CREATE TABLE IF NOT EXISTS viewer_access(token_hash TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES sessions(id),expires TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS viewer_access_session ON viewer_access(session_id);`);
 if(!sessionColumns.includes('round_revision'))db.exec('ALTER TABLE sessions ADD COLUMN round_revision INTEGER NOT NULL DEFAULT 0');
 db.exec(`CREATE TABLE IF NOT EXISTS game_revisions(session_id TEXT NOT NULL REFERENCES sessions(id),round INTEGER NOT NULL,game INTEGER NOT NULL,board INTEGER NOT NULL,revision INTEGER NOT NULL,PRIMARY KEY(session_id,round,game,board));`);
 db.exec(`CREATE TABLE IF NOT EXISTS operation_receipts(
 session_id TEXT NOT NULL REFERENCES sessions(id), actor_key TEXT NOT NULL, operation_id TEXT NOT NULL,
 request_hash TEXT NOT NULL, applied_revision INTEGER NOT NULL, created TEXT NOT NULL,
 PRIMARY KEY(session_id,actor_key,operation_id));`);
 const columns=db.prepare('PRAGMA table_info(audit)').all().map(c=>c.name);
 if(!columns.includes('actor'))db.exec("ALTER TABLE audit ADD COLUMN actor TEXT NOT NULL DEFAULT 'Organizador (Host)'");
 if(!columns.includes('actor_id'))db.exec('ALTER TABLE audit ADD COLUMN actor_id TEXT');
 if(!columns.includes('detail'))db.exec('ALTER TABLE audit ADD COLUMN detail TEXT');
 if(db.prepare('PRAGMA foreign_key_check').get())throw new HostError('Banco SQLite com vínculos inconsistentes. Preserve a pasta data e restaure uma cópia verificada.',503);
 const listeners=new Set();let pending=null,stopped=false;
 const subscribe=fn=>{listeners.add(fn);return ()=>listeners.delete(fn);};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');pending=new Set();let v;try{v=fn();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');pending=null;throw e;}const changed=pending;pending=null;for(const id of changed)for(const fn of [...listeners]){try{fn(id);}catch{/* A notification must never undo or misreport a committed transaction. */}}return v;};
 function get(id){const s=db.prepare('SELECT * FROM sessions WHERE id=?').get(id);if(!s)throw new HostError('Sessão não encontrada.',404);return s;}
 function summary(s){const p=editableProjection(s);return {id:s.id,revision:s.revision,state:s.state,created:s.created,updated:s.updated,viewer:!!s.viewer_hash,viewerGeneration:s.viewer_generation,viewerCodeExpires:s.viewer_code_expires,...p};}
 function check(s,revision){if(!Number.isSafeInteger(revision)||revision!==s.revision)throw new HostError('Revisão desatualizada. Atualize antes de alterar.',409);if(s.state!=='active')throw new HostError('Sessão encerrada.',409);}
 // A round-wide barrier invalidates every outstanding result after generation/review/reopen.
 function editableProjection(s){const p=projection(JSON.parse(s.payload),s.kind),versions=new Map(db.prepare('SELECT game,board,revision FROM game_revisions WHERE session_id=? AND round=?').all(s.id,p.round).map(x=>[`${x.game}:${x.board}`,x.revision]));for(const g of p.games)g.gameRevision=Math.max(s.round_revision,versions.get(`${g.game}:${g.board??-1}`)??0);return p;}
 const matchCommand=(s,cmd)=>cmd?.type==='result'||cmd?.type==='advance';
 function checkCommand(s,revision,cmd){
  if(!matchCommand(s,cmd)||cmd.gameRevision===undefined){check(s,revision);return;}
  if(s.state!=='active')throw new HostError('Sessão encerrada.',409);
  if(!Number.isSafeInteger(revision)||revision<0||revision>s.revision||!Number.isSafeInteger(cmd.gameRevision)||cmd.gameRevision<0||cmd.gameRevision>revision)throw new HostError('Revisão desatualizada ou inválida.',409);
  const p=editableProjection(s),g=p.games.find(g=>g.game===cmd.game&&(s.kind==='individual'?cmd.board===undefined:g.board===cmd.board));
  if(cmd.round!==p.round||!g?.black)throw new HostError('Rodada ou partida alterada. Confira os dados atuais.',409);
  if(p.reviewed)throw new HostError('Rodada conferida e protegida. Reabra antes de alterar.',409);
  if(g.gameRevision!==cmd.gameRevision)throw new HostError('Esta partida ou a proteção da rodada mudou. Confira o resultado atual antes de salvar.',409);
 }
 function recordRevision(s,cmd){const revision=s.revision+1;if(matchCommand(s,cmd))db.prepare('INSERT INTO game_revisions(session_id,round,game,board,revision) VALUES(?,?,?,?,?) ON CONFLICT(session_id,round,game,board) DO UPDATE SET revision=excluded.revision').run(s.id,cmd.round,cmd.game,s.kind==='team'?cmd.board:-1,revision);else if(['generate','review','reopen'].includes(cmd.type))db.prepare('UPDATE sessions SET round_revision=? WHERE id=?').run(revision,s.id);}
 // Receipts are committed with the mutation and its audit. Authenticate before lookup.
 // Canonical JSON tolerates key ordering, but never a changed revision or command.
 function receipt(s,actor,revision,cmd,operationId){
  if(operationId===undefined)return null; // compatibility with v0.4.0 clients
  if(typeof operationId!=='string'||!/^[a-f0-9]{32}$/.test(operationId))throw new HostError('Identificador de operação inválido.');
  if(!Number.isSafeInteger(revision)||!cmd||typeof cmd!=='object'||Array.isArray(cmd))throw new HostError('Operação inválida.');
  const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  const digest=hash(canonical([revision,cmd]));
  const old=db.prepare('SELECT request_hash,applied_revision FROM operation_receipts WHERE session_id=? AND actor_key=? AND operation_id=?').get(s.id,actor,operationId);
  if(old&&old.request_hash!==digest)throw new HostError('Identificador já utilizado com outra operação. Confira o histórico.',409);
  return {id:operationId,actor,digest,old};
 }
 function finishReceipt(s,r,snapshot){
  if(!r)return snapshot;
  const appliedRevision=r.old?r.old.applied_revision:s.revision+1;
  if(!r.old)db.prepare('INSERT INTO operation_receipts(session_id,actor_key,operation_id,request_hash,applied_revision,created) VALUES(?,?,?,?,?,?)').run(s.id,r.actor,r.id,r.digest,appliedRevision,now());
  return {...snapshot,operation:{id:r.id,appliedRevision,replayed:!!r.old}};
 }
 const audit=(id,r,op,actor='Organizador (Host)',actorId=null,detail=null)=>{db.prepare('INSERT INTO audit(session_id,revision,at,action,actor,actor_id,detail) VALUES(?,?,?,?,?,?,?)').run(id,r,now(),op,actor,actorId,detail);pending?.add(id);};
 async function importRequest(raw){const p=await F.verifyRequest(F.parse(raw));return tx(()=>{
  const old=db.prepare('SELECT * FROM sessions WHERE transfer_id=?').get(p.transferId);if(old){if(old.request!==F.serialize(p))throw new HostError('Identificador de envio já utilizado.',409);return summary(old);}
  if(db.prepare("SELECT id FROM sessions WHERE kind=? AND tournament_id=? AND state='active'").get(p.kind,p.tournamentId))throw new HostError('Já existe uma sessão ativa desta competição.',409);
  const id=randomUUID(),ts=now();db.prepare("INSERT INTO sessions(id,transfer_id,kind,tournament_id,request,payload,state,created,updated) VALUES(?,?,?,?,?,?,'active',?,?)").run(id,p.transferId,p.kind,p.tournamentId,F.serialize(p),JSON.stringify(p.payload),ts,ts);audit(id,0,'import');return summary(get(id));});}
 function incidents(s){if(s.kind!=='individual')return {};const t=competition(JSON.parse(s.payload),s.kind);return {incidents:A.get(t).incidents,incidentRounds:t.rounds.map(r=>r.no)};}
 function commandDetail(s,cmd,updated){const p=projection(JSON.parse(s.payload),s.kind),next=projection(updated,s.kind);
  if(cmd.type==='incident'){const i=A.get(competition(updated,s.kind)).incidents.at(-1);return JSON.stringify({id:i.id,category:i.type,round:i.round,description:i.description});}
  if(cmd.type==='resolveIncident'){const i=A.get(competition(updated,s.kind)).incidents.find(i=>i.id===cmd.id);return JSON.stringify({id:i.id,round:i.round,status:i.status,resolution:i.resolution});}
  if(cmd.type==='result'||cmd.type==='advance'){const match=g=>g.game===cmd.game&&(s.kind==='individual'||g.board===cmd.board),g=p.games.find(match),n=next.games.find(match);return JSON.stringify({round:p.round,table:g?.table,before:cmd.type==='result'?g?.result:g?.advance,after:cmd.type==='result'?n?.result:n?.advance});}
  return JSON.stringify({round:cmd.type==='generate'?next.round:p.round,...(cmd.type==='reopen'?{reason:cmd.reason}:{})});
 }
 function auditHistory(id,{before=null,action='',query=''}={}){get(id);if(before!==null&&(!Number.isSafeInteger(before)||before<1)||typeof action!=='string'||action.length>80||typeof query!=='string'||query.length>200)throw new HostError('Filtro inválido.');
  const clauses=['session_id=?'],args=[id];if(before!==null){clauses.push('id<?');args.push(before);}if(action){clauses.push('action=?');args.push(action);}if(query.trim()){clauses.push("instr(lower(coalesce(actor,'')||' '||action||' '||coalesce(detail,'')||' '||coalesce(actor_id,'')),lower(?))>0");args.push(query.trim());}
  const rows=db.prepare('SELECT id,revision,at,action,actor,actor_id AS actorId,detail FROM audit WHERE '+clauses.join(' AND ')+' ORDER BY id DESC LIMIT 101').all(...args);const page=rows.slice(0,100);return {rows:page,nextBefore:rows.length>100?page.at(-1).id:null,actions:db.prepare('SELECT DISTINCT action FROM audit WHERE session_id=? ORDER BY action').all(id).map(x=>x.action)};
 }
 function command(id,revision,cmd,operationId){return tx(()=>{const s=get(id),r=receipt(s,'host',revision,cmd,operationId);if(r?.old)return finishReceipt(s,r,summary(s));checkCommand(s,revision,cmd);const updated=apply(JSON.parse(s.payload),s.kind,cmd);db.prepare('UPDATE sessions SET payload=?,revision=revision+1,updated=? WHERE id=?').run(JSON.stringify(updated),now(),id);recordRevision(s,cmd);audit(id,s.revision+1,cmd.type,'Organizador (Host)',null,commandDetail(s,cmd,updated));return finishReceipt(s,r,summary(get(id)));});}
 function close(id,revision){return tx(()=>{const s=get(id);check(s,revision);db.prepare("UPDATE sessions SET state='closed',viewer_hash=NULL,viewer_code_hash=NULL,viewer_code_expires=NULL,viewer_generation=NULL,revision=revision+1,updated=? WHERE id=?").run(now(),id);db.prepare('UPDATE collaborators SET revoked=?,invite_hash=NULL,code_hash=NULL,token_hash=NULL WHERE session_id=? AND revoked IS NULL').run(now(),id);db.prepare('DELETE FROM viewer_access WHERE session_id=?').run(id);audit(id,revision+1,'close');return summary(get(id));});}
 async function exportReturn(id){const s=get(id);if(s.state!=='closed')throw new HostError('Encerre a sessão antes de exportar o retorno.',409);return F.serialize(await F.createReturn(F.parse(s.request),JSON.parse(s.payload)));}
 function exportData(id,format){const s=get(id);if(!['backup','standings','rounds'].includes(format))throw new HostError('Exportação inválida.');return X[format](JSON.parse(s.payload),s.kind);}
 function viewer(id,revision,enabled){return tx(()=>{const s=get(id);check(s,revision);
  const token=enabled?randomBytes(24).toString('base64url'):null;let code=null,codeExpires=null,generation=null;
  if(enabled){do{code='CK-V-'+newCode().slice(3);}while(db.prepare('SELECT 1 FROM sessions WHERE viewer_code_hash=?').get(viewerCodeHash(viewerCode(code))));codeExpires=deadline(2);generation=randomUUID();}
  db.prepare('UPDATE sessions SET viewer_hash=?,viewer_code_hash=?,viewer_code_expires=?,viewer_generation=?,revision=revision+1,updated=? WHERE id=?').run(token?hash(token):null,code?viewerCodeHash(viewerCode(code)):null,codeExpires,generation,now(),id);
  db.prepare('DELETE FROM viewer_access WHERE session_id=?').run(id);audit(id,revision+1,enabled?'viewer-enable':'viewer-revoke');return {token,code,codeExpires,generation,session:summary(get(id))};});}
 function viewerJoin(code){return tx(()=>{const normalized=viewerCode(code);if(!normalized)throw new HostError('Código de visualização inválido ou expirado.',403);
  const s=db.prepare("SELECT * FROM sessions WHERE viewer_code_hash=? AND viewer_code_expires>? AND state='active' AND viewer_hash IS NOT NULL").get(viewerCodeHash(normalized),now());if(!s)throw new HostError('Código de visualização inválido ou expirado.',403);
  db.prepare('DELETE FROM viewer_access WHERE expires<=?').run(now());
  if(db.prepare('SELECT COUNT(*) AS n FROM viewer_access WHERE session_id=?').get(s.id).n>=512)throw new HostError('Limite de acessos por código. Solicite o link ao organizador.',429);
  const token=secret(),expires=deadline(24);db.prepare('INSERT INTO viewer_access VALUES(?,?,?)').run(hash(token),s.id,expires);return {token,expires};});}
 function viewerSession(token){if(typeof token!=='string'||!(/^[A-Za-z0-9_-]{32}$/.test(token)||tokenPattern.test(token)))throw new HostError('Chave inválida ou revogada.',403);
  const s=token.length===32?db.prepare("SELECT * FROM sessions WHERE viewer_hash=? AND state='active'").get(hash(token)):db.prepare("SELECT s.* FROM sessions s JOIN viewer_access a ON s.id=a.session_id WHERE a.token_hash=? AND a.expires>? AND s.state='active' AND s.viewer_hash IS NOT NULL").get(hash(token),now());
  if(!s)throw new HostError('Chave inválida ou revogada.',403);return s;}
 function view(token){const s=viewerSession(token);const p=projection(JSON.parse(s.payload),s.kind);p.games.forEach(g=>{delete g.advanceChoices;});return {revision:s.revision,...p};}
 function members(id){get(id);return db.prepare('SELECT id,name,first_table AS firstTable,last_table AS lastTable,created,invite_expires AS inviteExpires,joined,access_expires AS accessExpires,revoked,permissions,code_expires AS codeExpires FROM collaborators WHERE session_id=? ORDER BY created DESC').all(id).map(c=>({...c,permissions:JSON.parse(c.permissions),status:c.revoked?'revoked':(c.joined?c.accessExpires:c.inviteExpires)<=now()?'expired':c.joined?'joined':'pending'}));}
 function invite(id,revision,firstTable=null,lastTable=null,permissions=P.DEFAULT){return tx(()=>{const s=get(id);check(s,revision);
  const perms=P.scope(firstTable,lastTable,permissions,s.kind);
  if(db.prepare('SELECT COUNT(*) AS n FROM collaborators WHERE session_id=?').get(id).n>=256)throw new HostError('Limite de 256 convites por sessão.',409);
  const cid=randomUUID(),token=secret(),expires=deadline(2);
  const codeExpires=deadline(.25);
  db.prepare('UPDATE collaborators SET code_hash=NULL WHERE code_expires<=? AND code_hash IS NOT NULL').run(now());
  let code,digest;do{code=newCode();digest=codeHash(normalizeCode(code));}while(db.prepare('SELECT id FROM collaborators WHERE code_hash=?').get(digest));
  db.prepare('INSERT INTO collaborators(id,session_id,invite_hash,first_table,last_table,created,invite_expires,permissions,code_hash,code_expires) VALUES(?,?,?,?,?,?,?,?,?,?)').run(cid,id,hash(token),firstTable,lastTable,now(),expires,JSON.stringify(perms),digest,codeExpires);
  db.prepare('UPDATE sessions SET revision=revision+1,updated=? WHERE id=?').run(now(),id);audit(id,revision+1,'invite-create','Organizador (Host)',null,JSON.stringify({id:cid,firstTable,lastTable,permissions:perms}));
  return {token,code,codeExpires,id:cid,expires,session:summary(get(id))};});}
 function join(token,name){const code=normalizeCode(token);if(!code&&(typeof token!=='string'||!tokenPattern.test(token)))throw new HostError('Convite inválido, utilizado, expirado ou revogado.',403);
  if(typeof name!=='string'||!name.trim()||name.trim().length>60||/[\u0000-\u001f\u007f-\u009f]/u.test(name))throw new HostError('Informe um nome ou apelido de até 60 caracteres.');
  return tx(()=>{const c=code?db.prepare('SELECT * FROM collaborators WHERE code_hash=? AND joined IS NULL AND revoked IS NULL AND invite_expires>? AND code_expires>?').get(codeHash(code),now(),now()):db.prepare('SELECT * FROM collaborators WHERE invite_hash=? AND joined IS NULL AND revoked IS NULL AND invite_expires>?').get(hash(token),now());
   if(!c)throw new HostError('Convite inválido, utilizado, expirado ou revogado.',403);const s=get(c.session_id);if(s.state!=='active')throw new HostError('Sessão encerrada.',403);
   const access=secret(),ts=now(),expires=deadline(24);name=name.trim();
   db.prepare('UPDATE collaborators SET invite_hash=NULL,code_hash=NULL,token_hash=?,name=?,joined=?,access_expires=? WHERE id=?').run(hash(access),name,ts,expires,c.id);
   audit(s.id,s.revision,'arbiter-join',name,c.id);return {token:access,expires,id:c.id,name};});}
 function authenticated(token){if(typeof token!=='string'||!tokenPattern.test(token))throw new HostError('Acesso inválido, expirado ou revogado.',403);
  const c=db.prepare('SELECT * FROM collaborators WHERE token_hash=? AND revoked IS NULL AND access_expires>?').get(hash(token),now());if(!c)throw new HostError('Acesso inválido, expirado ou revogado.',403);
  const s=get(c.session_id);if(s.state!=='active')throw new HostError('Sessão encerrada.',403);return {c,s};}
 const allowedTable=(c,g)=>!!g?.black&&Number.isSafeInteger(Number(g.table))&&(c.first_table===null||Number(g.table)>=c.first_table&&Number(g.table)<=c.last_table);
 function arbiterView(token){const {c,s}=authenticated(token),p=editableProjection(s),permissions=P.read(c,s.kind);p.games=p.games.filter(g=>allowedTable(c,g)).map(g=>{if(!permissions.includes('advance'))delete g.advanceChoices;return g;});return {revision:s.revision,...p,...(permissions.some(k=>['incident','resolveIncident'].includes(k))?incidents(s):{}),member:{id:c.id,name:c.name,firstTable:c.first_table,lastTable:c.last_table,expires:c.access_expires,permissions}};}
 function arbiterCommand(token,revision,cmd,operationId){return tx(()=>{const {c,s}=authenticated(token),r=receipt(s,'arbiter:'+c.id,revision,cmd,operationId);if(r?.old)return finishReceipt(s,r,arbiterView(token));checkCommand(s,revision,cmd);
  const perms=P.read(c,s.kind),has=p=>perms.includes(p),deny=()=>{throw new HostError('Operação não autorizada pelas permissões do árbitro (por padrão, somente resultados pendentes).',403);};
  const p=projection(JSON.parse(s.payload),s.kind);let clean,detail;
  if(!cmd||!['result','advance','review','reopen','generate','incident','resolveIncident'].includes(cmd.type))deny();
  if(cmd.type==='result'||cmd.type==='advance'){
   if(cmd.type==='result'&&!has('result')&&!has('correct')||cmd.type==='advance'&&!has('advance'))deny();
   if(!Number.isSafeInteger(cmd.game)||cmd.game<0||(s.kind==='team'?(!Number.isSafeInteger(cmd.board)||cmd.board<0):cmd.board!==undefined))throw new HostError('Mesa ou tabuleiro inválido.');
   const g=p.games.find(g=>g.game===cmd.game&&(s.kind==='individual'||g.board===cmd.board));
   if(cmd.round!==p.round||!allowedTable(c,g))throw new HostError('Mesa ou rodada não autorizada.',403);
   if(p.reviewed)throw new HostError('Rodada conferida e protegida. Reabra a conferência antes de alterar.',409);
   if(cmd.type==='result'){
    if(g.result&&!has('correct'))throw new HostError('Resultado já registrado; solicite correção ao organizador.',409);
    if(!g.result&&!has('result')||cmd.confirm===true&&!has('correct'))deny();
    if(g.result&&cmd.confirm!==true)throw new HostError('Confirme a correção do resultado.',409);
    clean={type:'result',round:cmd.round,game:cmd.game,board:cmd.board,result:cmd.result,confirm:!!g.result};
    detail=`Rodada ${p.round} · Mesa ${g.table} · ${g.result??'Pendente'} → ${clean.result}`;
   }else{
    if(s.kind!=='individual'||g.advance&&!has('correct')||cmd.confirm===true&&!has('correct'))deny();
    if(g.advance&&cmd.confirm!==true)throw new HostError('Confirme a correção do avanço.',409);
    clean={type:'advance',round:cmd.round,game:cmd.game,advance:cmd.advance,confirm:!!g.advance};detail=`Rodada ${p.round} · Mesa ${g.table} · avanço: ${g.advanceChoices?.find(x=>x.id===cmd.advance)?.name??'inválido'}`;
   }
  }else if(['incident','resolveIncident'].includes(cmd.type)){
   if(c.first_table!==null||s.kind!=='individual'||!has(cmd.type))deny();
   clean=cmd.type==='incident'?{type:cmd.type,category:cmd.category,round:cmd.round,description:cmd.description}:{type:cmd.type,id:cmd.id,resolution:cmd.resolution,reopen:cmd.reopen};
  }else{
   if(c.first_table!==null||!has(cmd.type))deny();
   if(cmd.type!=='generate'&&(s.kind!=='individual'||cmd.round!==p.round))deny();
   clean={type:cmd.type,round:cmd.round,reason:cmd.reason};detail=cmd.type==='reopen'?`Rodada ${p.round} · Motivo: ${cmd.reason}`:`Rodada ${p.round}`;
  }
  const actor=`${c.name} (Árbitro ${c.id.slice(0,8)})`;
  const updated=apply(JSON.parse(s.payload),s.kind,clean,actor);
  db.prepare('UPDATE sessions SET payload=?,revision=revision+1,updated=? WHERE id=?').run(JSON.stringify(updated),now(),s.id);
  recordRevision(s,clean);audit(s.id,s.revision+1,'arbiter-'+cmd.type,c.name,c.id,detail??commandDetail(s,clean,updated));return finishReceipt(s,r,arbiterView(token));});}
 function updateMember(id,revision,memberId,firstTable,lastTable,permissions){return tx(()=>{const s=get(id);check(s,revision);const c=db.prepare('SELECT * FROM collaborators WHERE id=? AND session_id=? AND revoked IS NULL').get(memberId,id);if(!c)throw new HostError('Convite ou colaborador não encontrado.',404);
  if((c.joined?c.access_expires:c.invite_expires)<=now())throw new HostError('Acesso expirado. Crie um novo convite.',409);
  const perms=P.scope(firstTable,lastTable,permissions,s.kind),previous={firstTable:c.first_table,lastTable:c.last_table,permissions:P.read(c,s.kind)};
  db.prepare('UPDATE collaborators SET first_table=?,last_table=?,permissions=? WHERE id=?').run(firstTable,lastTable,JSON.stringify(perms),memberId);
  db.prepare('UPDATE sessions SET revision=revision+1,updated=? WHERE id=?').run(now(),id);audit(id,revision+1,'member-update','Organizador (Host)',null,JSON.stringify({id:memberId,previous,next:{firstTable,lastTable,permissions:perms}}));return summary(get(id));});}
 function revoke(id,revision,memberId){return tx(()=>{const s=get(id);check(s,revision);const c=db.prepare('SELECT * FROM collaborators WHERE id=? AND session_id=? AND revoked IS NULL').get(memberId,id);if(!c)throw new HostError('Convite ou colaborador não encontrado.',404);
  db.prepare('UPDATE collaborators SET revoked=?,invite_hash=NULL,code_hash=NULL,token_hash=NULL WHERE id=?').run(now(),memberId);
  db.prepare('UPDATE sessions SET revision=revision+1,updated=? WHERE id=?').run(now(),id);audit(id,revision+1,'invite-revoke','Organizador (Host)',null,memberId);return summary(get(id));});}
 function eventSession(role,token){
  if(typeof token!=='string')throw new HostError('Acesso inválido, expirado ou revogado.',403);
  let row;if(role==='viewer'){
   if(/^[A-Za-z0-9_-]{32}$/.test(token))row=db.prepare("SELECT id FROM sessions WHERE viewer_hash=? AND state='active'").get(hash(token));
   else if(tokenPattern.test(token))row=db.prepare("SELECT s.id FROM sessions s JOIN viewer_access a ON s.id=a.session_id WHERE a.token_hash=? AND a.expires>? AND s.state='active' AND s.viewer_hash IS NOT NULL").get(hash(token),now());
  }else if(role==='arbiter'&&tokenPattern.test(token))row=db.prepare("SELECT s.id FROM sessions s JOIN collaborators c ON s.id=c.session_id WHERE c.token_hash=? AND c.revoked IS NULL AND c.access_expires>? AND s.state='active'").get(hash(token),now());
  if(!row)throw new HostError('Acesso inválido, expirado ou revogado.',403);return row.id;
 }
 return {subscribe,eventSession,importRequest,command,close,auditHistory,exportReturn,exportData,viewer,viewerJoin,view,invite,join,arbiterView,arbiterCommand,updateMember,revoke,get:id=>({...summary(get(id)),...incidents(get(id)),members:members(id),audit:db.prepare('SELECT revision,at,action,actor,actor_id AS actorId,detail FROM audit WHERE session_id=? ORDER BY id DESC LIMIT 100').all(id)}),list:()=>db.prepare('SELECT * FROM sessions ORDER BY created DESC').all().map(summary),stop:()=>{if(stopped)return;stopped=true;listeners.clear();db.close();}};
 }catch(e){db.close();throw e;}
}
module.exports={openStore,HostError};

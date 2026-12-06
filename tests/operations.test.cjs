'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite'),{openStore}=require('../server/database'),{createServer}=require('../server/http'),{F}=require('../server/core');
const fixture=()=>({events:[{id:'e1',name:'Copa',format:'swiss',firstWhite:true,byePoints:1,tie:'bh',k:20,limit:2,players:Array.from({length:12},(_,i)=>({id:'p'+i,name:'Jogador '+i,seed:i+1,elo:1500,club:'',active:true})),rounds:[]}],registry:[],teamEvents:[{id:'t1',name:'Equipes',format:'rr',boards:2,limit:1,rounds:[],teams:[0,1].map(i=>({id:'t'+i,name:'Equipe '+i,captain:'',members:[0,1].map(j=>({id:'m'+i+j,name:'Pessoa '+i+j}))}))}],meetings:[]});
async function setup(t,kind='individual'){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ck-integrity-')),file=path.join(dir,'test.db');let store=openStore(file);t.after(()=>{store.stop();fs.rmSync(dir,{recursive:true,force:true});});const request=await F.createRequest(fixture(),kind,kind==='individual'?'e1':'t1'),s=await store.importRequest(F.serialize(request));store.command(s.id,0,{type:'generate'});return {file,id:s.id,get store(){return store;},restart(){store.stop();store=openStore(file);}};}
const result=(s,g,value='1-0',confirm=false)=>({type:'result',round:s.round,game:g.game,board:g.board,gameRevision:g.gameRevision,result:value,confirm});
function join(store,id,perms=['result'],first=null,last=null){const i=store.invite(id,store.get(id).revision,first,last,perms);return store.join(i.token,'Árbitro');}
const oid=()=>require('node:crypto').randomBytes(16).toString('hex');
test('reenvio de resultado após gravação não repete revisão, auditoria nem SSE; retorna estado atual',async t=>{
 const env=await setup(t),id=env.id;let store=env.store;const a=join(store,id),v=store.arbiterView(a.token),cmd=result(v,v.games[0]),op=oid();let events=0;store.subscribe(()=>events++);
 const first=store.arbiterCommand(a.token,v.revision,cmd,op);assert.deepEqual(first.operation,{id:op,appliedRevision:first.revision,replayed:false});assert.equal(events,1);
 const next=store.command(id,first.revision,result(first,first.games[1],'0-1'),oid());assert.equal(events,2);
 const repeat=store.arbiterCommand(a.token,v.revision,cmd,op);assert.equal(repeat.revision,next.revision);assert.equal(repeat.games[1].result,'0-1');assert.deepEqual(repeat.operation,{id:op,appliedRevision:first.revision,replayed:true});assert.equal(events,2);
 assert.equal(store.get(id).audit.filter(x=>x.action==='arbiter-result').length,1);
 env.restart();store=env.store;assert.equal(store.arbiterCommand(a.token,v.revision,cmd,op).operation.replayed,true);
});
test('ID não aceita mudança de conteúdo ou revisão; falha não reserva ID; chave inválida rejeitada',async t=>{
 const {store,id}=await setup(t),v=store.get(id),cmd=result(v,v.games[0]),op=oid();assert.throws(()=>store.command(id,v.revision,cmd,'bad'),/Identificador/);assert.throws(()=>store.command(id,v.revision,{...cmd,result:'inválido'},op));
 const first=store.command(id,v.revision,cmd,op);assert.equal(first.operation.replayed,false);assert.throws(()=>store.command(id,v.revision,{...cmd,result:'0-1'},op),e=>e.status===409);assert.throws(()=>store.command(id,first.revision,cmd,op),e=>e.status===409);
 const reordered=Object.fromEntries(Object.entries(cmd).reverse());assert.equal(store.command(id,v.revision,reordered,op).operation.replayed,true);assert.equal(store.get(id).revision,first.revision);
});
test('operações de geração e ocorrência não se repetem após perda de resposta',async t=>{
 const {store,id}=await setup(t);let s=store.get(id);const a=join(store,id,['incident','generate','result']);let v=store.arbiterView(a.token);const cmd={type:'incident',category:'other',round:1,description:'Teste de ocorrência'},op=oid();let first=store.arbiterCommand(a.token,v.revision,cmd,op);assert.equal(store.arbiterCommand(a.token,v.revision,cmd,op).incidents.length,1);
 s=store.get(id);for(const g of s.games)s=store.command(id,s.revision,result(s,g));const gen=oid(),before=s.revision;first=store.command(id,before,{type:'generate'},gen);assert.equal(first.round,2);assert.equal(store.command(id,before,{type:'generate'},gen).round,2);assert.equal(store.get(id).revision,first.revision);
});
test('comprovante pertence ao ator e sessão, não autoriza acesso revogado ou edição sem permissão',async t=>{
 const {store,id}=await setup(t),a=join(store,id),b=join(store,id,[]),v=store.arbiterView(a.token),cmd=result(v,v.games[0]),op=oid();const first=store.arbiterCommand(a.token,v.revision,cmd,op);assert.throws(()=>store.arbiterCommand(b.token,v.revision,cmd,op),e=>e.status===409||e.status===403);
 let s=store.get(id);store.updateMember(id,s.revision,a.id,null,null,[]);const replay=store.arbiterCommand(a.token,v.revision,cmd,op);assert.deepEqual(replay.member.permissions,[]);assert.equal(replay.operation.appliedRevision,first.revision);assert.throws(()=>store.arbiterCommand(a.token,replay.revision,result(replay,replay.games[1]),oid()),e=>e.status===403);
 store.revoke(id,store.get(id).revision,a.id);assert.throws(()=>store.arbiterCommand(a.token,v.revision,cmd,op),e=>e.status===403);
});
test('HTTP real: envios duplicados concorrentes devolvem um único commit',async t=>{
 const {store,id}=await setup(t),a=join(store,id),v=store.arbiterView(a.token),op=oid(),cmd=result(v,v.games[0]);const server=createServer(store,{admin:false});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections();}));const base='http://127.0.0.1:'+server.address().port,post=()=>fetch(base+'/api/v1/arbiter/command',{method:'POST',headers:{Origin:base,Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({revision:v.revision,command:cmd,operationId:op})});const replies=await Promise.all([post(),post()]);assert.deepEqual(replies.map(r=>r.status),[200,200]);const data=await Promise.all(replies.map(r=>r.json()));assert.deepEqual(data.map(x=>x.operation.replayed).sort(),[false,true]);assert.equal(store.get(id).revision,v.revision+1);
});
test('migração aditiva da tabela de comprovantes mantém campeonatos e revisões',async t=>{
 const env=await setup(t),id=env.id;let s=env.store.get(id);s=env.store.command(id,s.revision,result(s,s.games[0]));const db=new DatabaseSync(env.file);db.exec('DROP TABLE operation_receipts');db.close();env.restart();const next=env.store.get(id);assert.equal(next.games[0].result,'1-0');assert.equal(next.revision,s.revision);assert.equal(env.store.command(id,next.revision,result(next,next.games[1]),oid()).operation.replayed,false);
});
test('cliente conserva corpo e ID após falha, rejeita novo comando e valida comprovante',async()=>{
 const vm=require('node:vm'),src=fs.readFileSync(path.join(__dirname,'../frontend/common.js'),'utf8');const ctx=vm.createContext({crypto:require('node:crypto').webcrypto,document:{getElementById:()=>null},window:{},Uint8Array});vm.runInContext(src,ctx);const factory=vm.runInContext('createCommandSender',ctx);const bodies=[];let attempts=0;const sender=factory({send:async(p,b)=>{bodies.push([p,b]);attempts++;if(attempts===1)throw Error('Conexão perdida');if(attempts===2)return {operation:{id:'wrong'}};return {operation:{id:JSON.parse(b).operationId,appliedRevision:3,replayed:true}};}});
 await assert.rejects(sender.submit('/arbiter/command',2,{type:'result'}),/Confirmação/);assert.equal(sender.hasPending(),true);assert.throws(()=>sender.submit('/arbiter/command',2,{type:'generate'}),/pendente/);await assert.rejects(sender.retry(),/Confirmação/);assert.equal((await sender.retry()).operation.replayed,true);assert.equal(sender.hasPending(),false);assert.deepEqual(bodies,[bodies[0],bodies[0],bodies[0]]);assert.match(JSON.parse(bodies[0][1]).operationId,/^[a-f0-9]{32}$/);
});

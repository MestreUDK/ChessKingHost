'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {openStore}=require('../server/database'),{createServer}=require('../server/http'),{F}=require('../server/core');
const fixture=()=>({events:[{id:'e1',name:'Copa',format:'swiss',firstWhite:true,byePoints:1,tie:'bh',k:20,limit:2,players:Array.from({length:4},(_,i)=>({id:'p'+i,name:'Jogador '+i,seed:i+1,elo:1500,club:'',active:true})),rounds:[]}],registry:[],teamEvents:[{id:'t1',name:'Equipes',format:'rr',boards:2,limit:1,rounds:[],teams:[0,1].map(i=>({id:'t'+i,name:'Equipe '+i,captain:'',members:[0,1].map(j=>({id:'m'+i+j,name:'Pessoa '+i+j}))}))}],meetings:[]});
async function setup(t,kind='individual'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ck-collab-')),file=path.join(dir,'test.db');let store=openStore(file);t.after(()=>{store.stop();fs.rmSync(dir,{recursive:true,force:true});});
 const data=fixture(),request=await F.createRequest(data,kind,kind==='individual'?'e1':'t1'),s=await store.importRequest(F.serialize(request));store.command(s.id,0,{type:'generate'});
 return {file,data,request,id:s.id,get store(){return store;},restart(){store.stop();store=openStore(file);}};}
const cmd=(g,round=1,result='1-0')=>({type:'result',round,game:g.game,board:g.board,result});
function join(store,id,first=null,last=null,name='Prof. Carlos'){const invite=store.invite(id,store.get(id).revision,first,last);return {invite,member:store.join(invite.token,name)};}
test('convite único, nome personalizado, credencial distinta, sem vazamento de chaves, recuperação após reinício',async t=>{const env=await setup(t),{store,id}=env;const {invite,member}=join(store,id,1,1,'  Carlos  ');assert.equal(member.name,'Carlos');assert.notEqual(invite.token,member.token);assert.equal(member.token.length,43);assert.throws(()=>store.join(invite.token,'Outro'),/utilizado/);assert.throws(()=>store.arbiterView(invite.token),/inválido/);assert.throws(()=>store.view(member.token),/inválida/);const m=store.get(id).members[0];assert.equal(m.status,'joined');assert.equal(m.name,'Carlos');assert(!JSON.stringify(store.get(id)).includes(member.token));assert(!JSON.stringify(store.list()).includes(invite.token));env.restart();assert.equal(env.store.arbiterView(member.token).member.name,'Carlos');});
test('mesas limitadas, resultados pendentes, conflitos, autor identificado e retorno compatível',async t=>{const {store,id,data,request}=await setup(t);const a=join(store,id,1,1,'Mesmo nome').member,b=join(store,id,2,2,'Mesmo nome').member;assert.notEqual(a.id,b.id);const va=store.arbiterView(a.token),vb=store.arbiterView(b.token);assert.equal(va.games.length,1);assert.equal(vb.games.length,1);assert.throws(()=>store.arbiterCommand(a.token,va.revision,cmd(vb.games[0])),/não autorizada/);assert.throws(()=>store.arbiterCommand(a.token,va.revision,{type:'generate'}),/pendentes/);assert.throws(()=>store.arbiterCommand(a.token,va.revision,{...cmd(va.games[0]),confirm:true}),/pendentes/);assert.throws(()=>store.arbiterCommand(a.token,va.revision,cmd(va.games[0],2)),/não autorizada/);const next=store.arbiterCommand(a.token,va.revision,cmd(va.games[0]));assert.equal(next.games[0].result,'1-0');assert.throws(()=>store.arbiterCommand(b.token,vb.revision,cmd(vb.games[0])),/desatualizada/);assert.throws(()=>store.arbiterCommand(a.token,next.revision,cmd(va.games[0],1,'0-1')),/já registrado/);const current=store.arbiterView(b.token);store.arbiterCommand(b.token,current.revision,cmd(current.games[0],1,'½-½'));let s=store.get(id);assert.equal(s.audit.filter(x=>x.action==='arbiter-result').length,2);assert.equal(s.audit.find(x=>x.action==='arbiter-result').actorId,b.id);store.command(id,s.revision,{type:'review',round:1});s=store.get(id);assert(s.reviewed);store.close(id,s.revision);const ret=F.parse(await store.exportReturn(id)),plan=await F.planReturn(data,ret,F.receipt(request));assert.equal(plan.db.events[0].rounds[0].games[0].result,'1-0');assert(plan.db.events[0].arbitration.log.some(x=>x.operator.includes(a.id.slice(0,8))));assert.throws(()=>store.arbiterView(a.token),/revogado/);});
test('coletivo: restrição de tabuleiro, gravação e conferência dos pontos',async t=>{const {store,id}=await setup(t,'team'),a=join(store,id,2,2).member,v=store.arbiterView(a.token);assert.equal(v.games.length,1);assert.equal(v.games[0].board,1);assert.throws(()=>store.arbiterCommand(a.token,v.revision,{...cmd(v.games[0]),board:0}),/não autorizada/);assert.throws(()=>store.arbiterCommand(a.token,v.revision,{...cmd(v.games[0]),board:undefined}),/inválido/);store.arbiterCommand(a.token,v.revision,cmd(v.games[0]));let s=store.get(id);assert.equal(s.games[1].result,'1-0');store.command(id,s.revision,cmd(s.games[0]));s=store.get(id);assert.equal(s.standings.reduce((n,x)=>n+x.boards,0),2);});
test('expiração, revogação pendente e ativa, validação de escopo e nome',async t=>{const {store,id,file}=await setup(t);assert.throws(()=>store.invite(id,1,0,1),/Intervalo/);assert.throws(()=>store.invite(id,1,1,null),/Intervalo/);const a=store.invite(id,1);assert.throws(()=>store.join(a.token,' '),/nome/);store.revoke(id,2,a.id);assert.throws(()=>store.join(a.token,'A'),/revogado/);const b=join(store,id);store.revoke(id,store.get(id).revision,b.member.id);assert.throws(()=>store.arbiterView(b.member.token),/revogado/);const c=store.invite(id,store.get(id).revision),d=join(store,id);const db=new DatabaseSync(file);db.prepare('UPDATE collaborators SET invite_expires=? WHERE id=?').run('2000-01-01T00:00:00.000Z',c.id);db.prepare('UPDATE collaborators SET access_expires=? WHERE id=?').run('2000-01-01T00:00:00.000Z',d.member.id);db.close();assert.throws(()=>store.join(c.token,'A'),/expirado/);assert.throws(()=>store.arbiterView(d.member.token),/expirado/);assert.equal(store.get(id).members.filter(x=>x.status==='expired').length,2);});
test('HTTP real: convite, dois clientes, origens, escopo, bloqueio administrativo e limite de tentativas',async t=>{const {store,id}=await setup(t),a=createServer(store,{lanPort:8081}),b=createServer(store,{admin:false});await Promise.all([a,b].map(s=>new Promise(r=>s.listen(0,'127.0.0.1',r))));t.after(()=>Promise.all([a,b].map(s=>new Promise(r=>s.close(r)))));const admin='http://127.0.0.1:'+a.address().port,lan='http://127.0.0.1:'+b.address().port;
 const url=(base,p)=>base+'/api/v1'+p,conf=await(await fetch(url(admin,'/config'))).json(),post=(base,p,data,extra={})=>fetch(url(base,p),{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...extra},body:JSON.stringify(data)});
 const h={'X-ChessKing-CSRF':conf.csrf},p='/sessions/'+id;let r=await post(admin,p+'/invite',{revision:1,firstTable:1,lastTable:1},h);assert.equal(r.status,200);const i=await r.json();assert.equal((await post(lan,'/join',{token:i.token,name:'Ana'},{Origin:'http://evil.test'})).status,403);r=await post(lan,'/join',{token:i.token,name:'Ana'});assert.equal(r.status,201);const m=await r.json(),auth={Authorization:'Bearer '+m.token};assert.equal((await post(lan,'/join',{token:i.token,name:'Outra'})).status,403);r=await fetch(url(lan,'/arbiter'),{headers:auth});assert.equal(r.status,200);const v=await r.json();assert.equal(v.games.length,1);assert.equal((await post(lan,'/arbiter/command',{revision:v.revision,command:cmd(v.games[0])},{...auth,Origin:'http://evil.test'})).status,403);assert.equal((await post(lan,p+'/command',{revision:v.revision,command:{type:'generate'}},auth)).status,403);assert.equal((await post(lan,'/arbiter/command',{revision:v.revision,command:cmd(v.games[0])},auth)).status,200);assert.equal(store.get(id).games[0].result,'1-0');assert.equal((await fetch(url(lan,'/config'),{headers:auth})).status,403);assert.equal((await fetch(lan+'/arbiter')).status,200);assert.equal((await fetch(lan+'/app.js')).status,403);assert.equal((await fetch(admin+'/arbiter')).status,404);assert.equal((await post(admin,p+'/revoke',{revision:store.get(id).revision,memberId:m.id},h)).status,200);assert.equal((await fetch(url(lan,'/arbiter'),{headers:auth})).status,403);for(let j=0;j<8;j++)assert.equal((await post(lan,'/join',{token:'bad',name:'X'})).status,403);assert.equal((await post(lan,'/join',{token:'bad',name:'X'})).status,429);});
test('migração do banco anterior conserva sessões e histórico',async t=>{const env=await setup(t),{id,file}=env;const db=new DatabaseSync(file);db.exec('DROP TABLE collaborators; ALTER TABLE audit DROP COLUMN actor; ALTER TABLE audit DROP COLUMN actor_id; ALTER TABLE audit DROP COLUMN detail;');db.close();env.restart();assert.equal(env.store.get(id).round,1);assert.equal(env.store.get(id).audit.length,2);assert.equal(env.store.get(id).audit[0].actor,'Organizador (Host)');assert.equal(env.store.get(id).members.length,0);assert(join(env.store,id).member.token);});

test('permissões personalizadas: conferência e reabertura explícitas, correção protegida e autoria no Core',async t=>{
 const {store,id,data,request}=await setup(t);const i=store.invite(id,1,null,null,['result','correct','review','reopen','generate']);const a=store.join(i.token,'Árbitra Ana');let v=store.arbiterView(a.token);
 assert.deepEqual(v.member.permissions,['result','correct','review','reopen','generate']);
 assert.throws(()=>store.arbiterCommand(a.token,v.revision,{type:'review',round:1}),/Conclua/);
 for(const g of v.games)v=store.arbiterCommand(a.token,v.revision,cmd(g));
 v=store.arbiterCommand(a.token,v.revision,{type:'review',round:1});assert(v.reviewed);
 assert.throws(()=>store.arbiterCommand(a.token,v.revision,{...cmd(v.games[0],1,'0-1'),confirm:true}),/protegida/);
 assert.throws(()=>store.arbiterCommand(a.token,v.revision,{type:'reopen',round:1,reason:''}),/motivo/);
 v=store.arbiterCommand(a.token,v.revision,{type:'reopen',round:1,reason:'Resultado anotado incorretamente'});assert(!v.reviewed);
 assert.throws(()=>store.arbiterCommand(a.token,v.revision,cmd(v.games[0],1,'0-1')),/Confirme/);
 v=store.arbiterCommand(a.token,v.revision,{...cmd(v.games[0],1,'0-1'),confirm:true});assert.equal(v.games[0].result,'0-1');
 v=store.arbiterCommand(a.token,v.revision,{type:'review',round:1});assert(v.reviewed);
 v=store.arbiterCommand(a.token,v.revision,{type:'generate'});assert.equal(v.round,2);
 const s=store.get(id);assert(s.audit.some(x=>x.action==='arbiter-reopen'&&x.actorId===a.id&&x.detail.includes('incorretamente')));store.close(id,s.revision);
 const ret=F.parse(await store.exportReturn(id)),plan=await F.planReturn(data,ret,F.receipt(request));assert.equal(plan.db.events[0].rounds[0].games[0].result,'0-1');assert.match(plan.db.events[0].arbitration.reviews[1].operator,/Árbitra Ana/);
});

test('gestão de acesso: editar convite pendente e credencial ativa, negar comando desatualizado, preservar token e revogação',async t=>{
 const env=await setup(t),{store,id}=env;const i=store.invite(id,1,1,1,[]);assert.throws(()=>store.updateMember(id,2,i.id,1,1,['review']),/todas as mesas/);
 store.updateMember(id,2,i.id,1,2,['result']);const a=store.join(i.token,'Ana');let v=store.arbiterView(a.token);assert.equal(v.games.length,2);
 store.updateMember(id,v.revision,a.id,2,2,[]);assert.throws(()=>store.arbiterCommand(a.token,v.revision,cmd(v.games[0])),/desatualizada/);v=store.arbiterView(a.token);assert.equal(v.games.length,1);assert.deepEqual(v.member.permissions,[]);
 assert.throws(()=>store.arbiterCommand(a.token,v.revision,cmd(v.games[0])),/não autorizada/);
 store.updateMember(id,v.revision,a.id,2,2,['correct']);v=store.arbiterView(a.token);assert.throws(()=>store.arbiterCommand(a.token,v.revision,cmd(v.games[0])),/não autorizada/);
 store.command(id,v.revision,cmd(v.games[0]));v=store.arbiterView(a.token);v=store.arbiterCommand(a.token,v.revision,{...cmd(v.games[0],1,'0-1'),confirm:true});assert.equal(v.games[0].result,'0-1');
 env.restart();v=env.store.arbiterView(a.token);assert.deepEqual(v.member.permissions,['correct']);assert.equal(v.member.firstTable,2);env.store.revoke(id,v.revision,a.id);assert.throws(()=>env.store.updateMember(id,v.revision+1,a.id,null,null,['result']),/não encontrado/);
});

test('validação de privilégios, escopo global, competições coletivas e migração de credenciais v0.2.0',async t=>{
 const env=await setup(t),{store,id,file}=env;for(const bad of [null,'result',['admin'],['result','result']])assert.throws(()=>store.invite(id,1,null,null,bad),/Permissões inválidas/);
 assert.throws(()=>store.invite(id,1,1,2,['generate']),/todas as mesas/);
 const a=join(store,id).member;const db=new DatabaseSync(file);db.exec('ALTER TABLE collaborators DROP COLUMN permissions');db.close();env.restart();assert.deepEqual(env.store.arbiterView(a.token).member.permissions,['result']);assert.equal(env.store.get(id).members[0].status,'joined');
 const team=await setup(t,'team');assert.throws(()=>team.store.invite(team.id,1,null,null,['review']),/individuais/);assert.throws(()=>team.store.invite(team.id,1,null,null,['advance']),/individuais/);
 const m=team.store.join(team.store.invite(team.id,1,1,1,['result','correct']).token,'Equipe').token;let v=team.store.arbiterView(m);v=team.store.arbiterCommand(m,v.revision,cmd(v.games[0]));v=team.store.arbiterCommand(m,v.revision,{...cmd(v.games[0],1,'0-1'),confirm:true});assert.equal(v.games[0].result,'0-1');
});

test('HTTP: somente organizador pode modificar permissões; mudanças valem sem novo ingresso',async t=>{
 const {store,id}=await setup(t),a=createServer(store,{lanPort:8081}),b=createServer(store,{admin:false});await Promise.all([a,b].map(s=>new Promise(r=>s.listen(0,'127.0.0.1',r))));t.after(()=>Promise.all([a,b].map(s=>new Promise(r=>s.close(r)))));
 const admin='http://127.0.0.1:'+a.address().port,lan='http://127.0.0.1:'+b.address().port,p='/api/v1/sessions/'+id,csrf=(await(await fetch(admin+'/api/v1/config')).json()).csrf;
 const post=(base,path,data,headers={})=>fetch(base+path,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
 const h={'X-ChessKing-CSRF':csrf};const i=await(await post(admin,p+'/invite',{revision:1,firstTable:null,lastTable:null,permissions:[]},h)).json();const m=await(await post(lan,'/api/v1/join',{token:i.token,name:'Ana'})).json();const auth={Authorization:'Bearer '+m.token};const v=await(await fetch(lan+'/api/v1/arbiter',{headers:auth})).json();const data={revision:v.revision,memberId:m.id,firstTable:null,lastTable:null,permissions:['result']};
 assert.equal((await post(lan,p+'/member',data,auth)).status,403);assert.equal((await post(admin,p+'/member',data)).status,403);assert.equal((await post(admin,p+'/member',data,h)).status,200);const next=await(await fetch(lan+'/api/v1/arbiter',{headers:auth})).json();assert.deepEqual(next.member.permissions,['result']);assert.equal((await post(lan,'/api/v1/arbiter/command',{revision:next.revision,command:cmd(next.games[0])},auth)).status,200);
});

test('eliminatórias: avanço delegado, correção independente e confirmação',async t=>{
 const {store}=await setup(t);const d=fixture();d.events[0].id='ko1';d.events[0].format='ko';const s=await store.importRequest(F.serialize(await F.createRequest(d,'individual','ko1')));store.command(s.id,0,{type:'generate'});const a=store.join(store.invite(s.id,1,1,1,['result','advance']).token,'Ana');let v=store.arbiterView(a.token);v=store.arbiterCommand(a.token,v.revision,cmd(v.games[0],1,'½-½'));const g=v.games[0],op={type:'advance',round:1,game:g.game,advance:g.advanceChoices[0].id};v=store.arbiterCommand(a.token,v.revision,op);assert(v.games[0].advance);assert.throws(()=>store.arbiterCommand(a.token,v.revision,{...op,advance:g.advanceChoices[1].id,confirm:true}),/não autorizada/);store.updateMember(s.id,v.revision,a.id,1,1,['advance','correct']);v=store.arbiterView(a.token);v=store.arbiterCommand(a.token,v.revision,{...op,advance:g.advanceChoices[1].id,confirm:true});assert.equal(v.games[0].advance,g.advanceChoices[1].name);
});

test('código curto: formato, normalização, escopo e uso único compartilhado com o link longo',async t=>{
 const env=await setup(t),{store,id,file}=env;
 const i=store.invite(id,1,1,1,['result']);assert.match(i.code,/^CK-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);assert(Date.parse(i.codeExpires)<Date.parse(i.expires));
 const other=store.invite(id,2);assert.notEqual(other.code,i.code);assert(!JSON.stringify(store.get(id)).includes(i.code));assert(!JSON.stringify(store.list()).includes(i.code));
 const db=new DatabaseSync(file);const raw=db.prepare('SELECT * FROM collaborators WHERE id=?').get(i.id);assert.equal(raw.code_hash.length,64);assert(!JSON.stringify(raw).includes(i.code));db.close();
 env.restart();const m=env.store.join(i.code.toLowerCase().replace(/-(?=[^-]+$)/,''),'Ana');assert.equal(env.store.arbiterView(m.token).games.length,1);assert.throws(()=>env.store.join(i.token,'B'),/utilizado/);assert.throws(()=>env.store.join(i.code,'B'),/utilizado/);assert.throws(()=>env.store.arbiterView(i.code),/inválido/);
 env.store.join(other.token,'Carlos');assert.throws(()=>env.store.join(other.code,'B'),/utilizado/);
});
test('código curto: expiração independente, revogação e fechamento',async t=>{
 const {store,id,file}=await setup(t),a=store.invite(id,1),b=store.invite(id,2),c=store.invite(id,3);const db=new DatabaseSync(file);db.prepare('UPDATE collaborators SET code_expires=? WHERE id=?').run('2000-01-01T00:00:00.000Z',a.id);db.close();
 assert.throws(()=>store.join(a.code,'Ana'),/expirado/);assert(store.join(a.token,'Ana').token);store.revoke(id,4,b.id);assert.throws(()=>store.join(b.code,'B'),/revogado/);store.close(id,5);assert.throws(()=>store.join(c.code,'C'),/revogado/);
});
test('migração v0.2.2 preserva convites longos pendentes e credenciais existentes',async t=>{
 const env=await setup(t),{store,id,file}=env;const a=store.invite(id,1),b=store.invite(id,2),m=store.join(b.token,'Carlos');const db=new DatabaseSync(file);db.exec('DROP INDEX collab_code_hash; ALTER TABLE collaborators DROP COLUMN code_hash; ALTER TABLE collaborators DROP COLUMN code_expires;');db.close();env.restart();assert.equal(env.store.arbiterView(m.token).member.name,'Carlos');assert(env.store.join(a.token,'Ana').token);assert(env.store.invite(id,3).code);
});
test('HTTP: QR offline, código curto aceito e resposta do convite exclusiva do organizador',async t=>{
 const {store,id}=await setup(t),a=createServer(store,{lanPort:8081}),b=createServer(store,{admin:false});await Promise.all([a,b].map(s=>new Promise(r=>s.listen(0,'127.0.0.1',r))));t.after(()=>Promise.all([a,b].map(s=>new Promise(r=>s.close(r)))));
 const admin='http://127.0.0.1:'+a.address().port,lan='http://127.0.0.1:'+b.address().port,p='/api/v1/sessions/'+id,csrf=(await(await fetch(admin+'/api/v1/config')).json()).csrf;
 const post=(base,path,data,headers={})=>fetch(base+path,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
 assert.equal((await post(lan,p+'/invite',{revision:1})).status,403);const r=await(await post(admin,p+'/invite',{revision:1},{'X-ChessKing-CSRF':csrf})).json();assert(r.code);assert(Array.isArray(r.links));for(const l of r.links){assert.equal(l.url,l.base+'/arbiter#'+r.token);assert.deepEqual(l.matrix,require('../server/qr').matrix(l.url));assert(l.matrix.every(row=>row.length===l.matrix.length&&/^[01]+$/.test(row)));}
 const join=await post(lan,'/api/v1/join',{token:r.code,name:'Ana'});assert.equal(join.status,201);assert.equal((await post(lan,'/api/v1/join',{token:r.token,name:'Outro'})).status,403);assert(!JSON.stringify(await(await fetch(admin+p)).json()).includes(r.code));
});
test('QR encoder: matriz quadrada com padrões de localização e URL ASCII longa',()=>{
 const m=require('../server/qr').matrix('http://192.168.123.234:8081/arbiter#'+'a'.repeat(43));assert(m.length>=29);assert(m.every(r=>r.length===m.length&&/^[01]+$/.test(r)));assert.equal(m[0].slice(0,7),'1111111');assert.equal(m[1].slice(0,7),'1000001');assert.equal(m[0].slice(-7),'1111111');assert.equal(m.at(-1).slice(0,7),'1111111');
});

test('ocorrências: permissões independentes, confidencialidade, revisão e retorno Core',async t=>{
 const env=await setup(t),{store,id,data,request}=env;
 assert.throws(()=>store.invite(id,1,1,1,['incident']),/todas as mesas/);
 const reporter=store.join(store.invite(id,1,null,null,['incident']).token,'Ana');
 const resolver=store.join(store.invite(id,2,null,null,['resolveIncident']).token,'Bruno');
 const regular=join(store,id).member;
 let v=store.arbiterView(reporter.token);const op={type:'incident',round:1,category:'conduct',description:'Registro privado de teste'};
 assert.throws(()=>store.arbiterCommand(regular.token,v.revision,op),/não autorizada/);
 assert.throws(()=>store.arbiterCommand(reporter.token,v.revision,{...op,round:999}),/Rodada inválida/);
 assert.throws(()=>store.arbiterCommand(reporter.token,v.revision,{...op,description:{bad:true}}),/descrição/);
 v=store.arbiterCommand(reporter.token,v.revision,op);const i=v.incidents[0];assert.equal(i.status,'open');assert.match(i.operator,/Ana/);
 assert.equal(store.arbiterView(regular.token).incidents,undefined);assert.equal(store.list()[0].incidents,undefined);
 const viewer=store.viewer(id,v.revision,true);assert.equal(store.view(viewer.token).incidents,undefined);assert.equal(store.view(viewer.token).audit,undefined);
 assert.throws(()=>store.arbiterCommand(resolver.token,v.revision,{type:'resolveIncident',id:i.id,reopen:false,resolution:'Decisão'}),/desatualizada/);
 v=store.arbiterView(resolver.token);const close={type:'resolveIncident',id:i.id,reopen:false,resolution:'Decisão'};
 assert.throws(()=>store.arbiterCommand(reporter.token,v.revision,close),/não autorizada/);
 assert.throws(()=>store.arbiterCommand(resolver.token,v.revision,{...close,resolution:' '}),/decisão/);
 v=store.arbiterCommand(resolver.token,v.revision,close);assert.equal(v.incidents[0].status,'closed');assert.match(v.incidents[0].resolvedBy,/Bruno/);
 assert.throws(()=>store.arbiterCommand(resolver.token,v.revision,close),/indisponível/);
 v=store.arbiterCommand(resolver.token,v.revision,{...close,reopen:true,resolution:'Recurso recebido'});assert.equal(v.incidents[0].status,'open');
 assert(store.get(id).audit.some(x=>x.actorId===reporter.id&&x.action==='arbiter-incident'&&x.detail.includes(i.id)));
 env.restart();const s=env.store.get(id);assert.equal(s.incidents[0].resolution,'Recurso recebido');env.store.close(id,s.revision);
 const ret=F.parse(await env.store.exportReturn(id)),plan=await F.planReturn(data,ret,F.receipt(request));assert.equal(plan.db.events[0].arbitration.incidents[0].id,i.id);assert.equal(plan.db.events[0].arbitration.incidents[0].status,'open');
});
test('ocorrências gerais, restrição coletiva, rodada conferida e auditoria de administrador',async t=>{
 const {store,id}=await setup(t);let s=store.get(id);for(const g of s.games)s=store.command(id,s.revision,cmd(g));s=store.command(id,s.revision,{type:'review',round:1});
 s=store.command(id,s.revision,{type:'incident',category:'appeal',round:null,description:'Recurso geral'});assert(s.reviewed);let full=store.get(id);assert.equal(full.incidents[0].round,null);assert(full.audit.find(x=>x.action==='result').detail.includes('1-0'));
 const inc=full.incidents[0];s=store.command(id,s.revision,{type:'resolveIncident',id:inc.id,reopen:false,resolution:'Indeferido'});assert(s.reviewed);assert.equal(store.get(id).incidents[0].status,'closed');
 const team=await setup(t,'team');assert.throws(()=>team.store.invite(team.id,1,null,null,['incident']),/individuais/);assert.throws(()=>team.store.command(team.id,1,{type:'incident',category:'other',round:null,description:'Teste'}),/individuais/);
});
test('histórico paginado e filtrado: inclui registros antigos, consulta isolada por sessão',async t=>{
 const {store,id}=await setup(t);let s=store.get(id);for(let i=0;i<105;i++)s=store.command(id,s.revision,{type:'incident',category:'other',round:null,description:'Ocorrencia '+i});
 const page=store.auditHistory(id,{action:'incident'});assert.equal(page.rows.length,100);assert(page.nextBefore);const older=store.auditHistory(id,{action:'incident',before:page.nextBefore});assert.equal(older.rows.length,5);assert.equal(older.nextBefore,null);assert(!older.rows.some(x=>page.rows.some(y=>y.id===x.id)));
 assert.equal(store.auditHistory(id,{query:'ocorrencia 104',action:'incident'}).rows.length,1);assert.equal(store.auditHistory(id,{query:"' OR 1=1 --"}).rows.length,0);assert.throws(()=>store.auditHistory(id,{before:0}),/Filtro/);
 const another=await setup(t,'team');assert.equal(another.store.auditHistory(another.id,{action:'incident'}).rows.length,0);
});
test('HTTP: ocorrências e auditoria privadas, sem privilégios de espectadores ou árbitro comum',async t=>{
 const {store,id}=await setup(t),a=createServer(store,{lanPort:8081}),b=createServer(store,{admin:false});await Promise.all([a,b].map(s=>new Promise(r=>s.listen(0,'127.0.0.1',r))));t.after(()=>Promise.all([a,b].map(s=>new Promise(r=>s.close(r)))));
 const admin='http://127.0.0.1:'+a.address().port,lan='http://127.0.0.1:'+b.address().port,p='/api/v1/sessions/'+id,csrf=(await(await fetch(admin+'/api/v1/config')).json()).csrf;
 const post=(base,path,data,headers={})=>fetch(base+path,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
 const h={'X-ChessKing-CSRF':csrf};const i=await(await post(admin,p+'/invite',{revision:1,permissions:['incident']},h)).json();const m=await(await post(lan,'/api/v1/join',{token:i.token,name:'Ana'})).json();const auth={Authorization:'Bearer '+m.token};let v=await(await fetch(lan+'/api/v1/arbiter',{headers:auth})).json();
 const command={type:'incident',round:1,category:'other',description:'Privado'};const r=await post(lan,'/api/v1/arbiter/command',{revision:v.revision,command},auth);assert.equal(r.status,200);v=await r.json();assert.equal(v.incidents.length,1);
 assert.equal((await fetch(lan+p+'/audit',{headers:auth})).status,403);assert.equal((await fetch(lan+p,{headers:auth})).status,403);const audit=await(await fetch(admin+p+'/audit?action=arbiter-incident&q=Privado')).json();assert.equal(audit.rows.length,1);
 const key=store.viewer(id,v.revision,true).token;const vh={Authorization:'Bearer '+key};const view=await(await fetch(lan+'/api/v1/view',{headers:vh})).json();assert.equal(view.incidents,undefined);assert.equal((await post(lan,'/api/v1/arbiter/command',{revision:v.revision,command},vh)).status,403);
});

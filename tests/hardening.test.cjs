'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {DatabaseSync}=require('node:sqlite'),{openStore}=require('../server/database'),{createServer}=require('../server/http'),{F}=require('../server/core');
const fixture={events:[{id:'e1',name:'Copa',format:'swiss',firstWhite:true,byePoints:1,tie:'bh',k:20,limit:2,players:[{id:'p1',name:'Ana',seed:1,elo:1500,club:'',active:true},{id:'p2',name:'Beto',seed:2,elo:1500,club:'',active:true}],rounds:[]}],registry:[],teamEvents:[],meetings:[]};
// On Windows SQLite files cannot be deleted while their handles are open.
// Keep one cleanup hook, and always close servers and databases before rm.
function temp(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ck-hardening-')),file=path.join(dir,'db'),stores=[],servers=[];
 const open=()=>{const store=openStore(file);stores.push(store);return store;};
 const rawDb=()=>{const db=new DatabaseSync(file);let closed=false;const stop=()=>{if(!closed){db.close();closed=true;}};stores.push({stop});return {db,stop};};
 t.after(async()=>{
  try{for(const server of servers)await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Servidor de teste não encerrou.')),5000);
   server.close(err=>{clearTimeout(timer);if(err&&err.code!=='ERR_SERVER_NOT_RUNNING')reject(err);else resolve();});server.closeAllConnections();
  });}finally{
   for(const store of stores.reverse())store.stop();
   fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
 });
 return {file,open,rawDb,servers};
}
test('banco com vínculos inválidos é recusado sem excluir registros; reabertura de banco íntegro funciona',async t=>{
 const f=temp(t),store=f.open(),id=(await store.importRequest(F.serialize(await F.createRequest(fixture,'individual','e1')))).id;
 store.command(id,0,{type:'generate'});store.stop();store.stop();
 const good=f.open();assert.equal(good.get(id).round,1);good.stop();
 const {db,stop:closeDb}=f.rawDb();try{db.exec('PRAGMA foreign_keys=OFF');db.prepare('INSERT INTO audit(session_id,revision,at,action) VALUES(?,?,?,?)').run('inexistente',1,new Date().toISOString(),'teste');}finally{closeDb();}
 assert.throws(()=>f.open(),/vínculos inconsistentes/);
 const {db:verify,stop:closeVerify}=f.rawDb();try{assert.equal(verify.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,1);assert.equal(verify.prepare('SELECT COUNT(*) AS n FROM audit WHERE session_id=?').get('inexistente').n,1);}finally{closeVerify();}
});
test('arquivo SQLite inválido não é recriado nem apagado',t=>{
 const f=temp(t),raw=Buffer.from('arquivo inválido de teste'.repeat(100));fs.writeFileSync(f.file,raw);assert.throws(()=>f.open());assert.deepEqual(fs.readFileSync(f.file),raw);
});
// Send literal HTTP so duplicate headers and absolute targets do not depend
// on node:http client normalization or keep-alive behavior on Windows.
function rawStatus(port,target,headers=[]){return new Promise((resolve,reject)=>{
 const socket=net.createConnection({host:'127.0.0.1',port});let data='',done=false;
 const finish=(err,status)=>{if(done)return;done=true;clearTimeout(timer);socket.destroy();if(err)reject(err);else resolve(status);};
 const timer=setTimeout(()=>finish(Error('Sem resposta HTTP para '+target)),5000);
 socket.on('error',err=>finish(err));socket.on('close',()=>finish(Error('Conexão encerrada sem status HTTP: '+target)));
 socket.on('connect',()=>socket.write(['GET '+target+' HTTP/1.1','Host: 127.0.0.1:'+port,'Connection: close',...headers,'',''].join('\r\n')));
 socket.on('data',chunk=>{data+=chunk.toString('latin1');const i=data.indexOf('\r\n');if(i!==-1){const m=/^HTTP\/1\.[01] (\d{3}) /.exec(data.slice(0,i));finish(m?null:Error('Status HTTP inválido'),m?Number(m[1]):undefined);}});
});}
test('HTTP rejeita alvos absolutos, cabeçalhos de segurança duplicados e tokens sem Bearer',async t=>{
 const f=temp(t),store=f.open(),id=(await store.importRequest(F.serialize(await F.createRequest(fixture,'individual','e1')))).id,share=store.viewer(id,0,true),server=createServer(store,{admin:false});
 f.servers.push(server);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const port=server.address().port,base='http://127.0.0.1:'+port;
 assert.equal(await rawStatus(port,base+'/api/v1/health'),400);
 assert.equal(await rawStatus(port,'//api/v1/health'),400);
 assert.equal(await rawStatus(port,'/api/v1/view',['Authorization: Bearer '+share.token,'Authorization: Bearer '+share.token]),400);
 assert.equal(await rawStatus(port,'/api/v1/view',['Authorization: '+share.token]),403);
 const r=await fetch(base+'/api/v1/view',{headers:{Authorization:'Bearer '+share.token,Connection:'close'},signal:AbortSignal.timeout(5000)});
 assert.equal(r.status,200);await r.json();assert.match(r.headers.get('permissions-policy'),/camera=\(\)/);assert.equal(server.maxConnections,768);
});
test('abas do organizador e árbitro possuem painéis únicos, fila e aviso fora dos painéis',()=>{for(const file of ['index','arbiter']){const h=fs.readFileSync(path.join(__dirname,'../frontend',file+'.html'),'utf8');const tabs=[...h.matchAll(/data-tab="([a-z]+)"/g)].map(x=>x[1]),panels=[...h.matchAll(/data-tab-panel="([a-z]+)"/g)].map(x=>x[1]);assert.deepEqual(tabs.slice().sort(),panels.slice().sort());assert.equal(new Set(tabs).size,tabs.length);for(const k of tabs){assert(h.includes('aria-controls="panel-'+k+'"'));assert(h.includes('aria-labelledby="tab-'+k+'"'));}assert(h.indexOf('id="dismiss-notice"')<h.indexOf('data-tab-panel='));assert(h.indexOf('id="queue-shortcut"')<h.indexOf('data-tab-panel='));assert(h.includes('id="pending-operation"'));}const css=fs.readFileSync(path.join(__dirname,'../frontend/style.css'),'utf8');assert.match(css,/\.workspace-bar\{position:sticky/);});

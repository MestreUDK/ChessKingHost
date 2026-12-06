'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes}=require('node:crypto');
const {HostError}=require('./database');
const {B}=require('./core');
const {matrix}=require('./qr');
const {createEvents}=require('./events');
const root=path.join(__dirname,'..','frontend');
const ips=()=>Object.values(os.networkInterfaces()).flat().filter(x=>x&&x.family==='IPv4'&&!x.internal).map(x=>x.address);
const staticFiles={'/style.css':['style.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/viewer.js':['viewer.js','text/javascript; charset=utf-8'],'/common.js':['common.js','text/javascript; charset=utf-8'],'/arbiter.js':['arbiter.js','text/javascript; charset=utf-8']};
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
function send(res,status,body,type='application/json; charset=utf-8',extra={}){res.writeHead(status,{...headers,'Content-Type':type,...extra});res.end(type.startsWith('application/json')&&typeof body!=='string'?JSON.stringify(body):body);}
function file(res,name,type){send(res,200,fs.readFileSync(path.join(root,name)),type);}
async function body(req,limit=65536){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new HostError('Content-Type deve ser application/json.',415);if(Number(req.headers['content-length'])>limit){req.resume();throw new HostError('Arquivo acima do limite.',413);}const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>limit){req.resume();throw new HostError('Arquivo acima do limite.',413);}chunks.push(c);}return Buffer.concat(chunks).toString('utf8');}
async function json(req){try{const o=JSON.parse(await body(req));if(!o||typeof o!=='object'||Array.isArray(o))throw Error();return o;}catch(e){if(e instanceof HostError)throw e;throw new HostError('JSON inválido.');}}
function createServer(store,{admin=true,lanPort=null,lanAddress=null,eventOptions={}}={}){
 const csrf=randomBytes(32).toString('base64url');
 const events=createEvents(store,eventOptions);
 // Per-address fixed windows; bounded memory even on an untrusted LAN.
 const limits=new Map();
 function limit(req,kind,max,global=false){const now=Date.now(),key=kind+':'+(global?'all':req.socket.remoteAddress);let v=limits.get(key);
  if(!v||now>=v.until){if(limits.size>=2048){for(const [k,x] of limits)if(now>=x.until)limits.delete(k);if(limits.size>=2048&&!limits.has(key))throw new HostError('Servidor ocupado. Tente novamente.',429);}v={count:0,until:now+60000};limits.set(key,v);}
  if(v.count>=max)throw new HostError('Muitas tentativas. Tente novamente em um minuto.',429);v.count++;}
 const bearer=req=>{const value=req.headers.authorization;return typeof value==='string'&&/^Bearer [A-Za-z0-9_-]{32,43}$/.test(value)?value.slice(7):'';};
 function protectedRead(req,fn){const key='auth:'+req.socket.remoteAddress,v=limits.get(key);if(v&&Date.now()<v.until&&v.count>=20)throw new HostError('Muitas tentativas. Tente novamente em um minuto.',429);try{return fn();}catch(e){if(e.status===403)limit(req,'auth',20);throw e;}}
 const server=http.createServer({maxHeaderSize:8192,connectionsCheckingInterval:1000},async(req,res)=>{try{
  for(const k of ['host','origin','authorization','x-chessking-csrf','x-chessking-role'])if((req.headersDistinct[k]||[]).length>1)throw new HostError('Cabeçalho de segurança duplicado.',400);
  if(!req.url?.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\')||/[\x00-\x20\x7f]/.test(req.url))throw new HostError('Endereço de requisição inválido.',400);
  const port=server.address().port,host=req.headers.host,allowed=admin?[`127.0.0.1:${port}`]:[...ips(),lanAddress,'127.0.0.1'].filter(Boolean).map(i=>`${i}:${port}`);
  if(!allowed.includes(host))throw new HostError('Endereço não autorizado.',403);
  if(admin&&req.socket.remoteAddress!=='127.0.0.1')throw new HostError('Painel somente no computador do Host.',403);
  const u=new URL(req.url,'http://'+host),p=u.pathname,method=req.method;
  if(req.headers.origin&&req.headers.origin!==`http://${host}`)throw new HostError('Origem não autorizada.',403);
  if(req.headers['sec-fetch-site']==='cross-site')throw new HostError('Origem não autorizada.',403);
  if(method==='GET'&&p==='/')return file(res,admin?'index.html':'viewer.html','text/html; charset=utf-8');
  if(method==='GET'&&p==='/display'&&!admin)return file(res,'viewer.html','text/html; charset=utf-8');
  if(method==='GET'&&p==='/arbiter'&&!admin)return file(res,'arbiter.html','text/html; charset=utf-8');
  if(method==='GET'&&Object.hasOwn(staticFiles,p)&&(!admin?p!=='/app.js':!['/viewer.js','/arbiter.js'].includes(p)))return file(res,...staticFiles[p]);
  if(method==='GET'&&p==='/api/v1/health')return send(res,200,{service:'ChessKing Host',version:'0.4.3-dev',core:'3.1.1',mode:admin?'admin':'viewer'});
  if(method==='GET'&&p==='/api/v1/events'){
   if(u.search)throw new HostError('Não envie credenciais na URL.',400);
   let id=null,authorize=null;
   if(admin){if(req.headers['x-chessking-csrf']!==csrf)throw new HostError('Credencial inválida.',403);}
   else{const role=req.headers['x-chessking-role'],token=bearer(req);if(!['viewer','arbiter'].includes(role))throw new HostError('Papel inválido.',403);authorize=()=>store.eventSession(role,token);id=protectedRead(req,authorize);}
   if(!events.connect(req,res,{id,authorize,headers}))throw new HostError('Limite de conexões em tempo real. Use a consulta periódica.',429);return;
  }
  if(!admin){
   if(method==='GET'&&p==='/api/v1/view')return send(res,200,protectedRead(req,()=>store.view(bearer(req))));
   if(method==='POST'&&p==='/api/v1/view/join'){if(req.headers.origin!==`http://${host}`)throw new HostError('Origem não autorizada.',403);limit(req,'viewer-join',20);limit(req,'viewer-short-join',120,true);const b=await json(req);return send(res,201,protectedRead(req,()=>store.viewerJoin(b.code)));}
   if(method==='GET'&&p==='/api/v1/arbiter')return send(res,200,protectedRead(req,()=>store.arbiterView(bearer(req))));
   if(method==='POST'&&['/api/v1/join','/api/v1/arbiter/command'].includes(p)){
    if(req.headers.origin!==`http://${host}`)throw new HostError('Origem não autorizada.',403);
    if(p==='/api/v1/join'){limit(req,'join',10);const b=await json(req);if(typeof b.token==='string'&&/^CK-/i.test(b.token.trim()))limit(req,'short-join',30,true);return send(res,201,store.join(b.token,b.name));}
    limit(req,'command',120);protectedRead(req,()=>store.eventSession('arbiter',bearer(req)));const b=await json(req);return send(res,200,protectedRead(req,()=>store.arbiterCommand(bearer(req),b.revision,b.command,b.operationId)));}
   throw new HostError('Acesso não autorizado nesta porta.',403);}

  if(method==='GET'&&p==='/api/v1/config')return send(res,200,{csrf,lan:lanPort?ips().map(ip=>`http://${ip}:${lanPort}`):[]});
  if(method==='GET'&&p==='/api/v1/sessions')return send(res,200,store.list());
  if(method==='POST'&&(req.headers['x-chessking-csrf']!==csrf||req.headers.origin!==`http://${host}`))throw new HostError('Credencial de operação ou origem inválida.',403);
  if(method==='POST'&&p==='/api/v1/sessions')return send(res,201,await store.importRequest(await body(req,B.MAX_BYTES)));
  const m=p.match(/^\/api\/v1\/sessions\/([0-9a-f-]{36})(?:\/(command|close|return|backup|standings|rounds|viewer|invite|revoke|member|audit))?$/);
  if(m){const [,id,action]=m;if(method==='GET'&&!action)return send(res,200,store.get(id));if(method==='GET'&&action==='audit')return send(res,200,store.auditHistory(id,{before:u.searchParams.has('before')?Number(u.searchParams.get('before')):null,action:u.searchParams.get('action')??'',query:u.searchParams.get('q')??''}));if(method==='GET'&&['backup','standings','rounds'].includes(action)){const ext=action==='backup'?'json':'csv',label={backup:'backup',standings:'classificacao',rounds:'rodadas'}[action];return send(res,200,store.exportData(id,action),ext==='json'?'application/json; charset=utf-8':'text/csv; charset=utf-8',{'Content-Disposition':`attachment; filename="chessking-${id}-${label}.${ext}"`});}if(method==='GET'&&action==='return')return send(res,200,await store.exportReturn(id),'application/json; charset=utf-8',{'Content-Disposition':`attachment; filename="chessking-${id}-retorno.json"`});if(method==='POST'){const b=await json(req);if(action==='command')return send(res,200,store.command(id,b.revision,b.command??{},b.operationId));if(action==='close')return send(res,200,store.close(id,b.revision));if(action==='member')return send(res,200,store.updateMember(id,b.revision,b.memberId??'',b.firstTable,b.lastTable,b.permissions));if(action==='invite'||action==='revoke'){if(action==='invite'&&!lanPort)throw new HostError('Inicie em modo rede para criar convites.');if(action==='revoke')return send(res,200,store.revoke(id,b.revision,b.memberId??''));const invite=store.invite(id,b.revision,b.firstTable??null,b.lastTable??null,b.permissions);const links=ips().map(ip=>{const base=`http://${ip}:${lanPort}`,url=base+'/arbiter#'+invite.token;return {base,url,matrix:matrix(url)};});return send(res,200,{...invite,links});}if(action==='viewer'){if(!lanPort)throw new HostError('Inicie o Host com --lan para habilitar a visualização.');if(typeof b.enabled!=='boolean')throw new HostError('Estado inválido.');const r=store.viewer(id,b.revision,b.enabled);const links=r.token?ips().map(ip=>{const base=`http://${ip}:${lanPort}`,url=base+'/#'+r.token,display=base+'/display#'+r.token;return {base,url,display,matrix:matrix(url),displayMatrix:matrix(display)};}):[];return send(res,200,{...r,links});}}}
  throw new HostError('Recurso não encontrado.',404);
 }catch(e){if(!res.headersSent&&!res.destroyed){const internal=String(e.code||'').startsWith('ERR_SQLITE');if(internal)console.error('Falha SQLite:',e.code);send(res,internal?503:e.status||400,{error:internal?'Armazenamento indisponível. Preserve os dados e confira o Host antes de tentar novamente.':e.message||'Falha na operação.'});}}});
 server.closeEvents=()=>events.close();
 const close=server.close.bind(server);server.close=(...args)=>{events.close();return close(...args);};
 server.requestTimeout=30000;server.headersTimeout=10000;server.maxHeadersCount=60;server.maxConnections=768;server.keepAliveTimeout=5000;return server;
}
module.exports={createServer,ips};

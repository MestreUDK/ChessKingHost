'use strict';
const path=require('node:path'),fs=require('node:fs');
const {openStore}=require('./server/database');
const {createServer,ips}=require('./server/http');
function parseArgs(args){const c={port:8080,lan:false,lanPort:8081,data:path.join(__dirname,'data')};for(let i=0;i<args.length;i++){const a=args[i];if(a==='--lan')c.lan=true;else if(['--port','--lan-port','--data'].includes(a)){const v=args[++i];if(!v)throw Error('Argumento sem valor: '+a);if(a==='--data')c.data=path.resolve(v);else{const n=Number(v);if(!Number.isInteger(n)||n<1024||n>65535)throw Error('Porta inválida.');c[a==='--port'?'port':'lanPort']=n;}}else throw Error('Argumento desconhecido: '+a);}if(c.lan&&c.port===c.lanPort)throw Error('Use portas distintas para administração e rede.');return c;}
async function main(){const c=parseArgs(process.argv.slice(2));fs.mkdirSync(c.data,{recursive:true,mode:0o700});const store=openStore(path.join(c.data,'chessking-host.db'));const admin=createServer(store,{lanPort:c.lan?c.lanPort:null});const servers=[admin];if(c.lan)servers.push(createServer(store,{admin:false}));
 const stop=()=>{for(const s of servers)s.close();store.stop();};
 try{await Promise.all(servers.map((s,i)=>new Promise((resolve,reject)=>{s.once('error',reject);s.listen(i?c.lanPort:c.port,i?'0.0.0.0':'127.0.0.1',resolve);})));}catch(e){stop();throw e;}
 console.log(`♞ ChessKing Host v0.4.3-dev | Core 3.1.1\nOrganizador: http://127.0.0.1:${c.port}\nBanco: ${c.data}`);if(c.lan){console.log('Colaboração e visualização (rede privada, HTTP sem criptografia):');for(const ip of ips())console.log(`  http://${ip}:${c.lanPort}`);}else console.log('Rede local desabilitada. Use --lan para testar a colaboração.');
 let stopping=false;function shutdown(){if(stopping)return;stopping=true;const deadline=setTimeout(()=>{for(const s of servers)s.closeAllConnections();},8000);deadline.unref();Promise.all(servers.map(s=>new Promise(resolve=>s.close(resolve)))).then(()=>{clearTimeout(deadline);store.stop();process.exitCode=0;});}process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});module.exports={parseArgs};

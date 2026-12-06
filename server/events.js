'use strict';
// SSE carries invalidation signals only; projections still use the existing authenticated API.
function createEvents(store,{max=512,perAddress=24,heartbeat=15000}={}){
 const clients=new Set();let timer=null,unsubscribe=null;
 function remove(c){clients.delete(c);if(!clients.size){clearInterval(timer);timer=null;unsubscribe?.();unsubscribe=null;}}
 function finish(c){remove(c);c.res.end();}
 function write(c,event){if(c.res.destroyed||c.res.writableEnded){remove(c);return false;}if(!c.res.write(`event: ${event}\ndata: {}\n\n`)){remove(c);c.res.destroy();return false;}return true;}
 function notify(c,event){try{if(c.authorize)c.authorize();}catch(e){if(e.status===403)write(c,'revoked');finish(c);return;}write(c,event);}
 function start(){if(timer)return;unsubscribe=store.subscribe(id=>{for(const c of [...clients])if(c.id===null||c.id===id)notify(c,'change');});timer=setInterval(()=>{for(const c of [...clients])notify(c,'ping');},heartbeat);timer.unref();}
 function connect(req,res,{id=null,authorize=null,headers}){
  const address=req.socket.remoteAddress;
  if(clients.size>=max||[...clients].filter(c=>c.address===address).length>=perAddress)return false;
  res.writeHead(200,{...headers,'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'});res.flushHeaders();
  const c={id,authorize,address,res};clients.add(c);res.on('close',()=>remove(c));res.on('error',()=>remove(c));start();write(c,'ready');return true;
 }
 function close(){for(const c of [...clients])finish(c);}
 return {connect,close};
}
module.exports={createEvents};

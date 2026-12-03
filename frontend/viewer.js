'use strict';
let timer=null,token='',generation=0,busy=false;
function stop(){generation++;clearInterval(timer);timer=null;token='';$('data').hidden=true;$('data').replaceChildren();$('token').value='';}
async function poll(){if(busy||!token)return;busy=true;const g=generation;try{const s=await api('/view',{headers:{Authorization:'Bearer '+token}});if(g!==generation)return;renderProjection($('data'),s,null);$('data').hidden=false;msg($('status'),'Atualizado: '+new Date().toLocaleTimeString('pt-BR'));}catch(e){if(g===generation){$('data').hidden=true;$('data').replaceChildren();msg($('status'),e.message+' · tentando novamente enquanto conectado.',true);}}finally{busy=false;}}
$('join').addEventListener('click',()=>{const v=$('token').value.trim();if(!v)return;stop();token=v;poll();timer=setInterval(poll,3000);});$('leave').addEventListener('click',()=>{stop();msg($('status'),'Desconectado.');});

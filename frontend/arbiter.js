'use strict';
const KEY='chessking-host-arbiter-v1';let token='',busy=false,rendered=null;
const status=(s,e=false)=>msg($('status'),s,e);
const auth=()=>({Authorization:'Bearer '+token});
function remember(v){try{if(v)sessionStorage.setItem(KEY,v);else sessionStorage.removeItem(KEY);}catch{if(v)status('Acesso em memória; mantenha esta aba aberta.',true);}}
function reset(message,error=false){token='';remember('');rendered=null;$('data').hidden=true;$('data').replaceChildren();$('controls').hidden=true;$('login').hidden=false;status(message,error);}
function draft(){return Array.from($('data').querySelectorAll('select')).some(x=>x.value!==x.dataset.saved);}
async function run(fn){if(busy)return;busy=true;try{await fn();}catch(e){if(e.status===403&&token)reset('Acesso encerrado, expirado ou revogado. Solicite outro convite.',true);else status(e.message,true);}finally{busy=false;}}
function show(s){rendered=s.revision;$('login').hidden=true;$('controls').hidden=false;$('data').hidden=false;$('identity').textContent=`${s.member.name} · ${s.member.firstTable===null?'Todas as mesas':`Mesas ${s.member.firstTable}–${s.member.lastTable}`} · Válido até ${new Date(s.member.expires).toLocaleString('pt-BR')} · Permissões: ${permissionText(s.member.permissions)}`;
 const has=k=>s.member.permissions.includes(k);
 const command=cmd=>run(async()=>{try{const next=await api('/arbiter/command',{method:'POST',headers:{...auth(),'Content-Type':'application/json'},body:JSON.stringify({revision:s.revision,command:cmd})});show(next);status('Operação salva e confirmada pelo Host.');}catch(e){if(e.status===409||e.status===403){show(await api('/arbiter',{headers:auth()}));status(e.message+' Confira os dados atualizados.',true);return;}throw e;}});
 renderProjection($('data'),s,command,g=>g.result?has('correct'):has('result'),g=>has('advance')&&(!g.advance||has('correct')));
 const controls=el('div');if(s.reviewed){controls.append(el('p','Rodada conferida e protegida. '+(has('reopen')?'Reabra a conferência para editar, se necessário.':'Solicite a reabertura ao organizador.')));}else if(s.games.length&&!s.games.some(g=>g.result?has('correct'):has('result')))controls.append(el('p','Nenhum resultado editável com suas permissões atuais.'));
 if(s.round&&s.kind==='individual'){if(s.reviewed&&has('reopen'))controls.append(btn('Reabrir conferência',()=>{const reason=prompt('Motivo da reabertura:');if(reason?.trim())command({type:'reopen',round:s.round,reason});},true));if(!s.reviewed&&has('review'))controls.append(btn('Conferir rodada',()=>{if(confirm('Conferir e proteger a rodada inteira?'))command({type:'review',round:s.round});},true));}
 if(!s.finished&&has('generate'))controls.append(btn('Gerar próxima rodada',()=>{if(confirm('Gerar a próxima rodada da competição?'))command({type:'generate'});},true));
 if(!s.games.length)controls.append(el('p','Nenhuma mesa autorizada na rodada atual. Aguarde o organizador.'));$('data').prepend(controls);
}
async function poll(force=false){if(!token)return;const s=await api('/arbiter',{headers:auth()});if(force||rendered!==s.revision){if(!force&&draft()){status('Dados alterados no Host. Atualize antes de salvar; uma revisão antiga será recusada.',true);return;}show(s);}status('Conectado · '+new Date().toLocaleTimeString('pt-BR'));}
$('join').addEventListener('click',()=>run(async()=>{const name=$('name').value.trim(),invite=$('invite').value.trim();if(!name||!invite)throw Error('Informe a chave e o nome.');const r=await api('/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:invite,name})});token=r.token;remember(token);$('invite').value='';$('login').hidden=true;$('controls').hidden=false;await poll(true);}));
$('refresh').addEventListener('click',()=>run(async()=>{if(draft()&&!confirm('Descartar seleção ainda não salva?'))return;await poll(true);}));
$('leave').addEventListener('click',()=>{if(busy)return;if(confirm('Esquecer a credencial? Será necessário um novo convite para voltar.'))reset('Acesso esquecido neste navegador. Peça ao organizador para revogá-lo.');});
const fragment=location.hash.slice(1);if(fragment){if(/^[A-Za-z0-9_-]{43}$/.test(fragment))$('invite').value=fragment;try{history.replaceState(null,'',location.pathname);}catch{}}
try{token=sessionStorage.getItem(KEY)||'';}catch{}if(token){$('login').hidden=true;$('controls').hidden=false;run(()=>poll(true));}setInterval(()=>{if(token&&!busy)run(poll);},3000);

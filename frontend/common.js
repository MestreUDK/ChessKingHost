'use strict';
const $=id=>document.getElementById(id);
function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
function btn(label,fn,secondary=false){const b=el('button',label,secondary?'secondary':'');b.type='button';b.addEventListener('click',fn);return b;}
function msg(target,text,error=false){target.textContent=text;target.className=error?'error':'success';}
async function api(path,options={}){const r=await fetch('/api/v1'+path,{cache:'no-store',...((!options.method||options.method==='GET')&&typeof AbortSignal.timeout==='function'?{signal:AbortSignal.timeout(12000)}:{}),...options});const data=await r.json();if(!r.ok){const e=Error(data.error||'Falha na comunicação.');e.status=r.status;throw e;}return data;}
// getRandomValues is available on HTTP LAN origins, unlike crypto.randomUUID.
function newOperationId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');}
function createCommandSender({send,onPending=()=>{}}){
 let pending=null,sending=false;
 async function retry(){
  if(!pending||sending)throw Error('Nenhuma operação disponível para reenvio.');
  const job=pending;sending=true;onPending(job,true);
  try{
   const next=await send(job.path,job.body);
   if(next?.operation?.id!==job.id||!Number.isSafeInteger(next.operation.appliedRevision)||typeof next.operation.replayed!=='boolean')throw Error('Resposta sem comprovante válido.');
   pending=null;return next;
  }catch(e){
   // A lost or unreadable response, timeout, throttling or server error is not proof of rollback.
   if(pending!==job)throw Error('Acesso alterado durante a operação. Confira o histórico.');
   if(!e.status||e.status>=500||e.status===429){job.uncertain=true;throw Error('Confirmação indisponível. Reenvie a mesma operação para verificar se foi gravada.');}
   if(job.uncertain&&e.status===403)throw Error('Não foi possível confirmar a operação com a autorização atual. Confira o histórico com o organizador.');
   pending=null;throw e;
  }finally{sending=false;onPending(pending,false);}
 }
 return {submit(path,revision,command){if(pending||sending)throw Error('Confirme ou descarte a operação pendente antes de enviar outra.');const id=newOperationId();pending={path,id,body:JSON.stringify({revision,command,operationId:id}),uncertain:false};return retry();},retry,hasPending:()=>!!pending,forget(){pending=null;onPending(null,false);},discard(){if(sending)return false;pending=null;onPending(null,false);return true;}};
}
function commandRequest(path,body,headers){const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),12000);return api(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body,signal:ac.signal}).finally(()=>clearTimeout(timer));}
function renderPending(node,job,sending,retry,discard){node.hidden=!job;node.replaceChildren();if(!job)return;node.append(el('strong',sending?'Aguardando confirmação do Host…':'Operação sem confirmação'),el('p','ID: '+job.id+' · '+JSON.parse(job.body).command.type),el('p','O resultado pode já estar salvo. Reenviar com o mesmo ID não duplica a operação. Mantenha esta aba aberta.'));const again=btn('Reenviar / confirmar operação',retry),cancel=btn('Descartar tentativa',discard,true);again.disabled=cancel.disabled=sending;node.append(again,cancel);}
function warnPending(sender){window.addEventListener('beforeunload',e=>{if(sender.hasPending()){e.preventDefault();e.returnValue='';}});}
function table(headers,rows){const wrap=el('div',undefined,'table-wrap'),t=el('table'),head=el('thead'),hr=el('tr');headers.forEach(h=>hr.append(el('th',h)));head.append(hr);t.append(head);const body=el('tbody');rows.forEach(row=>{const tr=el('tr');row.forEach(v=>tr.append(el('td',String(v??'—'))));body.append(tr);});t.append(body);wrap.append(t);return wrap;}
const permissionLabels={result:'Lançar resultados pendentes',correct:'Corrigir resultados registrados',advance:'Decidir avanço em eliminatórias',review:'Conferir rodada',reopen:'Reabrir conferência',generate:'Gerar próxima rodada',incident:'Registrar ocorrências',resolveIncident:'Resolver ou reabrir ocorrências'};
const permissionText=p=>p?.length?p.map(k=>permissionLabels[k]||k).join(' · '):'Somente consulta';
const results=['1-0','½-½','0-1','1F-0F','0F-1F','0F-0F'];
// Keep the actual select and button nodes mounted for unchanged matches, including
// while the native mobile picker is open. Only changed cards are replaced.
const projectionViews=new WeakMap();
const gameKey=(s,g)=>JSON.stringify([s.round,g.game,g.board??-1]);
const hasResultDraft=node=>Array.from(node.querySelectorAll('select[data-saved]')).some(x=>x.value!==x.dataset.saved);
function discardResultDrafts(node){for(const x of node.querySelectorAll('select[data-saved]')){x.value=x.dataset.saved;x.dispatchEvent(new Event('change'));}}
function renderProjection(node,s,edit,canEdit=()=>true,canAdvance=()=>true){
 const identity=JSON.stringify([s.id??s.member?.id??'viewer',s.kind]);
 let v=projectionViews.get(node);
 if(!v||v.identity!==identity||!node.contains(v.games)){
  v={identity,title:el('h2'),info:el('p'),warning:el('div'),games:el('div'),standings:el('div'),entries:new Map()};projectionViews.set(node,v);
  v.warning.setAttribute('role','status');v.warning.hidden=true;
  node.replaceChildren(v.title,v.info,el('h3','Última rodada'),v.warning,v.games,el('h3','Classificação'),v.standings);
 }
 v.title.textContent=s.name;v.info.textContent=`${s.kind==='team'?'Equipes':'Individual'} · ${s.format} · Rodada ${s.round||'—'} · Revisão ${s.revision}${s.finished?' · Competição concluída':''}${s.reviewed?' · Rodada conferida':''}`;
 const lost=[],keys=new Set();let cursor=v.games.firstChild;
 for(const g of s.games){
  const key=gameKey(s,g),editable=!!(edit&&g.black&&!s.reviewed&&canEdit(g)),advance=!!(edit&&g.black&&!s.reviewed&&canAdvance(g)),signature=JSON.stringify([g,editable,advance,!!s.knockout]);keys.add(key);
  let entry=v.entries.get(key);
  if(!entry||entry.signature!==signature){
   if(entry&&hasResultDraft(entry.box)){
    const sel=entry.box.querySelector('select[data-saved]');if(sel.value!==g.result)lost.push(`Mesa ${g.table}: seleção ${sel.value||'vazia'} não salva; a partida ou sua autorização mudou. Confira o resultado oficial e selecione novamente.`);
   }
   const box=el('div',undefined,'game');const next={box,signature,edit,table:g.table};
   box.append(el('strong',`${g.table==='Folga'?'Folga':'Mesa '+g.table} · ${g.white}${g.black?' × '+g.black:''}`),el('p',`Resultado: ${g.result??'Pendente'}${g.advance?' · Avança: '+g.advance:''}`));
   if(editable){const row=el('div',undefined,'row'),sel=el('select');sel.setAttribute('aria-label','Resultado mesa '+g.table);const none=el('option','Selecione o resultado');none.value='';sel.append(none);for(const value of results.filter(x=>!s.knockout||x!=='0F-0F')){const o=el('option',value);o.value=value;sel.append(o);}sel.value=g.result||'';sel.dataset.saved=sel.value;
    const save=btn('Salvar',()=>{if(!sel.value||sel.value===g.result)return;if(g.result&&!confirm('Corrigir o resultado já registrado?'))return;next.edit({type:'result',round:s.round,game:g.game,board:g.board,result:sel.value,confirm:!!g.result,gameRevision:g.gameRevision});});
    const hint=el('small');const update=()=>{const dirty=sel.value!==sel.dataset.saved;hint.textContent=dirty?'Seleção ainda não salva.':'';save.disabled=!sel.value||!dirty;};sel.addEventListener('change',update);update();row.append(sel,save);box.append(row,hint);
   }
   if(advance)for(const c of g.advanceChoices||[])box.append(btn('Avança: '+c.name,()=>{if(g.advance&&!confirm('Corrigir decisão de avanço?'))return;next.edit({type:'advance',round:s.round,game:g.game,advance:c.id,confirm:!!g.advance,gameRevision:g.gameRevision});},true));
   if(entry){if(cursor===entry.box)cursor=box;entry.box.replaceWith(box);}entry=next;v.entries.set(key,entry);
  }
  // Refresh the command callback (global revision) without recreating the controls.
  entry.edit=edit;if(entry.box!==cursor)v.games.insertBefore(entry.box,cursor);cursor=entry.box.nextSibling;
 }
 for(const [key,entry] of v.entries)if(!keys.has(key)){if(hasResultDraft(entry.box))lost.push(`Mesa ${entry.table}: seleção ${entry.box.querySelector('select[data-saved]').value||'vazia'} não salva; rodada ou escopo de mesas alterado. Confira os dados atuais.`);entry.box.remove();v.entries.delete(key);}
 if(!s.games.length){if(!v.empty){v.empty=el('p','Nenhuma rodada gerada.');v.games.append(v.empty);}}else if(v.empty){v.empty.remove();v.empty=null;}
 if(lost.length){v.warning.hidden=false;v.warning.replaceChildren(...lost.map(text=>el('p',text,'error')),btn('Dispensar aviso',()=>{v.warning.hidden=true;v.warning.replaceChildren();},true));}
 v.standings.replaceChildren(table(s.kind==='team'?['Pos.','Equipe','PC','PT']:['Pos.','Jogador','Pontos'],s.standings.map(p=>s.kind==='team'?[p.position,p.name,p.points,p.boards]:[p.position,p.name,p.points])));
}

// A single set of interface components is used by organizer and arbitrator.
const incidentLabels={result:'Resultado',conduct:'Conduta',absence:'Ausência / W.O.',pairing:'Emparceiramento',appeal:'Recurso',other:'Outra'};
function renderIncidents(node,s,command,report,resolve){
 node.replaceChildren();if(!Array.isArray(s.incidents))return;
 node.className='subpanel';node.append(el('h3','Ocorrências de arbitragem'),el('p','Registros internos, separados dos resultados e da visualização pública.'));
 const toolbar=el('div',undefined,'row'),filter=el('select');filter.setAttribute('aria-label','Filtrar ocorrências');for(const [v,l] of [['all','Todas'],['open','Abertas'],['closed','Encerradas']]){const o=el('option',l);o.value=v;filter.append(o);}toolbar.append(filter);if(report)toolbar.append(btn('Registrar ocorrência',()=>incidentDialog(s,command)));node.append(toolbar);
 const list=el('div');node.append(list);const draw=()=>{list.replaceChildren();const items=s.incidents.filter(i=>filter.value==='all'||i.status===filter.value).slice().reverse();if(!items.length)list.append(el('p','Nenhuma ocorrência neste filtro.'));for(const i of items){const box=el('div',undefined,'game');box.append(el('strong',`${incidentLabels[i.type]||i.type} · ${i.status==='open'?'Aberta':'Encerrada'} · ${i.round===null?'Geral':'Rodada '+i.round}`),el('p',i.description),el('small',`${i.operator||'Responsável não informado'} · ${new Date(i.at).toLocaleString('pt-BR')}`));if(i.resolution)box.append(el('p','Decisão / motivo: '+i.resolution),el('small',`${i.resolvedBy||'Responsável não informado'} · ${i.resolvedAt?new Date(i.resolvedAt).toLocaleString('pt-BR'):''}`));if(resolve)box.append(btn(i.status==='open'?'Encerrar ocorrência':'Reabrir ocorrência',()=>incidentDialog(s,command,i),true));list.append(box);}};filter.addEventListener('change',draw);draw();
}
function incidentDialog(s,command,record=null){
 if(document.querySelector('dialog[open]'))return;
 const d=el('dialog'),title=record?(record.status==='open'?'Encerrar ocorrência':'Reabrir ocorrência'):'Registrar ocorrência';d.append(el('h2',title));let category,round;
 if(record){d.append(el('p',record.description));}else{category=el('select');category.setAttribute('aria-label','Tipo de ocorrência');for(const [v,label] of Object.entries(incidentLabels)){const o=el('option',label);o.value=v;category.append(o);}round=el('select');round.setAttribute('aria-label','Rodada da ocorrência');for(const v of [null,...s.incidentRounds]){const o=el('option',v===null?'Geral (sem rodada)':'Rodada '+v);o.value=v===null?'':String(v);round.append(o);}round.value=s.round?String(s.round):'';d.append(el('label','Tipo de ocorrência'),category,el('label','Rodada'),round);}
 const desc=el('textarea');desc.rows=5;desc.maxLength=1000;desc.setAttribute('aria-label',record?'Decisão ou motivo':'Descrição da ocorrência');d.append(el('label',record?'Decisão ou motivo (obrigatório)':'Descrição (obrigatória)'),desc);const error=el('p',undefined,'error');error.setAttribute('role','status');d.append(error,btn('Salvar',()=>{const text=desc.value.trim();if(!text){error.textContent='Preencha o campo obrigatório.';return;}const cmd=record?{type:'resolveIncident',id:record.id,reopen:record.status==='closed',resolution:text}:{type:'incident',category:category.value,round:round.value===''?null:Number(round.value),description:text};d.close();command(cmd);}),btn('Cancelar',()=>d.close(),true));d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();
}
// Theme uses the Core palette; local preference is independent of tournament data.
function initTheme(){const key='chessking-host-theme';let theme='light';try{theme=localStorage.getItem(key)==='dark'?'dark':'light';}catch{}const button=$('theme');if(!button)return;function apply(){document.documentElement.dataset.theme=theme;button.textContent=theme==='dark'?'☀ Claro':'☾ Escuro';button.setAttribute('aria-label',theme==='dark'?'Ativar tema claro':'Ativar tema escuro');}apply();button.addEventListener('click',()=>{theme=theme==='dark'?'light':'dark';apply();try{localStorage.setItem(key,theme);}catch{}});}
initTheme();

// Authenticated SSE via fetch: no token in URLs, cookies or EventSource query strings.
// Events invalidate the local snapshot; a fresh authenticated GET is authoritative.
function liveSync({headers,refresh,onRevoked=()=>{},onState=()=>{},onDenied=()=>{}}){
 let active=false,epoch=0,controller=null,tick=null,retry=null,work=null,watch=null,connected=false,pending=false,working=false,lastRead=0,delay=2000;
 const state=v=>{if(connected!==v){connected=v;onState(v);}};
 function queue(g){if(!active||g!==epoch)return;pending=true;if(working||work)return;work=setTimeout(async()=>{work=null;if(!active||g!==epoch)return;working=true;pending=false;try{if(await refresh()===false)pending=true;else lastRead=Date.now();}catch{lastRead=Date.now();}finally{if(g===epoch){working=false;if(pending)queue(g);}}},150);}
 function stop(){active=false;epoch++;controller?.abort();controller=null;clearInterval(tick);clearTimeout(retry);clearTimeout(work);clearTimeout(watch);tick=retry=work=watch=null;pending=working=false;state(false);}
 function start(){stop();active=true;const g=epoch;lastRead=Date.now();delay=2000;queue(g);tick=setInterval(()=>{if(!connected||Date.now()-lastRead>=30000)queue(g);},3000);open(g);}
 async function open(g){if(!active||g!==epoch)return;const ac=new AbortController();controller=ac;const arm=()=>{clearTimeout(watch);watch=setTimeout(()=>ac.abort(),40000);};arm();
  try{const r=await fetch('/api/v1/events',{cache:'no-store',headers:{Accept:'text/event-stream',...headers()},signal:ac.signal});if(!r.ok||!r.body||!r.headers.get('content-type')?.startsWith('text/event-stream')){if(r.status===403&&g===epoch&&active){await onDenied();queue(g);}throw Error('Canal indisponível');}
   const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='';try{for(;;){const {done,value}=await reader.read();if(done||g!==epoch||!active)break;arm();buffer+=decoder.decode(value,{stream:true});if(buffer.length>65536)throw Error('Evento inválido');let end;while((end=buffer.indexOf('\n\n'))>=0){const event=buffer.slice(0,end);buffer=buffer.slice(end+2);const kind=event.split('\n').find(x=>x.startsWith('event: '))?.slice(7);if(kind==='revoked'){onRevoked();return;}if(kind==='ready'||kind==='change'||kind==='ping'){state(true);delay=2000;if(kind!=='ping')queue(g);}}}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  }catch{/* polling remains active when the stream is unavailable */}finally{if(g===epoch&&active){clearTimeout(watch);watch=null;state(false);queue(g);retry=setTimeout(()=>open(g),delay);delay=Math.min(delay*2,30000);}}
 }
 return {start,stop,connected:()=>connected,refreshNow:()=>queue(epoch)};
}

'use strict';
const $=id=>document.getElementById(id);
function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
function btn(label,fn,secondary=false){const b=el('button',label,secondary?'secondary':'');b.type='button';b.addEventListener('click',fn);return b;}
const noticeDismissals=new WeakMap();
function msg(target,text,error=false){if(error&&noticeDismissals.get(target)===text)return;noticeDismissals.delete(target);target.textContent=text;target.className=error?'error':'success';const dismiss=$('dismiss-notice');if(dismiss)dismiss.hidden=!text;}
function dismissNotice(target){if(target.className==='error')noticeDismissals.set(target,target.textContent);target.textContent='';$('dismiss-notice').hidden=true;}
// Shared, non-modal workspace: keep panel nodes mounted, including result controls.
function setupWorkspace({initial,detail=null,detailTabs=[]}={}){
 const nav=$('workspace-tabs'),tabs=Array.from(nav.querySelectorAll('[data-tab]')),panels=Array.from(document.querySelectorAll('[data-tab-panel]'));let active=initial,ready=false;
 function apply(){for(const b of tabs){b.disabled=detailTabs.includes(b.dataset.tab)&&!ready;b.setAttribute('aria-selected',String(b.dataset.tab===active));b.tabIndex=b.dataset.tab===active?0:-1;}
  if(detail)detail.hidden=!ready||!detailTabs.includes(active);
  for(const p of panels)p.hidden=p.dataset.tabPanel!==active;
 }
 function select(name,focus=false){const b=tabs.find(x=>x.dataset.tab===name);if(!b||b.disabled)return false;active=name;apply();if(focus)b.focus();return true;}
 for(const b of tabs){b.addEventListener('click',()=>select(b.dataset.tab));b.addEventListener('keydown',e=>{const enabled=tabs.filter(x=>!x.disabled),i=enabled.indexOf(b);let j;if(e.key==='ArrowRight')j=(i+1)%enabled.length;else if(e.key==='ArrowLeft')j=(i+enabled.length-1)%enabled.length;else if(e.key==='Home')j=0;else if(e.key==='End')j=enabled.length-1;else return;e.preventDefault();select(enabled[j].dataset.tab,true);});}
 $('dismiss-notice').addEventListener('click',()=>dismissNotice($('message')||$('status')));$('queue-shortcut').addEventListener('click',()=>select('queue',true));apply();
 return {select,ready(v){ready=v;if(!ready&&detailTabs.includes(active))active=initial;apply();},active:()=>active};
}
function queueIndicator(jobs,sending,error){const button=$('queue-shortcut');if(!button)return;const blocked=jobs.filter(j=>j.state==='blocked').length;button.textContent=error?'Fila: armazenamento indisponível':`Fila: ${jobs.length}${blocked?' · '+blocked+' para conferir':''}${sending?' · enviando…':''}`;button.dataset.attention=String(!!(error||blocked||jobs.length));button.setAttribute('aria-label',button.textContent+' — abrir fila local');const tab=$('tab-queue');if(tab)tab.textContent='Fila local'+(jobs.length?' ('+jobs.length+')':'');}
function connectionNotice(active){const n=$('live-state');n.textContent=active?'Eventos ativos':'Consultas de recuperação';}
function lastContact(){const n=$('last-contact');if(n)n.textContent='Último contato: '+new Date().toLocaleTimeString('pt-BR');}

async function api(path,options={}){const r=await fetch('/api/v1'+path,{cache:'no-store',...((!options.method||options.method==='GET')&&typeof AbortSignal.timeout==='function'?{signal:AbortSignal.timeout(12000)}:{}),...options});const data=await r.json();if(!r.ok){const e=Error(data.error||'Falha na comunicação.');e.status=r.status;throw e;}return data;}
// getRandomValues is available on HTTP LAN origins, unlike crypto.randomUUID.
function newOperationId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');}
// Persistent outbox: one storage record per operation, never a bearer token.
// A successful receipt is the only automatic removal; definitive rejection is
// retained for explicit reconciliation. The exact body is never rebased.
function queueStorage(){try{return window.localStorage;}catch{return null;}}
function createCommandSender({send,storage,scope=null,onPending=()=>{},isOnline=()=>true,now=()=>Date.now()}){
 let sending=null,activeScope=scope,available=true;
 const root='chessking-host-outbox-v1:',prefix=()=>root+activeScope+':',idPattern=/^[a-f0-9]{32}$/;
 const pathOk=(p,s=activeScope)=>s==='admin'?/^\/sessions\/[0-9a-f-]{36}\/command$/.test(p):/^arbiter-[0-9a-f-]{36}$/.test(s||'')&&p==='/arbiter/command';
 function read(){if(!activeScope)return [];try{const jobs=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(prefix()))continue;const j=JSON.parse(storage.getItem(k));const b=JSON.parse(j.body);if(j.scope!==activeScope||!idPattern.test(j.id)||k!==prefix()+j.id||!pathOk(j.path)||b.operationId!==j.id||!Number.isSafeInteger(b.revision)||!b.command||typeof b.command.type!=='string'||!['pending','blocked'].includes(j.state))throw Error('Registro inválido');jobs.push(j);}available=true;return jobs.sort((a,b)=>a.created-b.created||a.id.localeCompare(b.id));}catch{available=false;throw Error('Não foi possível ler a fila local. Confira as permissões de armazenamento do navegador.');}}
 const key=j=>root+j.scope+':'+j.id;
 function write(j){try{storage.setItem(key(j),JSON.stringify(j));}catch{available=false;throw Error('Não foi possível guardar a operação no navegador. Nenhum novo envio foi autorizado.');}}
 function remove(j){try{storage.removeItem(key(j));}catch{available=false;throw Error('Não foi possível remover a tentativa local. Confira o histórico.');}}
 function notify(){let jobs=[],error='';try{jobs=read();}catch(e){error=e.message;}onPending(jobs,sending,error);}
 const cmd=j=>JSON.parse(j.body).command;
 const match=j=>{const c=cmd(j);return JSON.stringify([j.path,c.round,c.game,c.board??-1]);};
 async function retry(id,automatic=false){
  if(sending)throw Error('Já existe uma operação em envio.');const j=read().find(x=>x.id===id);if(!j||j.state==='blocked')throw Error('Operação indisponível. Confira o resultado oficial antes de criar outra tentativa.');
  if(automatic&&(cmd(j).type!=='result'||(j.retryAt||0)>now()))return null;
  sending=j.id;notify();
  try{
   const next=await send(j.path,j.body);
   if(next?.operation?.id!==j.id||!Number.isSafeInteger(next.operation.appliedRevision)||typeof next.operation.replayed!=='boolean')throw Error('Resposta sem comprovante válido.');
   remove(j);return next;
  }catch(e){
   // A second tab may already have received the same receipt; never recreate a removed entry.
   if(storage.getItem(key(j))!==null){
    const definitive=Number.isInteger(e.status)&&e.status>=400&&e.status<500&&![408,425,429].includes(e.status);
    if(definitive){j.state='blocked';j.error=e.message||'Operação recusada.';}else{j.retryAt=now()+(e.status===429?60000:15000);j.error='Confirmação indisponível. O Host pode já ter gravado a operação.';}
    write(j);
   }
   if(Number.isInteger(e.status)&&e.status>=400&&e.status<500&&![408,425,429].includes(e.status))throw e;
   throw Error('Confirmação indisponível. Operação guardada na fila local.');
  }finally{sending=null;notify();}
 }
 return {setScope(s){if(sending)throw Error('Aguarde a confirmação em andamento.');activeScope=s;notify();},scope:()=>activeScope,refresh:notify,items:read,hasPending(path=null){try{return read().some(j=>!path||j.path===path);}catch{return true;}},inFlight:()=>sending!==null,autoNext(){try{if(sending)return null;return read().find(j=>j.state==='pending'&&cmd(j).type==='result'&&(j.retryAt||0)<=now())?.id||null;}catch{return null;}},
  submit(path,revision,command,label=''){
   if(!activeScope||!pathOk(path))throw Error('Identidade da fila ainda não confirmada.');const jobs=read();
   if(jobs.length>=100)throw Error('Fila local cheia (100 operações). Confira as tentativas antes de continuar.');
   const id=newOperationId(),j={id,scope:activeScope,path,body:JSON.stringify({revision,command,operationId:id}),label:String(label).slice(0,160),created:now(),state:'pending',retryAt:0,error:''};
   if(j.body.length>64000)throw Error('Operação acima do limite local.');
   const related=jobs.filter(x=>x.path===path);if(related.length&&(command.type!=='result'||related.some(x=>cmd(x).type!=='result'||match(x)===match(j))))throw Error('Há uma operação pendente nesta partida ou rodada. Abra a aba Fila local para conferir ou descartar a tentativa.');
   write(j);notify(); // Persist before the first network request.
   if(sending||!isOnline()||jobs.some(x=>x.state==='pending'))return Promise.resolve({queued:true});return retry(id);
  },retry,discard(id){if(sending)return false;const j=read().find(x=>x.id===id);if(!j)return false;remove(j);notify();return true;},available:()=>available};
}
function renderPending(node,jobs,sending,error,retry,discard,enabled=true){
 queueIndicator(jobs,sending,error);node.replaceChildren();if(error)node.append(el('p',error,'error'));if(!jobs.length){if(!error)node.append(el('p','Nenhuma operação pendente neste dispositivo.'));return;}
 node.append(el('h3',`Fila local · ${jobs.length} operação(ões)`),el('p','Somente resultados já confirmados pelo Host entram na classificação. Resultados enviados serão retomados automaticamente quando a comunicação voltar; outros comandos exigem reenvio manual.'));
 for(const j of jobs){const c=JSON.parse(j.body).command,box=el('div',undefined,'game');box.append(el('strong',sending===j.id?'Aguardando confirmação…':j.state==='blocked'?'Requer conferência':'Pendente de confirmação'),el('p',`${j.label?j.label+' · ':''}${c.type==='result'?`Rodada ${c.round} · ${c.board===undefined?'Partida '+(c.game+1):'Confronto '+(c.game+1)+' / tabuleiro '+(c.board+1)} · ${c.result}`:c.type}`),el('small','ID: '+j.id+' · '+new Date(j.created).toLocaleString('pt-BR')));
  if(j.error)box.append(el('p',j.error,j.state==='blocked'?'error':''));if(j.state==='blocked')box.append(el('p','Confira os dados oficiais e o histórico antes de descartar. Para corrigir, selecione novamente com a revisão atual. Não há sobrescrita automática.'));
  const again=btn('Reenviar / confirmar',()=>retry(j.id)),cancel=btn('Descartar tentativa',()=>discard(j.id),true);again.disabled=!!sending||!enabled||j.state==='blocked';cancel.disabled=!!sending;box.append(again,cancel);node.append(box);
 }
 if(!enabled)node.append(el('p','Acesso ainda não validado. Nenhuma tentativa será enviada até a autorização ser confirmada.'));
}
function commandRequest(path,body,headers){const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),12000);return api(path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body,signal:ac.signal}).finally(()=>clearTimeout(timer));}
function table(headers,rows){const wrap=el('div',undefined,'table-wrap'),t=el('table'),head=el('thead'),hr=el('tr');headers.forEach(h=>hr.append(el('th',h)));head.append(hr);t.append(head);const body=el('tbody');rows.forEach(row=>{const tr=el('tr');row.forEach(v=>tr.append(el('td',String(v??'—'))));body.append(tr);});t.append(body);wrap.append(t);return wrap;}
const permissionLabels={result:'Lançar resultados pendentes',correct:'Corrigir resultados registrados',advance:'Decidir avanço em eliminatórias',review:'Conferir rodada',reopen:'Reabrir conferência',generate:'Gerar próxima rodada',incident:'Registrar ocorrências',resolveIncident:'Resolver ou reabrir ocorrências'};
const permissionText=p=>p?.length?p.map(k=>permissionLabels[k]||k).join(' · '):'Somente consulta';
const results=['1-0','½-½','0-1','1F-0F','0F-1F','0F-0F'];
// Keep the actual select and button nodes mounted for unchanged matches, including
// while the native mobile picker is open. Only changed cards are replaced.
const projectionViews=new WeakMap();
const gameKey=(s,g)=>JSON.stringify([s.round,g.game,g.board??-1]);
const hasResultDraft=node=>Array.from(node.querySelectorAll('select[data-saved]')).some(x=>!x.dataset.queued&&x.value!==x.dataset.saved);
function discardResultDrafts(node){for(const x of node.querySelectorAll('select[data-saved]')){if(x.dataset.queued)continue;x.value=x.dataset.saved;x.dispatchEvent(new Event('change'));}}
function renderProjection(node,s,edit,canEdit=()=>true,canAdvance=()=>true,standingsTarget=null){
 const identity=JSON.stringify([s.id??s.member?.id??'viewer',s.kind]);
 let v=projectionViews.get(node);
 if(!v||v.identity!==identity||!node.contains(v.games)){
  v={identity,title:el('h2'),info:el('p'),warning:el('div'),games:el('div'),standings:el('div'),entries:new Map()};projectionViews.set(node,v);
  v.warning.setAttribute('role','status');v.warning.hidden=true;
  node.replaceChildren(v.title,v.info,el('h3','Última rodada'),v.warning,v.games);if(standingsTarget){standingsTarget.replaceChildren(el('h2','Classificação'),v.standings);}else node.append(el('h3','Classificação'),v.standings);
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
   const box=el('div',undefined,'game');box.dataset.gameKey=key;const next={box,signature,edit,table:g.table};
   box.append(el('strong',`${g.table==='Folga'?'Folga':'Mesa '+g.table} · ${g.white}${g.black?' × '+g.black:''}`),el('p',`Resultado: ${g.result??'Pendente'}${g.advance?' · Avança: '+g.advance:''}`));
   if(editable){const row=el('div',undefined,'row'),sel=el('select');sel.setAttribute('aria-label','Resultado mesa '+g.table);const none=el('option','Selecione o resultado');none.value='';sel.append(none);for(const value of results.filter(x=>!s.knockout||x!=='0F-0F')){const o=el('option',value);o.value=value;sel.append(o);}sel.value=g.result||'';sel.dataset.saved=sel.value;
    const save=btn('Salvar',()=>{if(!sel.value||sel.value===g.result)return;if(g.result&&!confirm('Corrigir o resultado já registrado?'))return;next.edit({type:'result',round:s.round,game:g.game,board:g.board,result:sel.value,confirm:!!g.result,gameRevision:g.gameRevision});});
    const hint=el('small');const update=()=>{const dirty=sel.value!==sel.dataset.saved;hint.textContent=sel.dataset.queued?sel.dataset.queued+' · Consulte a aba Fila local.':(dirty?'Seleção ainda não salva.':'');sel.disabled=!!sel.dataset.queued;save.disabled=!!sel.dataset.queued||!sel.value||!dirty;};sel.addEventListener('change',update);update();row.append(sel,save);box.append(row,hint);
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

function markQueuedResults(node,jobs,path){
 const pending=new Map();for(const j of jobs){const c=JSON.parse(j.body).command;if(j.path===path&&c.type==='result')pending.set(JSON.stringify([c.round,c.game,c.board??-1]),{label:(j.state==='blocked'?'Requer conferência: ':'Na fila local, não confirmado: ')+c.result,result:c.result});}
 for(const box of node.querySelectorAll('[data-game-key]')){const sel=box.querySelector('select[data-saved]');if(!sel)continue;const queued=pending.get(box.dataset.gameKey),label=queued?.label||'';if((sel.dataset.queued||'')!==label){if(queued&&Array.from(sel.options).some(o=>o.value===queued.result))sel.value=queued.result;sel.dataset.queued=label;sel.dispatchEvent(new Event('change'));}}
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

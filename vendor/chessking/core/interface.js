/* ChessKing — preferências locais e quadro visual somente para consulta. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ChessInterface=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const CORE=['players','rounds','rank'];
const OPTIONAL={cross:'Tabela cruzada',registry:'Cadastro permanente',awards:'Premiações',arbitration:'Arbitragem',exchange:'Intercâmbio',documents:'Documentos',teams:'Equipes',events:'Eventos multicategorias',display:'Modo Telão',statistics:'Estatísticas',connectivity:'Conectividade'};
function normalize(p){return {mode:p?.mode==='advanced'?'advanced':'simple',extras:Object.keys(OPTIONAL).filter(k=>Array.isArray(p?.extras)&&p.extras.includes(k))};}
function visible(p,k){p=normalize(p);return CORE.includes(k)||p.mode==='advanced'||p.extras.includes(k);}
// Preserve numeric cells; neutralize spreadsheet formula prefixes in text,
// including whitespace/control characters which some spreadsheet readers ignore.
function csv(rows){return '\ufeff'+rows.map(r=>r.map(v=>{let s=String(v??'');if(typeof v==='string'&&(/^[\s\u0000-\u001f\u007f]*[=+@\-＝＋＠－]/u.test(s)||/^[\t\r\n]/.test(s)))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}).join(';')).join('\r\n');}
const xml=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function wrap(s,limit=29){const out=[];let line='';for(const word of String(s).trim().split(/\s+/)){const chars=Array.from(word);if(line&&Array.from(line+' '+word).length>limit){out.push(line);line='';}if(chars.length>limit){if(line){out.push(line);line='';}while(chars.length>limit)out.push(chars.splice(0,limit).join(''));line=chars.join('');}else line+=(line?' ':'')+word;}if(line||!out.length)out.push(line);return out;}
const pts=n=>String(n??0).replace('.',',');
const labels={'1-0':'1–0','0-1':'0–1','½-½':'½–½','1F-0F':'1–0 (W.O.)','0F-1F':'0–1 (W.O.)','0F-0F':'0–0 (W.O.)'};
const byes={requested:'Folga solicitada',schedule:'Folga de calendário',advance:'Avanço sem partida',manual:'Folga manual',automatic:'Folga automática'};
function board(t,E,from=1,to=t.rounds.length){
 const rounds=t.rounds.filter(r=>r.no>=from&&r.no<=to);if(!rounds.length)throw Error('Nenhuma rodada gerada neste intervalo.');
 const counts=new Map();for(const p of t.players)counts.set(p.name,(counts.get(p.name)||0)+1);const names=new Map(t.players.map(p=>[p.id,p.name+(counts.get(p.name)>1?' (#'+p.seed+')':'')]));const label=id=>names.get(id)||'—';const ko=E.knockout(t),pad=24,col=350,gap=52,boxW=col-gap,top=140;const cards=[],links=[],last=new Map();let maxY=top;
 const heading=wrap(t.name,Math.max(12,Math.floor((rounds.length*col-gap)/22)));const offset=(heading.length-1)*27;
 for(const [i,r] of rounds.entries()){
  let y=top+offset,x=pad+i*col;const stage=r.stage||'';
  const column={x,r,stage,items:[]};cards.push(column);
  for(const [j,g] of r.games.entries()){
   const isGame=g.black!==null&&g.black!==undefined;const win=ko&&isGame?E.winner(g):null;
   const players=[{id:g.white,prefix:isGame?'B · ':''},...(isGame?[{id:g.black,prefix:'P · '}]:[])];
   const hLabel=isGame?'Mesa '+(j+1)+(g.stage?' · '+g.stage:''):byes[g.byeKind]||'Folga automática';
   const foot=isGame?(labels[g.result]||'Pendente')+(ko&&g.result==='½-½'?(win?' · Desempate decidido':' · Desempate pendente'):''):'BYE · '+pts(g.byePoints)+' pt';
   const item={x,y,w:boxW,head:wrap(hLabel,25),foot:wrap(foot,25),players:[],g};let cursor=y+12+item.head.length*17+9;
   for(const p of players){const lines=wrap(p.prefix+label(p.id),22);const py=cursor;const ph=lines.length*17+12;const mark=ko&&(win===p.id||!isGame&&g.byeKind==='advance');item.players.push({...p,lines,y:py,h:ph,mark});const anchor=py+ph/2;
    if(ko&&last.has(p.id)){const prev=last.get(p.id);links.push({x1:prev.x,y1:prev.y,x2:x,y2:anchor,loss:prev.loss,span:i-prev.i});}
    if(ko)last.set(p.id,{x:x+boxW,y:anchor,i,loss:!!win&&win!==p.id});cursor+=ph+4;
   }
   item.footY=cursor+3;item.h=item.footY-y+item.foot.length*16+12;column.items.push(item);y+=item.h+14;
  }maxY=Math.max(maxY,y);
 }
 const width=2*pad+rounds.length*col-gap;const champion=ko?E.elimination(t).champion:null;const footer=wrap(champion?'Campeão do torneio: '+label(champion):ko?'Verde: avanço · tracejado: repescagem ou etapa saltada':'B = brancas · P = pretas · BYE = folga',Math.floor((width-2*pad)/11));const height=maxY+68+(footer.length-1)*16;
 const tx=(x,y,s,size=14,fill='#243c32',weight=400)=>`<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-size="${size}" fill="${fill}" font-weight="${weight}">${xml(s)}</text>`;
 const texts=(x,y,ls,size,fill,weight,step)=>ls.map((s,i)=>tx(x,y+i*step,s,size,fill,weight)).join('');
 const rect=(x,y,w,h,fill,stroke='none',rx=8)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}"/>`;
 let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><title>${xml(t.name)} — rodadas ${rounds[0].no} a ${rounds.at(-1).no}</title>${rect(0,0,width,height,'#f3f6f2','none',0)}${rect(pad,18,42,5,'#17684f')}${texts(pad,49,heading,24,'#18382d',700,27)}${tx(pad,77+offset,ko?'Chave dinâmica · etapas realizadas':'Panorama de confrontos',17,'#17684f',700)}${tx(pad,98+offset,'Rodadas '+rounds[0].no+'–'+rounds.at(-1).no+' de '+t.rounds.length+' geradas',13,'#52695d')}`;
 for(const l of links){const a=l.x1+12;svg+=`<path d="M${l.x1} ${l.y1} H${a} V${l.y2} H${l.x2}" fill="none" stroke="${l.loss?'#a46b36':'#418664'}" stroke-width="1.7" ${l.loss||l.span>1?'stroke-dasharray="5 4"':''} opacity=".75"/>`;}
 // Draw cards over paths, avoiding a fictitious bracket or future pairings.
 for(const c of cards){svg+=tx(c.x,top+offset-20,'Rodada '+c.r.no+(c.stage?' · '+(c.stage.length>26?'Etapas da chave':c.stage):''),15,'#17684f',700);for(const a of c.items){svg+=rect(a.x,a.y,a.w,a.h,'#ffffff','#cbdad0');svg+=texts(a.x+12,a.y+22,a.head,13,'#52695d',700,17);for(const p of a.players){svg+=rect(a.x+9,p.y,a.w-18,p.h,p.mark?'#dceee0':'#f0f4f0');svg+=texts(a.x+16,p.y+18,p.lines,14,'#18382d',p.mark?700:400,17);}svg+=texts(a.x+12,a.footY+12,a.foot,13,a.g.result?'#17684f':'#7a562b',700,16);}}
 svg+=texts(pad,maxY+16,footer,13,'#345a46',700,16);svg+=tx(pad,maxY+39+(footer.length-1)*16,'ChessKing · somente rodadas geradas',11,'#52695d');svg+='</svg>';return {svg,width,height,from:rounds[0].no,to:rounds.at(-1).no};
}
return {CORE,OPTIONAL,normalize,visible,board,csv};});

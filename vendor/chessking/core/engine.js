/* ChessKing — motor suíço avançado independente, não homologado. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ChessEngine=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const RESULTS={'1-0':[1,0],'0-1':[0,1],'½-½':[.5,.5],'1F-0F':[1,0],'0F-1F':[0,1],'0F-0F':[0,0],BYE:[1,0]};
const CRITERIA={
 bh1:{label:'BH-1',name:'Buchholz Cut-1',help:'Buchholz com um corte; no modelo 2026, prioriza rodadas voluntariamente não disputadas.'},
 bh:{label:'BH',name:'Buchholz',help:'Soma das contribuições dos adversários; no modelo 2026 inclui ajustes e adversários virtuais.'},
 sb:{label:'SB',name:'Sonneborn-Berger',help:'Soma das contribuições dos adversários multiplicadas pelo resultado de cada rodada.'},
 win:{label:'WIN',name:'Vitórias por pontuação',help:'Rodadas com 1 ponto, inclusive folgas e W.O. (FIDE WIN).'},
 won:{label:'WON',name:'Vitórias jogadas',help:'Partidas efetivamente vencidas no tabuleiro (FIDE WON).'},
 wins:{label:'V',name:'Vitórias',help:'Número de vitórias, incluindo W.O.; não inclui BYE.'},
 de:{label:'DE',name:'Confronto direto',help:'Pontos nos jogos efetivamente disputados entre os empatados neste estágio. No modelo 2026 usa médias por adversário, reavalia subgrupos e pode separar um líder garantido; no legado exige grupo completo.'},
 bh2:{label:'BH-2',name:'Buchholz Cut-2',help:'Buchholz descartando os dois menores valores disponíveis.'},
 bhm:{label:'BH-M',name:'Buchholz mediano',help:'Buchholz descartando o menor e o maior valor (dois adversários distintos).'},
 ps:{label:'PS',name:'Pontuação progressiva',help:'Soma dos totais acumulados após cada rodada gerada; inclui pontos de BYE e W.O. Durante rodada aberta, o valor é provisório.'},
 bw:{label:'BW',name:'Vitórias com pretas',help:'Número de partidas efetivamente vencidas com as peças pretas, sem W.O.'},
 aro:{label:'ARO',name:'Média do Elo dos adversários',help:'Média dos Elos iniciais dos adversários jogados. Se algum jogador do grupo não tiver média completa (adversário sem Elo ou nenhum jogo), o critério é pulado para todo o grupo.'}
};
const PRESETS={bh:['bh1','bh','sb','wins'],sb:['sb','bh','bh1','wins'],wins:['wins','bh','bh1','sb'],direct:['de','bh1','bh','sb','wins']};
const validOrder=a=>Array.isArray(a)&&a.length<=Object.keys(CRITERIA).length&&new Set(a).size===a.length&&a.every(k=>Object.hasOwn(CRITERIA,k));
const tieOrder=t=>validOrder(t.tieOrder)?[...t.tieOrder]:[...(PRESETS[t.tie]||PRESETS.bh)];
const played=r=>['1-0','0-1','½-½'].includes(r);
const suggest=n=>Math.max(1,Math.min(n-1+(n%2),Math.ceil(Math.log2(Math.max(2,n)))));
function stats(t, rounds=t.rounds){
 const map=new Map(t.players.map(p=>[p.id,{...p,points:0,wins:0,draws:0,losses:0,byes:0,allocatedByes:0,fullFree:0,win:0,won:0,playedOpponents:[],floats:[],whites:0,blacks:0,colors:[],opponents:[],cells:[],bh:0,bh1:0,bh2:0,bhm:0,sb:0,ps:0,bw:0,aro:null,de:null,delta:0}]));
 for(const rd of rounds){const pre=new Map([...map].map(([id,p])=>[id,p.points]));for(const g of rd.games){let a=map.get(g.white),b=map.get(g.black);if(!a)continue;const res=RESULTS[g.result];if(!b){if(g.result==='BYE'){a.points+=g.byePoints??1;a.byes++;if(!['requested','schedule','advance'].includes(g.byeKind))a.allocatedByes++;if((g.byePoints??1)===1){a.fullFree++;a.win++;}}a.cells.push({round:rd.no,opp:null,color:'',result:g.result,points:g.byePoints??1,byeKind:g.byeKind||'automatic'});continue;}
 a.opponents.push(b.id);b.opponents.push(a.id);a.cells.push({round:rd.no,opp:b.id,color:'B',result:g.result,points:res?.[0]});b.cells.push({round:rd.no,opp:a.id,color:'P',result:g.result,points:res?.[1]});
 if(!res)continue;a.points+=res[0];b.points+=res[1];if(res[0]===1){a.wins++;a.win++;}if(res[1]===1){b.wins++;b.win++;}if(res[0]===.5){a.draws++;b.draws++;}if(res[0]===0)a.losses++;if(res[1]===0)b.losses++;
 if(played(g.result)){a.playedOpponents.push(b.id);b.playedOpponents.push(a.id);const d=pre.get(a.id)-pre.get(b.id);a.floats.push({round:rd.no,d:Math.sign(d)});b.floats.push({round:rd.no,d:-Math.sign(d)});if(res[0]===1)a.won++;if(res[1]===1){b.bw++;b.won++;}a.whites++;b.blacks++;a.colors.push('W');b.colors.push('B');if(a.elo>0&&b.elo>0){const e=1/(1+10**((b.elo-a.elo)/400));a.delta+=(t.k||20)*(res[0]-e);b.delta+=(t.k||20)*(res[1]-(1-e));}}else{if(res[0]===1)a.fullFree++;if(res[1]===1)b.fullFree++;}
 }for(const s of map.values())s.ps+=s.points;}
 for(const s of map.values()){const vals=[],ratings=[];for(const c of s.cells){if(c.points===undefined)continue; // local, deliberately simplified unplayed-round treatment
 if(c.opp&&played(c.result)){const v=map.get(c.opp).points;vals.push(v);ratings.push(map.get(c.opp).elo);s.sb+=v*c.points;}}
 vals.sort((a,b)=>a-b);const sum=a=>a.reduce((x,y)=>x+y,0);
 s.bh=sum(vals);s.bh1=sum(vals.slice(1));s.bh2=sum(vals.slice(2));s.bhm=sum(vals.slice(1,-1));
 s.aro=ratings.length&&ratings.every(v=>Number.isFinite(v)&&v>0)?Math.round(sum(ratings)/ratings.length):null;}
 if(t.tieModel==='fide2026'&&!knockout(t))modernTies(t,rounds,map);
 return map;
}
// C.07 arts. 15–16: calculate standings separately from adjusted opponent scores.
function modernTies(t,rounds,map){
 const swiss=format(t)==='swiss',sum=a=>a.reduce((x,y)=>x+y,0),records=new Map(),adjusted=new Map();
 for(const s of map.values()){
  const byRound=new Map(s.cells.map(c=>[c.round,c]));const cells=[];
  for(const rd of rounds){const c=byRound.get(rd.no);if(c&&c.points!==undefined)cells.push(c);else if(!c&&swiss&&roundDone(rd))cells.push({round:rd.no,opp:null,result:'BYE',points:0,byeKind:'requested'});}
  const rs=cells.filter(c=>c.result).map(c=>({...c,voluntary:!played(c.result)&&(c.opp?c.points===0:!['automatic','manual','schedule','advance'].includes(c.byeKind)&&c.points<1)}));
  let laterNonVur=false,score=s.points;
  for(let i=rs.length-1;i>=0;i--){const c=rs[i];if(swiss&&c.voluntary&&!c.opp&&!laterNonVur)score+=.5-c.points;if(!c.voluntary)laterNonVur=true;}
  records.set(s.id,rs);adjusted.set(s.id,score);
 }
 for(const s of map.values()){
  const vals=[];s.sb=0;
  for(const c of records.get(s.id)){
   if(!swiss&&!c.opp)continue; // scheduled bye is not a game
   let value;
   if(c.opp&&(!swiss||played(c.result)))value=adjusted.get(c.opp);
   else value=Math.min(s.points,c.opp?adjusted.get(c.opp):t.limit*.5);
   vals.push({value,voluntary:swiss&&c.voluntary});s.sb+=value*c.points;
  }
  const cut=(n,median=false)=>{const a=[...vals];for(let i=0;i<n&&a.length;i++){const pool=a.some(v=>v.voluntary)?a.filter(v=>v.voluntary):a;const item=pool.reduce((x,y)=>x.value<=y.value?x:y);a.splice(a.indexOf(item),1);}if(median&&a.length){const item=a.reduce((x,y)=>x.value>=y.value?x:y);a.splice(a.indexOf(item),1);}return sum(a.map(v=>v.value));};
  s.bh=sum(vals.map(v=>v.value));s.bh1=cut(1);s.bh2=cut(2);s.bhm=cut(1,true);
 }
}

// Apply each criterion only within the still-tied group; never use a pairwise DE comparator.
function rank(t,rounds=t.rounds){
 const m=stats(t,rounds),keys=tieOrder(t),groups=(rows,get)=>{const buckets=new Map();for(const p of rows){const v=get(p);if(!buckets.has(v))buckets.set(v,[]);buckets.get(v).push(p);}return [...buckets.entries()].sort((a,b)=>b[0]-a[0]).map(x=>x[1]);};
 function split(rows,i){if(rows.length<=1)return rows;if(i>=keys.length)return rows.sort(seedSort);const key=keys[i];
  if(key==='de'&&t.tieModel==='fide2026'&&!knockout(t))return direct(rows,i);
  if(key==='de'){
   const ids=new Set(rows.map(p=>p.id));const matches=rows.map(p=>p.cells.filter(c=>ids.has(c.opp)&&played(c.result)));
   if(matches.some(a=>new Set(a.map(c=>c.opp)).size!==rows.length-1))return split(rows,i+1);
   rows.forEach((p,j)=>p.de=matches[j].reduce((a,c)=>a+c.points,0));
  }
  if(key==='aro'&&rows.some(p=>p.aro===null))return split(rows,i+1);
  return groups(rows,p=>p[key]).flatMap(g=>split(g,i+1));
 }
 function direct(rows,i){
  if(rows.length<=1)return rows;
  const ids=new Set(rows.map(p=>p.id)),calc=rows.map(p=>{const games=new Map();for(const c of p.cells){if(!ids.has(c.opp)||!(played(c.result)||fixed(t)&&c.result&&c.opp))continue;const a=games.get(c.opp)||[];a.push(c.points);games.set(c.opp,a);}return {p,score:[...games.values()].reduce((x,a)=>x+a.reduce((a,b)=>a+b,0)/a.length,0),missing:rows.length-1-games.size,games};});
  if(calc.every(c=>!c.missing)){const parts=groups(calc,c=>c.score);calc.forEach(c=>c.p.de=c.score);return parts.length===1?split(rows,i+1):parts.flatMap(g=>direct(g.map(c=>c.p),i));}
  if(!fixed(t)){const top=calc.find(c=>calc.every(o=>o===c||c.score>o.score+o.missing));if(top){top.p.de=top.score;return [top.p,...direct(rows.filter(p=>p!==top.p),i)];}}
  return split(rows,i+1);
 }
 return groups([...m.values()],p=>p.points).flatMap(g=>split(g,0));
}
function seedSort(a,b){return (b.elo??-1)-(a.elo??-1)||a.seed-b.seed;}
function colorCost(p,c){const hist=p.colors;const balance=p.whites-p.blacks+(c==='W'?1:-1);const triple=hist.length>=2&&hist.at(-1)===c&&hist.at(-2)===c;return (Math.abs(balance)>2?5000:0)+(triple?5000:0)+Math.abs(balance)*12+(hist.at(-1)===c?8:0);}
function orientation(a,b,round,firstWhite){let x=colorCost(a,'W')+colorCost(b,'B'),y=colorCost(a,'B')+colorCost(b,'W');if(x===y){const preferred=(Math.min(a.seed,b.seed)+round+(firstWhite?0:1))%2===0;return preferred?{white:a.id,black:b.id,cost:x}:{white:b.id,black:a.id,cost:y};}return x<y?{white:a.id,black:b.id,cost:x}:{white:b.id,black:a.id,cost:y};}
const validBye=v=>[0,.5,1].includes(v);
function nextRoster(t){if(t.rounds.some(r=>r.games.some(g=>!g.result)))throw Error('Conclua todos os resultados antes de gerar outra rodada.');if(t.rounds.length>=t.limit)throw Error('Todas as rodadas previstas foram geradas.');const active=t.players.filter(p=>p.active!==false);if(active.length<2)throw Error('São necessários pelo menos dois jogadores ativos.');return {available:active.filter(p=>!validBye(p.nextBye)).map(p=>p.id),requested:active.filter(p=>validBye(p.nextBye)).map(p=>({white:p.id,black:null,result:'BYE',byePoints:p.nextBye,byeKind:'requested'}))};}
// Dutch-inspired: hard compatibility constraints, scoregroup/float priorities and deterministic matching.
function preference(p){const d=p.whites-p.blacks,h=p.colors;if(!h.length)return {color:null,strength:0};if(Math.abs(d)>1)return {color:d>0?'B':'W',strength:3};if(h.length>=2&&h.at(-1)===h.at(-2))return {color:h.at(-1)==='W'?'B':'W',strength:3};if(d)return {color:d>0?'B':'W',strength:2};return {color:h.at(-1)==='W'?'B':'W',strength:1};}
const topScorer=(p,t,no)=>no===t.limit&&p.points>(no-1)/2;
function incompatible(a,b,t,no){const x=preference(a),y=preference(b);return a.playedOpponents.includes(b.id)||x.strength===3&&y.strength===3&&x.color===y.color&&!topScorer(a,t,no)&&!topScorer(b,t,no);}
function swissOrientation(a,b,order,t,no){const x=preference(a),y=preference(b),rank=order.get(a.id)<order.get(b.id)?a:b;
 const cost=(p,c)=>{const pref=preference(p);return (pref.color&&pref.color!==c?100+(pref.strength===3?1000+Math.abs(p.whites-p.blacks)*100:pref.strength===2?10:0):0)+(colorCost(p,c)>=5000?10000:0);};
 let ac=cost(a,'W')+cost(b,'B'),bc=cost(a,'B')+cost(b,'W'),white;
 if(ac!==bc)white=ac<bc?a:b;else{for(let i=1;i<=Math.min(a.colors.length,b.colors.length);i++){if(a.colors.at(-i)!==b.colors.at(-i)){white=a.colors.at(-i)==='B'?a:b;break;}}if(!white){const pref=rank===a?x:y;white=pref.color?(pref.color==='W'?rank:rank===a?b:a):((order.get(rank.id)%2===0)===t.firstWhite?rank:rank===a?b:a);}}
 return {white:white.id,black:white===a?b.id:a.id,cost:Math.min(ac,bc)};
}
// Edmonds' blossom: finds a maximum matching in a general compatibility graph.
// Ordered adjacency gives deterministic preferences; local exchanges then improve quality.
function matching(graph){const n=graph.length,match=Array(n).fill(-1);let parent,base,used,blossom;
 function lca(a,b){const seen=Array(n).fill(false);while(true){a=base[a];seen[a]=true;if(match[a]===-1)break;a=parent[match[a]];}while(true){b=base[b];if(seen[b])return b;b=parent[match[b]];}}
 function mark(v,b,child){while(base[v]!==b){blossom[base[v]]=blossom[base[match[v]]]=true;parent[v]=child;child=match[v];v=parent[match[v]];}}
 function find(root){parent=Array(n).fill(-1);base=Array.from({length:n},(_,i)=>i);used=Array(n).fill(false);used[root]=true;const q=[root];for(let i=0;i<q.length;i++){const v=q[i];for(let u of graph[v]){if(base[v]===base[u]||match[v]===u)continue;if(u===root||match[u]!==-1&&parent[match[u]]!==-1){const b=lca(v,u);blossom=Array(n).fill(false);mark(v,b,u);mark(u,b,v);for(let j=0;j<n;j++)if(blossom[base[j]]){base[j]=b;if(!used[j]){used[j]=true;q.push(j);}}}else if(parent[u]===-1){parent[u]=v;if(match[u]===-1)return u;u=match[u];used[u]=true;q.push(u);}}}return -1;}
 // Seed with a greedy matching before augmenting; no search budget can silently lose feasibility.
 for(let v=0;v<n;v++)if(match[v]===-1){const u=graph[v].find(u=>match[u]===-1);if(u!==undefined){match[v]=u;match[u]=v;}}
 for(let v=0;v<n;v++)if(match[v]===-1){let u=find(v);while(u!==-1){const p=parent[u],next=p===-1?-1:match[p];match[u]=p;if(p!==-1)match[p]=u;u=next;}}
 return match;
}
function pair(t){const {available,requested}=nextRoster(t),m=stats(t),p=available.map(id=>m.get(id)).sort((a,b)=>b.points-a.points||seedSort(a,b)),no=t.rounds.length+1;
 if(!p.length)return {no,games:requested,warnings:['Todos os jogadores ativos solicitaram folga nesta rodada.']};
 const order=new Map([...m.values()].sort(seedSort).map((x,i)=>[x.id,i]));
 const unplayed=x=>no-1-x.colors.length;
 const candidates=p.length%2?p.filter(x=>!x.allocatedByes&&!x.fullFree).sort((a,b)=>a.points-b.points||unplayed(a)-unplayed(b)||seedSort(b,a)):[null];
 if(!candidates.length)throw Error('Não há jogador elegível para a folga automática. Revise a disponibilidade com a arbitragem.');
 for(const bye of candidates){const list=p.filter(x=>x!==bye),n=list.length;let games=[];
  if(no===1){const h=n/2;games=list.slice(0,h).map((a,i)=>{const b=list[i+h],white=(order.get(a.id)%2===0)===t.firstWhite?a:b;return {white:white.id,black:(white===a?b:a).id,result:null};});}
  else{
   const edges=Array.from({length:n},()=>Array(n).fill(null)),group=new Map();for(let i=0;i<n;i++){const key=list[i].points;if(!group.has(key))group.set(key,[]);group.get(key).push(i);}const pos=new Map();for(const ids of group.values())ids.forEach((idx,j)=>pos.set(idx,{j,h:Math.floor(ids.length/2),len:ids.length}));
   for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const a=list[i],b=list[j];if(incompatible(a,b,t,no))continue;const o=swissOrientation(a,b,order,t,no),gap=a.points-b.points,ai=pos.get(i),bj=pos.get(j);let float=0;if(gap){for(const [x,d] of [[a,1],[b,-1]])for(const h of x.floats)if(h.d===d&&no-h.round<=2)float+=no-h.round===1?12:4;}
    const split=gap?ai.len-1-ai.j+bj.j:(ai.j<ai.h&&bj.j>=ai.h?0:100)+Math.abs(bj.j-ai.j-ai.h);
    // Prefer fewer cross-group pairs, smaller score gaps, colour preferences, recent floats, then subgroup order.
    edges[i][j]=edges[j][i]={...o,w:(gap?1e7+gap*1e6:0)+o.cost*100+float*100+split};}
   const graph=edges.map(row=>row.map((e,i)=>e?i:-1).filter(i=>i!==-1).sort((a,b)=>row[a].w-row[b].w||a-b));const match=matching(graph);if(match.some(x=>x<0))continue;
   const pairs=[];for(let i=0;i<n;i++)if(i<match[i])pairs.push([i,match[i]]);
   // Improve the matching without ever violating compatibility. Bounded passes, not exhaustive Dutch enumeration.
   for(let pass=0;pass<8;pass++){let changed=false;for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++){const [a,b]=pairs[i],[c,d]=pairs[j],old=edges[a][b].w+edges[c][d].w;let best=old,swap=null;for(const q of [[[a,c],[b,d]],[[a,d],[b,c]]]){const x=edges[q[0][0]][q[0][1]],y=edges[q[1][0]][q[1][1]];if(x&&y&&x.w+y.w<best){best=x.w+y.w;swap=q;}}if(swap){[pairs[i],pairs[j]]=swap;changed=true;}}if(!changed)break;}
   games=pairs.map(([a,b])=>({...edges[a][b],result:null}));games.sort((a,b)=>Math.max(m.get(b.white).points,m.get(b.black).points)-Math.max(m.get(a.white).points,m.get(a.black).points)||m.get(b.white).points+m.get(b.black).points-m.get(a.white).points-m.get(a.black).points||Math.min(order.get(a.white),order.get(a.black))-Math.min(order.get(b.white),order.get(b.black)));
  }
  const warnings=games.some(g=>g.cost>=10000)?['Preferência absoluta de cor flexibilizada na última rodada para jogador acima de 50%; confira.']:[];
  const clean=games.map(({white,black,result})=>({white,black,result}));if(bye)clean.push({white:bye.id,black:null,result:'BYE',byePoints:t.byePoints,byeKind:'automatic'});return {no,games:[...clean,...requested],warnings};
 }
 throw Error('Não existe emparceiramento automático compatível com as restrições de adversários, cores e folga. A arbitragem pode revisar a disponibilidade ou usar o modo manual com justificativa.');
}

const FORMATS={swiss:'Sistema suíço',rr:'Todos contra todos — turno único',rr2:'Todos contra todos — turno e returno',ko:'Eliminatória simples',deko:'Eliminatória dupla'};
const format=t=>t.format||'swiss';
const knockout=t=>['ko','deko'].includes(format(t));
const fixed=t=>format(t)!=='swiss';
const roster=t=>t.players.filter(p=>p.active!==false).sort(seedSort);
function planned(t){const n=roster(t).length;if(n<2)return 1;switch(format(t)){case'rr':case'rr2':return (n-1+n%2)*(format(t)==='rr2'?2:1);case'ko':return Math.ceil(Math.log2(n));case'deko':return 2*n-1;default:return t.limit;}}
const winner=g=>!g.black?null:['1-0','1F-0F'].includes(g.result)?g.white:['0-1','0F-1F'].includes(g.result)?g.black:g.result==='½-½'&&[g.white,g.black].includes(g.advance)?g.advance:null;
const gameDone=(r,g)=>!!g.result&&(!r.knockout||!g.black||!!winner(g));
const roundDone=r=>r.games.every(g=>gameDone(r,g));
function elimination(t,rounds=t.rounds){const lives=format(t)==='deko'?2:1;const m=new Map(roster(t).map(p=>[p.id,{losses:0,out:0}]));for(const r of rounds)for(const g of r.games){const w=winner(g);if(!w||!g.black)continue;const l=m.get(w===g.white?g.black:g.white);if(l&&++l.losses===lives)l.out=r.no;}const remaining=[...m].filter(([,v])=>v.losses<lives).map(([id])=>id);return {m,remaining,champion:rounds.length&&rounds.every(roundDone)&&remaining.length===1?remaining[0]:null};}
function finished(t){return knockout(t)?!!elimination(t).champion:t.rounds.length>=t.limit&&t.rounds.every(roundDone);}
function scheduled(t){const f=format(t),no=t.rounds.length+1,p=roster(t);if(p.length<2)throw Error('São necessários pelo menos dois jogadores ativos.');if(t.rounds.some(r=>!roundDone(r)))throw Error('Conclua todos os resultados e desempates antes de gerar outra rodada.');if(finished(t)||no>planned(t))throw Error('Torneio concluído.');
 if(f==='rr'||f==='rr2'){
  let ring=p.map(x=>x.id);if(ring.length%2)ring.push(null);const cycle=ring.length-1,idx=(no-1)%cycle,returnLeg=no>cycle;const positions=new Map(p.map((x,i)=>[x.id,i]));if(idx)ring=[ring[0],...ring.slice(-idx),...ring.slice(1,-idx)];const games=[];for(let i=0;i<ring.length/2;i++){let a=ring[i],b=ring[ring.length-1-i];if(!a||!b){games.push({white:a||b,black:null,result:'BYE',byePoints:0,byeKind:'schedule'});continue;}if(p.length%2){const ai=positions.get(a),bi=positions.get(b),forward=(bi-ai+p.length)%p.length<=Math.floor(p.length/2);if(forward!==t.firstWhite)[a,b]=[b,a];}else if((i===0?idx%2:i%2)!==(t.firstWhite?0:1))[a,b]=[b,a];if(returnLeg)[a,b]=[b,a];games.push({white:a,black:b,result:null});}return {no,games:games.sort((a,b)=>Number(!a.black)-Number(!b.black)),stage:returnLeg?'Returno':'Turno'};
 }
 const {m,remaining}=elimination(t),st=stats(t);const games=[];const add=(ids,stage)=>{let group=ids.map(id=>st.get(id)).sort(seedSort);if(group.length%2){const free=group.slice().sort((a,b)=>a.byes-b.byes||seedSort(a,b))[0];group=group.filter(x=>x!==free);games.push({white:free.id,black:null,result:'BYE',byePoints:0,byeKind:'advance',stage});}while(group.length){const a=group.shift();let j=group.length-1;while(j>0&&a.opponents.includes(group[j].id))j--;if(a.opponents.includes(group[j].id))j=group.length-1;const b=group.splice(j,1)[0],o=orientation(a,b,no,t.firstWhite);games.push({white:o.white,black:o.black,result:null,stage});}};
 let stage;if(f==='ko'){stage=remaining.length<=2?'Final':remaining.length<=4?'Semifinal':'Eliminatória';add(remaining,stage);}else{const upper=remaining.filter(id=>m.get(id).losses===0),lower=remaining.filter(id=>m.get(id).losses===1);if(upper.length===1&&lower.length===1){stage='Grande final';add(remaining,stage);}else if(!upper.length&&lower.length===2){stage='Final de reinício';add(lower,stage);}else{stage='Chaves de vencedores e repescagem';if(upper.length>=2)add(upper,'Vencedores');if(lower.length>=2)add(lower,'Repescagem');}}
 if(!games.some(g=>g.black))throw Error('Não há confrontos disponíveis.');return {no,games:games.sort((a,b)=>Number(!a.black)-Number(!b.black)),stage,knockout:true};
}
function nextRound(t){return fixed(t)?scheduled(t):pair(t);}
function standings(t){const rows=rank(t);if(!knockout(t))return rows;const {m,champion}=elimination(t);return rows.sort((a,b)=>Number(b.id===champion)-Number(a.id===champion)||Number(m.has(b.id))-Number(m.has(a.id))||((m.get(b.id)?.out?0:1)-(m.get(a.id)?.out?0:1))||(m.get(b.id)?.out||0)-(m.get(a.id)?.out||0));}
function status(t,p){if(!knockout(t))return '';const {m,champion}=elimination(t),x=m.get(p.id);return !x?'Fora da chave':p.id===champion?'Campeão':x.out?(champion&&x.out===t.rounds.at(-1)?.no?'Vice-campeão':'Eliminado · R'+x.out):!t.rounds.length?'Inscrito':x.losses?'Repescagem':'Na disputa';}
// Count assignments by stable player ID; requested absences are not in available.
function manualIssues(available,games){
 const expected=new Set(available),slots=new Map();
 const add=(id,location,index,field)=>{if(!slots.has(id))slots.set(id,[]);slots.get(id).push({location,index,field});};
 games.forEach((g,i)=>{if(g.black){add(g.white,'Mesa '+(i+1)+' · Brancas',i,'white');add(g.black,'Mesa '+(i+1)+' · Pretas',i,'black');}else add(g.white,'Folga de emparceiramento',i,'white');});
 const missing=[...expected].filter(id=>!slots.has(id));
 const duplicates=[...slots].filter(([id,where])=>where.length>1).map(([id,where])=>({id,where}));
 const unexpected=[...slots].filter(([id])=>!expected.has(id)).map(([id,where])=>({id,where}));
 return {missing,duplicates,unexpected,valid:!missing.length&&!duplicates.length&&!unexpected.length};
}
// Build a complete, validated manual round; requested absences remain separate.
function manualRound(t,games,existing=null){
 let available,requested,no,previous;
 if(existing){if(existing!==t.rounds.at(-1)||existing.games.some(g=>g.black&&g.result))throw Error('Limpe os resultados das mesas antes de alterar os confrontos.');no=existing.no;previous=t.rounds.slice(0,-1);requested=existing.games.filter(g=>!g.black&&g.byeKind==='requested').map(g=>({...g}));available=existing.games.filter(g=>g.black||g.byeKind!=='requested').flatMap(g=>g.black?[g.white,g.black]:[g.white]);}
 else{({available,requested}=nextRoster(t));no=t.rounds.length+1;previous=t.rounds;}
 const issues=manualIssues(available,games);if(!issues.valid){const error=Error('Cada jogador disponível deve aparecer exatamente uma vez. Confira os nomes repetidos ou ausentes.');error.pairingIssues=issues;throw error;}
 const m=stats(t,previous),warnings=['Emparceiramento manual: confira as regras e preferências de cor.'];let allocated=0;
 const clean=games.map(g=>{if(g.black){if(m.get(g.white).playedOpponents.includes(g.black))throw Error('Confronto repetido: '+m.get(g.white).name+' × '+m.get(g.black).name+'.');if(colorCost(m.get(g.white),'W')>=5000||colorCost(m.get(g.black),'B')>=5000){if(!warnings.includes('Há uma preferência forte de cor não atendida.'))warnings.push('Há uma preferência forte de cor não atendida.');}return {white:g.white,black:g.black,result:null};}if(++allocated>1||!validBye(g.byePoints))throw Error('Folga de emparceiramento inválida.');const p=m.get(g.white);if(p.allocatedByes||p.fullFree)warnings.push('Atenção: '+p.name+' já recebeu folga de emparceiramento ou vitória sem jogar. Exceção manual.');return {white:g.white,black:null,result:'BYE',byePoints:g.byePoints,byeKind:'manual'};});
 if(allocated!==available.length%2)throw Error('Inclua todos os jogadores disponíveis e exatamente uma folga se o número for ímpar.');
 return {no,games:[...clean.filter(g=>g.black),...clean.filter(g=>!g.black),...requested],warnings,manual:true};
}
function consumeRequests(t,rd){for(const g of rd.games)if(g.byeKind==='requested'){const p=t.players.find(p=>p.id===g.white);if(p)delete p.nextBye;}}
function restoreRequests(t,rd){for(const g of rd.games)if(g.byeKind==='requested'){const p=t.players.find(p=>p.id===g.white);if(p&&p.active!==false&&!validBye(p.nextBye))p.nextBye=g.byePoints;}}
return {RESULTS,CRITERIA,PRESETS,preference,incompatible,matching,validOrder,tieOrder,played,suggest,stats,rank,pair,nextRoster,manualIssues,manualRound,validBye,consumeRequests,restoreRequests,FORMATS,format,fixed,knockout,planned,winner,gameDone,roundDone,elimination,finished,nextRound,standings,status};});

'use strict';
const {randomUUID}=require('node:crypto');
const E=require('../vendor/chessking/core/engine.js');
const T=require('../vendor/chessking/modules/teams/teams.js');
const A=require('../vendor/chessking/modules/arbitration/arbitration.js');
const F=require('../vendor/chessking/modules/connectivity/transfer.js');
const B=require('../vendor/chessking/modules/backup/backup.js');
const competition=(d,kind)=>kind==='individual'?d.events[0]:d.teamEvents[0];
const clone=x=>JSON.parse(JSON.stringify(x));
const requireThat=(v,m)=>{if(!v)throw Error(m)};
function apply(payload,kind,cmd,actor="Organizador (Host)"){
 const d=clone(payload),t=competition(d,kind),individual=kind==='individual',r=t.rounds.at(-1),op=cmd.type;
 const originalOperator=individual?A.get(t).operator:null;
 if(individual)A.get(t).operator=actor;
 const before=individual?A.snapshot(t):null;
 if(op==='generate'){
  if(individual){A.guard(t);requireThat(!E.finished(t),'Torneio concluído.');requireThat(t.rounds.every(E.roundDone),'Conclua a rodada anterior.');const rd=E.nextRound(t);t.rounds.push(rd);E.consumeRequests(t,rd);}
  else T.generate(t);
 }else if(op==='result'||op==='advance'){
  requireThat(r&&cmd.round===r.no,'Somente a última rodada pode ser editada nesta versão.');
  requireThat(Number.isInteger(cmd.game)&&cmd.game>=0,'Mesa inválida.');
  if(individual){A.assertEditable(t,r);const g=r.games[cmd.game];requireThat(g?.black,'Partida inválida ou folga.');
   if(op==='advance'){requireThat(r.knockout&&g.result==='½-½'&&[g.white,g.black].includes(cmd.advance),'Decisão de avanço inválida.');if(g.advance&&g.advance!==cmd.advance)requireThat(cmd.confirm===true,'Confirme a correção do avanço.');g.advance=cmd.advance;}
   else{requireThat(typeof cmd.result==='string'&&Object.hasOwn(E.RESULTS,cmd.result)&&cmd.result!=='BYE'&&(!r.knockout||cmd.result!=='0F-0F'),'Resultado inválido.');if(g.result&&g.result!==cmd.result)requireThat(cmd.confirm===true,'Confirme a correção do resultado.');if(g.result!==cmd.result){delete g.advance;g.result=cmd.result;}}
  }else{requireThat(op==='result'&&Number.isInteger(cmd.board)&&cmd.board>=0,'Tabuleiro inválido.');const g=r.matches[cmd.game]?.boards[cmd.board];requireThat(g&&T.RESULTS.includes(cmd.result),'Resultado ou tabuleiro inválido.');if(g.result&&g.result!==cmd.result)requireThat(cmd.confirm===true,'Confirme a correção do resultado.');g.result=cmd.result;}
 }else if(op==='review'||op==='reopen'){
  requireThat(individual&&r&&cmd.round===r.no,'Conferência indisponível.');
  if(op==='review'){requireThat(!A.reviewed(t,r),'Rodada já conferida.');A.review(t,r,actor,'Conferência no ChessKing Host.');}
  else A.reopen(t,r,cmd.reason);
 }else if(op==='incident'){
  requireThat(individual,'Ocorrências compatíveis com o Core são exclusivas de torneios individuais.');
  requireThat(typeof cmd.description==='string'&&cmd.description.trim()&&cmd.description.length<=1000,'Informe a descrição (até 1.000 caracteres).');
  requireThat(typeof cmd.category==='string'&&Object.hasOwn(A.TYPES,cmd.category),'Tipo de ocorrência inválido.');
  requireThat(cmd.round===null||Number.isSafeInteger(cmd.round)&&t.rounds.some(r=>r.no===cmd.round),'Rodada inválida.');
  A.incident(t,{id:randomUUID(),type:cmd.category,round:cmd.round,description:cmd.description});
 }else if(op==='resolveIncident'){
  requireThat(individual&&typeof cmd.id==='string'&&typeof cmd.reopen==='boolean','Ocorrência inválida.');
  A.closeIncident(t,cmd.id,cmd.resolution,cmd.reopen);
 }else throw Error('Operação não implementada.');
 if(individual){A.diff(t,before);A.log(t,'Conectividade','Operação no Host: '+op,t.rounds.at(-1)?.no??null);A.get(t).operator=originalOperator;}
 return F.payload(d,kind,t.id);
}
function projection(payload,kind){
 const t=competition(payload,kind),ind=kind==='individual',r=t.rounds.at(-1),names=new Map((ind?t.players:t.teams.flatMap(x=>x.members)).map(p=>[p.id,p.name]));
 const games=[];if(r){if(ind){let table=0;for(const [i,g] of r.games.entries()){games.push({game:i,table:g.black?String(++table):'Folga',white:names.get(g.white),black:names.get(g.black)??null,result:g.result,advance:g.advance?names.get(g.advance):null,advanceChoices:r.knockout&&g.result==='½-½'?[{id:g.white,name:names.get(g.white)},{id:g.black,name:names.get(g.black)}]:[]});}}
 else{let table=0;for(const [i,m] of r.matches.entries()){if(!m.b){games.push({game:i,table:'Folga',white:T.team(t,m.a).name,black:null,result:'BYE'});continue;}for(const [j,g] of m.boards.entries()){games.push({game:i,board:j,table:String(++table),white:names.get(g.aWhite?g.a:g.b),black:names.get(g.aWhite?g.b:g.a),result:g.result});}}}}
 const standings=ind?E.standings(t).map((p,i)=>({position:p.position??i+1,name:p.name,points:p.points})):T.standings(t).map(p=>({position:p.position,name:p.name,points:p.mp,boards:p.bp}));
 return {name:t.name,kind,format:ind?E.FORMATS[E.format(t)]:T.FORMATS[t.format],round:r?.no??0,rounds:t.rounds.length,finished:ind?E.finished(t):T.finished(t),reviewed:!!(ind&&r&&A.reviewed(t,r)),knockout:!!r?.knockout,games,standings};
}
module.exports={E,T,A,F,B,competition,apply,projection};

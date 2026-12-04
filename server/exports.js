'use strict';
const {B,E,T,competition}=require('./core');
// Keep numeric values numeric; neutralize spreadsheet formulas in untrusted text.
function cell(v){if(v==null)return '""';if(typeof v==='number')return String(v).replace('.',',');let s=String(v);if(/^[\s\u0000-\u001f\ufeff]*[=+\-@]/u.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function csv(rows){return '\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n')+'\r\n';}
function backup(payload){const raw=JSON.stringify({...payload,exportedAt:new Date().toISOString()},null,0);B.parse(raw);return raw;}
function standings(payload,kind){const t=competition(payload,kind);return csv(kind==='individual'?[
 ['Posição','Jogador','Clube','Elo inicial','Pontos'],...E.standings(t).map((p,i)=>[i+1,p.name,p.club,p.elo,p.points])
 ]:[['Posição','Equipe','PC','PT','Vitórias','Buchholz'],...T.standings(t).map(p=>[p.position,p.name,p.mp,p.bp,p.wins,p.bh])]);}
function rounds(payload,kind){const t=competition(payload,kind),individual=kind==='individual',names=new Map((individual?t.players:t.teams.flatMap(x=>x.members)).map(p=>[p.id,p.name]));const rows=[['Rodada','Mesa','Brancas','Pretas','Resultado','Avança','Pontos da folga','Equipe brancas','Equipe pretas']];for(const r of t.rounds){let table=0;if(individual){for(const g of r.games)rows.push([r.no,g.black?++table:'Folga',names.get(g.white),names.get(g.black),g.result??'Pendente',names.get(g.advance),g.black?null:g.byePoints]);}else{for(const m of r.matches){if(!m.b){rows.push([r.no,'Folga',null,null,'BYE',null,m.byeMP,T.team(t,m.a).name]);continue;}for(const g of m.boards)rows.push([r.no,++table,names.get(g.aWhite?g.a:g.b),names.get(g.aWhite?g.b:g.a),g.result??'Pendente',null,null,T.team(t,g.aWhite?m.a:m.b).name,T.team(t,g.aWhite?m.b:m.a).name]);}}}return csv(rows.map(r=>Array.from({length:9},(_,i)=>r[i])));}
module.exports={backup,standings,rounds};

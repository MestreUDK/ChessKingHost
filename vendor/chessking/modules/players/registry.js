/* Cadastro permanente e Elo local — independente do motor de competição. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('../../core/engine.js'));else root.ChessRegistry=factory(root.ChessEngine);})(globalThis,function(E){
'use strict';
const validRating=v=>v===null||Number.isInteger(v)&&v>=1&&v<=4000;
const clamp=v=>Math.max(1,Math.min(4000,Math.round(v)));
const source=t=>t.ratingSource||t.id;
function normalize(db){if(!Array.isArray(db.registry))db.registry=[];return db;}
function validate(p){if(!p||typeof p.id!=='string'||!p.id||typeof p.name!=='string'||!p.name.trim()||p.name.length>100||typeof p.club!=='string'||p.club.length>80||!validRating(p.baseElo)||typeof p.archived!=='boolean')throw Error('Cadastro permanente inválido no backup.');return p;}
function eligibleEvents(db){const seen=new Set();return db.events.filter(t=>{if(!E.finished(t)||seen.has(source(t)))return false;seen.add(source(t));return true;});}
function eventDelta(t){const map=new Map(t.players.map(p=>[p.id,0])),players=new Map(t.players.map(p=>[p.id,p]));for(const r of t.rounds)for(const g of r.games){if(!E.played(g.result))continue;const a=players.get(g.white),b=players.get(g.black);if(!a||!b||!(a.elo>0)||!(b.elo>0))continue;const score=E.RESULTS[g.result][0],expected=1/(1+10**((b.elo-a.elo)/400)),d=(t.k||20)*(score-expected);map.set(a.id,map.get(a.id)+d);map.set(b.id,map.get(b.id)-d);}return map;}
function summaries(db){const map=new Map(db.registry.map(p=>[p.id,{...p,delta:0,events:0,played:0,wins:0,draws:0,losses:0,history:[]} ]));const eligible=new Set(eligibleEvents(db));for(const t of db.events){const linked=t.players.filter(p=>map.has(p.registryId));if(!linked.length)continue;const rows=E.standings(t),deltas=eventDelta(t),counted=eligible.has(t);for(const p of linked){const s=map.get(p.registryId),pos=rows.findIndex(x=>x.id===p.id),r=rows[pos],played=r.cells.filter(c=>E.played(c.result)),delta=deltas.get(p.id)||0;s.history.push({eventId:t.id,name:t.name,format:E.FORMATS[E.format(t)],position:pos+1,points:r.points,initial:p.elo,delta,finished:E.finished(t),counted});if(!counted)continue;s.events++;s.delta+=delta;s.played+=played.length;s.wins+=played.filter(c=>c.points===1).length;s.draws+=played.filter(c=>c.points===.5).length;s.losses+=played.filter(c=>c.points===0).length;}}
for(const s of map.values())s.rating=s.baseElo===null?null:clamp(s.baseElo+s.delta);return map;}
function assertLink(t,id,except){if(t.players.some(p=>p.registryId===id&&p!==except))throw Error('Este cadastro já está inscrito neste torneio.');}
return {normalize,validate,validRating,source,summaries,assertLink,eventDelta,eligibleEvents};});

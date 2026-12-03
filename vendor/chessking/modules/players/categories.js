/* ChessKing — categorias e relatórios de premiação (classificação geral preservada). */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('../../core/engine.js'));else root.ChessCategories=factory(root.ChessEngine);})(globalThis,function(E){
'use strict';
const TYPES={all:'Geral',category:'Categoria informada',school:'Escola',club:'Turma / clube',age:'Faixa etária'};
const COLUMNS={global:'Pos. geral',category:'Categoria',school:'Escola',club:'Turma / clube',age:'Idade',elo:'Elo',wins:'Vitórias',draws:'Empates',losses:'Derrotas',ties:'Desempates',status:'Situação'};
const DEFAULT=['global','club','elo','ties'];
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const validText=(x,max)=>typeof x==='string'&&x.length<=max;
function validatePlayer(p){for(const k of ['category','school'])if(p[k]!==undefined&&!validText(p[k],80))throw Error('Categoria ou escola inválida no backup.');if(p.age!==undefined&&p.age!==null&&(!Number.isInteger(p.age)||p.age<0||p.age>120))throw Error('Idade inválida no backup.');return p;}
function validateGroup(g){if(!g||!validText(g.id,128)||!g.id||!validText(g.name,80)||!g.name.trim()||!Object.hasOwn(TYPES,g.type)||!Number.isInteger(g.top)||g.top<0||g.top>200)throw Error('Grupo de premiação inválido.');if(['category','school','club'].includes(g.type)&&(!validText(g.value,80)||!g.value.trim()))throw Error('Informe o valor da categoria.');if(g.type==='age'&&(!Number.isInteger(g.min)||!Number.isInteger(g.max)||g.min<0||g.max>120||g.min>g.max))throw Error('Faixa etária inválida.');return g;}
function validateEvent(t){if(t.awards!==undefined){if(!Array.isArray(t.awards)||t.awards.length>100)throw Error('Grupos inválidos.');const ids=new Set();for(const g of t.awards){validateGroup(g);if(ids.has(g.id))throw Error('Grupo duplicado.');ids.add(g.id);}}if(t.reportColumns!==undefined&&(!Array.isArray(t.reportColumns)||new Set(t.reportColumns).size!==t.reportColumns.length||!t.reportColumns.every(k=>Object.hasOwn(COLUMNS,k))))throw Error('Colunas de relatório inválidas.');if(t.exclusiveAwards!==undefined&&typeof t.exclusiveAwards!=='boolean')throw Error('Configuração de premiação inválida.');return t;}
function matches(p,g){if(g.type==='all')return true;if(g.type==='age')return Number.isInteger(p.age)&&p.age>=g.min&&p.age<=g.max;return norm(p[g.type])===norm(g.value);}
const groups=t=>t.awards??[{id:'general',name:'Classificação geral',type:'all',top:3}];
const columns=t=>t.reportColumns??DEFAULT;
function report(t){const rows=E.standings(t).map((p,i)=>({...p,global:i+1})),used=new Set();return groups(t).map(g=>{const members=rows.filter(p=>matches(p,g));let awarded=0;return {...g,rows:members.map((p,i)=>{const eligible=p.active!==false&&(!t.exclusiveAwards||!used.has(p.id))&&awarded<g.top;if(eligible){awarded++;used.add(p.id);}return {...p,position:i+1,award:eligible?awarded:null};})};});}
return {TYPES,COLUMNS,DEFAULT,norm,validatePlayer,validateGroup,validateEvent,matches,groups,columns,report};});

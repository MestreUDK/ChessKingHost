'use strict';
const PERMISSIONS=Object.freeze(['result','correct','advance','review','reopen','generate']);
const GLOBAL=Object.freeze(['review','reopen','generate']);
const INDIVIDUAL=Object.freeze(['advance','review','reopen']);
const DEFAULT=Object.freeze(['result']);
function scope(first,last,permissions,kind){
 if((first!==null||last!==null)&&(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first<1||last<first||last>384))throw Error('Intervalo de mesas inválido (1–384).');
 if(!Array.isArray(permissions)||permissions.length>PERMISSIONS.length||new Set(permissions).size!==permissions.length||permissions.some(p=>!PERMISSIONS.includes(p)))throw Error('Permissões inválidas.');
 if(first!==null&&permissions.some(p=>GLOBAL.includes(p)))throw Error('Operações de rodada inteira exigem todas as mesas.');
 if(kind==='team'&&permissions.some(p=>INDIVIDUAL.includes(p)))throw Error('Conferência, reabertura e decisão de avanço são exclusivas de competições individuais.');
 return PERMISSIONS.filter(p=>permissions.includes(p));
}
function read(c,kind){return scope(c.first_table,c.last_table,JSON.parse(c.permissions),kind);}
module.exports={PERMISSIONS,GLOBAL,INDIVIDUAL,DEFAULT,scope,read};

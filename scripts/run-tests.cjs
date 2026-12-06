'use strict';
// Run one file per process, with a real deadline even if a native SQLite call
// or an open socket prevents node:test's own timeout from firing.
const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
function runFiles(files,{timeout=60_000}={}){
 for(const file of files){
  console.log(`\n=== ${file} ===`);
  const result=spawnSync(process.execPath,['--test','--experimental-test-isolation=none','--test-timeout=20000',file],{cwd:root,stdio:'inherit',timeout,killSignal:'SIGKILL',windowsHide:true});
  if(result.error||result.status!==0){
   console.error(`FALHA em ${file}: ${result.error?.code==='ETIMEDOUT'?`limite de ${timeout/1000}s excedido (processo encerrado)`:result.error?.message||`status ${result.status}, sinal ${result.signal||'-'}`}`);
   return 1;
  }
 }
 return 0;
}
if(require.main===module){
 const files=fs.readdirSync(path.join(root,'tests')).filter(x=>x.endsWith('.test.cjs')).sort().map(x=>path.join('tests',x));
 if(!files.length){console.error('Nenhum arquivo de teste encontrado.');process.exitCode=1;}
 else{console.log(`Node ${process.version} | ${process.platform} | ${files.length} arquivos`);process.exitCode=runFiles(files);}
}
module.exports={runFiles};

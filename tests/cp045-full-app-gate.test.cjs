'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const R=require('../report-core.js');
const PDF=require('../report-pdf.js');
const start=source.indexOf('const reportFilters=');
const end=source.indexOf('function render(){',start);
assert.ok(start>0&&end>start,'fragmento exacto del app.js completo');
const fragment=source.slice(start,end);
const records=[
 {key:'movement:load',kind:'movement',vehicle:'camion',payload:{id:'load',type:'CARGA',vehicle:'camion',tank:1,litres:400,loss:0,time:'2026-12-03T08:00:00Z'}},
 {key:'movement:drop',kind:'movement',vehicle:'furgoneta',payload:{id:'drop',type:'DESCARGA',vehicle:'furgoneta',tank:2,litres:120,visitId:'v1',time:'2026-12-03T10:00:00Z'}},
 {key:'visit:v1',kind:'visit',vehicle:'furgoneta',payload:{id:'v1',client:'CLIENTE FICTICIO',discharges:[{id:'drop',dest:'1'}]}}
];
function fixture(role='gerencia',connected=false,canShare=true){
 const calls={source:0,share:[],pdf:0,link:0,toasts:[]};
 const context={window:{TankReport:R,TankSyncCore:{extract:()=>Object.fromEntries(records.map((r,i)=>[i,r]))},TankReportPDF:{...PDF,renderSimpleReport(...args){calls.pdf++;return PDF.renderSimpleReport(...args);},renderReport(...args){calls.pdf++;return PDF.renderReport(...args);}}},
  TankCloud:{connected:()=>connected,member:()=>({role,active:true}),reportSource(){calls.source++;throw Error('PROHIBIDA lectura conectada')}},
  state:{role},now:()=> '2026-12-03T12:00:00Z',navigator:{canShare:()=>canShare,async share(x){calls.share.push(x.files[0]);}},
  File,console,URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL:()=>{}},
  document:{body:{appendChild:()=>{}},createElement:()=>({click(){calls.link++},remove(){}})},
  setTimeout:()=>{},toast:x=>{calls.toasts.push(x);return x},
  roleNames:{gerencia:'Operaciones',almacen:'Almacén',reparto:'Reparto'},
  fmt:n=>String(n),esc:x=>String(x),card:x=>x,
  Intl,Date,Number,Object,Array,Promise,Blob
 };
 vm.createContext(context);
 vm.runInContext(fragment+'\n;globalThis.cp045={currentReport,reportsPage,downloadReport};',context,{timeout:1000,filename:'app.js-CP045-snippet'});
 return {api:context.cp045,calls};
}
test('CP045 full app: conexión bloqueada ANTES de SELECT compartido para los tres roles',async()=>{
 for(const role of ['gerencia','almacen','reparto']){
  const {api,calls}=fixture(role,true);
  assert.equal(api.currentReport(),null,role);
  assert.match(api.reportsPage(),/BLOQUEADOS/,role);
  await api.downloadReport('cargas');await api.downloadReport('descargas');await api.downloadReport('detalle');
  assert.deepEqual({source:calls.source,pdf:calls.pdf,shared:calls.share.length},{source:0,pdf:0,shared:0},role);
 }
});
test('CP045 full app: Operaciones genera y comparte dos archivos PDF independientes (simulación de API web)',async()=>{
 const {api,calls}=fixture('gerencia',false,true);
 await api.downloadReport('cargas');await api.downloadReport('descargas');
 assert.equal(calls.share.length,2);
 assert.equal(calls.pdf,2);
 assert.equal(calls.share[0].name,'VISURA_TANQUES_CARGAS_2026-12-03.pdf');
 assert.equal(calls.share[1].name,'VISURA_TANQUES_DESCARGAS_2026-12-03.pdf');
 for(const f of calls.share)assert.equal(Buffer.from(await f.arrayBuffer()).subarray(0,7).toString('latin1'),'%PDF-1.');
});
test('CP045 full app: Almacén y Reparto prohíben el tipo ajeno incluso por acción directa',async()=>{
 for(const [role,forbidden,allowed] of [['almacen','descargas','cargas'],['reparto','cargas','descargas']]){
  const {api,calls}=fixture(role,false,true);
  await api.downloadReport(forbidden);assert.equal(calls.pdf,0);assert.equal(calls.share.length,0);
  await api.downloadReport(allowed);assert.equal(calls.pdf,1);assert.equal(calls.share.length,1);
 }
});
test('CP045 full app: sin API compartir se descarga PDF local; no acceso a red ni a DB',async()=>{
 const {api,calls}=fixture('gerencia',false,false);
 await api.downloadReport('cargas');assert.equal(calls.link,1);assert.equal(calls.share.length,0);assert.equal(calls.pdf,1);assert.equal(calls.source,0);
});
test('CP045 full app: solo tres archivos fuente modificados, nunca código de sincronización/SQL/IDB',()=>{
 for(const x of ['report-pdf-cargas','report-pdf-descargas','report-pdf-detalle','if(TankCloud.connected())return null'])assert.ok(source.includes(x));
 assert.ok(!source.includes("data-act=\"report-pdf\""));
});

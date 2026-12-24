'use strict';
// Dictado de operaciones. Clientes ficticios.
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../dictado-core.js'),C=require('../sync-core.js');
const customers=[['a','CASTROGHAN BAR'],['b','LA PLAZA CERVECERIA'],['c','O CINCO CERVECERIA'],['d','COMANDANCIA DO PORTO'],['e','LA COMANDANCIA, TAPERIA'],['f','CASA ROXA ASADOR'],['g','VOLTA A NORTE BAR'],['h','K-SOLE (CENTRO)']]
 .map(([id,nombre])=>({id,nombre,poblacion:'LUGO',tanques250:3,tanques500:0}));
let n=0;const newId=()=>'id'+(++n),NOW='2026-12-21T12:00:00.000Z';
const draft=(t,vehicle='camion',cs=customers)=>D.buildDraft(t,{vehicle,customers:cs,newId});
const ctx=(o={})=>({customers,tanks:{camion:[1000,1000,1000],furgoneta:[1000]},cisterna:20000,visits:[],loads:[],canLoad:true,canDischarge:true,now:NOW,...o});
const brief=xs=>xs.map(x=>[x.kind[0],x.vehicle[0],x.customerId,x.litersText,x.tank]);
const confirmAll=xs=>{xs.forEach(x=>x.confirmed=D.fingerprint(x));return xs;};
const base=()=>({role:'gerencia',customers:C.copy(customers),tanks:{camion:[1000,1000,1000],furgoneta:[1000]},cisterna:20000,loads:[],visits:[],log:[],receivedPlans:{}});
const save=(items,s=base(),o={})=>D.apply(s,D.check(items,ctx({customers:s.customers,tanks:s.tanks})),{newId,at:NOW,day:'2026-12-21',learn:true,...o});

test('números como los escribe el dictado',()=>{
 for(const [t,v] of [['481,62',481.62],['481.62',481.62],['1.000',1000],['1.000,5',1000.5],['220',220],['220 litros',220]])assert.equal(D.parseNumber(t),v,t);
 for(const t of ['','abc','48,162,3','-5'])assert.ok(Number.isNaN(D.parseNumber(t)),t);
});
test('varias descargas seguidas, con y sin comas',()=>{
 const want=[['D','c','a','481,62',3],['D','c','b','240,66',2],['D','c','g','459,51',1]];
 assert.deepEqual(brief(draft('Castrogán 481,62 del tanque 3, La Plaza 240,66 del tanque 2, Volta a Norte 459,51 del tanque 1')),want);
 assert.deepEqual(brief(draft('castrogán 481,62 del tanque tres la plaza 240 con 66 del 2 volta a norte 459,51 tanque uno')),want);
 assert.deepEqual(brief(draft('Del tanque 3 a Castrogán 481,62, del tanque 2 a La Plaza 240,66. He dejado 459,51 en Volta a Norte del tanque 1')),want);
});
test('cargas y descargas mezcladas',()=>{
 assert.deepEqual(brief(draft('Carga camión 481 al tanque 1 y 500 al tanque 2. Descarga La Plaza 220 del tanque 1')),[['C','c',null,'481',1],['C','c',null,'500',2],['D','c','b','220',1]]);
 assert.deepEqual(brief(draft('Cargas: tanque 1 481,5 tanque 2 500, tanque 3 1.000')),[['C','c',null,'481,5',1],['C','c',null,'500',2],['C','c',null,'1000',3]]);
 assert.equal(draft('Carga: La Plaza 220 del tanque 1')[0].kindSure,false);
});
test('vehículo: el encabezado sigue valiendo; dentro de una operación, solo para ella',()=>{
 assert.deepEqual(draft('Furgoneta La Plaza 490 y Castrogán 245').map(x=>[x.vehicle,x.tank]),[['furgoneta',1],['furgoneta',1]]);
 assert.deepEqual(draft('La Plaza 490 de la furgoneta. Castrogán 245 del tanque 2').map(x=>[x.vehicle,x.tank]),[['furgoneta',1],['camion',2]]);
});
test('entrega en dos partes y total dictado delante',()=>{
 const xs=draft('Castrogán 245,72: 220,28 del tanque 3 y 25,44 del tanque 2');
 assert.deepEqual(brief(xs),[['D','c','a','220,28',3],['D','c','a','25,44',2]]);assert.equal(xs[0].total,245.72);
 const s=save(xs);
 assert.equal(s.visits.length,1);assert.deepEqual(s.visits[0].discharges.map(d=>[d.source,d.liters,d.reading]),[[2,220.28,220.28],[1,25.44,245.72]]);
});
test('«O 5» es un nombre, no litros',()=>assert.deepEqual(brief(draft('O 5 490 del tanque 1')),[['D','c','c','490',1]]));
test('coma perdida: propone el decimal y obliga a confirmarlo',()=>{
 for(const t of ['La Plaza 48162 del tanque 1','La Plaza 481 62 del tanque 1']){
  const xs=draft(t);assert.equal(xs[0].litersText,'481,62');
  assert.equal(D.check(xs,ctx()).ok,false);assert.equal(D.check(confirmAll(xs),ctx()).ok,true);
 }
});
test('nombres: claro, dudoso, ambiguo y desconocido',()=>{
 assert.deepEqual([D.matchCustomer('castrogan',customers).id,D.matchCustomer('castrogan',customers).sure],['a',true]);
 assert.equal(D.matchCustomer('sole k',customers).id,'h');
 const j=D.matchCustomer('comandancia',customers);assert.equal(j.sure,false);assert.equal(j.learnable,false);assert.ok(j.options.includes('d')&&j.options.includes('e'));
 assert.equal(D.matchCustomer('casa pepe',customers).id,null);
 const r=D.check(draft('Casa Pepe 220 del tanque 1'),ctx());assert.match(r.rows[0].errors[0],/No reconozco/);
});
test('lo que falta impide guardar y no se puede confirmar',()=>{
 for(const [t,why] of [['La Plaza 220',/Falta el tanque/],['La Plaza tanque 1',/Faltan los litros/],['La Plaza 220 del tanque 4',/no tiene tanque 4/],['La Plaza 2000 del tanque 1',/no son válidos|coma/]]){
  const r=D.check(draft(t),ctx());assert.equal(r.ok,false,t);assert.match([...r.rows[0].errors,...r.rows[0].doubts].join(' '),why,t);
 }
 assert.equal(D.check(confirmAll(draft('La Plaza 220')),ctx()).ok,false);
 assert.throws(()=>save(draft('La Plaza 220')),/por revisar/);
});
test('el tanque del cliente no se pide ni se guarda; si se dicta, se ignora',()=>{
 const said=D.check(draft('La Plaza 220 del tanque 3 al depósito 2 del cliente'),ctx());
 assert.equal(said.ok,true);assert.equal(said.rows[0].it.tank,3);assert.match(said.rows[0].notes.join(),/ya no se apunta/);
 assert.deepEqual(D.check(draft('La Plaza 220 del tanque 1'),ctx()).rows[0].notes,[]);
 // Vale también para fichas sin depósitos indicados.
 const s=base();for(const c of s.customers){delete c.tanques250;delete c.tanques500;}
 const v=save(draft('La Plaza 220 del tanque 1'),s).visits[0];
 assert.equal('dest' in v.discharges[0],false);assert.equal('customerTanks' in v,false);assert.equal(v.discharges[0].source,0);
});
test('cambiar un dato después de confirmar obliga a revisarlo otra vez',()=>{
 const xs=confirmAll(draft('La Plaza 48162 del tanque 1'));xs[0].litersText='418,62';
 assert.equal(D.check(xs,ctx()).ok,false);
});
test('existencias: descargas antes que cargas si el orden dictado no cabe',()=>{
 const xs=draft('Carga 400 al tanque 1. Descarga La Plaza 480 del tanque 1');
 const r=D.check(xs,ctx());assert.equal(r.ok,true);assert.deepEqual(r.order,[1,0]);assert.equal(r.tanks.camion[0],920);
 assert.match(D.check(draft('La Plaza 480 del tanque 1'),ctx({tanks:{camion:[100,0,0],furgoneta:[0]}})).rows[0].errors[0],/No hay litros/);
 assert.match(D.check(draft('Carga 400 al tanque 1'),ctx()).rows[0].errors[0],/No cabe/);
 assert.match(D.check(draft('Carga 400 al tanque 1'),ctx({cisterna:10,tanks:{camion:[0,0,0],furgoneta:[0]}})).rows[0].errors[0],/cisterna/);
});
test('duplicadas: en el dictado, contra visitas y contra cargas de hoy',()=>{
 assert.equal(D.check(draft('La Plaza 220 del tanque 1. La Plaza 222 del tanque 1'),ctx()).ok,false);
 const visits=[{id:'v',client:'LA PLAZA CERVECERIA',customerId:'b',vehicle:'camion',started:'2026-12-21T08:00:00Z',ended:'x',discharges:[{liters:224.9}]}];
 const dup=D.check(draft('La Plaza 225 del tanque 1'),ctx({visits}));assert.match(dup.rows[0].doubts[0],/duplicada/);
 const other=D.check(draft('La Plaza 400 del tanque 1'),ctx({visits}));assert.equal(other.ok,true);assert.match(other.rows[0].notes.join(),/ya tiene descarga hoy/);
 const loads=[{vehicle:'furgoneta',index:0,amount:480,at:'2026-12-21T08:00:00Z'}],tanks={camion:[0,0,0],furgoneta:[0]};
 assert.match(D.check(draft('Carga furgoneta 480'),ctx({loads,tanks})).rows[0].doubts[0],/duplicada/);
});
test('permisos por perfil',()=>{
 assert.match(D.check(draft('Carga 100 al tanque 1'),ctx({canLoad:false,tanks:{camion:[0,0,0],furgoneta:[0]}})).rows[0].errors[0],/cargas/);
 assert.match(D.check(draft('La Plaza 100 del tanque 1'),ctx({canDischarge:false})).rows[0].errors[0],/descargas/);
});
test('días anteriores no se admiten aquí',()=>{
 for(const t of ['Ayer La Plaza 220','Día 18 La Plaza 220','18 de diciembre La Plaza 220'])assert.equal(D.mentionsPast(t),true,t);
 assert.equal(D.mentionsPast('La Plaza 220 del tanque 1'),false);
});
test('los registros guardados producen los mismos saldos al sincronizar',()=>{
 const s=save(draft('La Plaza 480 del tanque 1, Castrogán 220,5 del tanque 1, furgoneta Volta a Norte 490. Carga camión 600 al tanque 1'));
 const meta=C.empty();meta.rows['opening:global']={key:'opening:global',kind:'opening',payload:{cisterna:20000,camion:[1000,1000,1000],furgoneta:[1000]},revision:1};
 C.capture(meta,s,'u');const b=C.balances(meta);
 assert.deepEqual(b.problems,[]);assert.deepEqual(b.balances,{cisterna:19400,camion:[899.5,1000,1000],furgoneta:[510]});
 assert.deepEqual([s.tanks,s.cisterna],[{camion:b.balances.camion,furgoneta:b.balances.furgoneta},19400]);
 assert.equal(s.visits.length,3);assert.ok(s.visits.every(v=>v.ended>v.started&&v.unplannedReason==='otro'));
});
test('una entrega planificada para hoy sale de pendientes',()=>{
 const s=base();s.receivedPlans={x:{vehicle:'camion',entries:[{id:'p1',customerId:'b',date:'2026-12-21',liters:500},{id:'p2',customerId:'b',date:'2026-12-22',liters:500}]}};
 const v=save(draft('La Plaza 480 del tanque 1'),s).visits[0];
 assert.deepEqual([v.planEntryId,v.plannedLiters,v.plannedDate,v.unplannedReason],['p1',500,'2026-12-21',null]);
});
test('el nombre corregido se recuerda en la ficha y pasa de una a otra',()=>{
 const s=base(),xs=draft('Carambullo 220 del tanque 1');xs[0].customerId='f';
 save(xs,s);assert.deepEqual(s.customers.find(c=>c.id==='f').dictado,['carambullo']);
 const again=draft('Carambullo 230 del tanque 1','camion',s.customers);assert.equal(again[0].customerId,'f');assert.equal(again[0].nameSure,true);
 again[0].customerId='b';save(again,s);
 assert.deepEqual(s.customers.find(c=>c.id==='f').dictado,[]);assert.deepEqual(s.customers.find(c=>c.id==='b').dictado,['carambullo']);
 const t=base(),amb=confirmAll(draft('Comandancia 220 del tanque 1'));save(amb,t);assert.ok(t.customers.every(c=>!c.dictado),'un nombre ambiguo no se recuerda');
 const u=base(),rep=draft('Carambullo 220 del tanque 1');rep[0].customerId='f';save(rep,u,{learn:false});assert.ok(u.customers.every(c=>!c.dictado));
});

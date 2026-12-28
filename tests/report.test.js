'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs');
const path=require('path');
const R=require('../report-core.js');
const P=require('../report-pdf.js');

const mv=(id,type,vehicle,litres,time,owner,extra={},pending=false)=>({key:'movement:'+id,kind:'movement',owner_id:owner,vehicle,pending,
 payload:{id,type,vehicle,tank:1,litres,loss:0,time,...extra}});
const visit=(id,owner,client,discharges,extra={})=>({key:'visit:'+id,kind:'visit',owner_id:owner,vehicle:'camion',payload:{id,client,discharges,...extra}});
const base={date:'2026-11-17',names:{alm:'Ana',rep1:'Iván',rep2:'Nacho',ger:'José'}};
const day=[
 mv('c1','CARGA','camion',400,'2026-11-17T06:10:00Z','alm',{loss:10}),
 mv('c2','CARGA','furgoneta',300,'2026-11-17T06:20:00Z','ger'),
 mv('d1','DESCARGA','camion',120,'2026-11-17T09:00:00Z','rep1',{visitId:'v1'}),
 mv('d2','DESCARGA','furgoneta',80,'2026-11-17T10:00:00Z','rep2',{visitId:'v2'}),
 visit('v1','rep1','Bar Uno',[{id:'d1',dest:'2'}]),
 visit('v2','rep2','Bar Dos',[{id:'d2',dest:'1'}]),
];

test('Gerencia: subtotales por vehículo y total general',()=>{
 const r=R.buildDailyReport(day,{...base,scope:'gerencia'});
 const [cam,fur]=r.vehicles;
 assert.equal(cam.totals.loads,400);assert.equal(cam.totals.discharges,120);assert.equal(cam.totals.difference,280);assert.equal(cam.totals.loss,10);
 assert.equal(fur.totals.loads,300);assert.equal(fur.totals.discharges,80);
 assert.equal(r.totals.loads,700);assert.equal(r.totals.discharges,200);assert.equal(r.totals.difference,500);
 assert.equal(cam.discharges[0].client,'Bar Uno');assert.equal(cam.discharges[0].sourceTank,1);assert.equal('destTank' in cam.discharges[0],false,'el tanque del cliente ya no sale');
 assert.equal(fur.loads[0].author,'José','la actividad de Gerencia como operario se incluye con su autor');
 assert.equal(r.provisional,false);
});

test('Día sin movimientos',()=>{
 const r=R.buildDailyReport(day,{...base,date:'2026-11-16',scope:'gerencia'});
 assert.equal(r.empty,true);assert.equal(r.totals.loads,0);
});

test('Sin duplicados: pendiente y confirmado con la misma clave cuentan una vez',()=>{
 const r=R.buildDailyReport([...day,{...day[0],pending:true}],{...base,scope:'gerencia'});
 assert.equal(r.vehicles[0].loads.length,1);assert.equal(r.totals.loads,700);
 assert.equal(r.provisional,true,'operación sin sincronizar marca el informe como provisional');
});

test('Descarga corregida usa el valor vigente y queda señalada',()=>{
 const recs=day.map(x=>x.key==='visit:v1'?visit('v1','rep1','Bar Uno',[{id:'d1',dest:'2'}],{corrections:[{dischargeId:'d1'}]}):x);
 const r=R.buildDailyReport(recs,{...base,scope:'gerencia'});
 assert.equal(r.vehicles[0].discharges[0].status,'Corregida');assert.equal(r.vehicles[0].totals.discharges,120);
});

test('Anulación pendiente: se señala y no se resta automáticamente',()=>{
 const recs=day.map(x=>x.key==='movement:d1'?mv('d1','DESCARGA','camion',120,'2026-11-17T09:00:00Z','rep1',{visitId:'v1',cancelled:true}):x);
 const r=R.buildDailyReport(recs,{...base,scope:'gerencia'});
 assert.equal(r.vehicles[0].discharges[0].status,'Anulada');
 assert.equal(r.totals.discharges,200);assert.equal(r.totals.cancelled,120);
 assert.ok(r.notes.some(n=>n.includes('anuladas')));
});

test('Visita que cruza medianoche: cada descarga cuenta en su día (Europe/Madrid)',()=>{
 const recs=[mv('n1','DESCARGA','camion',50,'2026-11-17T22:50:00Z','rep1',{visitId:'vn'}),mv('n2','DESCARGA','camion',60,'2026-11-17T23:10:00Z','rep1',{visitId:'vn'})];
 assert.equal(R.buildDailyReport(recs,{...base,scope:'gerencia'}).totals.discharges,50,'23:50 en Madrid es el 17');
 assert.equal(R.buildDailyReport(recs,{...base,date:'2026-11-18',scope:'gerencia'}).totals.discharges,60,'00:10 en Madrid es el 18');
});

test('Horario de verano: 22:30 UTC del 30/06 es el 01/07 en Madrid',()=>{
 assert.equal(R.madridDay('2026-06-30T22:30:00Z'),'2026-07-01');
 assert.equal(R.madridDay('2026-12-31T22:30:00Z'),'2026-12-31');
});

test('Almacén solo ve sus cargas; Reparto solo sus descargas',()=>{
 const a=R.buildDailyReport(day,{...base,scope:'almacen',account:'alm'});
 assert.equal(a.totals.loadCount,1);assert.equal(a.totals.dischargeCount,0);assert.equal(a.showDischarges,false);
 const r1=R.buildDailyReport(day,{...base,scope:'reparto',account:'rep1'});
 assert.equal(r1.totals.dischargeCount,1);assert.equal(r1.totals.loadCount,0);assert.equal(r1.vehicles[0].discharges[0].client,'Bar Uno');
 const other=R.buildDailyReport(day,{...base,scope:'reparto',account:'nadie'});
 assert.equal(other.empty,true,'sin acceso a descargas ajenas');
 const noAuthor=R.buildDailyReport([{...day[2],owner_id:null}],{...base,scope:'reparto',account:'rep1'});
 assert.equal(noAuthor.empty,true,'sin autor fiable no se atribuye a nadie');
});

test('Gerencia filtra por operario y por vehículo',()=>{
 const byOp=R.buildDailyReport(day,{...base,scope:'gerencia',operator:'rep2'});
 assert.equal(byOp.totals.discharges,80);assert.equal(byOp.totals.loads,0);assert.equal(byOp.operator,'Nacho');
 const byVeh=R.buildDailyReport(day,{...base,scope:'gerencia',vehicle:'furgoneta'});
 assert.equal(byVeh.vehicles.length,1);assert.equal(byVeh.totals.loads,300);
});

test('Ámbito sin rol válido no devuelve datos',()=>{
 assert.equal(R.buildDailyReport(day,{...base,scope:'pendiente'}).empty,true);
});

test('PDF válido, multipágina y sin modificar los registros',()=>{
 const recs=[...day];for(let i=0;i<120;i++)recs.push(mv('x'+i,'DESCARGA','camion',1,'2026-11-17T12:00:00Z','rep1',{visitId:'v1'}));
 const before=JSON.stringify(recs);
 const rep=R.buildDailyReport(recs,{...base,scope:'gerencia',provisionalReasons:['Prueba']});
 const bytes=P.renderReport(rep,R);
 const text=Buffer.from(bytes).toString('latin1');
 assert.ok(text.startsWith('%PDF-1.4'));assert.ok(text.trimEnd().endsWith('%%EOF'));
 const pages=Number(/\/Count (\d+)/.exec(text)[1]);assert.ok(pages>=3,'tabla larga se reparte en varias páginas');
 assert.ok(text.includes('PROVISIONAL'));assert.ok(text.includes('P\xe1gina 1 de '+pages));
 assert.equal(JSON.stringify(recs),before);
 assert.equal(R.fileName('2026-11-17'),'VISURA_TANQUES_MOVIMIENTOS_2026-11-17.pdf');
});

test('El informe solo lee: la fuente de nube no expone escritura',()=>{
 const cloud=fs.readFileSync(path.join(__dirname,'..','cloud-sync.js'),'utf8');
 const fn=cloud.slice(cloud.indexOf('function reportSource'),cloud.indexOf('async function loadMembers'));
 assert.doesNotMatch(fn,/meta\.pending\s*=|delete |tx\(|save\(|sync\(/);
});

test('Título del informe general con la etiqueta Operaciones',()=>{
 const r=R.buildDailyReport(day,{...base,scope:'gerencia'});
 assert.equal(r.title,'Informe general — Operaciones');
 assert.ok(!JSON.stringify(r).includes('Gerencia'));
});

test('Informe diario por vehículo: solo ese vehículo y archivo propio',()=>{
 const r=R.buildDailyReport(day,{...base,scope:'gerencia',vehicle:'camion'});
 assert.equal(r.vehicleId,'camion');assert.equal(r.vehicleFilter,'Camión');
 assert.ok(r.vehicles.every(v=>v.id==='camion'));
 assert.equal(R.fileName(r.date,r.vehicleId),'VISURA_TANQUES_MOVIMIENTOS_2026-11-17_CAMION.pdf');
 assert.equal(R.fileName('2026-11-17','furgoneta'),'VISURA_TANQUES_MOVIMIENTOS_2026-11-17_FURGONETA.pdf');
 assert.equal(R.fileName('2026-11-17','otro'),'VISURA_TANQUES_MOVIMIENTOS_2026-11-17.pdf');
});

test('Operaciones: PDF separado solo de cargas y solo de descargas',()=>{
 const c=R.buildDailyReport(day,{...base,scope:'gerencia',only:'cargas'});
 assert.equal(c.title,'Informe de cargas — Operaciones');
 assert.equal(c.showLoads,true);assert.equal(c.showDischarges,false);
 assert.equal(c.totals.loads,700);assert.equal(c.totals.discharges,0);assert.equal(c.totals.dischargeCount,0);
 assert.ok(c.vehicles.every(v=>v.discharges.length===0));
 assert.ok(!c.notes.some(n=>/diferencia|Anulada/i.test(n)));
 const ct=Buffer.from(P.renderReport(c,R)).toString('latin1');
 assert.ok(ct.includes('Total cargas'));assert.ok(!ct.includes('Total descargas'));
 assert.equal(R.fileName(c.date,c.vehicleId,c.only),'VISURA_TANQUES_CARGAS_2026-11-17.pdf');

 const d=R.buildDailyReport(day,{...base,scope:'gerencia',only:'descargas',vehicle:'camion'});
 assert.equal(d.title,'Informe de descargas — Operaciones');
 assert.equal(d.showLoads,false);assert.equal(d.showDischarges,true);
 assert.equal(d.totals.discharges,120);assert.equal(d.totals.loads,0);assert.equal(d.totals.loss,0);
 const dt=Buffer.from(P.renderReport(d,R)).toString('latin1');
 assert.ok(dt.includes('Total descargas'));assert.ok(!dt.includes('Total cargas'));
 assert.equal(R.fileName(d.date,d.vehicleId,d.only),'VISURA_TANQUES_DESCARGAS_2026-11-17_CAMION.pdf');

 const vacio=R.buildDailyReport(day.filter(r=>r.payload.type!=='DESCARGA'),{...base,scope:'gerencia',only:'descargas'});
 assert.equal(vacio.empty,true,'sin descargas el PDF de descargas sale vacío aunque haya cargas');

 // Los operarios no cambian: «only» solo aplica a Operaciones.
 const alm=R.buildDailyReport(day,{...base,scope:'almacen',account:'alm',only:'descargas'});
 assert.equal(alm.only,'');assert.equal(alm.title,'Informe de cargas — Operario');
 // Sin «only», el informe general sigue igual.
 const g=R.buildDailyReport(day,{...base,scope:'gerencia'});
 assert.equal(g.showLoads&&g.showDischarges,true);assert.equal(R.fileName(g.date,g.vehicleId,g.only),'VISURA_TANQUES_MOVIMIENTOS_2026-11-17.pdf');
});

test('Repartidor con permiso de cargas: informe con sus cargas y descargas, no las de otros',()=>{
 const rows=[...day,mv('c3','CARGA','furgoneta',980,'2026-11-17T06:30:00Z','rep2')];
 const r=R.buildDailyReport(rows,{...base,scope:'reparto',account:'rep2',canLoad:true});
 assert.equal(r.totals.loads,980);assert.equal(r.totals.discharges,80);assert.equal(r.title,'Informe de cargas y descargas — Operario');
 const sin=R.buildDailyReport(rows,{...base,scope:'reparto',account:'rep2'});
 assert.equal(sin.showLoads,false);assert.equal(sin.totals.loads,0);
});

test('Duplicadas: mismo cliente y día con margen de 5 L; ignora anuladas, otros días y otros litros',()=>{
 const v=(id,liters,extra={})=>({id,client:'Bar Uno',customerId:'C1',vehicle:'camion',started:'2026-12-21T10:0'+id+':00Z',discharges:[{liters}],...extra});
 const pairs=(...list)=>R.duplicatePairs(list,'2026-12-21').map(p=>p.map(x=>x.id).join('-'));
 assert.deepEqual(pairs(v(1,224.9),v(2,225,{vehicle:'furgoneta'})),['1-2']);
 assert.deepEqual(pairs(v(1,220),v(2,225)),['1-2']);
 assert.deepEqual(pairs(v(1,219.99),v(2,225)),[]);
 assert.deepEqual(pairs(v(1,225),v(2,225,{cancelledAt:'2026-12-21T11:00:00Z'})),[]);
 assert.deepEqual(pairs(v(1,225),v(2,225,{started:'2026-12-20T10:00:00Z'})),[]);
 assert.deepEqual(pairs(v(1,225),v(2,225,{customerId:'C2'})),[]);
 assert.deepEqual(pairs(v(1,225,{customerId:null,client:'BAR ÚNO'}),v(2,225)),['1-2']);
 assert.deepEqual(pairs(v(1,225,{discharges:[{liters:125},{liters:100}]}),v(2,225)),['1-2']);
 assert.deepEqual(R.sameDayVisits([v(1,490),v(2,100)],v(2,225)).map(x=>x.id),[1]);
});

test('Consumo por cliente: suma por ficha entre dos días, sin anuladas ni abiertas, con PDF',()=>{
 const v=(id,client,customerId,day,liters,extra={})=>({id,client,customerId,vehicle:'camion',started:day+'T10:00:00Z',ended:day+'T10:05:00Z',discharges:[{liters}],...extra});
 const list=[v('1','Bar Uno','C1','2026-12-01',240.45),v('2','BAR UNO','C1','2026-12-15',250,{vehicle:'furgoneta',customerTown:'LUGO'}),v('3','Bar Dós','C2','2026-12-15',490),
  v('4','Bar Uno','C1','2026-12-16',100,{cancelledAt:'2026-12-16T12:00:00Z'}),v('5','Bar Uno','C1','2026-12-16',100,{ended:null}),v('6','Bar Uno','C1','2026-11-30',100),
  v('7','bar uno',null,'2026-12-31',10,{started:'2026-12-31T22:59:00Z'}),v('8','Bar Uno','C1','2026-12-31',99,{started:'2026-12-31T23:30:00Z'})];
 const c=R.buildConsumption(list,{from:'2026-12-01',to:'2026-12-31'});
 assert.deepEqual(c.clients.map(x=>[x.customerId,x.liters,x.count,x.last]),[['C1',500.45,3,'2026-12-31'],['C2',490,1,'2026-12-15']]);
 assert.equal(c.clients[0].town,'LUGO');assert.deepEqual(c.totals,{liters:990.45,count:4});
 const pdf=Buffer.from(P.renderReport(c,R)).toString('latin1');
 assert.ok(pdf.includes('Litros por cliente')&&pdf.includes('Detalle de entregas')&&pdf.includes('Periodo: 01/12/2026 a 31/12/2026')&&pdf.includes('990,45 L'));
 assert.equal(R.consumptionFileName(c.from,c.to),'VISURA_TANQUES_CONSUMO_CLIENTES_2026-12-01_2026-12-31.pdf');
 const none=R.buildConsumption(list,{from:'2026-12-31',to:'2026-12-01'});assert.equal(none.empty,true);assert.ok(P.renderReport(none,R).length>500);
});

test('Acumulado de cargas desde la nodriza nueva (24/12)',()=>{
 const adj=(id,at,prev,next)=>({key:'adjustment:'+id,kind:'adjustment',owner_id:'ger',payload:{id,at,previous:{cisterna:prev},next:{cisterna:next}}});
 const recs=[
  adj('a0','2026-12-14T20:31:00Z',17630,25000),
  mv('x1','CARGA','camion',960,'2026-12-21T19:45:40Z','alm'),
  mv('x2','CARGA','furgoneta',980,'2026-12-21T19:45:42Z','alm'),
  adj('a1','2026-12-22T17:40:47Z',19342.71,1000),          // bajada: no es nodriza
  adj('a2','2026-12-24T16:23:27Z',1000,25000),             // nodriza nueva
  mv('n1','CARGA','camion',960,'2026-12-24T16:23:28Z','ger'),
  mv('n2','CARGA','camion',960,'2026-12-24T16:23:29Z','ger'),
  mv('n3','CARGA','furgoneta',980,'2026-12-24T16:23:30Z','ger'),
  adj('a3','2026-12-24T18:00:00Z',22100,22600),            // corrección pequeña: sigue la cuenta
  mv('n4','CARGA','furgoneta',100,'2026-12-24T19:00:00Z','ger'),
 ];
 const r=R.buildDailyReport(recs,{...base,date:'2026-12-24',scope:'gerencia'});
 const [cam,fur]=r.vehicles;
 assert.deepEqual(cam.loads.map(l=>l.cumulative),[960,1920]);
 assert.deepEqual(fur.loads.map(l=>l.cumulative),[2900,3000]);
 assert.equal(r.cistern.litres,3000);assert.equal(r.cistern.count,4);assert.equal(r.cistern.since,'2026-12-24T16:23:27Z');
 // Antes de la nodriza nueva, cuenta desde la anterior.
 const d21=R.buildDailyReport(recs,{...base,date:'2026-12-21',scope:'gerencia'});
 assert.deepEqual(d21.vehicles[0].loads.map(l=>l.cumulative),[960]);
 assert.equal(d21.cistern.litres,1940);assert.equal(d21.cistern.since,'2026-12-14T20:31:00Z');
 // Con filtro de vehículo, el acumulado sigue contando ambos vehículos.
 const f=R.buildDailyReport(recs,{...base,date:'2026-12-24',scope:'gerencia',vehicle:'furgoneta'});
 assert.deepEqual(f.vehicles[0].loads.map(l=>l.cumulative),[2900,3000]);
 // Marca explícita de nodriza.
 assert.equal(R.isNodriza({nodriza:true}),true);assert.equal(R.isNodriza({previous:{cisterna:22100},next:{cisterna:25000}}),false);
 const general=Buffer.from(P.renderReport(r,R)).toString('latin1');
 assert.ok(!general.includes('Acumulado')&&!general.includes('Merma')&&!general.includes('nodriza'),'el general lleva solo cargado y descargado');
 const pdf=Buffer.from(P.renderReport(R.buildDailyReport(recs,{...base,date:'2026-12-24',scope:'gerencia',only:'cargas'}),R)).toString('latin1');
 assert.ok(pdf.includes('Acumulado'));assert.ok(pdf.includes('2900 L'));assert.ok(pdf.includes('nodriza del 24/12/2026'));
});

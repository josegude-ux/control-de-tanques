'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const R=require('../report-core.js');
const PDF=require('../report-pdf.js');
const make=(id,type,vehicle,litres,stamp,owner,extra={},pending=false)=>({key:'movement:'+id,kind:'movement',owner_id:owner,vehicle,pending,payload:{id,type,vehicle,tank:1,litres,loss:0,time:stamp,...extra}});
const visit=(id,owner,client,ds=[])=>({key:'visit:'+id,kind:'visit',owner_id:owner,vehicle:'camion',payload:{id,client,discharges:ds}});
const raw=[
 make('load-cam','CARGA','camion',400,'2026-12-03T08:00:00Z','alm',{loss:8}),
 make('load-fur','CARGA','furgoneta',300,'2026-12-03T09:00:00Z','ops'),
 make('drop-cam','DESCARGA','camion',120,'2026-12-03T10:00:00Z','rep',{visitId:'v1'}),
 make('drop-fur','DESCARGA','furgoneta',80,'2026-12-03T11:00:00Z','other',{visitId:'v2'}),
 visit('v1','rep','BAR EJEMPLO', [{id:'drop-cam',dest:'2'}]),
 visit('v2','other','CAFÉ MODELO', [{id:'drop-fur',dest:'1'}])
];
const opts={date:'2026-12-03',scope:'gerencia',names:{alm:'ANA FICTICIA',ops:'GER FICTICIA',rep:'REPARTO',other:'OTRO'}};
const rep=(rows=raw,o={})=>R.buildDailyReport(rows,{...opts,...o});
const text=(rep,type)=>Buffer.from(PDF.renderSimpleReport(rep,R,type)).toString('latin1');
const forbidden=['Merma','merma','Diferencia','Existencias','Referencia','Visita / ref.','Sin sincronización','Pendiente de conciliar','Auditoría','Número de movimientos','Estado','Corrección','Cisterna','Notas técnicas'];
const pdfBody=t=>t;
const sample=Buffer.from(PDF.renderSimpleReport(rep(),R,'cargas'));
fs.mkdirSync(path.join(__dirname,'..','samples'),{recursive:true});
fs.writeFileSync(path.join(__dirname,'..','samples','VISURA_TANQUES_CARGAS_2026-12-03_FICTICIO.pdf'),sample);
fs.writeFileSync(path.join(__dirname,'..','samples','VISURA_TANQUES_DESCARGAS_2026-12-03_FICTICIO.pdf'),Buffer.from(PDF.renderSimpleReport(rep(),R,'descargas')));

test('01 independiente cargas: solo título, horas, tanques, litros y vehículos',()=>{
 const t=text(rep(),'cargas');assert.match(t,/INFORME DE CARGAS/);assert.doesNotMatch(t,/INFORME DE DESCARGAS/);
 assert.match(t,/400 L/);assert.match(t,/300 L/);assert.match(t,/700 L/);assert.doesNotMatch(t,/BAR EJEMPLO|CAFÉ MODELO|120 L|80 L|200 L/);
});
test('02 independiente descargas: clientes reales del fixture y total',()=>{
 const t=text(rep(),'descargas');assert.match(t,/INFORME DE DESCARGAS/);assert.doesNotMatch(t,/INFORME DE CARGAS/);
 assert.match(t,/BAR EJEMPLO/);assert.match(t,/120 L/);assert.match(t,/80 L/);assert.match(t,/200 L/);assert.doesNotMatch(t,/Tanque 1|400 L|300 L|700 L/);
});
test('03 sin detalles suplementarios en los dos PDFs principales',()=>{
 for(const type of ['cargas','descargas']){const t=text(rep(),type);for(const x of forbidden)assert.ok(!t.includes(x),`${type}: oculta ${x}`);}
});
test('04 cantidades por vehículo y totales recalculados, sin copiar resumen mixto',()=>{
 const t=text(rep(),'cargas');assert.match(t,/Subtotal Camión/);assert.match(t,/Subtotal Furgoneta/);assert.match(t,/TOTAL DE CARGAS/);
 const d=text(rep(),'descargas');assert.match(d,/Subtotal Camión/);assert.match(d,/Subtotal Furgoneta/);assert.match(d,/TOTAL DE DESCARGAS/);
});
test('05 sin movimientos del tipo elegido: día vacío tipo-específico',()=>{
 const rows=[raw[0],raw[1]];const r=rep(rows);assert.match(text(r,'descargas'),/Sin descargas registradas/);
 const r2=rep([]);assert.match(text(r2,'cargas'),/Sin cargas registradas/);
});
test('06 duplicados de sync: misma ID no se suma doble',()=>{
 const r=rep([...raw,{...raw[0]}]);assert.equal(r.totals.loads,700);assert.equal(r.vehicles[0].loads.length,1);assert.match(text(r,'cargas'),/700 L/);
});
test('07 movimiento vigente corregido: solo valor actual',()=>{
 const rows=raw.map(x=>x.key==='movement:drop-cam'?make('drop-cam','DESCARGA','camion',95,'2026-12-03T10:00:00Z','rep',{visitId:'v1'}):x);
 const s=text(rep(rows),'descargas');assert.match(s,/95 L/);assert.doesNotMatch(s,/120 L/);assert.match(s,/175 L/);
});
test('08 anulación: no fingir entrega efectiva, marca provisional',()=>{
 const rows=raw.map(x=>x.key==='movement:drop-cam'?make('drop-cam','DESCARGA','camion',120,'2026-12-03T10:00:00Z','rep',{visitId:'v1',cancelled:true}):x);
 const s=text(rep(rows),'descargas');assert.doesNotMatch(s,/120 L/);assert.match(s,/80 L/);assert.match(s,/PROVISIONAL/);
});
test('09 impresión provisional si fuente/cola aún no consolidada',()=>{
 const s=text(rep(raw,{provisionalReasons:['Sin cobertura de prueba']}),'cargas');assert.match(s,/PROVISIONAL/);assert.doesNotMatch(s,/Sin cobertura de prueba/);
});
test('10 Almacén: solo PDF cargas',()=>{
 const r=rep(raw,{scope:'almacen',account:'alm'});assert.match(text(r,'cargas'),/400 L/);assert.throws(()=>PDF.renderSimpleReport(r,R,'descargas'));
});
test('11 Reparto: solo PDF descargas propias',()=>{
 const r=rep(raw,{scope:'reparto',account:'rep'});const s=text(r,'descargas');assert.match(s,/120 L/);assert.doesNotMatch(s,/80 L|400 L/);assert.throws(()=>PDF.renderSimpleReport(r,R,'cargas'));
});
test('12 Operaciones filtra operario',()=>{
 const s=text(rep(raw,{operator:'ops'}),'cargas');assert.match(s,/300 L/);assert.doesNotMatch(s,/400 L/);
});
test('13 Operaciones filtra vehículo',()=>{
 const s=text(rep(raw,{vehicle:'camion'}),'descargas');assert.match(s,/120 L/);assert.doesNotMatch(s,/80 L|CAFÉ MODELO/);
});
test('14 rol inexistente fail-closed',()=>assert.throws(()=>PDF.renderSimpleReport(rep(raw,{scope:'pendiente'}),R,'cargas')));
test('15 tipo desconocido fail-closed',()=>assert.throws(()=>PDF.renderSimpleReport(rep(),R,'mixto')));
test('16 fecha Europe/Madrid respeta el día local y DST',()=>{
 assert.equal(R.madridDay('2026-12-02T23:30:00Z'),'2026-12-03');
 assert.equal(R.madridDay('2026-06-30T22:30:00Z'),'2026-07-01');
});
test('17 nombres distintos de archivo, con sufijo vehículo sin usuario',()=>{
 const a=R.fileNameByType('2026-12-03','','cargas'),b=R.fileNameByType('2026-12-03','','descargas');
 assert.equal(a,'VISURA_TANQUES_CARGAS_2026-12-03.pdf');assert.equal(b,'VISURA_TANQUES_DESCARGAS_2026-12-03.pdf');
 assert.equal(R.fileNameByType('2026-12-03','camion','cargas'),'VISURA_TANQUES_CARGAS_2026-12-03_CAMION.pdf');assert.notEqual(a,b);
});
test('18 no altera el origen/cola',()=>{
 const before=JSON.stringify(raw);PDF.renderSimpleReport(rep(),R,'cargas');PDF.renderSimpleReport(rep(),R,'descargas');assert.equal(JSON.stringify(raw),before);
});
test('19 PDF multipágina con repetición de encabezado y numeración',()=>{
 const rows=[...raw];for(let i=0;i<130;i++)rows.push(make('extra'+i,'DESCARGA','camion',1,'2026-12-03T12:00:00Z','rep',{visitId:'v1'}));
 const s=text(rep(rows),'descargas');const n=Number(/\/Count (\d+)/.exec(s)[1]);assert.ok(n>2);assert.match(s,/P\xe1gina 1 de/);
});
test('20 PDF A4 estructuralmente válido',()=>{
 const s=text(rep(),'cargas');assert.ok(s.startsWith('%PDF-1.4'));assert.match(s,/\/MediaBox \[0 0 595.28 841.89\]/);assert.ok(s.trimEnd().endsWith('%%EOF'));
});
test('21 no se adjunta informe de detalle por defecto',()=>{
 const t=text(rep(),'cargas');assert.ok(!t.includes('RESUMEN GENERAL DEL DÍA'));assert.ok(!t.includes('Detalle'));assert.equal(typeof PDF.renderReport,'function');
});
test('22 sin tipo relacionado disponible no inventa cantidades',()=>{
 const r=rep(raw,{scope:'almacen',account:'nadie'});assert.match(text(r,'cargas'),/Sin cargas registradas/);
});
test('23 fecha inválida o perfil malformado rechaza',()=>{
 assert.throws(()=>PDF.renderSimpleReport({...rep(),date:'cualquier cosa'},R,'cargas'));
 assert.throws(()=>PDF.renderSimpleReport({...rep(),scope:'autor inventado'},R,'cargas'));
});
test('24 cantidades malformadas se rechazan',()=>{
 const r=rep();r.vehicles[0].loads[0].litres=NaN;assert.throws(()=>PDF.renderSimpleReport(r,R,'cargas'));
});

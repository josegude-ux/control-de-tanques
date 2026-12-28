'use strict';
/**
 * Planificación con clientes del catálogo: Operaciones planifica y el conductor la ve y la atiende en Descarga.
 * Datos ficticios + Supabase simulado. No contacta el proyecto real.
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('http');
const fs=require('fs');
const path=require('path');

const ORIGIN='http://127.0.0.1:8771';
const USERS={
 gerencia:{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',email:'gerencia@test.invalid',role:'gerencia',vehicle:null},
 almacen:{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',email:'almacen@test.invalid',role:'almacen',vehicle:null},
 reparto:{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',email:'reparto@test.invalid',role:'reparto',vehicle:'camion'}
};
const rows=new Map();
const tokenFor=u=>['eyJhbGciOiJub25lIn0',Buffer.from(JSON.stringify({sub:u.id,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'mock'].join('.');

function mockFor(user){
 return async route=>{
  const req=route.request(),url=new URL(req.url());
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','content-type':'application/json'};
  const send=(x,status=200)=>route.fulfill({status,headers,body:JSON.stringify(x)});
  const authUser={id:user.id,email:user.email,aud:'authenticated',role:'authenticated'};
  if(req.method()==='OPTIONS')return send({});
  if(url.pathname.includes('/auth/v1/token'))return send({access_token:tokenFor(user),token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'mock',user:authUser});
  if(url.pathname.includes('/auth/v1/user'))return send(authUser);
  if(url.pathname.includes('tanques_members')){
   if(req.method()==='GET'&&!String(url.search).includes('user_id=')&&!req.headers().accept?.includes('object'))
    return send(Object.values(USERS).map(u=>({user_id:u.id,nombre:u.email,active:true,role:u.role,vehicle:u.vehicle})));
   return send({user_id:user.id,nombre:user.email,active:true,role:user.role,vehicle:user.vehicle});
  }
  if(url.pathname.includes('tanques_records'))return send([...rows.values()].sort((a,b)=>a.key.localeCompare(b.key)));
  if(url.pathname.includes('tanques_sync_batch')){
   const out=[];
   for(const c of req.postDataJSON().changes){
    const cur=rows.get(c.key);
    if((cur?.revision||0)!==(c.base|0))return send({message:'CONFLICT: '+c.key,code:'P0001'},409);
    const next={key:c.key,kind:c.kind,vehicle:c.vehicle,payload:c.payload,deleted:!!c.deleted,owner_id:cur?.owner_id||user.id,revision:(cur?.revision||0)+1,updated_at:new Date().toISOString()};
    rows.set(c.key,next);out.push(next);
   }
   return send(out);
  }
  return send({message:'Unexpected '+url.pathname},404);
 };
}

(async()=>{
 const root=path.join(__dirname,'..');
 const server=http.createServer((req,res)=>{
  const u=decodeURIComponent((req.url||'/').split('?')[0]);const file=path.join(root,u==='/'?'/index.html':u);
  try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(fs.readFileSync(file));}
  catch{res.statusCode=404;res.end();}
 });
 await new Promise(r=>server.listen(8771,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/local/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const pageErrors=[];
 async function openDevice(profile){
  const user=USERS[profile];
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true});
  await ctx.route('https://oevetnszmfxeukcncwji.supabase.co/**',mockFor(user));
  const page=await ctx.newPage();page.setDefaultTimeout(25000);
  page.on('pageerror',e=>pageErrors.push(profile+': '+e.message));page.on('dialog',d=>d.accept());
  await page.goto(ORIGIN);
  await page.locator('[data-cloud=settings]').first().click();
  await page.locator('#cloudEmail').fill(user.email);
  await page.locator('#cloudPassword').fill('TestPassword123!');
  await page.locator('#cloudLoginForm button').click();
  await page.waitForFunction(()=>TankCloud.member()?.active);
  await page.waitForFunction(()=>!(document.getElementById('cloudBadge')?.textContent||'').includes('Sincronizando'));
  return {ctx,page};
 }
 const waitSynced=page=>page.waitForFunction(()=>Object.keys(TankCloud.meta().pending).length===0&&!document.getElementById('cloudBadge')?.textContent.includes('Sincronizando'));
 const toastText=page=>page.evaluate(()=>document.getElementById('toast').style.display==='block'?document.getElementById('toast').textContent:'');


 const cid='VT315-0999',customer={id:cid,nombre:'CLIENTE CATALOGO',poblacion:'PRUEBA',reparto:[],tanques:3,tanques250:3,tanques500:0,visura315SourceId:cid,direccion:'',ubicacionUrl:''};
 const seed=(key,kind,payload)=>rows.set(key,{key,kind,vehicle:null,payload,deleted:false,owner_id:USERS.gerencia.id,revision:1,updated_at:new Date().toISOString()});
 seed('customer:'+cid,'customer',customer);
 seed('opening:global','opening',{cisterna:20000,camion:[900,900,900],furgoneta:[900]});

 const ops=await openDevice('gerencia');
 await ops.page.evaluate(()=>navigate('planificacion'));
 await ops.page.locator('#planShowAll').check();
 await ops.page.locator('.plan-pick[value="'+cid+'"]').check();
 await ops.page.locator('[data-act=plan-next]').click();
 await ops.page.locator('.plan-liters').fill('500');
 await ops.page.locator('[data-act=plan-save-bulk]').click();
 await ops.page.waitForFunction(()=>Object.values(TankCloud.meta().rows).some(r=>r.kind==='plan'&&r.payload.entries.length===1));
 await waitSynced(ops.page);
 await ops.page.locator('[data-act=edit-plan]').click();
 await ops.page.locator('#planLiters').fill('450');
 await ops.page.locator('#planForm button[type=submit]').click();
 await ops.page.waitForFunction(()=>Object.values(TankCloud.meta().rows).some(r=>r.kind==='plan'&&r.payload.entries[0]?.liters===450));
 await waitSynced(ops.page);
 console.log('OK  Operaciones planifica y edita un cliente del catálogo');

 // La fecha del plan puede ser pasada (lunes de esta semana): se elige en Descarga.
 const date=[...rows.values()].find(r=>r.kind==='plan'&&r.payload.entries.length).payload.entries[0].date;
 for(const profile of ['gerencia','reparto']){
  const d=profile==='gerencia'?ops:await openDevice('reparto');
  await d.page.evaluate(()=>navigate('visita'));
  await d.page.locator('#deliveryDate').selectOption(date);
  const text=await d.page.locator('body').innerText();
  assert.ok(text.includes('CLIENTE CATALOGO')&&text.includes('PRUEBA'),profile+' ve la entrega');
  assert.ok(!text.includes('undefined'),profile+' sin textos rotos');
  if(profile==='reparto'){
   await d.page.locator('[data-act=start-planned-visit]').click();
   await d.page.waitForFunction(()=>state.openVisit);await d.page.locator('#dischargeForm').waitFor();
   const v=await d.page.evaluate(()=>state.openVisit);
   assert.equal(v.customerId,cid);assert.equal(v.plannedLiters,450);assert.equal(v.customerTanks,undefined);
   assert.equal(await d.page.locator('#destTank').count(),0,'no se pide el tanque del cliente');
   assert.equal(await d.page.locator('select#sourceTank option').count(),3,'sí el tanque del camión');
   await d.page.locator('#reading').fill('440');
   await d.page.locator('#dischargeForm button[type=submit]').click();
   await d.page.locator('[data-act=finish-visit]').click();
   await d.page.waitForFunction(()=>!state.openVisit&&state.visits.length===1);
   await waitSynced(d.page);
   assert.equal(await d.page.locator('[data-act=start-planned-visit]').count(),0,'atendida: sale de pendientes');
  }
  console.log('OK  '+profile+': la entrega planificada sale en Descarga');
 }
 // Operaciones genera la descarga pulsando el cliente en la planificación.
 const today=await ops.page.evaluate(()=>localDay(now()));
 const entry=(id,customerId,vehicle,liters,date)=>({id,customerId,customerName:'CLIENTE '+customerId,vehicle,liters,date});
 await ops.page.evaluate(()=>navigate('planificacion'));
 await ops.page.evaluate(async()=>{await TankCloud.sync();render();});
 await ops.page.waitForFunction(()=>/Descargados 440 L/.test(document.querySelector('.plan-done')?.textContent||''));
 assert.equal(await ops.page.locator('[data-act=plan-deliver]').count(),0,'la ya atendida por el repartidor no se repite');
 assert.equal(await ops.page.locator('.plan-done').isVisible(),false,'la hecha queda plegada');
 assert.match(await ops.page.locator('.plan-delivered summary').innerText(),/Hechas \(1\)/);
 assert.match(await ops.page.locator('#screen').innerText(),/pendientes del \S+ \(0\)[\s\S]*Todas las entregas[\s\S]*0 entregas · 0 L/);
 assert.equal(await ops.page.locator('.plan-days .chosen small').innerText(),'0');
 // Replanificar el mismo cliente y día no toca la entrega hecha.
 await ops.page.locator('#planShowAll').check();await ops.page.locator('.plan-pick[value="'+cid+'"]').check();await ops.page.locator('[data-act=plan-next]').click();
 assert.equal(await ops.page.locator('.plan-liters').inputValue(),'');
 await ops.page.locator('.plan-liters').fill('100');await ops.page.locator('[data-act=plan-save-bulk]').click();
 await ops.page.waitForFunction(()=>weeklyPlan().entries.length===2);
 assert.deepEqual(await ops.page.evaluate(()=>weeklyPlan().entries.map(e=>e.liters)),[450,100]);
 await ops.page.evaluate(async()=>{const p=weeklyPlan();p.entries=p.entries.filter(e=>e.liters!==100);await persist();});await waitSynced(ops.page);
 await ops.page.evaluate(async list=>{weeklyPlan().entries.push(...list);await persist();},[entry('e-camion',cid,'camion',250,date),entry('e-furgo','otro','furgoneta',500,date)]);
 await waitSynced(ops.page);
 await ops.page.locator('.plan-open[data-id=e-camion]').click();
 assert.equal(await ops.page.locator('.plan-deliver-liters').count(),3,'un campo por tanque del camión');
 const fill=(t,v)=>ops.page.locator('.plan-deliver-liters[data-tank="'+t+'"]').fill(v),saveIt=()=>ops.page.locator('#planDeliverForm button[type=submit]').click();
 const count=()=>[...rows.values()].filter(r=>r.kind==='visit').length;
 await saveIt();assert.match(await toastText(ops.page),/Escribe los litros/);
 await fill(1,'950');await saveIt();await ops.page.waitForFunction(()=>/No hay litros suficientes/.test(document.getElementById('toast').textContent));
 assert.equal(await ops.page.evaluate(()=>state.tanks.camion[1]),900,'sin restos tras el rechazo');
 if(await ops.page.locator('#planDeliverDay').count())await ops.page.locator('#planDeliverDay').selectOption(today);
 await fill(1,'240,72');await fill(2,'10');
 if(process.env.SHOT)await ops.page.screenshot({path:process.env.SHOT+'form.png',fullPage:true});
 await saveIt();
 await ops.page.waitForFunction(()=>state.visits.some(v=>v.planEntryId==='e-camion'));await waitSynced(ops.page);
 assert.equal(count(),2);
 const saved=[...rows.values()].find(r=>r.payload.planEntryId==='e-camion').payload;
 assert.ok(saved.ended);assert.equal(saved.customerId,cid);assert.equal(saved.plannedLiters,250);
 assert.deepEqual(saved.discharges.map(d=>[d.source,d.liters,d.reading]),[[1,240.72,240.72],[2,10,250.72]]);
 assert.deepEqual(await ops.page.evaluate(()=>state.tanks.camion.slice(1)),[659.28,890]);
 assert.equal(await ops.page.locator('[data-act=edit-plan][data-id=e-camion]').count(),0);
 if(process.env.SHOT)await ops.page.screenshot({path:process.env.SHOT+'done.png',fullPage:true});
 // Entrega de un día anterior: se guarda con el día previsto.
 await ops.page.evaluate(async list=>{state.weeklyPlans['2020-01-06']={entries:list,sent:{}};planWeek='2020-01-06';planDay=0;await persist();},[entry('e-viejo','otro','furgoneta',300,'2020-01-06')]);
 await waitSynced(ops.page);
 await ops.page.locator('.btn[data-act=plan-deliver][data-id=e-viejo]').click();
 assert.equal(await ops.page.locator('.plan-deliver-liters').count(),1);
 await fill(0,'300');await saveIt();
 await ops.page.waitForFunction(()=>state.visits.some(v=>v.planEntryId==='e-viejo'));await waitSynced(ops.page);
 assert.equal(await ops.page.evaluate(()=>localDay(state.visits.find(v=>v.planEntryId==='e-viejo').started)),'2020-01-06');
 assert.equal(await ops.page.evaluate(()=>state.tanks.furgoneta[0]),600);
 console.log('OK  Operaciones genera la descarga desde Planificación');

 assert.deepEqual(pageErrors,[]);
 await browser.close();server.close();
 console.log('OK  Planificación con clientes del catálogo');
})().catch(e=>{console.error(e);process.exit(1)});

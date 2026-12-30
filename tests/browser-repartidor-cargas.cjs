'use strict';
/**
 * Repartidor con permiso de cargas (can_load): Carga y Descarga, sin acceso a gestión. Sin la marca, solo Descarga.
 * Datos ficticios + Supabase simulado. No contacta el proyecto real.
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('http');
const fs=require('fs');
const path=require('path');

const ORIGIN='http://127.0.0.1:8772';
const USERS={
 gerencia:{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',email:'gerencia@test.invalid',role:'gerencia',vehicle:null},
 almacen:{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',email:'almacen@test.invalid',role:'almacen',vehicle:null},
 reparto:{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',email:'reparto@test.invalid',role:'reparto',vehicle:'camion',can_load:false},
 nacho:{id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',email:'nacho@test.invalid',role:'reparto',vehicle:'furgoneta',can_load:true}
};
const rows=new Map();
let slow=0;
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
    return send(Object.values(USERS).map(u=>({user_id:u.id,nombre:u.email,active:true,role:u.role,vehicle:u.vehicle,can_load:!!u.can_load})));
   return send({user_id:user.id,nombre:user.email,active:true,role:user.role,vehicle:user.vehicle,can_load:!!user.can_load});
  }
  if(slow&&url.pathname.includes('tanques_'))await new Promise(r=>setTimeout(r,slow));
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
 await new Promise(r=>server.listen(8772,'127.0.0.1',r));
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


 rows.set('opening:global',{key:'opening:global',kind:'opening',vehicle:null,payload:{cisterna:20000,camion:[0,0,0],furgoneta:[0]},deleted:false,owner_id:USERS.gerencia.id,revision:1,updated_at:new Date().toISOString()});
 const visible=(page,p)=>page.locator(`nav [data-page=${p}]`).isVisible();

 const n=await openDevice('nacho');
 await n.page.waitForFunction(()=>state.cloudStockReady&&state.page==='inicio');
 assert.equal(await visible(n.page,'carga'),true);assert.equal(await visible(n.page,'visita'),true);
 for(const p of ['gerencia','clientes','planificacion']){await n.page.evaluate(x=>navigate(x),p);assert.equal(await n.page.evaluate(()=>state.page),'inicio',p+' cerrado');}
 await n.page.locator('nav [data-page=carga]').click();
 await n.page.locator('#loadVehicle').selectOption('furgoneta');
 await n.page.locator('#loadLiters').fill('980');
 await n.page.locator('#loadForm button[type=submit]').click();
 await n.page.waitForFunction(()=>Object.values(TankCloud.meta().rows).some(r=>r.payload?.type==='CARGA'));
 await waitSynced(n.page);
 const load=[...rows.values()].find(r=>r.payload.type==='CARGA');
 assert.equal(load.owner_id,USERS.nacho.id);assert.equal(load.payload.litres,980);
 await n.page.evaluate(()=>navigate('visita'));
 await n.page.locator('#extraClient').fill('Bar Prueba');
 await n.page.locator('#extraVisitForm button').click();
 await n.page.locator('#reading').fill('490');
 await n.page.locator('#dischargeForm button[type=submit]').click();
 await n.page.locator('[data-act=finish-visit]').click();
 await n.page.waitForFunction(()=>!state.openVisit&&state.visits.length===1);
 await waitSynced(n.page);
 assert.equal(await n.page.evaluate(()=>state.tanks.furgoneta[0]),490);
 assert.equal(await n.page.evaluate(()=>Object.keys(TankCloud.meta().conflicts).length),0);
 // Segunda entrega al mismo cliente: avisa al iniciar y, con litros parecidos, al registrar.
 await n.page.evaluate(()=>{window.asked=[];window.answer=true;window.confirm=m=>{asked.push(m);return answer;};});
 const begin=async()=>{await n.page.evaluate(()=>navigate('visita'));await n.page.locator('#extraClient').fill('BAR PRUEBA');await n.page.locator('#extraVisitForm button').click();};
 await n.page.evaluate(()=>{answer=false;});await begin();
 assert.match(await n.page.evaluate(()=>asked.at(-1)),/ya tiene descarga hoy[\s\S]*490/);
 assert.equal(await n.page.evaluate(()=>state.openVisit),null);
 await n.page.evaluate(()=>{answer=true;});await begin();
 await n.page.evaluate(()=>{answer=false;});
 await n.page.locator('#reading').fill('200');await n.page.locator('#dischargeForm button[type=submit]').click();
 assert.doesNotMatch(await n.page.evaluate(()=>asked.at(-1)),/DUPLICADA/);
 await n.page.locator('#reading').fill('487');await n.page.locator('#dischargeForm button[type=submit]').click();
 assert.match(await n.page.evaluate(()=>asked.at(-1)),/POSIBLE DESCARGA DUPLICADA/);
 assert.equal(await n.page.evaluate(()=>state.openVisit.discharges.length),0,'cancelar no guarda litros');
 await n.page.evaluate(()=>{answer=true;});
 await n.page.locator('#dischargeForm button[type=submit]').click();
 await n.page.waitForFunction(()=>state.openVisit.discharges.length===1);
 await n.page.locator('[data-act=finish-visit]').click();
 await n.page.waitForFunction(()=>!state.openVisit&&state.visits.length===2);
 await waitSynced(n.page);
 const g=await openDevice('gerencia');
 await g.page.waitForFunction(()=>state.visits.length===2);await g.page.evaluate(()=>navigate('informes'));
 assert.match(await g.page.locator('#duplicateNotice').innerText(),/Bar Prueba[\s\S]*490[\s\S]*487/i);
 await g.page.locator('[data-view=clientes]').click();
 assert.equal(await g.page.locator('#consumptionTotal').innerText(),'977 L');
 await g.page.locator('[data-act=consumption-client]').click();
 assert.match(await g.page.locator('#screen').innerText(),/2 entregas[\s\S]*Furgoneta[\s\S]*487 L[\s\S]*490 L/i);
 if(process.env.SHOT)await g.page.screenshot({path:process.env.SHOT,fullPage:true});
 const [pdf]=await Promise.all([g.page.waitForEvent('download'),g.page.locator('[data-act=consumption-pdf]').click()]);
 assert.match(pdf.suggestedFilename(),/^VISURA_TANQUES_CONSUMO_CLIENTES_/);
 await n.page.evaluate(()=>{reportFilters.view='clientes';return navigate('informes');});
 assert.equal(await n.page.locator('[data-act=report-view],#consumptionTotal').count(),0,'el repartidor no ve el consumo por cliente');
 await n.page.evaluate(()=>navigate('inicio'));
 console.log('OK  Consumo por cliente: total, detalle y PDF solo en Operaciones');
 console.log('OK  Duplicadas: avisos al repartidor y lista en Informes');
 await n.page.reload();await n.page.waitForFunction(()=>TankCloud.member()?.active&&state.loads.length===1);
 console.log('OK  Nacho: carga y descarga sincronizadas; sin acceso a gestión');

 // Con mala cobertura: registrar y finalizar mientras sincroniza. La pantalla debe avanzar y no perderse nada.
 await waitSynced(n.page);
 const syncing=()=>n.page.waitForFunction(()=>document.getElementById('cloudBadge')?.textContent.includes('Sincronizando'));
 await n.page.evaluate(()=>navigate('visita'));
 await n.page.locator('#extraClient').fill('Bar Lento');await n.page.locator('#extraVisitForm button').click();
 await waitSynced(n.page);slow=700;
 await n.page.evaluate(()=>{TankCloud.sync();});await syncing();
 await n.page.locator('#reading').fill('1');await n.page.locator('#dischargeForm button[type=submit]').click();
 await n.page.waitForFunction(()=>document.getElementById('toast').textContent==='Registrados 1 L');
 assert.match(await n.page.locator('#screen').innerText(),/Descarga 1[\s\S]*1 L/);
 await syncing();
 await n.page.locator('[data-act=finish-visit]').click();
 await n.page.waitForFunction(()=>document.getElementById('toast').textContent==='Visita guardada');
 assert.doesNotMatch(await n.page.locator('#screen').innerText(),/Descarga en curso/,'la visita finalizada no sigue en pantalla');
 slow=0;await waitSynced(n.page);
 const lento=[...rows.values()].filter(r=>r.kind==='visit'&&r.payload.client==='Bar Lento');
 assert.equal(lento.length,1);assert.ok(lento[0].payload.ended);assert.equal(lento[0].payload.discharges.length,1);
 assert.equal(await n.page.evaluate(()=>Object.keys(TankCloud.meta().conflicts).length),0);
 console.log('OK  Finalizar mientras sincroniza: pantalla al día y visita guardada una vez');

 const i=await openDevice('reparto');
 await i.page.waitForFunction(()=>state.cloudStockReady);
 assert.equal(await visible(i.page,'carga'),false);assert.equal(await visible(i.page,'visita'),true);
 await i.page.evaluate(()=>navigate('carga'));assert.equal(await i.page.evaluate(()=>state.page),'inicio');
 console.log('OK  Iván: solo descarga');

 assert.deepEqual(pageErrors,[]);
 await browser.close();server.close();
 console.log('PASS browser-repartidor-cargas');
})().catch(e=>{console.error(e);process.exit(1)});

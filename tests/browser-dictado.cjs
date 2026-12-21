'use strict';
/**
 * Dictar operaciones: revisión obligatoria, guardado atómico, nombres aprendidos y sincronización.
 * Datos ficticios + Supabase simulado. No contacta el proyecto real.
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('http');
const fs=require('fs');
const path=require('path');

const ORIGIN='http://127.0.0.1:8773';
const USERS={
 gerencia:{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',email:'gerencia@test.invalid',role:'gerencia',vehicle:null},
 almacen:{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',email:'almacen@test.invalid',role:'almacen',vehicle:null},
 reparto:{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',email:'reparto@test.invalid',role:'reparto',vehicle:'camion',can_load:false},
 nacho:{id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',email:'nacho@test.invalid',role:'reparto',vehicle:'furgoneta',can_load:true}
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
    return send(Object.values(USERS).map(u=>({user_id:u.id,nombre:u.email,active:true,role:u.role,vehicle:u.vehicle,can_load:!!u.can_load})));
   return send({user_id:user.id,nombre:user.email,active:true,role:user.role,vehicle:user.vehicle,can_load:!!user.can_load});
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
  try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(fs.readFileSync(file));}
  catch{res.statusCode=404;res.end();}
 });
 await new Promise(r=>server.listen(8773,'127.0.0.1',r));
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


rows.set('opening:global',{key:'opening:global',kind:'opening',vehicle:null,payload:{cisterna:20000,camion:[1000,1000,1000],furgoneta:[1000]},deleted:false,owner_id:USERS.gerencia.id,revision:1,updated_at:new Date().toISOString()});
 for(const [id,nombre] of [['c1','CASTROGHAN BAR'],['c2','LA PLAZA CERVECERIA'],['c3','CASA ROXA ASADOR']])rows.set('customer:'+id,{key:'customer:'+id,kind:'customer',vehicle:null,payload:{id,nombre,poblacion:'LUGO',tanques250:3,tanques500:0,reparto:['Lunes']},deleted:false,owner_id:USERS.gerencia.id,revision:1,updated_at:new Date().toISOString()});
 const saved=kind=>[...rows.values()].filter(r=>r.kind===kind);

 const g=await openDevice('gerencia');
 await g.page.waitForFunction(()=>state.cloudStockReady&&state.customers.length===3);
 await g.page.evaluate(()=>navigate('carga'));assert.equal(await g.page.locator('#screen [data-page=dictar]').count(),1);
 await g.page.evaluate(()=>navigate('inicio'));
 if(process.env.SHOT)await g.page.screenshot({path:process.env.SHOT+'0.png',fullPage:true});
 await g.page.locator('#screen [data-page=dictar]').click();
 await g.page.locator('#dictText').fill('Ayer La Plaza 220 del tanque 1');await g.page.locator('[data-dict=review]').click();
 assert.equal(await g.page.locator('#dictReview').count(),0,'días anteriores no');
 await g.page.locator('#dictText').fill('Castrogán 481,62 del tanque 3, La Plaza 48162 del tanque 1, Carambullo 220 del tanque 2, furgoneta La Plaza 245. Carga camión 400 al tanque 3');
 if(process.env.SHOT)await g.page.screenshot({path:process.env.SHOT+'1.png',fullPage:true});
 await g.page.locator('[data-dict=review]').click();
 // El logo vuelve al inicio desde cualquier pantalla sin perder la revisión.
 await g.page.locator('.logo-home').click();await g.page.waitForFunction(()=>state.page==='inicio');
 if(process.env.SHOT)await g.page.screenshot({path:process.env.SHOT+'h.png'});
 for(const p of ['carga','historial','clientes','admin']){await g.page.evaluate(x=>navigate(x),p);await g.page.locator('.logo-home').click();await g.page.waitForFunction(()=>state.page==='inicio');}
 await g.page.locator('#screen [data-page=dictar]').click();await g.page.locator('#dictReview').waitFor();
 assert.equal(await g.page.locator('.dict-item').count(),5);
 assert.equal(await g.page.locator('.dict-item.is-error').count(),1);assert.equal(await g.page.locator('.dict-item.is-doubt').count(),1);
 if(process.env.SHOT)await g.page.screenshot({path:process.env.SHOT+'2.png',fullPage:true});
 await g.page.locator('#dictSave').click();
 assert.match(await toastText(g.page),/Revisa/);assert.equal(saved('movement').length,0,'nada guardado con dudas');
 await g.page.locator('.dict-item.is-error [data-dict-field=customer]').selectOption('c3');
 // Al salir del campo de litros pulsando directamente «Guardar todo» no se pierde la pulsación.
 await g.page.locator('.dict-item.is-doubt [data-dict-field=liters]').fill('418,62');
 await g.page.locator('#dictSave').click();
 await g.page.waitForFunction(()=>state.page==='inicio'&&state.visits.length===4);
 await waitSynced(g.page);
 assert.equal(saved('movement').length,5);assert.equal(saved('visit').length,4);
 assert.deepEqual(await g.page.evaluate(()=>[state.tanks,state.cisterna]),[{camion:[581.38,780,918.38],furgoneta:[755]},19600]);
 assert.deepEqual(rows.get('customer:c3').payload.dictado,['carambullo']);assert.deepEqual(rows.get('customer:c3').payload.reparto,['Lunes']);
 console.log('OK  Operaciones: dicta, corrige, guarda todo y sincroniza');

 const n=await openDevice('nacho');
 await n.page.waitForFunction(()=>state.cloudStockReady&&state.customers.length===3);
 assert.deepEqual(await n.page.evaluate(()=>state.tanks.camion),[581.38,780,918.38]);
 await n.page.locator('#screen [data-page=dictar]').click();
 await n.page.locator('#dictVehicle').selectOption('furgoneta');
 await n.page.locator('#dictText').fill('Carambullo 245 y carga 200');
 await n.page.locator('[data-dict=review]').click();
 assert.equal(await n.page.locator('.dict-item:not(.is-error):not(.is-doubt)').count(),2,'el nombre corregido vale en otro móvil');
 // Fallo de guardado: no queda nada a medias y se puede reintentar sin duplicar.
 await n.page.evaluate(()=>{window.realTx=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=()=>{throw Error('disco lleno')};});
 await n.page.locator('#dictSave').click();await n.page.waitForFunction(()=>/No se ha guardado nada/.test(document.getElementById('toast').textContent));
 assert.equal(await n.page.evaluate(()=>state.visits.length+state.loads.length),0);
 await n.page.evaluate(()=>{IDBDatabase.prototype.transaction=realTx;});
 await n.ctx.setOffline(true);
 await n.page.locator('#dictSave').dblclick();
 await n.page.waitForFunction(()=>state.visits.length===1&&state.loads.length===1);
 assert.equal(saved('visit').length,4,'sin cobertura queda pendiente');
 await n.ctx.setOffline(false);await waitSynced(n.page);
 assert.equal(saved('visit').length,5);assert.equal(saved('movement').length,7);
 console.log('OK  Nacho: nombre aprendido, fallo sin restos, sin cobertura y sincronizado una sola vez');

 const i=await openDevice('reparto');
 await i.page.waitForFunction(()=>state.cloudStockReady);
 await i.page.evaluate(()=>navigate('dictar'));
 await i.page.locator('#dictText').fill('Carga 50 al tanque 1');await i.page.locator('[data-dict=review]').click();
 assert.match(await i.page.locator('.dict-item.is-error').innerText(),/no puede registrar cargas/);
 console.log('OK  Iván: no puede dictar cargas');

 assert.deepEqual(pageErrors,[]);
 await browser.close();server.close();
 console.log('PASS browser-dictado');
})().catch(e=>{console.error(e);process.exit(1)});

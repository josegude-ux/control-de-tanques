'use strict';
// CP046: Smoke del repo completo en Chromium móvil, sin sesiones ni fuentes Supabase.
// NO accede a datos reales: todo ocurre en un perfil temporal de navegador.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const fsp=require('node:fs/promises');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const mimetypes={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg'};
const server=http.createServer((req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1');
  const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
  if(!file.startsWith(root+path.sep))throw Error('Ruta inválida');
  fs.createReadStream(file).on('error',()=>{res.writeHead(404);res.end('Not found')}).on('open',()=>{
   res.writeHead(200,{'Content-Type':mimetypes[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
  }).pipe(res);
 }catch(err){res.writeHead(400);res.end('Error')}
});
const wait=async(page,sel)=>page.locator(sel).waitFor({state:'visible',timeout:16000});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port+'/';
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true,locale:'es-ES'});
 const page=await context.newPage();
 const outside=[],pageErrors=[];
 context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==new URL(url).origin){outside.push(u.hostname);return route.abort()}return route.continue()});
 page.on('pageerror',err=>pageErrors.push(err.message));
 const results=[];
 const check=(name,fn)=>results.push(Promise.resolve().then(fn).then(()=>{console.log('PASS '+name)}));
 const report=async()=>{await page.locator('[data-page="admin"]').click();await wait(page,'[data-act="go-informes"]');await page.locator('[data-act="go-informes"]').click();await page.locator('#screen [data-act="report-pdf-cargas"], #screen [data-act="report-pdf-descargas"]').first().waitFor({state:'visible',timeout:16000})};
 try{
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
  await page.waitForFunction(()=>document.querySelector('#screen')?.textContent?.length>35,{timeout:16000});
  await report();
  assert.equal(await page.locator('[data-act="report-pdf-cargas"]').count(),0,'Reparto no puede descargar cargas');
  assert.equal(await page.locator('[data-act="report-pdf-descargas"]').count(),1);
  console.log('PASS Reparto: sólo DESCARGAS, PWA completa');
  const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'visura315-cp046-'));
  async function download(act,label){
   const [file]=await Promise.all([page.waitForEvent('download',{timeout:12000}),page.locator('[data-act="'+act+'"]').click()]);
   const out=path.join(dir,file.suggestedFilename());await file.saveAs(out);
   const bytes=await fsp.readFile(out);assert.ok(bytes.subarray(0,8).toString('latin1').startsWith('%PDF-1.'),label+' PDF válido');
   assert.ok(bytes.toString('latin1').includes('/MediaBox [0 0 595.28 841.89]'),label+' A4');
   return {name:file.suggestedFilename(),size:bytes.length};
  }
  const d=await download('report-pdf-descargas','descargas');assert.match(d.name,/TANQUES_DESCARGAS_/);console.log('PASS Descarga PDF de Reparto A4');
  await page.locator('#roleButton').click();await page.locator('[data-profile="almacen"]').click();await report();
  assert.equal(await page.locator('[data-act="report-pdf-cargas"]').count(),1);assert.equal(await page.locator('[data-act="report-pdf-descargas"]').count(),0);
  const c=await download('report-pdf-cargas','cargas');assert.match(c.name,/TANQUES_CARGAS_/);console.log('PASS Almacén: sólo CARGAS, archivo independiente');
  await page.locator('#roleButton').click();await page.locator('[data-profile="gerencia"]').click();await report();
  assert.equal(await page.locator('[data-act="report-pdf-cargas"]').count(),1);assert.equal(await page.locator('[data-act="report-pdf-descargas"]').count(),1);
  assert.equal(await page.locator('[data-act="report-pdf-detalle"]').count(),1);
  const detalles=await page.locator('details').evaluateAll(a=>a.map(x=>x.open));assert.ok(detalles.every(x=>!x),'detalle complementario cerrado por defecto');
  const a=await download('report-pdf-cargas','cargas gerencia');const b=await download('report-pdf-descargas','descargas gerencia');assert.notEqual(a.name,b.name);
  console.log('PASS Operaciones: 2 PDFs separados, detalle opcional');
  const gate=await page.evaluate(async()=>{
   const prev={connected:TankCloud.connected,reportSource:TankCloud.reportSource};let source=0;
   TankCloud.connected=()=>true;TankCloud.reportSource=()=>{source++;throw Error('FUENTE INSEGURA')};
   try{
    const html=reportsPage();await downloadReport('cargas');await downloadReport('descargas');
    return {blocked:html.includes('BLOQUEADOS'),source};
   }finally{TankCloud.connected=prev.connected;TankCloud.reportSource=prev.reportSource}
  });
  assert.equal(gate.blocked,true);assert.equal(gate.source,0,'No consultar SELECT compartido');
  console.log('PASS Fuente conectada bloqueada antes de leer reportSource()');
  assert.equal(outside.length,0,'No se han solicitado recursos externos');
  assert.equal(pageErrors.length,0,'Sin excepciones JS en PWA: '+pageErrors.join('; '));
  console.log('PASS Sin peticiones externas ni errores de página');
  console.log('CP046_BROWSER_PASS 6/6 '+JSON.stringify({d,c,a,b,viewport:'390x844',external:outside.length}));
 }finally{await context.close();await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(err=>{console.error('CP046_BROWSER_FAIL '+err.stack);process.exitCode=1;server.close()});

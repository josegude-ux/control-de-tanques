'use strict';
/* Pantalla «Dictar operaciones». El texto lo escribe el dictado del teclado del móvil.
   Interpretación y comprobaciones en dictado-core.js; guardado atómico en TankCloud.commit. */
const TankDictationPage=(()=>{
 const D=TankDictation;
 let items=null,saving=false,owner=null;
 const repaint=()=>globalThis.render(); // render() de app.js: repinta la pantalla actual.
 const $=id=>document.getElementById(id);
 const draftKey=()=>'tanques-dictado:'+(TankCloud.member()?.user_id||'');
 const readDraft=()=>{try{return localStorage.getItem(draftKey())||'';}catch{return '';}};
 const writeDraft=t=>{try{if(t)localStorage.setItem(draftKey(),t);else localStorage.removeItem(draftKey());}catch{}};
 const available=()=>TankCloud.connected()&&!!TankCloud.member()?.active&&(TankRoles.canLoad(state)||TankRoles.canDischarge(state));
 const entry=()=>available()?'<button type="button" class="btn secondary" data-page="dictar">🎤 Dictar varias operaciones</button>':'';
 const context=s=>({customers:s.customers||[],tanks:s.tanks,cisterna:s.stockAdjustment?.cisternKnown===false?null:s.cisterna,visits:s.visits||[],loads:s.loads||[],
  canLoad:TankRoles.canLoad(s),canDischarge:TankRoles.canDischarge(s),now:now()});
 const option=(value,label,selected)=>`<option value="${esc(value)}" ${selected?'selected':''}>${esc(label)}</option>`;
 const name=v=>TankReport.VEHICLE_NAMES[v];

 function render(){
  // Otro usuario en el mismo móvil nunca hereda una revisión a medias.
  const user=TankCloud.member()?.user_id||null;if(owner!==user){items=null;owner=user;}
  if(!available())return '<h2 class="heading">Dictar operaciones</h2><div class="notice">Conecta tu cuenta para dictar operaciones.</div>';
  return '<h2 class="heading">Dictar operaciones</h2>'+(items?reviewPage():dictatePage());
 }
 function dictatePage(){
  const load=TankRoles.canLoad(state),unload=TankRoles.canDischarge(state);
  return card(`<label class="field">Vehículo (si no lo dices al dictar)<select id="dictVehicle">${option('camion','Camión',state.vehicle==='camion')}${option('furgoneta','Furgoneta',state.vehicle==='furgoneta')}</select></label>
   <label class="field" for="dictText">Toca el cuadro y pulsa el micrófono 🎤 del teclado</label>
   <textarea id="dictText" class="dict-text" autocomplete="off" spellcheck="false" placeholder="Habla con normalidad…">${esc(readDraft())}</textarea>
   <button type="button" class="btn" data-dict="review">Revisar lo dictado</button>
   <button type="button" class="btn secondary" data-dict="clear">Borrar y empezar de nuevo</button>`)+
  card(`<h3>Cómo decirlo</h3>${unload?'<p class="compact"><b>Descargas:</b> «La Plaza 481,62 del tanque 3, El Puerto 220 del tanque 1»</p>':''}${load?'<p class="compact"><b>Cargas:</b> «Carga: 500 al tanque 1, 480 al tanque 2»</p>':''}<p class="hint">Di «camión» o «furgoneta» para cambiar de vehículo. No se guarda nada hasta que lo revises. Solo para operaciones de hoy.</p>`);
 }
 function reviewPage(){return `<div id="dictReview">${reviewBody()}</div><button type="button" class="btn" id="dictSave" data-dict="save">Guardar todo</button><button type="button" class="btn secondary" data-dict="back">Volver al texto</button>`;}
 function reviewBody(){
  const r=D.check(items,context(state)),sum=k=>r.rows.filter(x=>x.it.kind===k),liters=k=>fmt(sum(k).reduce((a,x)=>a+(x.liters||0),0));
  const pending=r.rows.filter(x=>!x.ready).length,used=['camion','furgoneta'].filter(v=>items.some(i=>i.vehicle===v));
  return card(`<h3>Comprueba antes de guardar</h3>${sum('DESCARGA').length?`<div class="row"><span>Descargas: ${sum('DESCARGA').length}</span><b>${liters('DESCARGA')} L</b></div>`:''}${sum('CARGA').length?`<div class="row"><span>Cargas: ${sum('CARGA').length}</span><b>${liters('CARGA')} L</b></div>`:''}
   ${pending?`<p class="dict-msg error">${pending===1?'Queda 1 operación':`Quedan ${pending} operaciones`} por revisar.</p>`:used.map(v=>`<p class="compact">${name(v)} quedará con ${r.tanks[v].map((n,i)=>`T${i+1}: ${fmt(n)} L`).join(' · ')}</p>`).join('')}`)+
   r.rows.map((x,i)=>itemCard(x,i)).join('');
 }
 function itemCard(x,i){
  const {it}=x,unload=it.kind==='DESCARGA',c=(state.customers||[]).find(c=>c.id===it.customerId),dests=D.customerTanks(c)||[];
  const sorted=(state.customers||[]).slice().sort((a,b)=>String(a.nombre).localeCompare(String(b.nombre),'es')),likely=it.options.map(id=>sorted.find(c=>c.id===id)).filter(Boolean);
  const label=c=>`${c.nombre} · ${c.poblacion||''}`,open=!x.ready&&x.doubts.length&&!x.errors.length;
  const tanks=['camion','furgoneta'].flatMap(v=>state.tanks[v].map((_,t)=>[v+'|'+(t+1),`${name(v)} · Tanque ${t+1}`]));
  const attrs=f=>`data-dict-id="${esc(it.id)}" data-dict-field="${f}"`;
  const head=`<div class="row"><h3>${i+1}. ${unload?'Descarga':'Carga'}</h3><button type="button" class="btn small secondary" data-dict="remove" data-id="${esc(it.id)}" aria-label="Quitar la operación ${i+1}">Quitar</button></div>`;
  // Lo que está claro se resume; solo se despliega lo que hay que revisar.
  if(x.ready&&!it.open)return `<div class="card dict-item">${head}${unload?`<p class="dict-client">${esc(c.nombre)}</p>${D.aliasKey(it.heard)===D.aliasKey(c.nombre)?'':`<p class="dict-heard">He oído: «${esc(it.heard||'—')}»</p>`}`:''}
   <p class="dict-liters">${fmt(x.liters)} L</p><p class="compact">${unload?`Del ${it.vehicle==='furgoneta'?'tanque de la furgoneta':'tanque '+it.tank+' del camión'} al depósito ${esc(it.dest)} del cliente`:`${name(it.vehicle)}, tanque ${it.tank}`}</p>${x.notes.map(t=>`<p class="dict-msg note">${esc(t)}</p>`).join('')}
   <button type="button" class="btn small secondary" data-dict="edit" data-id="${esc(it.id)}">Cambiar</button></div>`;
  return `<div class="card dict-item ${x.errors.length?'is-error':open?'is-doubt':''}">
   ${head}
   ${unload&&it.heard?`<p class="dict-heard">He oído: «${esc(it.heard)}»</p>`:''}
   <div class="dict-grid">
   <label class="field dict-wide">Operación<select ${attrs('kind')}>${option('DESCARGA','Descarga en cliente',unload)}${option('CARGA','Carga del vehículo',!unload)}</select></label>
   ${unload?`<label class="field dict-wide">Cliente<select ${attrs('customer')}><option value="">Elegir cliente…</option>${likely.length?`<optgroup label="Más parecidos">${likely.map(c=>option(c.id,label(c),c.id===it.customerId)).join('')}</optgroup>`:''}<optgroup label="Todos">${sorted.filter(c=>!likely.includes(c)).map(c=>option(c.id,label(c),c.id===it.customerId)).join('')}</optgroup></select></label>`:''}
   <label class="field ${unload?'':'dict-wide'}">Litros<input type="text" inputmode="decimal" autocomplete="off" value="${esc(it.litersText)}" ${attrs('liters')}></label>
   ${unload?`<label class="field">Depósito cliente<select ${attrs('dest')}>${dests.some(t=>t.id===it.dest)?'':option(it.dest,'Elegir…',true)}${dests.map(t=>option(t.id,t.label,t.id===it.dest)).join('')}</select></label>`:''}
   <label class="field dict-wide">${unload?'Sale de':'Entra en'}<select ${attrs('tank')}>${tanks.some(([v])=>v===it.vehicle+'|'+it.tank)?'':option('','Elegir tanque…',true)}${tanks.map(([v,l])=>option(v,l,v===it.vehicle+'|'+it.tank)).join('')}</select></label></div>
   ${x.errors.map(t=>`<p class="dict-msg error">${esc(t)}</p>`).join('')}${open?x.doubts.map(t=>`<p class="dict-msg doubt">${esc(t)}</p>`).join(''):''}${x.notes.map(t=>`<p class="dict-msg note">${esc(t)}</p>`).join('')}
   ${open?`<button type="button" class="btn secondary" data-dict="confirm" data-id="${esc(it.id)}">Es correcto</button>`:''}</div>`;
 }
 // «Guardar todo» no se vuelve a pintar: así no se pierde la pulsación al salir de un campo de litros.
 function refresh(){const box=$('dictReview');if(box)box.innerHTML=reviewBody();}
 function change(field,it,value){
  it.open=true;
  if(field==='kind'){it.kind=value;it.kindSure=true;}
  if(field==='customer'){
   // Las otras partes de la misma entrega («…y 25 del tanque 2») cambian a la vez.
   const before=it.customerId;
   for(const x of items)if(x===it||(it.heard&&x.kind==='DESCARGA'&&x.heard===it.heard&&x.customerId===before)){x.customerId=value||null;if(!x.destSaid)x.dest='1';}
  }
  if(field==='liters'){it.litersText=value.trim();it.litersSure=true;}
  if(field==='dest'){it.dest=value;it.destSaid=true;}
  if(field==='tank'){const [v,t]=value.split('|');if(v){it.vehicle=v;it.tank=Number(t);}}
  refresh();
 }
 async function act(kind,id){
  if(kind==='clear'){if($('dictText')?.value.trim()&&!confirm('¿Borrar lo dictado?'))return;writeDraft('');items=null;return repaint();}
  if(kind==='review'){
   const text=$('dictText').value;writeDraft(text);
   if(!text.trim())return toast('Dicta primero las operaciones');
   if(!TankCloud.canOperate())return;
   if(D.mentionsPast(text))return toast('Aquí solo se apuntan operaciones de hoy. Quita el día o la fecha del texto.');
   const found=D.buildDraft(text,{vehicle:$('dictVehicle').value,customers:state.customers||[],newId:uid});
   if(!found.length)return toast('No he entendido ninguna operación. Di cliente, litros y tanque.');
   items=found;repaint();window.scrollTo(0,0);return;
  }
  if(kind==='back'){items=null;return repaint();}
  if(kind==='remove'){items=items.filter(i=>i.id!==id);if(!items.length){items=null;return repaint();}return refresh();}
  if(kind==='confirm'){const it=items.find(i=>i.id===id);it.confirmed=D.fingerprint(it);it.open=false;return refresh();}
  if(kind==='edit'){items.find(i=>i.id===id).open=true;return refresh();}
  if(kind==='save')return save();
 }
 async function save(){
  if(saving||!items)return;
  if(!TankCloud.canOperate())return;
  if(state.openVisit)return toast('Finaliza primero la descarga en curso');
  if(!D.check(items,context(state)).ok){refresh();document.querySelector('.dict-item.is-error,.dict-item.is-doubt')?.scrollIntoView({block:'center'});return toast('Revisa las operaciones marcadas');}
  saving=true;const button=$('dictSave');if(button){button.disabled=true;button.textContent='Guardando…';}
  try{
   const total=items.length;let review=false;
   await TankCloud.commit(s=>{
    // Se comprueba otra vez con los datos recién sincronizados: otro móvil puede haber apuntado algo.
    const ctx=context(s),r=D.check(items,ctx);
    if(!r.ok||s.openVisit){review=true;throw Error('Han entrado datos nuevos. Revisa las operaciones marcadas');}
    D.apply(s,r,{newId:uid,at:ctx.now,day:localDay(ctx.now),learn:s.role==='gerencia'});
    s.page='inicio';
   }).catch(err=>{if(review)repaint();throw err;});
   items=null;writeDraft('');repaint();window.scrollTo(0,0);
   toast(total===1?'1 operación guardada':`${total} operaciones guardadas`);
  }finally{saving=false;const b=$('dictSave');if(b){b.disabled=false;b.textContent='Guardar todo';}}
 }
 document.addEventListener('input',e=>{if(e.target.id==='dictText')writeDraft(e.target.value);});
 document.addEventListener('change',e=>{const f=e.target.dataset?.dictField;if(!f||!items||saving)return;const it=items.find(i=>i.id===e.target.dataset.dictId);if(it)change(f,it,e.target.value);});
 document.addEventListener('click',e=>{const b=e.target.closest('[data-dict]');if(b)act(b.dataset.dict,b.dataset.id).catch(err=>{console.error(err);toast('No se ha guardado nada: '+err.message);});});
 return {render,entry,available};
})();

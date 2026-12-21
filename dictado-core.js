/* Dictado de cargas y descargas: interpreta el texto que escribe el dictado del teclado.
   Lógica pura, sin DOM ni red: compartida con las pruebas de Node. Nunca guarda nada. */
(function(root){
 'use strict';
 const Report=typeof module==='object'&&module.exports?require('./report-core.js'):root.TankReport;
 const round=n=>{const v=Math.round(Number(n)*100)/100;return Number.isFinite(v)?v:NaN;};
 const NAMES=Report.VEHICLE_NAMES;
 const fmt=n=>Number(n||0).toLocaleString('es-ES',{maximumFractionDigits:2});
 const plain=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

 // ---------- Texto → piezas ----------
 const DIGIT_WORDS={un:1,uno:1,una:1,primero:1,primer:1,dos:2,segundo:2,tres:3,tercero:3,tercer:3,cuatro:4};
 const SMALL=['cero','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve'];
 const LOAD=/^(cargas?|cargad[oa]s?|cargamos|cargue|cargar|rellen(o|ar|ado|amos|e))$/;
 const UNLOAD=/^(descargas?|descargad[oa]s?|descargamos|descargue|descargar|entregas?|entregad[oa]s?|entregamos|entregar)$/;
 const FILLER=new Set(['y','litro','litros','l','he','hemos','ha','han','hoy','luego','despues','tambien','ademas','cliente','numero','puesto','dejado','metido','echado','son','fueron','otra','otro','vehiculo','coma','con']);
 const PREP=new Set(['en','a','al','del','de','para','desde']);
 const ARTICLE=new Set(['el','la','los','las','o','os','as']);
 const PAST=/\b(ayer|anteayer|antes de ayer|dia \d{1,2}|lunes|martes|miercoles|jueves|viernes|sabado|domingo|\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre))\b/;

 /** «1.000»→1000, «481,62»→481.62, «481.62»→481.62. */
 function parseNumber(raw){
  let s=String(raw??'').replace(/\s*(l|litros?)\s*$/i,'').trim();
  if(!/^\d[\d.,]*$/.test(s))return NaN;
  if(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s))s=s.replace(/\./g,'').replace(',','.');
  else if(/^\d+([.,]\d{1,2})?$/.test(s))s=s.replace(',','.');
  else return NaN;
  return round(s);
 }
 function tokenize(text){
  let t=plain(text)
   .replace(/(\d)\s*(?:coma|con|punto)\s*(\d{1,2})(?![\d.,]*\d)/g,'$1,$2')
   .replace(/\bt\s?([1-9])\b/g,' tanque $1 ')
   .replace(/(\d)\s*(l|litros?)\b/g,'$1 litros ');
  const out=[],re=/(\d+(?:[.,]\d+)*)|([a-zñ][a-zñ0-9'&-]*)|([.;\n]+)|([,:])/g;let m;
  while((m=re.exec(t))){
   if(m[1])out.push({k:'num',raw:m[1]});
   else if(m[2])out.push({k:'word',w:m[2]});
   else if(m[3])out.push({k:'hard'});
   else out.push({k:'soft'});
  }
  return out;
 }
 const small=t=>t?.k==='num'&&/^0?\d$/.test(t.raw)?Number(t.raw):t?.k==='word'&&DIGIT_WORDS[t.w]?DIGIT_WORDS[t.w]:null;

 /** Devuelve las operaciones dictadas en orden, sin validar contra existencias ni catálogo. */
 function segment(text,defaultVehicle='camion'){
  const tk=tokenize(text),items=[];
  let vehicle=NAMES[defaultVehicle]?defaultVehicle:'camion',mode=null,cur=null,hold=[],closed=false,naming=false;
  const fresh=()=>({kind:null,name:[],liters:null,rawLiters:'',tank:null,dest:null,vehicle,notes:[]});
  const open=()=>{if(!cur)cur=fresh();closed=false;return cur;};
  const has=()=>!!cur&&(cur.name.length||cur.liters!==null||cur.tank!==null||cur.dest!==null);
  const close=()=>{
   if(has()){
    const nameless=!cur.name.length;
    if(!cur.kind)cur.kind=mode==='CARGA'&&!nameless?'DESCARGA':mode||'DESCARGA';
    if(cur.kind==='CARGA'&&!nameless){cur.kind='DESCARGA';cur.notes.push('kind');}
    items.push(cur);
   }
   cur=null;closed=false;
  };
  const name=w=>{
   const prep=hold.some(h=>PREP.has(h));
   if(!naming&&cur&&cur.liters!==null&&(cur.name.length||closed||!prep||cur.kind==='CARGA'))close();
   const c=open();
   let lead=hold;
   if(!c.name.length){let i=-1;hold.forEach((h,n)=>{if(PREP.has(h))i=n;});lead=hold.slice(i+1);}
   c.name.push(...lead,w);hold=[];naming=true;
  };
  for(let i=0;i<tk.length;i++){
   const t=tk[i],next=tk[i+1];
   // Un nombre de varias palabras seguidas («Volta a Norte») no se parte.
   if(t.k!=='word'||/^(tanques?|depositos?)$/.test(t.w)||LOAD.test(t.w)||UNLOAD.test(t.w))naming=t.k==='num'&&naming;
   if(t.k==='hard'){if(cur&&cur.liters!==null)closed=true;hold=[];continue;}
   if(t.k==='soft'){if(cur&&cur.liters!==null)hold=[];continue;}
   if(t.k==='word'){
    const w=t.w;
    if(/^(camion|furgoneta|furgo)$/.test(w)){
     const v=w==='camion'?'camion':'furgoneta';
     // Encabezado («Furgoneta: …») o dato de la operación en curso («… del camión»).
     const inside=has()&&!closed&&(hold.some(h=>PREP.has(h)));
     // Solo el encabezado vale para las siguientes operaciones.
     if(inside)cur.vehicle=v;else{close();vehicle=v;}
     hold=[];continue;
    }
    if(LOAD.test(w)||UNLOAD.test(w)){
     const kind=LOAD.test(w)?'CARGA':'DESCARGA';
     if(cur&&cur.liters!==null)close();
     mode=kind;if(cur)cur.kind=kind;else{cur=fresh();cur.kind=kind;}
     hold=[];continue;
    }
    if(w==='tanque'||w==='tanques'||w==='deposito'||w==='depositos'){
     let j=i+1;while(tk[j]?.k==='word'&&tk[j].w==='numero')j++;
     const n=small(tk[j]);
     if(n!==null){
      const key=w.startsWith('tanque')&&!(tk[j+1]?.k==='word'&&tk[j+1].w==='del'&&tk[j+2]?.w==='cliente')?'tank':'dest';
      if(cur&&cur.liters!==null&&(closed||cur[key]!==null))close();
      open()[key]=n;i=j;
      if(key==='dest'&&tk[j+1]?.w==='del'&&tk[j+2]?.w==='cliente')i=j+2;
     }
     hold=[];continue;
    }
    if(FILLER.has(w))continue;
    if(PREP.has(w)||ARTICLE.has(w)){hold.push(w);continue;}
    name(w);continue;
   }
   // Número: tanque («del 3»), parte del nombre («O 5») o litros.
   const n=small(t);
   if(n!==null&&!(next?.k==='word'&&/^litros?$/.test(next.w))){
    if(cur&&cur.liters!==null&&cur.tank===null&&!closed&&hold.some(h=>h==='del'||h==='al'||h==='el'||h==='de')){cur.tank=n;hold=[];continue;}
    if(tk.slice(i+1).some(x=>x.k==='num'||x.k==='hard')||cur?.name.length||hold.length){name(SMALL[n]);continue;}
   }
   hold=[];naming=false;
   if(cur&&cur.liters!==null){
    // «481 62»: el dictado ha perdido la coma.
    if(!closed&&tk[i-1]?.k==='num'&&/^\d{2,3}$/.test(tk[i-1].raw)&&/^\d{2}$/.test(t.raw)){cur.rawLiters+=' '+t.raw;cur.liters=round(cur.liters+Number(t.raw)/100);cur.notes.push('decimal');continue;}
    close();
   }
   const c=open();c.rawLiters=t.raw;c.liters=parseNumber(t.raw);
   if(!Number.isFinite(c.liters)){c.liters=0;c.notes.push('number');}
   else if(c.liters>1000&&/^\d{4,5}$/.test(t.raw)&&Number(t.raw)/100<=1000){c.liters=round(Number(t.raw)/100);c.notes.push('decimal');}
  }
  close();
  // «25,44 del tanque 2» a continuación de un cliente: segunda parte de la misma entrega.
  let last=null;
  for(const it of items){
   it.heard=it.name.join(' ').trim();delete it.name;
   if(it.kind==='DESCARGA'){if(it.heard)last=it;else if(last&&last.vehicle===it.vehicle){it.heard=last.heard;it.continues=true;}}
   else last=null;
  }
  // «245,72: 220,28 del 3 y 25,44 del 2»: el primero es el total, no otra descarga.
  return items.filter((it,i)=>{
   if(it.kind!=='DESCARGA'||it.tank!==null||it.liters===null||!items[i+1]?.continues)return true;
   let sum=0,n=0;for(let j=i+1;items[j]?.continues;j++){sum+=items[j].liters||0;n++;}
   if(n<2||Math.abs(sum-it.liters)>=0.011)return true;
   items[i+1].total=it.liters;return false;
  });
 }
 const mentionsPast=text=>PAST.test(plain(text).replace(/\s+/g,' '));

 // ---------- Cliente dictado → ficha ----------
 const GENERIC=new Set('bar cerveceria cervexeria cerv cafe cafeteria cafet restaurante asador taberna taperia pub meson sociedad sc s c the la el los las lo o a os as de del do da dos das by jamoneria restobar pulpeira pizeria pizzeria y'.split(' '));
 const words=t=>plain(t).replace(/ñ/g,'n').replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(Boolean);
 /** Reduce a cómo suena: b/v, c/k/qu, h muda, ll/y, letras dobles… */
 const sound=w=>w.replace(/ph/g,'f').replace(/ll/g,'y').replace(/qu(?=[ei])|q/g,'k').replace(/c(?=[ei])|z|x/g,'s').replace(/c/g,'k').replace(/g(?=[ei])/g,'j').replace(/h/g,'').replace(/v|w/g,'b').replace(/(.)\1+/g,'$1');
 function distance(a,b){
  let p=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){const q=[i];for(let j=1;j<=b.length;j++)q[j]=Math.min(p[j]+1,q[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=q;}
  return p[b.length];
 }
 const alike=(a,b)=>!a||!b?0:1-distance(a,b)/Math.max(a.length,b.length);
 const aliasKey=t=>words(t).join(' ');
 function score(heard,customer){
  const h=words(heard);if(!h.length)return 0;
  const n=words(customer.nombre);
  if(h.join(' ')===n.join(' '))return 1;
  const key=xs=>{const c=xs.filter(w=>!GENERIC.has(w));return (c.length?c:xs).map(sound).filter(Boolean);};
  const a=key(h),b=key(n);if(!a.length||!b.length)return 0;
  const joined=alike(a.join(''),b.join(''));
  // Cada palabra dictada busca su pareja; pesan más las largas.
  const used=new Set();let got=0,total=0;
  for(const w of a){let best=0,at=-1;b.forEach((x,i)=>{if(used.has(i))return;const s=alike(w,x);if(s>best){best=s;at=i;}});if(best>=.6)used.add(at);else best=best/2;got+=best*w.length;total+=w.length;}
  const covered=[...used].reduce((s,i)=>s+b[i].length,0)/b.join('').length;
  const byWords=(got/total)*(.9+.1*covered);
  const whole=alike(h.map(sound).join(''),n.map(sound).join(''));
  return Math.min(.99,Math.max(joined*.98,byWords,whole*.98));
 }
 /** {id, sure, options:[ids], learnable}. «sure» solo si es claro y no hay otro parecido. */
 function matchCustomer(heard,customers){
  const none={id:null,sure:false,options:[],learnable:true};
  const key=aliasKey(heard);if(!key)return none;
  const saved=(customers||[]).filter(c=>(c.dictado||[]).includes(key));
  if(saved.length===1)return {id:saved[0].id,sure:true,options:[saved[0].id],learnable:true};
  const ranked=(customers||[]).map(c=>({id:c.id,s:score(heard,c)})).filter(x=>x.s>=.55).sort((x,y)=>y.s-x.s);
  if(!ranked.length)return none;
  const [first,second]=ranked,rival=second&&first.s-second.s<.12&&first.s<1;
  return {id:first.s>=.62?first.id:null,sure:first.s>=.84&&!rival,options:ranked.slice(0,4).map(x=>x.id),
   // «Comandancia» vale para dos fichas: no se debe recordar como si fuera siempre la misma.
   learnable:!(rival&&second.s>=.8)};
 }

 // ---------- Borrador revisable ----------
 function buildDraft(text,{vehicle='camion',customers=[],newId}){
  return segment(text,vehicle).map(it=>{
   const m=it.kind==='DESCARGA'?matchCustomer(it.heard,customers):null;
   return {id:newId(),kind:it.kind,vehicle:it.vehicle,heard:it.heard,customerId:m?.id||null,suggested:m?.id||null,nameSure:!m||m.sure,options:m?.options||[],learnable:!!m?.learnable,
    litersText:it.liters===null||it.liters<=0?'':String(it.liters).replace('.',','),rawLiters:it.rawLiters,litersSure:!it.notes.includes('decimal'),kindSure:!it.notes.includes('kind'),
    tank:it.tank??(it.vehicle==='furgoneta'?1:null),dest:it.dest===null?'1':String(it.dest),destSaid:it.dest!==null,total:it.total||null,confirmed:''};
  });
 }
 /** Depósitos de la ficha: primero los de 250 L y después los de 500 L (misma numeración que Descarga). */
 function customerTanks(c){
  const a=Number(c?.tanques250),b=Number(c?.tanques500);
  if(!c||c.tanques250==null||c.tanques500==null||![a,b].every(n=>Number.isInteger(n)&&n>=0&&n<=30)||a+b<1)return null;
  return Array.from({length:a+b},(_,i)=>{const capacity=i<a?250:500;return {id:String(i+1),capacity,label:`Depósito ${i+1} · ${capacity} L`};});
 }
 /** Lo que se confirma al pulsar «Es correcto»: si cambia cualquier dato, hay que volver a confirmarlo. */
 const fingerprint=it=>JSON.stringify([it.kind,it.vehicle,it.customerId,it.litersText,it.tank,it.dest]);
 /**
  * ctx: {customers,tanks,cisterna|null,visits,loads,canLoad,canDischarge,now}
  * Devuelve por operación errors (impiden guardar), doubts (hay que confirmar) y notes (informativas).
  */
 function check(items,ctx){
  const rows=items.map(it=>({it,liters:parseNumber(it.litersText),errors:[],doubts:[],notes:[]}));
  const customer=id=>(ctx.customers||[]).find(c=>c.id===id)||null;
  for(const r of rows){
   const {it}=r,count=ctx.tanks[it.vehicle].length;
   if(it.kind==='CARGA'&&!ctx.canLoad)r.errors.push('Tu perfil no puede registrar cargas.');
   if(it.kind==='DESCARGA'&&!ctx.canDischarge)r.errors.push('Tu perfil no puede registrar descargas.');
   if(it.litersText.trim()==='')r.errors.push('Faltan los litros.');
   else if(!(r.liters>0)||r.liters>1000)r.errors.push('Los litros no son válidos (máximo 1.000).');
   else if(!it.litersSure)r.doubts.push(`He oído «${it.rawLiters}». Comprueba la coma de los litros.`);
   if(it.tank===null)r.errors.push(`Falta el tanque ${it.vehicle==='camion'?'del camión':'de la furgoneta'}.`);
   else if(!Number.isInteger(it.tank)||it.tank<1||it.tank>count)r.errors.push(`${it.vehicle==='camion'?'El camión':'La furgoneta'} no tiene tanque ${it.tank}.`);
   if(it.total)r.notes.push(`He tomado ${fmt(it.total)} L como el total de esta entrega, no como otra descarga.`);
   if(!it.kindSure)r.doubts.push('Has dicho «carga», pero nombras un cliente. ¿Es una descarga?');
   if(it.kind==='DESCARGA'){
    const c=customer(it.customerId);
    if(!c)r.errors.push(it.heard?`No reconozco «${it.heard}». Elige el cliente.`:'Falta el cliente.');
    else{
     if(!it.nameSure&&it.customerId===it.suggested)r.doubts.push(`He oído «${it.heard}». ¿Es ${c.nombre}?`);
     const tanks=customerTanks(c);
     if(!tanks)r.errors.push('La ficha del cliente no tiene depósitos indicados.');
     else if(!tanks.some(t=>t.id===it.dest))r.errors.push(`${c.nombre} no tiene depósito ${it.dest}.`);
     else if(!it.destSaid&&tanks.length>1)r.notes.push('No has dicho el depósito del cliente: se pone el 1.');
    }
   }
  }
  // Posibles duplicadas: dentro del dictado y contra lo ya registrado hoy.
  const groups=groupVisits(rows.filter(r=>r.it.kind==='DESCARGA'&&r.it.customerId&&r.liters>0));
  for(const g of groups){
   g.forEach((r,i)=>{if(g.slice(0,i).some(x=>Report.sameLiters(x.liters,r.liters)))r.doubts.push('Mismo cliente y casi los mismos litros que otra de este dictado. ¿Está repetida?');});
   const c=customer(g[0].it.customerId);if(!c)continue;
   const today=Report.sameDayVisits(ctx.visits,{id:null,client:c.nombre,customerId:c.id,started:ctx.now});
   if(!today.length)continue;
   const total=round(g.reduce((s,r)=>s+r.liters,0)),said=today.map(v=>`${NAMES[v.vehicle]||v.vehicle} ${Report.madridTime(v.started)}, ${fmt(Report.visitLiters(v))} L`).join('; ');
   const same=g.find(r=>today.some(v=>Report.sameLiters(Report.visitLiters(v),r.liters)))||(today.some(v=>Report.sameLiters(Report.visitLiters(v),total))?g[0]:null);
   if(same)same.doubts.push(`Posible duplicada. Hoy ya está apuntada: ${said}.`);else g[0].notes.push(`Este cliente ya tiene descarga hoy: ${said}.`);
  }
  const loads=rows.filter(r=>r.it.kind==='CARGA'&&r.liters>0&&r.it.tank);
  loads.forEach((r,i)=>{
   const like=(vehicle,tank,liters)=>vehicle===r.it.vehicle&&tank===r.it.tank&&Report.sameLiters(liters,r.liters);
   if(loads.slice(0,i).some(x=>like(x.it.vehicle,x.it.tank,x.liters)))r.doubts.push('Misma carga que otra de este dictado. ¿Está repetida?');
   else if((ctx.loads||[]).some(l=>Report.madridDay(l.at)===Report.madridDay(ctx.now)&&like(l.vehicle,l.index+1,l.amount)))r.doubts.push('Posible duplicada: hoy ya hay una carga casi igual en ese tanque.');
  });
  // Existencias: primero en el orden dictado; si no cuadra, descargas antes que cargas (el orden real del día).
  let plan={order:rows.map((_,i)=>i),tanks:ctx.tanks};
  if(rows.length&&!rows.some(r=>r.errors.length)){
   const spoken=simulate(rows,rows.map((_,i)=>i),ctx);
   const unloadFirst=rows.map((_,i)=>i).sort((a,b)=>(rows[a].it.kind==='CARGA')-(rows[b].it.kind==='CARGA')||a-b);
   const other=spoken.error?simulate(rows,unloadFirst,ctx):spoken;
   plan=other.error?spoken:other;
   if(plan.error)rows[plan.error.row].errors.push(plan.error.text);
  }
  for(const r of rows)r.ready=!r.errors.length&&(!r.doubts.length||r.it.confirmed===fingerprint(r.it));
  return {rows,order:plan.order,tanks:plan.tanks,ok:rows.length>0&&rows.every(r=>r.ready)};
 }
 function groupVisits(rows){
  const m=new Map();for(const r of rows){const k=r.it.vehicle+'|'+r.it.customerId;if(!m.has(k))m.set(k,[]);m.get(k).push(r);}
  return [...m.values()];
 }
 function simulate(rows,order,ctx){
  const tanks={camion:[...ctx.tanks.camion],furgoneta:[...ctx.tanks.furgoneta]};let cistern=ctx.cisterna;
  for(const i of order){
   const {it,liters}=rows[i],t=it.tank-1,before=tanks[it.vehicle][t],where=`${NAMES[it.vehicle]}, tanque ${it.tank}`;
   const after=round(before+(it.kind==='CARGA'?liters:-liters));
   if(after<0)return {order,tanks:ctx.tanks,error:{row:i,text:`No hay litros suficientes: ${where} tiene ${fmt(before)} L.`}};
   if(after>1000)return {order,tanks:ctx.tanks,error:{row:i,text:`No cabe: ${where} ya tiene ${fmt(before)} L y el máximo es 1.000.`}};
   if(it.kind==='CARGA'&&cistern!=null){cistern=round(cistern-liters);if(cistern<0)return {order,tanks:ctx.tanks,error:{row:i,text:'La cisterna no tiene litros suficientes.'}};}
   tanks[it.vehicle][t]=after;
  }
  return {order,tanks};
 }

 // ---------- Borrador validado → registros ----------
 /**
  * Añade los registros a «s» (mismo formato que las pantallas de Carga y Descarga).
  * opts: {newId, at: ISO de inicio, day: día local, text, learn}
  */
 function apply(s,result,opts){
  if(!result.ok)throw Error('Quedan operaciones por revisar');
  const start=Date.parse(opts.at);let n=0;
  const stamp=()=>new Date(start+n++).toISOString();
  const visits=new Map(),done=new Set((s.visits||[]).map(v=>v.planEntryId).filter(Boolean));
  const pending=Object.values(s.receivedPlans||{}).flatMap(p=>(p.entries||[]).map(e=>({...e,vehicle:e.vehicle||p.vehicle})));
  s.loads??=[];s.visits??=[];s.log??=[];
  const cisternPending=s.stockAdjustment?.cisternKnown===false;
  for(const i of result.order){
   const {it,liters}=result.rows[i],index=it.tank-1;
   if(it.kind==='CARGA'){
    const at=stamp();
    s.loads.push({id:opts.newId(),vehicle:it.vehicle,index,amount:liters,merma:0,at,cisternPending});
    s.log.push({title:'Carga',desc:`${it.vehicle} · Tanque ${it.tank} · ${fmt(liters)} L · Dictada`,at});
    if(!cisternPending&&s.cisterna!=null)s.cisterna=round(s.cisterna-liters);
   }else{
    const c=s.customers.find(x=>x.id===it.customerId),key=it.vehicle+'|'+c.id;
    let v=visits.get(key);
    if(!v){
     const entry=pending.find(e=>e.customerId===c.id&&e.vehicle===it.vehicle&&e.date===opts.day&&!done.has(e.id))||null;
     if(entry)done.add(entry.id);
     const started=stamp();
     v={id:opts.newId(),client:c.nombre,vehicle:it.vehicle,started,reading:0,segment:0,resets:[],corrections:[],lastSource:index,discharges:[],
      planEntryId:entry?.id||null,plannedLiters:entry?.liters||0,plannedDate:entry?.date||null,unplannedReason:entry?null:'otro',
      customerId:c.id,customerTown:c.poblacion||'',customerTanks:customerTanks(c),customerCatalogConfirmedAt:opts.at,dictated:true};
     visits.set(key,v);
    }
    v.reading=round(v.reading+liters);v.lastSource=index;
    v.discharges.push({id:opts.newId(),source:index,dest:it.dest,reading:v.reading,liters,segment:0,at:stamp()});
    if(opts.learn&&it.learnable&&it.heard&&(!it.nameSure||it.customerId!==it.suggested))learn(s.customers,c,it.heard);
   }
   s.tanks[it.vehicle][index]=round(s.tanks[it.vehicle][index]+(it.kind==='CARGA'?liters:-liters));
  }
  for(const v of visits.values()){
   v.ended=stamp();s.visits.push(v);
   s.log.push({title:'Visita cerrada',desc:`${v.client} · ${v.discharges.length} descargas · ${fmt(v.reading)} L · Dictada`,at:v.ended});
  }
  return s;
 }
 /** El nombre oído queda en la ficha del cliente (se sincroniza con ella) y deja de valer para cualquier otra. */
 function learn(customers,customer,heard){
  const key=aliasKey(heard);if(!key||key===aliasKey(customer.nombre)||key.split(' ').every(w=>GENERIC.has(w)))return;
  for(const c of customers)if(c.id!==customer.id&&c.dictado?.includes(key))c.dictado=c.dictado.filter(x=>x!==key);
  if(!customer.dictado?.includes(key))customer.dictado=[...(customer.dictado||[]),key].slice(-20);
 }
 const api={parseNumber,segment,mentionsPast,matchCustomer,customerTanks,buildDraft,check,apply,fingerprint,aliasKey};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.TankDictation=api;
})(typeof self!=='undefined'?self:this);

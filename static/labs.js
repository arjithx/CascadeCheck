import {icon} from './icons.js'
let values = {rate:30,workers:3,retries:1,fallback:true,seed:2026}
let lastRun=null, prior=null, fromSuggestion=false
const methods={logistic:'Logistic regression',tree:'Decision tree',baseline:'Majority baseline'}
const percent=x=>(100*x).toFixed(1)+'%'
const delta=r=>(r.fault_error-r.healthy_error)*100
const config=r=>`${r.rate}/s · ${r.workers} worker${r.workers===1?'':'s'} · ${r.retries} retr${r.retries===1?'y':'ies'} · fallback ${r.fallback?'on':'off'}`
async function api(route,data){
  const options=data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}
  let response,body
  try{response=await fetch('/api/'+route,options);body=await response.json()}
  catch{throw new Error('Cannot reach the lab. Check the connection and refresh the page.')}
  if(!response.ok)throw new Error(body.error||'Please try again in a minute.')
  return body
}
function controls(includeSeed){
  const ranges=[['rate','Request rate',1,60],['workers','Checkout workers',1,8],['retries','Retries',0,3]]
  return `<div class="controls">${ranges.map(([id,name,min,max])=>`<div class="field"><label for="${id}" class="row">${name}<output for="${id}">${values[id]}${id==='rate'?' /s':''}</output></label>
     <input type="range" id="${id}" name="${id}" min="${min}" max="${max}" value="${values[id]}"></div>`).join('')}
     <label class="switch">Fallback response<input id="fallback" type="checkbox" name="fallback" role="switch" ${values.fallback?'checked':''}></label>
     ${includeSeed?`<label class="row seed">Random seed<input name="seed" type="number" inputmode="numeric" min="0" max="2147483647" step="1" required value="${values.seed}"></label>`:''}
    </div>`
}
function hook(form,handleChange){
  const read=()=>{
    const data={}
    for(const input of form.querySelectorAll('input')){
      data[input.name]=input.type==='checkbox'?input.checked:input.valueAsNumber
      if(input.type==='range'){
        const out=input.previousElementSibling.querySelector('output')
        out.value=input.value+(input.name==='rate'?' /s':'')
        input.style.setProperty('--fill',(input.value-input.min)/(input.max-input.min)*100+'%')
      }
    }
    return data
  }
  form.oninput=()=>{const data=read();if(form.checkValidity())values={...values,...data};handleChange()}
  read()
  return read
}
function setBusy(el,busy){
  el.setAttribute('aria-busy',busy)
  el.querySelectorAll('button,input,select').forEach(x=>x.disabled=busy)
}
function dataset(s){
  return `<div class="data">${icon('database')}<div><strong>${s.total.toLocaleString()} shared runs</strong> · ${s.unique} distinct settings · ${s.broken} broke</div></div>`
}
function paired(r){
  const diff=delta(r)
  const rows=[['Error rate','error',percent],['Errors','errors'],['Peak queue','queue_peak'],
    ['Rejected','rejected'],['Mean latency','mean_ms',x=>x.toFixed(1)+' ms'],['Retries made','retries']]
  return `<div class="row flex"><h2 class="result ${r.broke?'bad':'ok'}">${r.broke?'Checkout broke':'Checkout held'}</h2>
    <span class="kicker">Run #${r.id}</span></div>
    <p class="small">${config(r)} · Seed ${r.seed}</p>
    <p><strong>${diff>0?'+':''}${diff.toFixed(2)} percentage points</strong> in caller errors across ${r.requests} matched requests.</p>
    <table><caption class="sr">Caller performance under two Payment conditions</caption>
    <thead><tr><th scope="col">Checkout</th><th class="ok" scope="col">Healthy</th><th class="bad" scope="col">Failed</th></tr></thead>
    <tbody>${rows.map(([title,key,fmt=v=>v])=>`<tr><th scope="row">${title}</th>${['healthy','fault'].map(arm=>`<td>${fmt(r[arm+'_'+key])}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p class="small">Columns show Payment’s condition. The queue holds eight waiting requests. Mean latency includes immediate rejections at 0 ms.</p>`
}
function compare(a,b){
  if(!a||a.id===b.id)return ''
  return `<details open><summary>Compare your last two runs</summary>
    <p class="small">#${a.id} · ${config(a)} · Seed ${a.seed}<br>#${b.id} · ${config(b)} · Seed ${b.seed}</p>
    <table><thead><tr><th>Failed Payment</th><th>#${a.id}</th><th>#${b.id}</th></tr></thead>
    <tbody>${[['Error rate',r=>percent(r.fault_error)],['Peak queue',r=>r.fault_queue_peak],['Rejected',r=>r.fault_rejected],['Mean latency',r=>r.fault_mean_ms.toFixed(1)+' ms']].map(([label,get])=>`<tr><th scope="row">${label}</th><td>${get(a)}</td><td>${get(b)}</td></tr>`).join('')}</tbody></table></details>`
}
function history(rows){
  if(!rows.length)return ''
  return `<details><summary>Recent shared runs</summary><p class="small">Select a run to inspect the saved result and load its settings.</p>
    <div class="history">${rows.map((r,i)=>`<button class="outline" data-row="${i}"><b>#${r.id}</b><span>${config(r)}</span><span class="${r.broke?'bad':'ok'}">${r.broke?'Broke':'Held'}</span></button>`).join('')}</div></details>`
}
const how=`<details><summary>How does a test work?</summary><p class="small">Checkout gets ten seconds of simulated traffic. Each worker handles one request at a time. The same seeded arrivals run with healthy Payment, then again with failed Payment.</p>
  <p class="small">A failed attempt takes 50 ms. Retries wait 8 ms. A fallback returns a backup response after another 12 ms. A full queue, a missed 500 ms deadline or payment failure without fallback counts as an error.</p>
  <p class="small">Keep the seed and rate unchanged to replay the same requests. The 100-test button varies the settings and seeds independently of these controls.</p></details>`
export function testLab(el,label){
  const $=s=>el.querySelector(s)
  el.innerHTML=`<section class="lab">
    <div class="lab-title">${label}<h1>When does Checkout <em>break?</em></h1>
    <p>Compare the same requests twice. A rise of <strong>5 percentage points</strong> or more in Checkout errors counts as “broke”.</p></div>
    <div class="lab-grid"><form class="panel lab-controls">
      <div class="kicker">Simulated traffic · 10 seconds</div>${controls(true)}
      <button class="gold" type="submit" id="run">${icon('play')}Run test</button>
      <button class="outline" type="button" id="batch">${icon('stack')}Run 100 varied tests</button>
      <p class="small">Tests save their settings, seed and results to this server’s shared dataset.</p>
      <div class="note" role="status" id="notice"></div><div class="error" role="alert"></div>
      ${how}
    </form><div class="panel results">
      <div id="dataset"></div><div id="pair" aria-live="polite"></div><div id="recent"></div>
    </div></div></section>`
  const form=$('form'), notice=$('#notice'), pair=$('#pair'), error=$('.error')
  const read=hook(form,()=>{notice.textContent='';error.textContent=''})
  if(fromSuggestion){notice.textContent='Suggested settings loaded. Run the test to add a new observation.';fromSuggestion=false}
  function showResult(){
    pair.innerHTML=lastRun?paired(lastRun)+compare(prior,lastRun):
      `<div class="placeholder"><div class="bigicon">${icon('pulse')}</div>
      <h2>Two runs, one workload</h2>
      <p>Choose <b>Run test</b> to measure errors, waiting requests and latency with healthy and failed Payment.</p>
      <p class="small">Try three workers first. Then change only the worker count to two and compare the results.</p></div>`
  }
  function renderShared(s){
    $('#dataset').innerHTML=dataset(s)
    $('#recent').innerHTML=history(s.recent)
    el.querySelectorAll('[data-row]').forEach(btn=>btn.onclick=()=>{
      const r=s.recent[Number(btn.dataset.row)]
      for(const key in values){
        const input=form.elements.namedItem(key)
        if(key==='fallback')input.checked=r[key];else input.value=r[key]
        values[key]=r[key]
      }
      read();prior=null;lastRun=r;showResult()
      notice.textContent='Loaded run #'+r.id+'. No new row was saved.'
      pair.scrollIntoView({block:'nearest'})
    })
  }
  showResult()
  let refreshId=0
  async function refresh(){
    const id=++refreshId
    try{const s=await api('summary');if(id===refreshId)renderShared(s)}
    catch(e){if(id===refreshId)error.textContent=e.message}
  }
  refresh()
  async function run(batch){
    if(form.getAttribute('aria-busy')==='true')return
    const data=batch?{}:read()
    error.textContent=''
    notice.textContent=batch?'Simulating 100 paired tests…':'Running the same traffic twice…'
    setBusy(el,true);form.setAttribute('aria-busy','true')
    try{
      const result=await api(batch?'batch':'run',data)
      if(batch){
        notice.textContent=`Saved ${result.added} varied tests. Checkout broke in ${result.broken} of them.`
        pair.innerHTML=`<div class="placeholder"><div class="bigicon">${icon('stack')}</div><h2>${result.added} tests saved</h2>
          <p>Checkout broke in <b>${result.broken}</b> tests and held in <b>${result.added-result.broken}</b>. Each test used matched requests in its two scenarios.</p>
          <a href="#8" class="btn gold">Open model lab ${icon('right')}</a></div>`
      }else{
        prior=lastRun;lastRun=result.run;showResult()
        notice.textContent='Saved run #'+lastRun.id+'. '+(lastRun.broke?'Checkout broke.':'Checkout held.')
      }
      if(el.isConnected&&innerWidth<850)pair.scrollIntoView({block:'start'})
      await refresh()
    }catch(e){error.textContent=e.message;notice.textContent=''}
    finally{setBusy(el,false);form.removeAttribute('aria-busy')}
  }
  form.onsubmit=e=>{e.preventDefault();run(false)}
  $('#batch').onclick=()=>run(true)
}

function comparison(m){
  return `<h2>Held-out results</h2>
    <p class="small">Version ${m.id} · ${m.rows} runs · ${m.groups} unique settings<br>${m.train_rows} training rows (${m.train_groups} settings) · ${m.test_rows} test rows (${m.test_groups} settings)</p>
    <table class="scores"><caption class="sr">Accuracy and Brier score on the held-out test rows</caption>
      <thead><tr><th>Model</th><th>Accuracy</th><th>Brier</th></tr></thead><tbody>
      ${Object.entries(methods).map(([k,name])=>`<tr><th scope="row">${name}</th><td>${percent(m.metrics[k].accuracy)}</td><td>${m.metrics[k].brier.toFixed(4)}</td></tr>`).join('')}
      </tbody></table>
    <p class="small">Higher accuracy means more correct guesses. Lower Brier score means less squared error in the probabilities. The baseline always guesses the most common training result.</p>
    <details><summary>Confusion matrices</summary>
      <p class="small">Rows show the actual outcome. Columns show what each model predicted. Probabilities of 50% or above count as “broke”.</p>
      ${Object.entries(methods).map(([k,name])=>`<table class="matrix">
        <caption>${name} · ${m.metrics[k].count} rows</caption><thead><tr><th>Actual</th><th>Held</th><th>Broke</th></tr></thead>
        <tbody>${m.metrics[k].confusion.map((row,i)=>`<tr><th scope="row">${i?'Broke':'Held'}</th>${row.map((cell,j)=>`<td class="${i===j?'ok':''}">${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('')}
    </details>`
}
function suggestion(m){
  const s=m.suggestion
  return `<div class="suggest"><div class="kicker">Suggested next test</div>${s?`<p>${config(s)}</p>
    <p class="small">At training time, logistic regression gave this untried setting a <b>${percent(s.probability)}</b> chance of breaking, closest to 50% among eligible settings. This is <b>standard uncertainty sampling</b>.</p>
    <button id="suggest" class="outline">Try these settings ${icon('right')}</button>`:'<p>Every eligible training setting has been tested.</p>'}</div>`
}
export function modelLab(el,label){
  const $=s=>el.querySelector(s)
  el.innerHTML=`<section class="lab">
    <div class="lab-title">${label}<h1>Learn from <em>simulated runs.</em></h1>
    <p>Train two models and compare them with a simple guess. They learn this simulator. Production behavior can differ.</p></div>
    <div class="toolbar"><div id="dataset">Checking the shared dataset…</div>
      <div class="actions"><select id="versions" aria-label="Saved model version" hidden></select>
      <button class="gold" id="train" disabled>${icon('model')}Train models</button></div></div>
    <div class="note" role="status" id="notice"></div><div class="error" role="alert"></div>
    <div id="models"></div>
    <details class="split-info"><summary>How are results kept separate?</summary><p>Every combination of rate, workers, retries and fallback belongs to one split, even if the seed changes. About one in five settings goes to the test split. Training uses only the other settings. Suggestions exclude all held-out settings.</p>
    <p>We fit logistic regression and a decision tree with up to four levels of splits. Repeated runs carry extra weight. The same held-out settings can appear across versions, so treat score changes as exploratory.</p></details>
    </section>`
  const notice=$('#notice'),error=$('.error'),versions=$('#versions'),train=$('#train')
  function renderModel(m){
    if(!m){
      $('#models').innerHTML=`<div class="panel empty"><div class="bigicon">${icon('model')}</div>
       <h2>Start with varied tests</h2>
       <p>Training needs at least 40 runs, 16 distinct settings and both outcomes. At least 10 settings must land in training and 3 in testing, with both outcomes in training.</p>
       <p>Run a batch of 100 tests in the test lab, return here and press <strong>Train models</strong>.</p>
       <a href="#7" class="btn outline">Open test lab ${icon('right')}</a></div>`
      return
    }
    $('#models').innerHTML=`<div class="lab-grid model-grid"><div class="panel">${comparison(m)}${suggestion(m)}</div>
      <form class="panel lab-controls"><div class="kicker">Predict · version ${m.id}</div>
        ${controls(false)}<button id="predict" class="gold">${icon('pulse')}Predict</button>
        <div id="prediction" aria-live="polite"><p class="small">Estimate the probability that Checkout breaks under these settings. Predicting does not add to the dataset.</p></div></form></div>`
    if($('#suggest'))$('#suggest').onclick=()=>{
      const {rate,workers,retries,fallback}=m.suggestion
      values={rate,workers,retries,fallback,seed:values.seed}
      fromSuggestion=true;location.hash='7'
    }
    const form=$('form'),result=$('#prediction')
    const read=hook(form,()=>result.replaceChildren())
    form.onsubmit=async e=>{
      e.preventDefault()
      const input=read()
      result.textContent='Predicting…'
      setBusy(el,true)
      try{
        const r=await api('predict',{...input,version:m.id})
        result.innerHTML=`<h3>Chance of breaking</h3>${Object.entries(methods).map(([k,name])=>`<div class="forecast"><div class="row"><span>${name}</span><b>${percent(r[k])}</b></div>
          <div><i style="width:${percent(r[k])}"></i></div></div>`).join('')}
          <p class="small">The baseline always reports 0% or 100% for its fixed guess.</p>`
      }catch(e){result.textContent=e.message}
      finally{setBusy(el,false)}
    }
  }
  function fill(s,chosen){
    $('#dataset').innerHTML=dataset(s)
    versions.hidden=!s.versions.length
    versions.innerHTML=s.versions.map(v=>`<option value="${v.id}">Version ${v.id} · ${v.rows} rows</option>`).join('')
    const selected=chosen||s.latest
    if(selected)versions.value=String(selected.id)
    train.innerHTML=icon('model')+(s.latest?'Retrain models':'Train models')
    renderModel(selected)
  }
  let selectedId
  async function action(kind){
    const id=Number(versions.value)
    notice.textContent=kind==='train'?'Training on stored runs…':''
    error.textContent=''
    setBusy(el,true)
    try{
      if(kind==='version'){
        const m=await api('models/'+id)
        renderModel(m);selectedId=id
      }else{
        const m=kind==='train'?await api('train',{}):null
        if(m)notice.textContent='Saved model version '+m.id+'.'
        const s=await api('summary')
        fill(s,m);selectedId=Number(versions.value)
      }
    }catch(e){
      if(!notice.textContent.startsWith('Saved'))notice.textContent=''
      error.textContent=e.message
      if(kind==='version')versions.value=String(selectedId)
      if(!$('#models').children.length)renderModel(null)
    }finally{setBusy(el,false)}
  }
  train.onclick=()=>action('train')
  versions.onchange=()=>action('version')
  action('initial')
}

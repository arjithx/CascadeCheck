const bands = {light:'Light', moderate:'Moderate', elevated:'Elevated'}
const rates = {light:'7–11', moderate:'19–23', elevated:'31–35'}
const loss = n => n.toFixed(5)
const pct = n => (n*100).toFixed(1)+'%'
const span = (lo,hi,format) => format(lo)+' – '+format(hi)

// Every workload uses the same axis for each metric. The Brier axis is a zoomed dot plot.
function interval(value,lo,hi,min,max){
  const pos = n => 100*(n-min)/(max-min)+'%'
  return `<i class="range" style="left:${pos(lo)};width:${pos(min+hi-lo)}"></i>
    <i class="estimate" style="left:${pos(value)}"></i>`
}

function metricRow(r,name,wins,shared){
  const key = shared?'first':'sole'
  const value = wins ? (shared?r.first_rate:r.sole/r.runs) : r.mean_brier
  const lo = wins ? r[key+'_lo'] : r.brier_lo
  const hi = wins ? r[key+'_hi'] : r.brier_hi
  const format = wins ? pct : loss
  return `<button type="button" class="metric" data-method="${r.policy}" aria-pressed="false">
    <span class="metric-top"><b>${name}</b><strong>${wins?Math.round(value*100)+'%':loss(value)}</strong></span>
    <span class="track" aria-hidden="true">
      ${wins?`<i class="win-fill" style="width:${100*value}%"></i>`:''}
      ${interval(value,lo,hi,wins?0:.07,wins?1:.12)}
    </span>
    <span class="metric-foot">${wins?`${r.sole} sole · ${r.tied} tied`:'95% CI'}<span>${wins?'95% CI ':''}${span(lo,hi,format)}</span></span>
  </button>`
}

export async function studyView(el,label,views,names){
  const find = q => el.querySelector(q)
  const methods = Object.keys(names)
  const options = methods.map(m=>`<option value="${m}">${names[m]}</option>`).join('')
  el.innerHTML = `<section class="study">
    <div class="study-heading">${label}${views}</div>
    <div class="lab-title"><h1>Four policies, <em>300 runs.</em></h1>
      <p>100 simulated runs per workload · 25 cases per run · 4 units per policy</p>
    </div>
    <div class="study-load" role="status">Loading the recorded results…</div>
  </section>`
  let data
  try {
    const response = await fetch('/static/study.json')
    if(!response.ok) throw Error()
    data = await response.json()
  } catch {
    find('.study-load').innerHTML='Results unavailable. <button class="outline">Retry</button>'
    find('.study-load button').onclick=()=>studyView(el,label,views,names)
    return
  }
  find('.study-load').outerHTML = `<div class="study-tools">
    <div role="group" aria-label="Low-load workload" class="band-switch">
      ${Object.keys(bands).map(b=>`<button data-band="${b}">${bands[b]}<small>${rates[b]} req/s</small></button>`).join('')}
    </div>
    <label class="switch">Include shared wins<input type="checkbox" checked role="switch" id="shared"></label>
  </div>
  <p class="finding" role="status"></p>
  <div class="plots">
    <section class="panel wins"><div class="kicker">Higher is better</div><h2>Win rate</h2>
      <div class="axis" aria-hidden="true"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
      <div id="wins"></div></section>
    <section class="panel brier"><div class="kicker">Lower is better</div><h2>Mean Brier score</h2>
      <div class="axis" aria-hidden="true"><span>0.07</span><span>0.08</span><span>0.09</span><span>0.10</span><span>0.11</span><span>0.12</span></div>
      <div id="brier"></div></section>
  </div>
  <p class="small">Dots show estimates. Capped lines show 95% confidence intervals. Select a policy in either graph to compare it below. Shared wins count once for each tied policy.</p>
  <section class="panel paired">
    <h2>Head-to-head</h2>
    <div class="pair-controls"><select aria-label="First policy" id="methodA">${options}</select> vs.
    <select aria-label="Second policy" id="methodB">${options}</select></div>
    <div id="pair-result" aria-live="polite"></div>
  </section>
  <details class="study-details"><summary>Explore individual runs</summary>
    <label>Run <select id="study-run">${Array.from({length:100},(_,i)=>`<option>${i+1}</option>`).join('')}</select> of 100</label>
    <div id="single-run" aria-live="polite"></div>
  </details>
  <details><summary>Methods and downloads</summary>
    <p>This fixed study used the Live simulator locally with 300 distinct seeds. Each case compared four policies on the same four Checkout configurations. Each probe cost 1 unit at low load or 3 at high load. High traffic ranged from 47 to 55 requests per second.</p>
    <p>Each run scored 100 forecasts against separate future incidents. Brier loss is the average squared difference between a probability and the observed outcome (0 or 1). First place goes to the lowest unrounded run score, with ties within 10⁻¹².</p>
    <p>Win rates use Wilson intervals. Mean losses and paired differences use 20,000 bootstrap resamples of 100 complete runs within each workload. Each 95% interval is pointwise and assumes the same calibration data and simulator. Live runs do not change these results.</p>
    <div class="actions">${['summary','paired','runs'].map(f=>`<a class="outline" download href="/static/study/${f}.csv">${f}.csv ↓</a>`).join('')}</div>
  </details>`
  let band='light'
  const first=find('#methodA'), second=find('#methodB')
  second.value='greedy'
  function compare(){
    const a=first.value, b=second.value
    const row=data.paired.find(r=>r.band===band&&[r.A,r.B].includes(a)&&[r.A,r.B].includes(b))
    const forward=row.A===a
    const diff=forward?row.mean_B_minus_A:-row.mean_B_minus_A
    const lo=forward?row.lo:-row.hi, hi=forward?row.hi:-row.lo
    const wins=forward?row.A_better:row.B_better
    const losses=forward?row.B_better:row.A_better
    el.querySelectorAll('[data-method]').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.method===a))
    find('#pair-result').innerHTML=`<p>${names[a]} scored lower in <b>${wins}</b> runs and higher in <b>${losses}</b>. They tied in <b>${row.equal}</b> runs.</p>
      <div class="difference" aria-hidden="true">${interval(diff,lo,hi,-.02,.02)}</div>
      <div class="axis"><span>−0.02 · ${names[b]}</span><span>0</span><span>${names[a]} · +0.02</span></div>
      <p class="small">${names[b]} minus ${names[a]} · Mean Brier difference <b>${loss(diff)}</b> · 95% CI [${loss(lo)}, ${loss(hi)}]. Positive values favor ${names[a]}.</p>`
  }
  function inspect(){
    const r=data.runs.find(x=>x.band===band&&x.run===Number(find('#study-run').value))
    find('#single-run').innerHTML=`<p class="small">${bands[band]} · Seed ${r.seed}</p>
      <div class="single-scores">${methods.map(k=>`<div>${names[k]}<br><b>${loss(r[k])}</b> ${r.first.split(' + ').includes(k)?'<span class="ok">First</span>':''}</div>`).join('')}</div>`
  }
  function redraw(){
    const shared=find('#shared').checked
    const rows=data.summary.filter(r=>r.band===band)
    el.querySelectorAll('[data-band]').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.band===band))
    find('.finding').textContent=band==='elevated'
      ? 'Adaptive and Greedy tied in all 100 runs and shared first in 67. Random won 17 outright and High-load-first won 16.'
      : `Adaptive won ${rows.find(r=>r.policy==='adaptive').sole} runs outright. Greedy and High-load-first shared first in ${rows.find(r=>r.policy==='greedy').tied}.`
    for(const chart of ['wins','brier']){
      find('#'+chart).innerHTML=rows.map(r=>metricRow(r,names[r.policy],chart==='wins',shared)).join('')
    }
    inspect()
    compare()
  }
  function choose(m){
    if(m===second.value) second.value=first.value
    first.value=m
    compare()
  }
  let previous=first.value
  first.onchange=()=>{
    if(first.value===second.value)second.value=previous
    previous=first.value
    compare()
  }
  second.onchange=()=>{
    if(first.value===second.value)first.value=methods.find(m=>m!==second.value)
    previous=first.value
    compare()
  }
  find('.plots').onclick=e=>{
    const btn=e.target.closest('[data-method]')
    if(btn){choose(btn.dataset.method);previous=first.value}
  }
  el.querySelectorAll('[data-band]').forEach(btn=>btn.onclick=()=>{band=btn.dataset.band;redraw()})
  find('#shared').onchange=redraw
  find('#study-run').onchange=inspect
  redraw()
}

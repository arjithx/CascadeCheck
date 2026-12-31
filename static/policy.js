import {studyView} from './study.js'
import {icon} from './icons.js'

const methods = {adaptive:'Adaptive', random:'Random', greedy:'Greedy', 'high-first':'High-load-first'}
const bands = {light:'Light · 7–11', moderate:'Moderate · 19–23', elevated:'Elevated · 31–35'}
const score = x => x.toFixed(5)
const outcome = x => x ? '<span class="bad">Broke</span>' : '<span class="ok">Held</span>'

function steps(trace) {
  return trace.split(' ').map((step,i)=>{
    const [edge,load,,bit] = step
    const high = load === 'H'
    return '<li><small>'+ (i+1) +'</small><div><b>Service '+edge+' · '+(high?'High':'Low')+'</b><br>'+
      outcome(+bit)+' · Cost '+(high?3:1)+'</div></li>'
  }).join('')
}

export function policyLab(el,label){
  const studying=location.hash==='#10-results'
  const views='<nav class="policy-views" aria-label="Policy Lab views">'+
    '<a href="#10" aria-current="'+(studying?'false':'page')+'">Run policies</a>'+
    '<a href="#10-results" aria-current="'+(studying?'page':'false')+'">'+icon('stack')+'300-run results</a></nav>'
  if(studying){
    studyView(el,label,views,methods)
    return
  }
  const find = q=>el.querySelector(q)
  el.innerHTML = '<section class="policy"><div class="lab-title"><div class="study-heading">'+label+views+'</div>'+
    '<h1>Four policies, <em>one budget.</em></h1>'+
    '<p>Predict which of four simulated Checkout services will break during fresh high traffic. A low-load check costs 1 unit. A high-load check costs 3.</p></div>'+
    '<form class="panel policy-controls"><label>Mode<select name="mode"><option value="live">Live simulation</option><option value="benchmark">Benchmark replay</option></select></label><label>Low load · requests/s<select name="band">'+
    Object.entries(bands).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+
    '</select></label><label>Budget per policy<select name="budget">'+
    [1,2,3,4,5,6].map(n=>'<option value="'+n+'" '+(n===4?'selected':'')+'>'+n+' unit'+(n===1?'':'s')+'</option>').join('')+
    '</select></label><button class="gold">'+icon('play')+'Run all four</button></form>'+
    '<p class="small">High load stays at 47–55 requests/s. <span id="mode-note"></span> The model learned from 1,600 separate configurations.</p>'+
    '<p role="status" id="policy-status"></p><div id="comparison"></div></section>'
  const form=find('form'), status=find('#policy-status'), output=find('#comparison')
  function explain(){
    find('#mode-note').textContent=form.elements.mode.value==='live'
      ? 'Each click generates 25 fresh simulated cases shared by all four policies. Results can vary.'
      : 'Replay the same 500 held-out cases for this workload.'
  }
  explain()
  function render(data){
    const count=data.cases.length
    const best=Math.min(...Object.values(data.means))
    const winners=Object.keys(methods).filter(k=>Math.abs(data.means[k]-best)<1e-12)
    const reasons={
      adaptive:'Plans ahead across possible outcomes.',
      random:'Samples affordable checks uniformly.',
      greedy:data.greedy==='ratio'?'Maximizes immediate gain per unit.':'Maximizes immediate gain.',
      'high-first':'Buys high checks first, then spends the rest on low checks.'
    }
    status.textContent=(data.seed?'Live run '+data.seed+' · ':'Benchmark · ')+'Lowest mean Brier loss over '+count+' cases · '+winners.map(k=>methods[k]).join(' and ')+' ('+score(best)+'). Lower is better.'
    output.innerHTML='<div class="row case-controls"><h2>Decision replay</h2><div class="flex">'+
      '<button class="iconbtn prev" aria-label="Previous case">'+icon('left')+'</button>'+
      '<label>Case <select id="case">'+data.cases.map(c=>'<option>'+c.number+'</option>').join('')+'</select> / '+count+'</label>'+
      '<button class="iconbtn following" aria-label="Next case">'+icon('right')+'</button></div></div>'+
      '<div class="policies"></div><h2>Forecast vs. outcome</h2><div class="scroll" tabindex="0" role="region" aria-label="Forecast comparison">'+
      '<table><thead><tr><th>Service</th><th>Low / high per s</th>'+Object.values(methods).map(name=>'<th>'+name+'</th>').join('')+
      '<th>Future</th></tr></thead><tbody></tbody></table></div>'+
      '<p class="small">Percentages estimate the chance of breaking during a separate high-load incident. Each case loss averages the four squared probability errors. A lower average across cases can still mean a worse result in one case.</p>'+
      '<details><summary>How is this comparison kept fair?</summary><p>All four policies start with the same simulated workloads, costs and fitted probabilities. Each sees only the checks it buys. The future outcomes are hidden until scoring. Random draws actions separately from traffic. Greedy chooses between total gain and gain per unit using calibration data.</p>'+
      '<p>Live mode simulates new traffic for each check and a separate future incident. Benchmark mode reuses fixed cases. These comparisons are exploratory. They do not add rows to the shared training dataset.</p></details>'
    const selector=find('#case')
    function replay(){
      const c=data.cases[selector.selectedIndex]
      find('.prev').disabled=c.number===1
      find('.following').disabled=c.number===count
      find('.policies').innerHTML=Object.entries(methods).map(([k,name])=>{
        const r=c.results[k]
        return '<article class="panel '+(winners.includes(k)?'winner':'')+'"><h3>'+name+'</h3>'+
          '<div class="small">'+reasons[k]+'</div><div class="kicker">Mean Brier loss</div><strong>'+score(data.means[k])+'</strong>'+
          '<div class="small">Case '+c.number+' · '+score(r.loss)+'</div>'+
          '<ol>'+steps(r.trace)+'</ol><div class="small">Spent '+r.spent+' of '+data.budget+' units</div></article>'
      }).join('')
      find('tbody').innerHTML=c.future.map((y,i)=>'<tr><th scope="row">'+(i+1)+'</th><td>'+c.rates[i].join(' / ')+'</td>'+
        Object.keys(methods).map(k=>'<td>'+(100*c.results[k].probabilities[i]).toFixed(1)+'%</td>').join('')+'<td>'+outcome(y)+'</td></tr>').join('')
    }
    selector.onchange=replay
    find('.prev').onclick=()=>{selector.selectedIndex--;replay()}
    find('.following').onclick=()=>{selector.selectedIndex++;replay()}
    replay()
  }
  form.onchange=()=>{explain();output.replaceChildren();status.textContent='Run all four to compare these settings.'}
  form.onsubmit=async e=>{
    e.preventDefault()
    const body=JSON.stringify({mode:form.elements.mode.value,band:form.elements.band.value,budget:Number(form.elements.budget.value)})
    for(const control of form.elements)control.disabled=true
    status.textContent=form.elements.mode.value==='live'?'Simulating fresh traffic and comparing four policies…':'Comparing four policies on 500 cases…'
    output.replaceChildren()
    try{
      const response=await fetch('/api/compare',{method:'POST',headers:{'Content-Type':'application/json'},body})
      const data=await response.json()
      if(!response.ok)throw Error(data.error)
      render(data)
    }catch(error){status.textContent=error.message}
    finally{for(const control of form.elements)control.disabled=false}
  }
}

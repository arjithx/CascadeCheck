import {icon} from './icons.js'
const $=s=>document.querySelector(s)
function lesson(el,label,title,body,activity){
  el.innerHTML=`<section class="split"><div class="copy">${label}<h1>${title}</h1>${body}</div><div class="panel">${activity}</div></section>`
}
export function mechanisms(el,label){
  lesson(el,label,'Why a <em>queue</em><br>starts to grow.',
    `<p class="lead">A Checkout worker waits while Payment times out. Each retry holds that worker longer. New orders wait in a queue, and once it fills, Checkout rejects them.</p>
    <p>A fallback can return a backup response after the last timeout. It still takes time, so a busy checkout can miss its deadline.</p>`,
    `<div class="kicker">Simulated order · one worker</div><h2 class="sectiontitle">Time spent waiting</h2>
    <div id="timeline" aria-hidden="true"></div><div id="timing" aria-live="polite"></div>
    <label class="switch">Retry once<input type="checkbox" id="retry" checked role="switch"></label>
    <label class="switch">Use fallback<input type="checkbox" id="backup" checked role="switch"></label>
    <p class="small">This example starts with an empty queue and 20 ms of local work. Switch off retries to see when the worker becomes available again.</p>`)
  function update(){
    const retry=$('#retry').checked, backup=$('#backup').checked
    const steps=[['Local work',20,'#8cb6e2'],['Timeout',50,'#ff8585']]
    if(retry)steps.push(['Wait',8,'#eac78a'],['Retry timeout',50,'#ff8585'])
    if(backup)steps.push(['Fallback',12,'#57e5bb'])
    const total=steps.reduce((sum,s)=>sum+s[1],0)
    $('#timeline').innerHTML=steps.map(([,ms,color])=>`<i style="background:${color};width:${100*ms/140}%"></i>`).join('')
    $('#timing').innerHTML=`<h3 class="${backup?'ok':'bad'}">${backup?'Backup response':'Caller error'} after ${total} ms</h3>
      <p class="small">${steps.map(([name,ms])=>name+' '+ms+' ms').join(' · ')}</p>`
  }
  $('#retry').onchange=$('#backup').onchange=update;update()
}
export function patterns(el,label){
  const options=[
    ['Safe',false,false,'The caller still succeeds at both loads. A quick fallback can absorb the failure.'],
    ['Load-sensitive',false,true,'There’s enough spare capacity at low load. At high load, waiting requests pile up and Checkout starts failing.'],
    ['Always failing',true,true,'Both tests break Checkout. For example, every order needs Payment and there’s no fallback.']
  ]
  lesson(el,label,'Same fault,<br><em>different loads.</em>',
    `<p class="lead">Fail the dependency twice, first with light traffic, then with heavy traffic. At each load, compare caller errors against a healthy run.</p>
    <p>Here, “broke” means the error rate rose by at least <strong>5 percentage points</strong>. A rise from 2% to 7% counts.</p>`,
    `<div class="kicker">Explore a failure pattern</div>
    <div class="actions choice">${options.map(([name],i)=>`<button class="outline" data-pattern="${i}">${name}</button>`).join('')}</div>
    <div id="pattern" aria-live="polite"></div>
    <details><summary>Could only low load break it?</summary><p class="small">Yes. A circuit breaker might switch to a safe response only under heavy load. The next game uses a simplified example that excludes this fourth case.</p></details>`)
  function select(i){
    const [name,low,high,reason]=options[i]
    el.querySelectorAll('[data-pattern]').forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
    $('#pattern').innerHTML=`<div class="tiles">${[low,high].map((fail,j)=>`<div class="tile">
      <span class="small">${j?'High':'Low'} load</span><div class="bars ${fail?'bad':'ok'}" aria-hidden="true">${'<i></i>'.repeat(j?10:3)}</div>
      <h3 class="${fail?'bad':'ok'}">${fail?'Broke':'Held'}</h3></div>`).join('')}</div>
      <p><strong>${name}.</strong> ${reason}</p>`
  }
  el.querySelectorAll('[data-pattern]').forEach((b,i)=>b.onclick=()=>select(i))
  select(1)
}
export function budget(el,label){
  lesson(el,label,'Spend <em>three units</em> wisely.',
    `<p class="lead">Will this dependency break Checkout at high load? Spend up to three units to reduce uncertainty about that outcome. Aim for the largest total gain.</p>
    <p>Each check gives a perfect answer for its own load. Repeating the same check adds nothing.</p>
    <details><summary>Where do the gains come from?</summary>
    <p class="small">Imagine 100 dependencies. Twenty break at both loads, 20 break only at high load and 60 break at neither. The chance of breaking at high load is 40%.</p>
    <p class="small">Gain measures the expected drop in squared probability error (Brier score). A perfect high-load check removes all 0.4 × 0.6 = 0.24 of the initial uncertainty.</p>
    <p class="small">After a low-load failure the high-load probability is 1. After a low-load success it is 20/80. The remaining uncertainty averages 0.8 × 0.25 × 0.75 = 0.15. That leaves a gain of 0.24 − 0.15 = 0.09.</p></details>`,
    `<div id="game" role="status">Getting the test costs…</div>`)
  const game=$('#game')
  async function loadGame(){
    let data
    try{
      const res=await fetch('/api/game')
      if(!res.ok)throw Error()
      data=await res.json()
    }catch{
      game.innerHTML='<p>Couldn’t load the game. Check your connection.</p><button class="outline">Try again</button>'
      game.querySelector('button').onclick=loadGame;return
    }
    function draw(pick){
      const rem=data.budget-(pick?data[pick+'_cost']:0)
      game.innerHTML=`<div class="row"><h2>Budget</h2><div class="coins" aria-label="${rem} units left">${Array.from({length:data.budget},(_,i)=>`<b class="${i>=rem?'spent':''}">1</b>`).join('')}</div></div>
        <div class="small">${rem} of ${data.budget} units left</div>
        <div class="tiles">${['low','high'].map(k=>`<button class="tile" data-buy="${k}" ${pick?'disabled':''}>
         <h3>${k==='low'?'Low':'High'} load</h3><span>Cost ${data[k+'_cost']}</span>
         <strong>+${data[k+'_gain'].toFixed(2)}</strong><span class="small">expected gain</span></button>`).join('')}</div>
        ${pick?`<p><b class="green">Gain ${data[pick+'_gain'].toFixed(2)}.</b> ${pick==='low'?'Two units remain. You can’t afford the high-load check now.':'Best choice. This check answers the high-load question directly.'} Low load earns 0.09 per unit and high load earns 0.08, yet buying high first gives the bigger total gain.</p>
        <button class="outline again">${icon('reset')}Play again</button>`:'<p class="small">Choose one of the two checks above to spend your budget.</p>'}`
      game.querySelectorAll('[data-buy]').forEach(b=>b.onclick=()=>{draw(b.dataset.buy);game.querySelector('.again').focus({preventScroll:true})})
      if(pick)game.querySelector('.again').onclick=()=>{draw();game.querySelector('button').focus({preventScroll:true})}
    }
    draw()
  }
  loadGame()
}
export function quiz(el,label){
  const qs=[
    ['Checkout errors rise from 3% to 8%. Did it break?',['Yes','No'],0,'The rise is exactly five percentage points, so it meets the threshold.'],
    ['What can a successful existence check tell you?',['The caller will fail','The call exists'],1,'You still need a failure test to see how the caller behaves.'],
    ['Which prediction is most uncertain?',['12%','49%','91%'],1,'49% is closest to a 50/50 split. This is the idea behind standard uncertainty sampling.']
  ]
  lesson(el,label,'What can we <em>conclude?</em>',
    `<p class="lead">The models learn this simulator. Real services have changing traffic, shared infrastructure and more complicated failure modes.</p>
    <p>We isolate one dependency, use a fixed timeout and compare two simulated runs. The game assumes perfect checks. Its gains are examples, and the lab’s predictions need separate validation on real workloads.</p>`,
    '<div id="quiz"></div>')
  const box=$('#quiz')
  let i=0,score=0
  function draw(){
    if(i===qs.length){
      box.innerHTML=`<div class="kicker">Quiz complete</div><h2 class="sectiontitle">${score} of ${i} correct</h2>
        <p>Try a new experiment. Keep the seed fixed, change only the number of workers, then compare the queue and error rates.</p>
        <div class="actions"><a class="btn gold" href="#7">Open test lab</a><button class="outline">Try again</button></div>`
      box.querySelector('button').onclick=()=>{i=score=0;draw();box.querySelector('button').focus()}
      box.querySelector('h2').tabIndex=-1;box.querySelector('h2').focus();return
    }
    const [question,answers,correct,why]=qs[i]
    box.innerHTML=`<div class="kicker">Question ${i+1} of ${qs.length}</div><h2 class="sectiontitle">${question}</h2>
      <div class="actions">${answers.map(a=>`<button class="outline">${a}</button>`).join('')}</div>
      <div id="feedback" role="status"></div>`
    const buttons=box.querySelectorAll('button')
    buttons.forEach((b,j)=>b.onclick=()=>{
      const good=correct===j
      score+=Number(good)
      buttons.forEach((a,k)=>{a.disabled=true;if(k===correct)a.classList.add('correct')})
      $('#feedback').innerHTML=`<p>${good?'Correct.':'The answer is “'+answers[correct]+'”.'} ${why}</p>
        <button class="gold again">${i===qs.length-1?'See score':'Next question'}${icon('right')}</button>`
      const next=$('#feedback button')
      next.onclick=()=>{i++;draw();if(i<qs.length)box.querySelector('button').focus()}
      next.focus({preventScroll:true})
    })
  }
  draw()
}

import {policyLab} from './policy.js'
import {icon} from './icons.js'
import {diagram,mountGraph} from './network.js'
import {testLab, modelLab} from './labs.js'
import {mechanisms,patterns,budget,quiz} from './activities.js'

const $=s=>document.querySelector(s)
const chapters=['Failure cascades','Services & dependencies','Retries, queues & fallback','Hidden dependencies',
  'Failure patterns','The test budget','Test lab','Model lab','Limits & quiz','Policy lab']
const pad=n=>String(n).padStart(2,'0')
const systemMotion=matchMedia('(prefers-reduced-motion: reduce)')
const prefs={reduce:systemMotion.matches,flat:false,haptic:true}
for(const k in prefs){
  try{
    const saved=localStorage.getItem('cc.'+k)
    if(saved!==null)prefs[k]=saved==='true'
  }catch{}
  $('#'+k).checked=prefs[k]
  $('#'+k).onchange=e=>{
    prefs[k]=e.target.checked
    try{localStorage.setItem('cc.'+k,String(prefs[k]))}catch{}
    if(k==='haptic'){feedback();return}
    document.body.classList.toggle('reduce',prefs.reduce)
    if([1,2,4].includes(page))show(false)
  }
}
systemMotion.onchange=e=>{
  if(e.matches&&!prefs.reduce){$('#reduce').checked=true;$('#reduce').dispatchEvent(new Event('change'))}
}
document.body.classList.toggle('reduce',prefs.reduce)
function feedback(){
  if(!prefs.haptic)return
  if(!prefs.reduce){
    try{if(navigator.vibrate?.(18))return}catch{}
  }
  $('#pulse').classList.add('on')
  clearTimeout(feedback.t)
  feedback.t=setTimeout(()=>$('#pulse').classList.remove('on'),prefs.reduce?350:190)
}
function announce(msg){$('#announce').textContent=msg}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
$('#contents').innerHTML=chapters.map((t,i)=>`<a href="#${i+1}"><span>${pad(i+1)}</span>${t}${icon('right')}</a>`).join('')
$('#progress').innerHTML='<i></i>'.repeat(10)
$('.skip').onclick=e=>{e.preventDefault();$('main').focus()}
$('#chapters').onclick=()=>$('#toc').showModal()
$('#settings').onclick=()=>$('#prefs').showModal()
document.querySelectorAll('dialog').forEach(d=>{
  d.onclick=e=>{if(e.target===d||e.target.closest('.close,a'))d.close()}
})
let page=1,cleanup
function go(n){
  if(n>=1&&n<=10)location.hash=String(n)
}
$('#next').onclick=()=>go(page===10?1:page+1)
$('#back').onclick=()=>go(page-1)
document.addEventListener('click',e=>{if(e.target.closest('button,a'))feedback()})
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||$('dialog[open]')||e.target.closest('input,select,textarea,[role="tablist"]'))return
  if(e.key==='ArrowRight')go(page+1)
  if(e.key==='ArrowLeft')go(page-1)
})
let touch
document.addEventListener('touchstart',e=>{
  touch=e.touches.length===1&&!e.target.closest('input,button,a,select,dialog,summary,table,.scroll,.diagram:not(.flat)')?e.touches[0]:null
},{passive:true})
document.addEventListener('touchend',e=>{
  if(!touch||$('dialog[open]'))return
  const end=e.changedTouches[0], dx=end.clientX-touch.clientX, dy=end.clientY-touch.clientY
  if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.6)go(page+(dx<0?1:-1))
  touch=null
},{passive:true})
function graphPage(el,label,n){
  const [title,description,action] = {
    1:['Which dependency,<br>which check,<br><em>at what load?</em>',
      'A payment service fails. Does checkout fail too? Trace a single order through the network to see how a failure can spread.','Trace failure'],
    2:['One order, <em>many services.</em>',
      'A microservice handles one job. Storefront sends the order to Checkout, which calls Payment to charge the card. Checkout is the caller. Payment is its dependency.','Follow the order'],
    4:['The missing <em>connection.</em>',
      'Does Checkout call Fraud check? The dashed line means we don’t know. An existence check looks for the call in a request trace.','Check for a call']
  }[n]
  el.innerHTML=`<section class="split hero ${n===1?'cover':''}"><div class="copy">${label}<h1>${title}</h1>
    <p class="lead">${description}</p>
    <button id="trace" class="gold">${icon(n===1?'play':'pulse')}${action}</button>
    <div class="story" role="status"></div>
    </div>${diagram()}</section>`
  $('#trace').classList.toggle('play-icon',n===1)
  const graph=mountGraph(prefs,()=>{$('#graphics').textContent='WebGL is unavailable here. The diagram is using 2D.'})
  const btn=$('#trace'), info=$('.story')
  const healthy=['healthy','healthy','healthy','healthy','unknown']
  function paint(step){
    const states=healthy.slice()
    if(n===1){
      if(step>=0)states[3]='failing'
      if(step>=1)states[0]='failing'
      if(step>=2)states[1]='failing'
    }else if(n===4&&step===1)states[4]='healthy'
    graph.paint(states)
    if(n===2) {
      const i=[1,0,3][step]
      document.querySelectorAll('.node').forEach((node,j)=>node.classList.toggle('highlight',i===j))
    }
  }
  paint(n===1?0:-1)
  let step=0,timeout
  btn.onclick=()=>{
    if(n===1){
      clearTimeout(timeout)
      btn.classList.remove('play-icon')
      const trace=i=>{
        paint(i)
        info.textContent=['Payment stops responding. Checkout is still waiting.','Checkout runs out of time and returns an error.',
          'Payment → Checkout → Storefront. The shopper sees an error. Inventory stays healthy.'][i]
        btn.innerHTML=icon('reset')+'Replay cascade'
        if(i<2)timeout=setTimeout(()=>trace(i+1),1300)
      }
      trace(prefs.reduce?2:0)
    }
    if(n===2){
      paint(step)
      info.textContent=['1 of 3 · Storefront takes the shopper’s order.','2 of 3 · Checkout asks Inventory about stock.','3 of 3 · Payment returns an authorization to Checkout.'][step]
      step=(step+1)%3
      btn.innerHTML=icon(step?'right':'reset')+(step?'Next call':'Follow again')
    }
    if(n===4){
      step=1-step;paint(step)
      info.textContent=step?'Call found in this simulated trace. We still need a failure test to see whether Checkout depends on its success.':''
      btn.innerHTML=icon(step?'reset':'pulse')+(step?'Reset check':action)
    }
  }
  return ()=>{clearTimeout(timeout);graph.dispose()}
}
function show(focus=true){
  cleanup?.()
  const n=location.hash==='#10-results'?10:Number(location.hash.slice(1))
  page=Number.isInteger(n)&&n>=1&&n<=10?n:1
  const tab=page===10?'policy':page===7?'test':page===8?'model':'learn'
  document.querySelectorAll('[data-tab]').forEach(a=>a.setAttribute('aria-current',a.dataset.tab===tab?'page':'false'))
  document.querySelectorAll('#contents a').forEach((a,i)=>a.setAttribute('aria-current',i===page-1?'page':'false'))
  $('#back').disabled=page===1
  $('#next').innerHTML=(page===10?'Restart':'Next')+icon(page===10?'reset':'right')
  $('#progress').setAttribute('aria-valuenow',page)
  document.querySelectorAll('#progress i').forEach((el,i)=>el.classList.toggle('done',i<page))
  $('#page').innerHTML=`<b>${pad(page)}</b> / 10`
  const main=$('main')
  const view=document.createElement('div')
  view.className='view'
  main.replaceChildren(view)
  const label=`<div class="eyebrow"><span>Chapter ${pad(page)}</span><i></i>${chapters[page-1]}</div>`
  const render={1:graphPage,2:graphPage,3:mechanisms,4:graphPage,5:patterns,6:budget,7:testLab,8:modelLab,9:quiz,10:policyLab}[page]
  cleanup=render(view,label,page)
  if(page!==1)document.title=chapters[page-1]+' · CascadeCheck'
  else document.title='CascadeCheck · Which Dependency, Which Check, at What Load?'
  if(focus){
    window.scrollTo(0,0)
    main.focus({preventScroll:true})
    announce('Chapter '+page+' of 10. '+chapters[page-1])
  }
}
window.addEventListener('hashchange',()=>{if(location.hash!=='#main')show()})
show(false)

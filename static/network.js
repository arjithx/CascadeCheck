import {icon} from './icons.js'
import * as T from './vendor/three.module.min.js'

const geometry = [
  ['Checkout','cart',0,0,70], ['Storefront','store',-206,-109,52],
  ['Inventory','model',166,-141,51], ['Payment','card',202,121,58],
  ['Fraud check','shield',-169,144,48]
]
const colors = {healthy:'#34ebbc', failing:'#ff565d', unknown:'#edbd69'}
const names = Object.keys(colors)
const angle = .68, elevation = Math.sin(angle)
const pos = geometry.map(([, ,x,z])=>new T.Vector3(x,0,z/elevation))
const routes = [[1,0],[0,2],[0,3],[0,4]]
const V = (x,y,z)=>new T.Vector3(x,y,z)
const WIDTH = 680, HEIGHT = 550
let renderer, noGL = false
export function diagram(){
  return `<figure class="diagram">
    <div class="space" role="group" aria-label="Service network">
      <div class="orbits"></div>
      <div id="world" tabindex="0" role="img"></div>
      <div class="labels"></div>
      <button class="reset iconbtn" aria-label="Reset network view" title="Reset network view">${icon('reset')}</button>
    </div>
    <figcaption><div class="legend">${names.map(n=>`<span class="${n}">${n}</span>`).join('')}</div>
      <span class="rotate">${icon('rotate')}<span>Drag to rotate</span></span>
    </figcaption>
  </figure>`
}
function background(){
  let seed = 79
  function random(){seed=(seed*16807)%2147483647;return seed/2147483647}
  let marks = ''
  for(let i=0;i<280;i++){
    const x = random()*740-370, y=random()*580-290
    marks+=`<circle cx="${x}" cy="${y}" fill="${i%3?'#6cc5bd':'#ffd586'}" opacity="${random()*.55}" r="${random()*1.2+.2}"/>`
  }
  for(let i=0;i<120;i++) marks+=`<path d="M0 -303v${i%5?4:10}" stroke="#f7d193" opacity=".45" transform="rotate(${3*i})"/>`
  return `<svg viewBox="-340 -275 680 550" aria-hidden="true">
    <g transform="rotate(-11) scale(1 .75)">
    <g fill="none" stroke="#6dbbb5" stroke-width=".7">
    <circle r="310" opacity=".3"/><circle r="282" stroke-dasharray="2 9" opacity=".5"/>
    <circle r="220" opacity=".17"/><circle r="150" opacity=".22"/>
    <path d="M-329 0H329M0 -329V329" stroke-dasharray="3 7" opacity=".22"/></g>${marks}
    <g fill="#e6c48a"><path d="M0-317l4 7-4 7-4-7zM0 317l4-7-4-7-4 7z"/>
    <circle cx="310" r="3"/><circle cx="-310" r="3"/></g></g>
    </svg>`
}
function makeRenderer(){
  if (noGL) return
  if (renderer) return renderer
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2',{alpha:true,antialias:true})
    if(!context) throw Error('WebGL unavailable')
    renderer = new T.WebGLRenderer({canvas,context,alpha:true,antialias:true})
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2))
    renderer.setSize(WIDTH*1.5, HEIGHT*1.5, false)
    return renderer
  } catch {noGL=true}
}
function glowTexture(){
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d'), g = ctx.createRadialGradient(64,64,0,64,64,64)
  for(const [at,a] of [[0,1],[.16,.7],[.45,.21],[.8,.05],[1,0]])g.addColorStop(at,'rgba(255,255,255,'+a+')')
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  return new T.CanvasTexture(c)
}
function mesh(parent,geo,mat,p=V(0,0,0)){
  const obj = new T.Mesh(geo,mat)
  obj.position.copy(p);parent.add(obj)
  return obj
}
function lit(color,opacity=1,add=false){
  return new T.MeshBasicMaterial({color, transparent:opacity<1,opacity,depthWrite:opacity===1,
    blending:add?T.AdditiveBlending:T.NormalBlending,side:T.DoubleSide})
}
function light(parent,map,p,size,color,opacity){
  const s = new T.Sprite(new T.SpriteMaterial({map,color,opacity,blending:T.AdditiveBlending,depthWrite:false}))
  s.scale.set(size,size,1);s.position.copy(p);parent.add(s)
  return s
}
function plinth(parent,p,r,color,map){
  const g = new T.Group()
  g.position.copy(p);parent.add(g)
  const c=new T.Color(color), tint=k=>c.clone().multiplyScalar(k)
  function layer(scale,h,y,material,top=1){
    return mesh(g,new T.CylinderGeometry(r*scale*top,r*scale,h,6,1,false,Math.PI/6),material,V(0,y,0))
  }
  function ring(scale,y,width,opacity,arcs=1) {
    for(let i=0;i<arcs;i++){
      const arc = mesh(g,new T.TorusGeometry(r*scale,width,6,96,arcs===1?2*Math.PI:4.6/arcs),lit(c,opacity,true),V(0,y,0))
      arc.rotation.x=Math.PI/2;arc.rotation.z=i*2*Math.PI/arcs
    }
  }
  light(g,map,V(0,2,0),r*4.2,c,.32)
  ring(1.4,-22,.6,.36,8);ring(1.19,-18,.8,.54);ring(1.26,-20,.38,.46)
  layer(1.02,6,-17,lit('#07141f'))
  layer(1.02,1.6,-14,lit(c,.8))
  layer(.97,7,-8,lit(tint(.11)))
  layer(.97,1.2,-5,lit(c,.94))
  layer(.90,5,-1,lit(tint(.26)),1.08)
  const edge=new T.MeshStandardMaterial({color:c,metalness:.28,roughness:.3,emissive:tint(.046),flatShading:true})
  layer(1,10,6,edge)
  layer(1,2,12,lit(c),.97)
  layer(.97,1,13,lit(tint(.13)))
  layer(.9,.8,14,lit(c,.57))
  layer(.88,1,14.5,lit(tint(.069)))
  ring(.67,16,.7,.5)
  light(g,map,V(0,19,0),r*2.6,c,.72)
  // Vertex opacity fades the projector beam toward the floating glyph.
  const beam=new T.CylinderGeometry(.44*r,.71*r,.96*r,48,1,true)
  const shade=[]
  for(let i=0;i<beam.attributes.position.count;i++){
    const a=beam.attributes.position.getY(i)>0?0:.21
    shade.push(c.r,c.g,c.b,a)
  }
  beam.setAttribute('color',new T.Float32BufferAttribute(shade,4))
  mesh(g,beam,new T.MeshBasicMaterial({vertexColors:true,transparent:true,blending:T.AdditiveBlending,
    depthWrite:false,side:T.DoubleSide}),V(0,16+.48*r,0))
  for(let i=0;i<12;i++){
    const theta=i*2.4
    const dot=light(g,map,V(Math.cos(theta)*r*.51,23+((i*17)%42),Math.sin(theta)*r*.5),i%3===0?5:3,c,.9)
    dot.scale.y*=1.8
  }
}
function link(parent,a,b,status,map){
  const color = colors[status], unknown = status==='unknown'
  const mid=pos[a].clone().lerp(pos[b],.5)
  mid.y=50
  const path=new T.QuadraticBezierCurve3(pos[a],mid,pos[b])
  if(unknown){
    // Line width is fixed to one device pixel on many WebGL implementations.
    for(let j=0;j<15;j++){
      const dash=new T.LineCurve3(path.getPoint(j/15),path.getPoint((j+.56)/15))
      mesh(parent,new T.TubeGeometry(dash,2,1.45,6,false),lit(color))
    }
    return
  }
  for(const [r,o] of [[6,.055],[3.2,.14],[1.3,.83]]){
    mesh(parent,new T.TubeGeometry(path,60,r,6,false),lit(color,o,true))
  }
  const tracer = new T.Group()
  parent.add(tracer)
  mesh(tracer,new T.SphereGeometry(2.3,10,8),lit('#ffffff'))
  light(tracer,map,V(0,0,0),28,color,1)
  return t=>tracer.position.copy(path.getPoint(status==='failing'?1-t:t))
}
function clean(group){
  group.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
  group.clear()
}
export function mountGraph({flat,reduce},onFallback){
  const world=document.querySelector('#world'), figure=world.closest('figure')
  figure.querySelector('.orbits').innerHTML=background()
  const reset=figure.querySelector('.reset')
  const gl=flat?null:makeRenderer()
  if (!gl && !flat) onFallback()
  const camera=new T.OrthographicCamera(-WIDTH/2,WIDTH/2,HEIGHT/2,-HEIGHT/2,1,3000)
  const scene=new T.Scene(), group=new T.Group()
  scene.add(new T.AmbientLight(0xaccfff,.66))
  for(const [x,z] of [[-3,2],[3,-1]]){
    const sun=new T.DirectionalLight(0xfff6e9,1.65)
    sun.position.set(x,3,z);scene.add(sun)
  }
  scene.add(group)
  const labels=figure.querySelector('.labels')
  labels.innerHTML=geometry.map(([name,symbol])=>`<div class="node"><span class="glyph">${icon(symbol)}</span><span class="tag">${name}</span></div>`).join('')
  figure.classList.toggle('flat',!gl)
  if(gl) world.append(gl.domElement)
  else {
    reset.hidden=true
    figure.querySelector('.rotate').textContent='2D view'
  }
  let yaw=0,tilt=angle,drag,frame,tracers=[],last=0,playing=true
  const map=gl&&glowTexture()
  function draw(){
    camera.position.set(0,1000*Math.sin(tilt),1000*Math.cos(tilt))
    camera.lookAt(0,0,0);camera.updateMatrixWorld()
    group.rotation.y=yaw
    if(gl) gl.render(scene,camera)
    pos.forEach((p,i)=>{
      const projected=p.clone().applyAxisAngle(V(0,1,0),yaw).project(camera)
      const node=labels.children[i]
      node.style.left=(projected.x+1)*50+'%'
      node.style.top=(1-projected.y)*50+'%'
    })
  }
  function move(dx,dy){
    yaw=Math.max(-.47,Math.min(.47,yaw+dx))
    tilt=Math.max(.53,Math.min(.84,tilt+dy))
    draw()
  }
  reset.onclick=()=>{yaw=0;tilt=angle;draw()}
  world.onpointerdown=e=>{
    if(!gl||e.button!==0)return
    world.setPointerCapture(e.pointerId)
    drag=[e.clientX,e.clientY]
  }
  world.onpointermove=e=>{
    if(!drag)return
    move((e.clientX-drag[0])*.004,(e.clientY-drag[1])*.003)
    drag=[e.clientX,e.clientY]
  }
  world.onlostpointercapture=()=>{drag=null}
  world.onkeydown=e=>{
    if(!gl)return
    const key={ArrowLeft:[-.08,0],ArrowRight:[.08,0],ArrowDown:[0,.05],ArrowUp:[0,-.05]}[e.key]
    if(key){e.preventDefault();e.stopPropagation();move(...key)}
    if(e.key==='Home')reset.click()
  }
  function paint(states){
    clean(group)
    tracers=[]
    const parts=[]
    for(const [a,b] of routes){
      const state=states[b]==='unknown'?'unknown':states[b]==='failing'?'failing':'healthy'
      if(gl){
        const f=link(group,a,b,state,map)
        if(f)tracers.push(f)
      }else{
        const [,,x,y]=geometry[a], [,,X,Y]=geometry[b]
        parts.push(`<path d="M${x} ${y}L${X} ${Y}" stroke="${colors[state]}" stroke-width="3" ${state==='unknown'?'stroke-dasharray="9 8"':''}/>`)
      }
    }
    geometry.forEach(([,,, ,r],i)=>{
      if(gl)plinth(group,pos[i],r,colors[states[i]],map)
      labels.children[i].className='node '+states[i]
    })
    if(!gl)world.innerHTML=`<svg viewBox="-340 -275 680 550" aria-hidden="true">${parts.join('')}</svg>`
    world.setAttribute('aria-label',geometry.map(([name],i)=>name+' '+states[i]).join(', ')+'. Checkout calls Payment and Inventory. Storefront calls Checkout.'+(gl?' Drag or use arrow keys to rotate. Home resets.':''))
    tracers.forEach((fn,i)=>fn(.42+i*.06))
    draw()
  }
  function animate(time){
    if(!playing)return
    if(time-last>38&&!document.hidden){
      last=time
      tracers.forEach((fn,i)=>fn((time/2500+i*.28)%1))
      gl.render(scene,camera)
    }
    frame=requestAnimationFrame(animate)
  }
  if(gl&&!reduce)frame=requestAnimationFrame(animate)
  return {paint,dispose(){playing=false;cancelAnimationFrame(frame);clean(group);map?.dispose();gl?.domElement.remove()}}
}

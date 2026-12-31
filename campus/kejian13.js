import * as T from './three.module.js'
import {batch} from './gardens.js?rev=bc8c4741f4'
const a=.5049003653,c=Math.cos(a),s=Math.sin(a)
export const point=(x,y,z)=>[c*x-s*y,s*x+c*y,z]
// Transfer the porch to the plan line. Leave the dining hall, south door and approach fixed.
function adjust(x,y,z){
 const r=Math.hypot(x,y),f=Math.min(1,Math.max(0,(52.08-r)/8.76))
 const delta=4.35*f
 return [x+x*delta/r,y+y*delta/r,z]
}
export function fitPorch(name,xyz,m){
 if(name==='V05|校道·标线与侧石'){
  for(let i=0;i<xyz.length;i+=3){
   const u=c*xyz[i]+s*xyz[i+1],v=c*xyz[i+1]-s*xyz[i]
   if(Math.abs(u)>1.85&&Math.abs(u)<2.38&&v>35&&v<43){
    const t=Math.sign(u)*(2.86-Math.abs(u))
    xyz[i]+=t*c;xyz[i+1]+=t*s
   }
  }
  return
 }
 if(name.replaceAll(' ','')==='克俭楼'){
  // The lettering is a separate mesh whose normal is local Z.
  for(let i=2;i<xyz.length;i+=3)xyz[i]-=4.15
  return
 }
 if(!name.startsWith('JIE|八字外梯与弧形门廊'))return
 for(let i=0;i<xyz.length;i+=3){
  const X=xyz[i],Y=xyz[i+1],x=m[0]*X+m[4]*Y+m[12],y=m[1]*X+m[5]*Y+m[13]
  const r=Math.hypot(x,y)
  if(name.endsWith('弧形门廊')&&Math.abs(c*x+s*y)<2.24&&r<46.05&&[-.13,-.035,-.1,-.019].some(z=>Math.abs(z-xyz[i+2])<.0001)){xyz[i+2]-=.25;continue}
  let [u,v]=adjust(x,y,xyz[i+2])
  // Inner faces of the two masonry piers. Leave their exterior edges in place.
  const across=u*c+v*s,depth=v*c-u*s
  if(name.endsWith('弧形门廊')&&Math.abs(Math.abs(across)-2.35)<.025&&
    depth>47.46&&depth<47.91&&(Math.abs(xyz[i+2])<.001||Math.abs(xyz[i+2]-4.52)<.001)){
   const shift=.38*Math.sign(across)
   u+=c*shift;v+=s*shift
  }
  xyz[i]+=m[0]*(u-x)+m[1]*(v-y)
  xyz[i+1]+=m[4]*(u-x)+m[5]*(v-y)
 }
}
export function fitWalk(w,routes=[]){
 // The upper-level tour shares its last points with the west stair route.
 for(const p of new Set(routes.flat())){
  const [x,y]=p,r=Math.hypot(x,y)
  if(r>42.6&&r<52.08&&y>28&&x<-4&&Math.abs(c*x+s*y)<20.3)
   if(Math.abs(r-45.4)<.01)p.splice(0,2,x*49.2/r,y*49.2/r)
   else p.splice(0,2,...adjust(x,y,0).slice(0,2))
 }
 w.floor=w.floor.filter(b=>!(Math.abs(b[3]-4.09)<.01&&Math.abs(b[4]-21.61)<.01&&Math.abs(b[0]*c+b[1]*s)<.01))
 for(const list of [w.floor,w.solid,w.inside])for(const b of list){
  let [x,y,z,width,d,h,t]=b,r=Math.hypot(x,y),u=x*c+y*s
  if(r<42.6||r>52.06||Math.abs(u)>20.3||y<28||x>-4||z>8.9)continue
  if(list===w.floor&&d>8.7&&d<8.9&&width<1){
   const [X,Y]=adjust(x,y,z)
   b[0]=X;b[1]=Y;b[4]=d*.504
  }else if(list===w.solid&&r<51.53&&Math.abs(z-.15)>.001||list===w.floor&&width>3.3&&width<3.5||list===w.inside&&String(b[7]).includes('克俭')){
   const [X,Y]=adjust(x,y,z);b[0]=X;b[1]=Y
  }
 }
 for(let i=0;i<w.spot.length;i++){
  if(![126,127,128].includes(i))continue
  const p=w.spot[i];p.splice(1,3,...adjust(...p.slice(1,4)))
 }
 for(const [x,y,z,b,d] of [[0,35.035,.083,5.69,22.21],[0,47.91,.185,8.01,1.44],[0,46.315,.11,7.97,.35],[0,46.665,.145,7.97,.35],[0,47.015,.18,7.97,.35]])w.floor.push([...point(x,y,z),b,d,0,a])
 for(const sign of [-1,1])w.solid.push([...point(2.01*sign,48.365,.18),1.51,.115,2.65,a])
}
export function entrance(scene,mat,pal){
 let g=batch(scene,mat,pal,'KJ13 | 克俭楼正门')
 function box(x,y,z,w,d,h,key,color){
  g.use(key,0,color)
  const pts=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>point(x+i*w/2,y+j*d/2,z))
  const high=pts.map(([x,y])=>[x,y,z+h])
  g.quad(...high)
  g.quad(pts[3],pts[2],pts[1],pts[0])
  for(let i=0;i<4;i++){let j=(i+1)%4;g.quad(pts[i],pts[j],high[j],high[i])}
 }
 const stone=(x,y,z,w,d,h,color)=>box(x,y,z,w,d,h,'granite',color)
 const metal=(x,y,z,w,d,h)=>box(x,y,z,w,d,h,'limestone','#515962')
 const brick=(x,y,z,w,d,h)=>box(x,y,z,w,d,h,'brick','#934935')
 // QY-050: three broad glass bays, narrow sidelights and continuous transom.
 stone(0,47.91,.033,8.01,1.44,.152,'#575651')
 for(let i=0;i<3;i++)stone(0,46.315+i*.35,.038,7.97,.35,.072+.035*i,'#a39989')
 for(const k of [-1,1]){
  brick(k*4.44,48.54,.18,2.81,.36,3.33)
  brick(k*2.91,48.21,.18,.39,.77,3.25)
  for(let i=0;i<5;i++){
   const x=k*(3.95+i*.67)
   metal(x,46.6,.005,.042,.044,1.025)
  }
  for(let z of [.46,.74,1.02])metal(k*5.29,46.6,z,2.73,.047,.044)
 }
 brick(0,47.82,3.35,5.49,.32,.91)
 stone(0,47.638,4.205,5.49,.073,.058,'#dad2bf')
 brick(0,48.21,2.86,5.82,.71,.6)
 stone(0,48.19,2.765,5.53,.43,.127,'#e4e3db')
 // A complete metal surround, with the bottom rail resting on the landing.
 metal(0,48.36,.184,6.12,.175,.016)
 metal(0,48.36,2.273,5.49,.115,.046)
 metal(0,48.36,2.74,5.49,.11,.042)
 for(const k of [-1,1]){
  metal(k*2.69,48.36,.18,.067,.135,2.595)
  metal(k*1.89,48.36,.19,.059,.113,2.577)
  metal(k*.63,48.36,2.29,.078,.113,.46)
  metal(k*2.30,48.36,.196,.78,.107,.048)
  metal(k*2.30,48.36,1.161,.78,.091,.042)
 }
 // Red pedestrian band and flush margins. The crossing stays open.
 box(0,35.035,.029,5.69,22.21,.054,'courtpave','#956857')
 for(const k of [-1,1])stone(k*2.78,35.035,.092,.113,22.21,.007,'#b4ab96')
 for(let y of [36.09,42.22])stone(0,y,.094,5.6,.13,.006,'#b4ab96')
 for(let j=-22;j<22;j++){
  const t=j*.015
  const at=(ang,r)=>point(Math.sin(ang)*r,Math.cos(ang)*r,.09)
  g.use('courtpave',0,'#885b4b')
  g.quad(at(t,36.17),at(t+.015,36.17),at(t+.015,42.12),at(t,42.12))
 }
 g.add(true)
 // Glass and metal share each hinge. The two central leaves open for walking.
 const tint=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,
  transparent:true,opacity:.939,depthWrite:true,roughness:.21,metalness:.12,forceSinglePass:true})
 function pane(parent,x0,x1,z0,z1,name){
  const glass=batch(parent,tint,pal,name)
  glass.use('window',0,'#191e20')
  glass.quad(point(x0,48.365,z0),point(x1,48.365,z0),point(x1,48.365,z1),point(x0,48.365,z1))
  const m=glass.add(),colors=m.geometry.attributes.color
  m.renderOrder=2
  const base=new T.Color(z0>2?'#25282a':'#4a4132')
  for(const i of [0,1])colors.setXYZ(i,base.r,base.g,base.b)
  return m
 }
 const fixed=new T.Group()
 scene.add(fixed)
 pane(fixed,-2.72,2.72,2.29,2.765,'KJ | 上亮窗')
 const moving=[]
 for(const k of [-1,1]){
  pane(fixed,k*1.89,k*2.71,.2,2.293,'KJ | 固定侧窗')
  pane(fixed,k*1.26,k*1.89,.2,2.293,'KJ | 侧门')
  const leaf=new T.Group()
  leaf.name=k<0?'KJ | 左门扇':'KJ | 右门扇'
  leaf.position.fromArray(point(k*1.26,48.365,0))
  scene.add(leaf)
  moving.push([leaf,k])
  pane(leaf,0,k*1.26,.203,2.273,'KJ | 中央玻璃')
  g=batch(leaf,mat,pal,'KJ | 落地门框与双拉手')
  metal(k*.63,48.36,.2,.078,.098,2.081)
  metal(k*.63,48.365,.2,1.258,.045,.018)
  metal(k*.63,48.365,2.252,1.258,.045,.018)
  for(const z of [.204,2.213])metal(k*1.185,48.36,z,.143,.06,.038)
  function pull(x){
   g.use('limestone',0,'#a79980')
   for(const side of [-1,1]){
    const y=48.365+side*.092
    g.shaft(point(x,y,.797),point(x,y,1.484),.014,.014,12)
    for(const z of [.918,1.362]){
     g.shaft(point(x,48.365,z),point(x,y,z),.011,.011,10)
     g.shaft(point(x,48.365,z),point(x,48.365+side*.022,z),.024,.024,12)
    }
   }
  }
  pull(k*.518);pull(k*.742)
  g.add(false)
  for(const m of leaf.children)m.matrix.makeTranslation(-leaf.position.x,-leaf.position.y,0)
  g=batch(fixed,mat,pal,'KJ | 侧边拉手')
  pull(k*1.786);g.add(false)
 }
 // This is a walkthrough interaction, not evidence of an automatic operator.
 let angle=0
 return function updateDoor(pos,dt){
  const x=c*pos.x+s*pos.y,y=c*pos.y-s*pos.x-48.365
  const distance=pos.z<3&&Math.abs(x)<1.9?Math.abs(y):4
  const target=(1-T.MathUtils.smoothstep(distance,1.56,3.15))*Math.PI*.49
  if(target===angle)return false
  angle=T.MathUtils.damp(angle,target,15,dt)
  if(Math.abs(target-angle)<.0005||distance<1.44)angle=target
  for(const [leaf,k] of moving)leaf.rotation.z=-k*angle
  return true
 }
}
export const doorViews=[
 ['kfront','克俭楼 · 正门全景',...point(0,24,6.4),...point(0,48,3.8),46],
 ['kdoor','克俭楼 · 人行通道',...point(0,37,1.73),...point(0,48,1.74),53],
 ['kplan','克俭楼 · 门前俯视',...point(0,39,44),...point(0,39.01,0),54],
 ['kdetail','克俭楼 · 玻璃正门近景',...point(0,40.5,3.47),...point(0,48.35,1.73),34],
 ['kside','克俭楼 · 门框侧视',...point(-3.9,42.8,1.78),...point(0,48.35,1.61),42]]

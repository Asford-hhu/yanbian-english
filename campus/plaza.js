import {point,a,c,s,leftAngle,rightAngle} from './dining.js?rev=16b'
import {batch,seed8} from './gardens.js?rev=bc8c4741f4'

// The central three hipped roofs abut two continuous tiled wings, as in QY-037.
export const oldWing=name=>/^JIE\|八字外梯与弧形门廊·灰瓦分段檐\.00[123567]$/.test(name)
const soffit=x=>7.075-(x-11.12)*.081
const roofName='JIE|八字外梯与弧形门廊·灰瓦分段檐'
export function fitUpper(name,x,y,z,key){
 let u=x*c+y*s,v=c*y-s*x,d=Math.abs(u)
 if(name===roofName||name===roofName+'.004'){
  u=Math.sign(u)*(3.56+.709*(d-3.56))
  v=Math.sqrt(x*x+y*y-u*u)
  z-=.16*Math.max(0,z-8.37)
 }else if(name===roofName+'.008'){
  z-=.31*Math.max(0,z-8.82)
 }else if(name.endsWith('弧形门廊')){
  // The outside stair returns retain their original treads and landings.
  if(key==='white'&&d>14.92&&v>43.9&&v<45.54&&z>3.46){
   const cap=d>16.62?4.002:5.302
   z+=soffit(d)-cap+.015
  }
  if((key==='paint'||key==='cool')&&d>7.86&&z>4.16){
   const h=z<4.5?4.327:z<6?5.617:7.427
   z+=soffit(d)-h
  }
 }
 return [c*u-s*v,s*u+c*v,z]
}

function wingRoof(parent,mat,pal){
 const roof=batch(parent,mat,pal,'KJ15 | 外梯弧形瓦檐与筒瓦')
 const steps=75,xAt=i=>7.13+(18.03-7.13)*i/steps
 for(const k of [-1,1]){
  const p=(i,v,h)=>{
   const x=xAt(i),r=46.96+v
   return point(k*x,Math.sqrt(r*r-x*x),soffit(x)+h)
  }
  const profile=[[0,.354],[.82,.538],[2.58,1.146],[4.39,.534],[5.23,.355]]
  const strip=(i,u,h,v,z,shade=1)=>roof.quad(p(i,u,h),p(i+1,u,h),p(i+1,v,z),p(i,v,z),shade)
  for(let i=0;i<steps;i++){
   roof.use('paint',0,'#e6e3d8')
   strip(i,.12,0,5.11,0,.9)
   strip(i,.12,0,.12,.308)
   strip(i,5.11,0,5.11,.308)
   roof.use('paint',0,'#f3f1ea')
   strip(i,-.028,.241,-.028,.354)
   strip(i,-.028,.241,.12,.241)
   strip(i,5.11,.241,5.23,.241)
   strip(i,5.23,.241,5.23,.354)
   for(let j=1;j<profile.length;j++){
    const [u,h]=profile[j-1],[v,z]=profile[j]
    const shade=.9+.12*Math.sin(i*9.11)
    roof.use('slate',0,'#384855')
    strip(i,u,h,v,z,shade)
    roof.use('tileedge',0,i%5===0?'#58606a':'#4b5866')
    roof.shaft(p(i,u,h+.006),p(i,v,z+.006),.049,.051,6)
    if(i===steps-1)roof.shaft(p(i+1,u,h),p(i+1,v,z),.068,.071,8)
   }
   roof.use('tileedge',0,'#414c54')
   roof.shaft(p(i,2.58,1.162),p(i+1,2.58,1.162),.094,.094,8)
  }
  for(const i of [0,steps]){
   roof.use('paint',0,'#dbd9cb')
   for(let j=1;j<profile.length;j++){
    const [u,h]=profile[j-1],[v,z]=profile[j]
    roof.quad(p(i,u,.008),p(i,v,.008),p(i,v,z),p(i,u,h))
   }
  }
 }
 roof.add(true)
}

const flare=t=>[2.85+4.22*(1-Math.cos(t)),46.81-4.28*Math.sin(t)]
const roadZ=y=>y<=46.87?.079:y<47.8?.079+(y-46.87)*.1:y<=52.43?.172:.172-(y-52.43)*.136
// In QY-033 and QY-037 the two inner paths and the two crossings through
// the ring have straight sides. The stone fan is centred 7 m above the origin.
// Keep the two ends fixed. The centreline runs directly from the stone fan
// to the gap between gallery posts. Offsets are normal to that line.
function axis(angle,offset){
 return {angle,offset,sn:Math.sin(angle),cs:Math.cos(angle)}
}
const left=axis(leftAngle,-.8332135),right=axis(rightAngle,1.755489)
const side=k=>k<0?left:right
const inner=axis(a,7*s)
const border=(axis,r,u)=>axis.angle+Math.asin((axis.offset+u)/r)
function bedAngle(i,r,f){
 const p=border(inner,r,-2.50),q=border(inner,r,2.50)
 const from=[-1.49,-border(left,r,-2.35),-p,q,border(right,r,2.35)][i]
 const to=[-border(left,r,2.35),-q,p,border(right,r,-2.35),1.49][i]
 return from+(to-from)*f
}
function bedPoint(i,f,t,z){
 const angle=bedAngle(i,27,f)
 const r=25.14+t*(4.27+1.52*angle*angle)
 const b=bedAngle(i,r,f)
 return [r*Math.sin(b),7+r*Math.cos(b),z]
}
export function crossing(k,u,v,z){
 if(!k){const [x,y]=point(u,v,z);return [-x,y,z]}
 const {sn,cs,offset}=side(k),d=offset+u
 return [k*(v*sn+d*cs),7+v*cs-d*sn,z]
}
export function atCrossing(x,y){
 if(y<12||y>40)return false
 if(x>0&&Math.abs(c*x-s*y)<2.6&&s*x+c*y>30)return true
 const {sn,cs,offset}=side(x)
 const v=sn*Math.abs(x)+cs*(y-7)
 return v>26&&v<41&&Math.abs(cs*Math.abs(x)-sn*(y-7)-offset)<2.57
}
// Each strip shares its four corners with the walking surface.
function links(draw){
 for(const k of [-1,0,1]){
  const start=k?24.48:30.34,end=k?(k<0?44.83:44.3):42.51
  const count=Math.ceil((end-start)/.46)
  const v=i=>start+i*(end-start)/count
  const z=y=>.088+(k?.061*Math.max(0,(y-38)/(end-38)):0)
  for(let i=0;i<count;i++)draw(k,v(i),v(i+1),z(v(i)),z(v(i+1)),i)
 }
}
function crossingPaving(g){
 links((k,v,w,z,h,i)=>{
  const strip=(l,r,lift=0)=>g.quad(crossing(k,l,v,z+lift),crossing(k,r,v,z+lift),
    crossing(k,r,w,h+lift),crossing(k,l,w,h+lift))
  const width=k?2.35:2.49
  g.use('courtpave',k<0?77:k>0?78:79,'#755441')
  strip(-width,width)
  g.use('granite',0,'#978977')
  for(const j of [-1,1])strip(j*(width-.109),j*width,.004)
  if(i%4===2){
   const edge=width-.109,top=z+.003+.05*(h-z)/(w-v)
   g.quad(crossing(k,-edge,v,z+.003),crossing(k,edge,v,z+.003),
    crossing(k,edge,v+.05,top),crossing(k,-edge,v+.05,top),.75)
  }
 })
 // One curved threshold at each walkway. The stone edges terminate on
 // the same circle as the plaza instead of overlapping an old chord.
 for(const [lane,sign,width] of [[left,-1,2.35],[inner,-1,2.5],[inner,1,2.5],[right,1,2.35]]){
  const p=(i,r,z)=>{
   const t=border(lane,r,width*(i/16-1))
   return [sign*r*Math.sin(t),7+r*Math.cos(t),z]
  }
  g.use('granite',0,'#b9b19e')
  for(let i=0;i<32;i++){
   g.quad(p(i,24.57,.15),p(i,25.05,.15),p(i+1,25.05,.15),p(i+1,24.57,.15),i%2?.95:1)
   g.quad(p(i,25.05,.15),p(i,25.05,.075),p(i+1,25.05,.075),p(i+1,25.05,.15))
  }
 }
}
export function squareWalk(w){
 links((k,v,q,z,h)=>{
  const [x,y]=crossing(k,0,(v+q)/2,z)
  w.floor.push([x,y,z,k?4.7:4.98,q-v+.006,h-z,k?-k*side(k).angle:-a])
 })
 for(let i=0;i<20;i++){
  const [x,p]=flare(i*Math.PI/40),[u,q]=flare((i+1)*Math.PI/40)
  w.floor.push([0,(p+q)/2,.079,x+u,p-q+.004,0,0])
 }
 for(const [y,Y]of [[46.81,46.87],[46.87,47.8],[47.8,52.43],[52.43,53.43]])
  w.floor.push([0,(y+Y)/2,roadZ(y),5.69,Y-y,roadZ(Y)-roadZ(y),0])
 // Thin stone facing over the plaza slab.
 for(let i=0;i<100;i++){
  const t=(i+.5)*Math.PI/100
  w.floor.push([Math.cos(t)*17.85,7+Math.sin(t)*17.85,.148,.83,14.22,0,t-Math.PI/2])
 }
}

// Ground joins at the existing brick ring. Keep the road behind the covered walk unchanged.
function approach(g){
 for(const k of [-1,1]){
  for(let i=0;i<26;i++){
   const [x,y]=flare(i*Math.PI/52),[u,v]=flare((i+1)*Math.PI/52)
   const l=[k*x,y,.079],r=[k*u,v,.079]
   g.use('asphalt',0,'#595858')
   g.quad([0,y,.079],l,r,[0,v,.079])
   const edge=(j,d,z)=>{
    const t=j*Math.PI/52
    const [a,b]=flare(t)
    return [k*(a+d*Math.cos(t)),b+d*Math.sin(t),z]
   }
   g.use('limestone',0,'#8f8d80')
   g.quad(edge(i,0,.141),edge(i+1,0,.141),edge(i+1,.172,.141),edge(i,.172,.141),i%4?.93:1)
   g.quad(l,r,edge(i+1,0,.141),edge(i,0,.141))
   g.quad(edge(i,.172,.141),edge(i+1,.172,.141),edge(i+1,.172,.003),edge(i,.172,.003))
   g.use('line',0,'#e3dfce')
   g.quad(edge(i,-.076,.086),edge(i+1,-.076,.086),edge(i+1,-.186,.086),edge(i,-.186,.086))
  }
 }
 g.use('asphalt',0,'#535456')
 for(const [y,Y]of [[46.81,46.87],[46.87,47.8],[47.8,52.43],[52.43,53.43]]){
  g.quad([-2.85,y,roadZ(y)],[2.85,y,roadZ(y)],[2.85,Y,roadZ(Y)],[-2.85,Y,roadZ(Y)])
 }
 for(let j=-4;j<=4;j++){
  g.use('line',0,'#d0cbb8')
  g.rect(.61*j,50.035,.176,.327,3.51,j%3?.83:.91)
 }
}

function circles(g){
 const rnd=seed8(215)
 const pt=(r,t,z=.146)=>[Math.sin(t)*r,7+Math.cos(t)*r,z]
 // QY-033: broken pale blocks and subdued red-grey bands around the stone fan.
 const bands=[[10.705,'#706e62'],[11.42,'#bcb6a3'],[11.94,'#705442'],[14.26,'#b7b3a4'],
  [14.87,'#845d48'],[16.88,'#74695e'],[17.84,'#5a5b55'],[19.35,'#694f45'],
  [20.94,'#575553'],[22.45,'#6f5246'],[23.86,'#64615b'],[24.86,'#bbb299'],[25.03]]
 for(let j=1;j<bands.length;j++){
  const [inside,tint]=bands[j-1],r=bands[j][0]
  g.use('granite',74,tint)
  for(let i=-100;i<100;i++){
   const t=Math.PI*i/200,T=Math.PI*(i+1)/200
   g.quad(pt(inside,t),pt(r,t),pt(r,T),pt(inside,T),.934+.101*rnd())
  }
 }
 const spoke=(angle,start,end,width,z)=>{
  const p=(r,u)=>[r*Math.sin(angle)+u*Math.cos(angle),7+r*Math.cos(angle)-u*Math.sin(angle),z]
  g.use('limestone',74,'#d0c9b6')
  g.quad(p(start,-width),p(end,-width),p(end,width),p(start,width))
 }
 for(let i=-3;i<=3;i++){
  const angle=i*Math.PI/6
  spoke(angle,10.68,17.98,.19,.152)
  spoke(angle,17.36,18.04,1.66,.155)
 }
 for(let i=-5;i<=5;i++)spoke(i*Math.PI/12,20.12,20.73,1.94,.151)
}

function lanterns(g){
 for(const [x,y] of [[-8.563,32.9],[-26.017,18.576],[2.892,34.028],[13.906,30.687],[22.804,23.385]]){
  const p=(k,r,z)=>[x+Math.cos(k*Math.PI/2+.7854)*r,y+Math.sin(k*Math.PI/2+.7854)*r,z]
  g.use('ironwork',0,'#262b2a')
  g.shaft([x,y,.155],[x,y,.49],.123,.08,9)
  g.shaft([x,y,3.29],[x,y,3.393],.075,.132,8)
  for(let i=0;i<4;i++){
   g.use('cool',5,'#f1ebd9')
   g.quad(p(i,.143,3.391),p(i+1,.143,3.391),p(i+1,.212,3.748),p(i,.212,3.748))
   g.use('ironwork',0,'#242526')
   g.shaft(p(i,.152,3.378),p(i,.227,3.758),.013,.013,5)
   g.shaft(p(i,.153,3.382),p(i+1,.153,3.382),.019,.019,6)
   g.shaft(p(i,.231,3.746),p(i+1,.231,3.746),.021,.021,6)
   g.tri(p(i,.259,3.767),p(i+1,.259,3.767),[x,y,3.936])
  }
  g.shaft([x,y,3.9],[x,y,3.989],.022,.008,6)
 }
}

// Polygon edges follow the straight crossings, leaving the brick walk unobstructed.
const gardenBeds=[
 [[-1,2.56,13.64],[-1,2.57,12.63]],
 [[1,2.56,15.11],[1,2.57,13.34]]
]
export function shrubRibbon(green){
 const rnd=seed8(5177)
 function tuft(x,y,z,r,h,n){
  for(let i=0;i<n;i++){
   const a=rnd()*Math.PI*2,span=Math.sqrt(rnd())
   const mid=[x+Math.cos(a)*r*span,y+Math.sin(a)*r*span,z+h*(.44+.34*rnd()-.24*span)]
   const w=.38+.36*rnd()
   green.spray(mid,w,w*(.56+.32*rnd()),a+.34*rnd(),rnd()*1.54,8+Math.floor(rnd()*4),.75+.56*rnd(),1.04+.16*rnd())
  }
 }
 for(let i=0;i<5;i++){
  const span=27*(bedAngle(i,27,1)-bedAngle(i,27,0))
  const count=Math.floor((span-1.8)/.52)
  for(let j=0;j<=count;j++){
   const f=(.9+j*(span-1.8)/count)/span
   tuft(...bedPoint(i,f,.14+.06*rnd(),.216),.423,.44+.24*rnd(),11)
   tuft(...bedPoint(i,f,.52+.27*rnd(),.215),.56,.59+.63*rnd(),14)
  }
 }
 for(let k of [-1,1])for(let i=0;i<23;i++){
  const x=k*(2.96+i*.421),y=(k<0?42.87:43.08)-x*x*.0164
  const [X,Y]=point(x,y,.062)
  tuft(X,Y,.056,.369,.21+.20*rnd(),9)
 }
 for(let i=0;i<22;i++){
  const t=i*Math.PI/11
  tuft(3.62*Math.cos(t),27.85+1.28*Math.sin(t),.235,.442,.55+rnd()*.3,15)
 }
 // Side of the glazed northern crossing; no plants in the traffic lanes.
 for(let k of [-1,1])for(let i=0;i<19;i++)
  tuft(k*(3.56+.18*rnd()),53.4+i*.6,.044,.415,.56+.38*rnd(),12)
}
function groundBeds(g){
 const rnd=seed8(19137)
 const prev=k=>u=>(k<0?42.2:42.51)-.01545*u*u
 for(const [[k,x0,x1],end]of gardenBeds){
  const at=(i,t,z)=>{
   const u=x0+((1-t)*x1+t*end[2]-x0)*i/42
   const y=prev(k)(u)+.22
   const back=u<5.32?45.008:Math.sqrt(46.28**2-u**2)-.886
   return point(k*u,y+t*(back-y),z)
  }
  for(let n=0;n<42;n++){
   g.use('soil',0,rnd()<.6?'#605133':'#594f32')
   g.quad(at(n,0,.06),at(n+1,0,.06),at(n+1,1,.06),at(n,1,.06),.78+.3*rnd())
   g.use('limestone',0,'#9b8c73')
   g.quad(at(n,0,.105),at(n+1,0,.105),at(n+1,.036,.105),at(n,.036,.105))
   g.quad(at(n,0,.01),at(n+1,0,.01),at(n+1,0,.105),at(n,0,.105))
   for(let i=0;i<21;i++){
    const [x,y,z]=at(n+rnd(),.13+.79*rnd(),.062)
    const a=rnd()*6.28,v=.027+.045*rnd(),height=.027+rnd()*.113
    g.use('leaf',0,rnd()<.27?'#917136':'#676236')
    g.tri([x-v*.3,y,z],[x+v*.3,y,z],[x+Math.sin(a)*v,y+Math.cos(a)*v,z+height],.66+.54*rnd())
   }
  }
 }
 for(let i=0;i<5;i++){
  const p=(f,t,z)=>bedPoint(i,f,t,z)
  for(let j=0;j<40;j++){
   const b=j/40,e=(j+1)/40
   g.use('soil',0,'#514728')
   g.quad(p(b,0,.209),p(b,1,.209),p(e,1,.209),p(e,0,.209),.79+.27*rnd())
   g.use('granite',0,'#938675')
   g.quad(p(b,0,.231),p(b,.032,.231),p(e,.032,.231),p(e,0,.231))
   for(const t of [0,1])g.quad(p(b,t,.035),p(b,t,.231),p(e,t,.231),p(e,t,.035))
  }
  for(const b of [0,1]){
   const e=b===0?.012:.988
   g.quad(p(b,0,.231),p(e,0,.231),p(e,1,.231),p(b,1,.231))
   g.quad(p(b,0,.035),p(b,0,.231),p(b,1,.231),p(b,1,.035))
  }
 }
}

export function square(scene,mat,pal){
 wingRoof(scene,mat,pal)
 const path=batch(scene,mat,pal,'KJ15 | 广场半圆及过街路面')
 approach(path);circles(path);crossingPaving(path);path.add(false)
 const garden=batch(scene,mat,pal,'KJ15 | 广场树池与方灯')
 groundBeds(garden);lanterns(garden);garden.add(true)
}

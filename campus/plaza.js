import {point,a,c,s,leftAngle,rightAngle,lip,course,roadCourse,innerLine,outerLine} from './dining.js?rev=17'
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
// QY-033 / QY-037. Lay the courses out from the fan, then cut them at
// the straight sides of each path. The door's local u has the opposite sign.
export const doorV=(u,r)=>7*c+Math.sqrt(r*r-(u-inner.offset)**2)
function pavingV(k,u,r){
 return k?Math.sqrt(r*r-(side(k).offset+u)**2):doorV(u,r)
}
function bedAngle(i,r,f){
 const p=border(inner,r,-2.50),q=border(inner,r,2.50)
 const from=[-1.615,-border(left,r,-2.35),-p,q,border(right,r,2.35)][i]
 const to=[-border(left,r,2.35),-q,p,border(right,r,-2.35),1.615][i]
 return from+(to-from)*f
}
function bedPoint(i,f,t,z){
 const r=25.14+t*(innerLine-.16-25.14)
 const b=bedAngle(i,r,f)
 return ringPoint(b,r,z)
}
// The construction plan shows a common centre for the fan, the planted
// strip and the two white lines. Beyond the outer crossings, meet the
// original side streets tangentially, keeping their end points and width.
const tangent=1.34,roadEnd=1.74,streetX=36.8889,streetY=.4444
const midLine=(innerLine+outerLine)/2
function ringPoint(t,r,z){
 if(Math.abs(t)<=tangent)return [r*Math.sin(t),7+r*Math.cos(t),z]
 const u=(Math.abs(t)-tangent)/(roadEnd-tangent)
 const x=r*Math.sin(tangent),y=7+r*Math.cos(tangent),dy=y-streetY
 const end=streetX+r-midLine
 return [Math.sign(t)*(x+(end-x)*u*u*(3-2*u)+dy/Math.tan(tangent)*u*(1-u)**2),y-dy*u,z]
}
function ringSurface(g){
 const strip=(a,b,r,R,z,Z=z,shade=1)=>g.quad(ringPoint(a,r,z),ringPoint(a,R,Z),
  ringPoint(b,R,Z),ringPoint(b,r,z),shade)
 function run(a,b,draw){
  const n=Math.ceil((b-a)*160)
  for(let j=0;j<n;j++)draw(a+(b-a)*j/n,a+(b-a)*(j+1)/n,j)
 }
 g.use('black',75,'#68463b')
 run(-roadEnd,roadEnd,(a,b)=>strip(a,b,innerLine-.16,outerLine+.16,.068))
 for(const k of [-1,1]){
  const r=k<0?innerLine:outerLine
  const opening=k<0?0:Math.asin(6.94/r)
  g.use('limestone',0,'#cfc6b2')
  const paint=(t,R)=>{
   const [x,y]=ringPoint(t,R,0)
   const cross=atCrossing(x,y)||Math.abs(c*x+s*y)<2.82&&c*y-s*x>34
   return [x,y,cross?.099:.074]
  }
  for(const sign of [-1,1])run(opening,roadEnd,(a,b)=>{
   const l=r-.037,h=r+.037
   g.quad(paint(sign*a,l),paint(sign*a,h),paint(sign*b,h),paint(sign*b,l))
  })
  // Terminate the kerbs on the same straight sides as the paving.
  const R=r+k*.136,S=r+k*.303
  g.use('granite',0,'#827c70')
  for(let i=0;i<5;i++){
   const lo=i===0?-roadEnd:bedAngle(i,R,0),hi=i===4?roadEnd:bedAngle(i,R,1)
   const curb=(a,b)=>run(a,b,(t,T,j)=>{
    strip(t,T,R,S,.131,.131,j%4?.92:1)
    strip(t,T,R,R,.054,.131)
    strip(t,T,S,S,.131,.008)
   })
   if(k>0&&i===2){curb(lo,-opening);curb(opening,hi)}
   else curb(lo,hi)
  }
 }
}
// Move existing crowns, trunks and their walking bounds together. The side
// beds widen towards the original street junctions.
function fitIsland(x,y){
 const r=Math.hypot(x,y-7),limit=28.7+.27*Math.max(0,14-y)
 if(y<4.2||r<=limit||r>33.9)return
 const scale=(limit+.26*(r-limit))/r
 return [x*scale,7+(y-7)*scale]
}
function ringWalk(w){
 for(const [name,,,,instances] of w.meshes){
  if(!/^(实景PL(16|31|23) |QY_DETAIL\|树冠$)/.test(name))continue
  for(const m of instances){
   const dest=fitIsland(m[12],m[13])
   if(dest){m[12]=dest[0];m[13]=dest[1]}
  }
 }
 for(const b of w.solid){
  if(b[2]!==.2||![.16,.215].includes(b[3])||b[3]!==b[4])continue
  const dest=fitIsland(b[0],b[1])
  if(dest){b[0]=dest[0];b[1]=dest[1]}
 }
 w.floor=w.floor.filter(([x,y,z,b,d])=>!(y>0&&y<41&&Math.abs(x)<38&&d===6.1&&z>=.0345&&z<=.036))
 for(let i=-72;i<72;i++){
  const [x,y]=ringPoint(roadEnd*i/72,midLine,0)
  const [X,Y]=ringPoint(roadEnd*(i+1)/72,midLine,0)
  w.floor.push([(x+X)/2,(y+Y)/2,.068,Math.hypot(X-x,Y-y)+.12,6.1,0,Math.atan2(Y-y,X-x)])
 }
}
export function crossing(k,u,v,z){
 if(!k){const [x,y]=point(u,v,z);return [-x,y,z]}
 const {sn,cs,offset}=side(k),d=offset+u
 return [k*(v*sn+d*cs),7+v*cs-d*sn,z]
}
function atCrossing(x,y){
 if(y<12||y>40)return false
 if(x>0&&Math.abs(c*x-s*y)<2.82&&s*x+c*y>30)return true
 const {sn,cs,offset}=side(x)
 const v=sn*Math.abs(x)+cs*(y-7)
 return v>26&&v<41&&Math.abs(cs*Math.abs(x)-sn*(y-7)-offset)<2.68
}
// Each strip shares its four corners with the walking surface.
const pathEnd=k=>k?(k<0?44.83:44.3):42.51
const pathHeight=(k,v)=>.088+(k?.061*Math.max(0,(v-38)/(pathEnd(k)-38)):0)
function links(draw){
 for(const k of [-1,0,1]){
  const start=k?24.48:30.34,end=pathEnd(k)
  const count=Math.ceil((end-start)/.46)
  const v=i=>start+i*(end-start)/count
  for(let i=0;i<count;i++)draw(k,v(i),v(i+1),pathHeight(k,v(i)),pathHeight(k,v(i+1)))
 }
}
function crossingPaving(g){
 links((k,v,w,z,h)=>{
  const strip=(l,r,lift=0)=>g.quad(crossing(k,l,v,z+lift),crossing(k,r,v,z+lift),
    crossing(k,r,w,h+lift),crossing(k,l,w,h+lift))
  const width=k?2.35:2.49
  g.use('black',k<0?77:k>0?78:79,'#704b3d')
  strip(-width,width)
  g.use('granite',0,'#978977')
  for(const j of [-1,1])strip(j*(width-.109),j*width,.004)
 })
 // Omit a band at each painted line. The last course runs into the
 // gallery apron. It must never cross the existing step or the posts.
 for(const k of [-1,0,1]){
  const edge=(k?2.35:2.49)-.109
  const radii=[lip+course,lip+2*course,innerLine+roadCourse,innerLine+2*roadCourse]
  if(k)radii.push(outerLine+roadCourse,outerLine+2*roadCourse,outerLine+3*roadCourse)
  g.use('granite',0,'#827467')
  const p=(i,r)=>{
   const u=edge*(i/12-1),v=pavingV(k,u,r)
   return crossing(k,u,v,pathHeight(k,v)+.003)
  }
  for(const r of radii)for(let i=0;i<24;i++){
   const a=r-.049,b=r+.049
   g.quad(p(i,a),p(i+1,a),p(i+1,b),p(i,b),i%3?.9:1)
  }
 }
 // One curved threshold at each walkway. The stone edges terminate on
 // the same circle as the plaza instead of overlapping an old chord.
 for(const [lane,sign,width] of [[left,-1,2.35],[inner,-1,2.5],[inner,1,2.5],[right,1,2.35]]){
  const p=(i,r,z)=>{
   const t=border(lane,r,width*(i/16-1))
   return [sign*r*Math.sin(t),7+r*Math.cos(t),z]
  }
  g.use('granite',0,'#b9b19e')
  for(let i=0;i<32;i++){
   g.quad(p(i,24.57,.15),p(i,lip,.15),p(i+1,lip,.15),p(i+1,24.57,.15),i%2?.95:1)
   g.quad(p(i,lip,.15),p(i,lip,.075),p(i+1,lip,.075),p(i+1,lip,.15))
  }
 }
}
export function squareWalk(w){
 ringWalk(w)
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
 const prev=k=>u=>doorV(k*u,outerLine+.105)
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
 const band=batch(scene,mat,pal,'KJ14 | 广场弧形砖路')
 ringSurface(band);band.add(false)
 const garden=batch(scene,mat,pal,'KJ15 | 广场树池与方灯')
 groundBeds(garden);lanterns(garden);garden.add(true)
}

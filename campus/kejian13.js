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
export function fitPorch(name,xyz,m,ids,keys){
 if(name==='GREEN|庭园'&&ids){
  // Remove the older flared paving under the straight-sided walk seen from above.
  for(let i=0;i<ids.length;i++){
   if(keys[ids[i]]!=='courtpave')continue
   const x=xyz[3*i],y=xyz[3*i+1],u=x*c+y*s,v=y*c-x*s
   if(u>-4.2&&u<3.1&&v>31.39&&v<36.36)xyz[3*i+2]-=.12
  }
  return
 }
 if(name==='V05|校道·标线与侧石'){
  for(let i=0;i<xyz.length;i+=3){
   const u=c*xyz[i]+s*xyz[i+1],v=c*xyz[i+1]-s*xyz[i]
   if(Math.abs(u)>1.85&&Math.abs(u)<2.38&&v>35&&v<43){
    const t=Math.sign(u)*(2.55-Math.abs(u))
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
// QY-028 and the aerial: the central band crosses the red ring before the landing.
const paving=.089, riser=.109, landing=paving+3*riser, front=45.02, tread=.34, half=5.32
const routeWidth=4.86, edge=routeWidth/2
const portalLift=landing-.185
const endY=front+2*tread
const beds=[[-3.64,43.81,7.45,1.9],[3.54,43.8,7.32,2.02],
 [-7.29,42.98,6.33,2.05],[7.68,43.34,5.44,1.98],[-4.4,34.42,5.05,1.58],[4.49,34.7,5.14,1.66]]
export const entryTrees=beds.map(([x,y,h,w])=>[...point(x,y,.035),h,w])
const sections=18,sideRadius=46.28,sideWidth=1.66
const rails=k=>k===1?[-.76,.76]:[-.76]
// Use the same arc for the coping, steel tubes and collision surfaces.
export function ramp(k,t,across=0,lift=0){
 const x=half+6.4*t,y=Math.sqrt(sideRadius*sideRadius-x*x)
 return point(k*x,y+across,landing+(.068-landing)*t+lift)
}
let road=[]
function entryFloors(w){
 // Keep the existing centre line and its joins with the grey side roads.
 road=w.floor.filter(([x,y,z,b,d,h,t])=>y>0&&y<41&&Math.abs(x)<38&&d===6.1&&z>=.0345&&z<=.036)
  .sort((a,b)=>a[0]-b[0])
 for(const b of road)b[2]=.068
 const floor=(x,y,z,wid,depth,rise=0,t=a)=>w.floor.push([...point(x,y,z),wid,depth,rise,t])
 floor(0,(31.56+front)/2,paving,routeWidth,front-31.56)
 for(let i=0;i<2;i++)floor(0,front+(i+.5)*tread,paving+(i+1)*riser,half*2,tread)
 floor(0,(endY+48.58)/2,landing,half*2,48.58-endY)
 floor(0,49.84,landing,5.47,2.52,.18-landing)
 for(const k of [-1,1])for(let i=0;i<sections;i++){
  const p=ramp(k,i/sections),q=ramp(k,(i+1)/sections)
  const dx=q[0]-p[0],dy=q[1]-p[1],angle=Math.atan2(dy,dx),d=Math.hypot(dx,dy)
  w.floor.push([(p[0]+q[0])/2,(p[1]+q[1])/2,p[2],sideWidth+.09,6.4/sections,q[2]-p[2],a-k*Math.PI/2])
  for(const offset of rails(k)){
   const center=ramp(k,(i+.5)/sections,offset)
   w.solid.push([...center,d+.013,.056,.91,angle])
  }
 }
 for(const [x,y] of beds)w.solid.push([...point(x,y,.025),.18,.18,2.2,a])
 for(const k of [-1,1])w.solid.push([...point(k*3.03,33.35,.012),.12,.12,.61,a])
}
function forecourt(scene,mat,pal){
 const g=batch(scene,mat,pal,'KJ14 | 平台、条石踏步及扶手')
 const path=batch(scene,mat,pal,'KJ14 | 砌砖与嵌条')
 const band=batch(scene,mat,pal,'KJ14 | 广场弧形砖路')
 let state=13759
 const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
 const tone=(spread=.16)=>1+spread*(rand()-.5)
 function rect(mesh,x0,x1,y0,y1,z,tint=1){
  mesh.quad(point(x0,y0,z),point(x1,y0,z),point(x1,y1,z),point(x0,y1,z),tint)
 }
 function face(mesh,x0,x1,y,z0,z1,k=1){
  mesh.quad(point(x0,y,z0),point(x1,y,z0),point(x1,y,z1),point(x0,y,z1),k)
 }
 // Offset the existing model road segments by their half-width. Both edges share the same mitres.
 const ends=[]
 for(let i=0;road.length&&i<=road.length;i++){
  const [x,y,,length,,,dir]=road[Math.min(i,road.length-1)]
  const turn=i&&i<road.length?(road[i-1][6]-dir)*.5:0
  const t=dir+turn,sign=i===road.length?1:-1
  const X=x+sign*.5*length*Math.cos(dir),Y=y+sign*.5*length*Math.sin(dir)
  ends.push((u,z)=>[X-Math.sin(t)*u/Math.cos(turn),Y+Math.cos(t)*u/Math.cos(turn),z])
 }
 for(let i=1;i<ends.length;i++){
  const p=ends[i-1],q=ends[i]
  band.use('courtpave',0,'#744e40')
  band.quad(p(-3.042,.068),q(-3.042,.068),q(3.042,.068),p(3.042,.068))
 }
 // Round the painted lines through the chain of bends. Keep the northern vehicle opening clear.
 function linePoint(i,k,t,offset){
  const r=k*2.881+offset
  const l=ends[Math.max(0,i-1)](r,0),p=ends[i](r,0),h=ends[Math.min(i+1,ends.length-1)](r,0)
  const x=p[0]+.5*((1-t)**2*(l[0]-p[0])+t*t*(h[0]-p[0]))
  const y=p[1]+.5*((1-t)**2*(l[1]-p[1])+t*t*(h[1]-p[1]))
  const d=Math.abs(c*x+s*y)
  return [x,y,(d<2.64&&c*y-s*x>34) ? .098 : .078]
 }
 band.use('limestone',0,'#cfc6b2')
 for(let i=0;i<ends.length;i++){
  for(const k of [-1,1]){
   for(let n=0;n<18;n++){
    const t=n/18,b=(n+1)/18
    const L=linePoint(i,k,t,-.037),R=linePoint(i,k,t,.037)
    if(k>0&&Math.abs(L[0])<4.6&&L[1]>39)continue
    band.quad(L,linePoint(i,k,b,-.037),linePoint(i,k,b,.037),R)
   }
  }
 }
 band.add(false)
 // Slender block joints and slightly different aggregate in the three pale risers.
 g.use('granite',0,'#4b4842')
 rect(g,-half,half,front,48.58,.085)
 for(let i=0;i<3;i++){
  const y=front+tread*i,low=paving+i*riser,top=low+riser
  g.use('black',0,'#4b463f')
  face(g,-half,half,y+.004,.003,top)
  rect(g,-half,half,y,y+tread,top-.006)
  for(const x of [-half,half])g.quad(point(x,y,.004),point(x,y+tread,.004),point(x,y+tread,top),point(x,y,top))
  for(let j=-14;j<14;j++){
   const x=j*.38
   g.use('limestone',0,rand()<.21?'#99968b':'#aea99d')
   face(g,x+.005,x+.375,y,low+.005,top-.018,tone(.26))
   g.use('limestone',0,i===2?'#504e49':'#77756d')
   face(g,x+.003,x+.377,y-.012,top-.018,top,tone(.16))
   rect(g,x+.003,x+.377,y-.012,y+(i===2?.048:tread),top,tone(.18))
   if(i<2){
    g.use('black',0,'#504e46')
    for(const d of [.039,.057,.075])rect(g,x+.012,x+.368,y+d,y+d+.005,top+.0015)
   }
  }
 }
 // Set out the dark landing independently of the red bricks. Recessed joints are visible at close range.
 g.use('black',0,'#383735')
 rect(g,-half,half,endY+.043,48.58,landing-.005)
 for(let i=0;i<14;i++)for(let j=0;j<5;j++){
  const x=-half+i*.76,y=endY+.048+j*.57
  g.use('limestone',0,'#514f4c')
  rect(g,x+.002,x+.758,y+.002,y+.568,landing,tone(.12))
 }
 g.use('granite',51,'#706d65')
 g.quad(point(-2.74,48.57,landing),point(2.74,48.57,landing),point(2.74,51.1,.181),point(-2.74,51.1,.181))
 for(const k of [-1,1]){
  const w=sideWidth/2
  for(let j=0;j<sections;j++){
   const side=(u,z=0)=>ramp(k,j/sections,u,z)
   const next=(u,z=0)=>ramp(k,(j+1)/sections,u,z)
   g.use('limestone',0,'#595751')
   g.quad(side(-w),next(-w),next(w),side(w),.97+.045*Math.cos(2.5*j))
   for(const b of [-w,w]){
    g.quad(side(b),next(b),[...next(b).slice(0,2),0],[...side(b).slice(0,2),0])
   }
   for(const u of rails(k)){
    g.use('steel',3,'#dddcd6')
    if(j%3===0){
     g.shaft(side(u),side(u,.89),.019,.019,9)
     g.shaft(side(u),side(u,.044),.045,.044,10)
    }
    if(j===sections-1){
     g.shaft(next(u),next(u,.89),.019,.019,9)
     g.shaft(next(u),next(u,.044),.045,.044,10)
    }
    for(const z of [.298,.566,.89]){
     const r=z>.8 ? .027 : .017
     g.shaft(side(u,z),next(u,z),r,r,9)
    }
   }
  }
  const A=ramp(k,1,-w),B=ramp(k,1,w)
  g.use('limestone',0,'#58554e')
  g.quad(A,B,[B[0],B[1],0],[A[0],A[1],0])
 }
 g.add(true)
 // A single mesh carries the individual paver faces so the draw count stays constant.
 const start=31.56,rows=126,dy=(front-start)/rows,dx=.213
 path.use('black',0,'#59453a')
 rect(path,-edge,edge,start,front,paving-.005)
 for(let row=0;row<rows;row++){
  const y=start+row*dy,offset=row%2*.5
  const stripe=[12,30,62,81].includes(row)
  const faded=y>36.48&&y<42.37
  for(let i=-12;i<12;i++){
   const x=(i+offset)*dx,l=Math.max(-edge,x),r=Math.min(edge,x+dx)
   if(r-l<.012)continue
   const worn=rand()>.945
   path.use('granite',51,stripe?'#716151':worn?'#805b47':faded?'#805845':'#6c4939')
   rect(path,l+.0025,r-.0025,y+.0022,y+dy-.0022,paving,tone(.29))
  }
 }
 for(const k of [-1,1]){
  const x=k*edge
  for(let i=0;i<46;i++){
   const y=start+i*.295
   if(y>=front)break
   const crossing=y>=36.28&&y<42.35
   const z=crossing ? .092 : .114
   path.use('granite',51,crossing?'#918778':'#635e51')
   rect(path,x-.071,x+.071,y+.003,Math.min(front,y+.292),z,tone(.25))
   path.quad(point(x-.071,y,.008),point(x-.071,y,z),point(x-.071,y+.292,z),point(x-.071,y+.292,.008))
   path.quad(point(x+.071,y,.008),point(x+.071,y,z),point(x+.071,y+.292,z),point(x+.071,y+.292,.008))
  }
 }
 // Cast-iron slots set slightly left of the centre of the inner line.
 const grateY=36.388
 path.use('black',0,'#252722')
 rect(path,-.74,-.26,grateY-.092,grateY+.092,.103)
 path.use('steel',3,'#bec1b7')
 for(let i=0;i<=10;i++)rect(path,-.74+i*.046,-.72+i*.046,grateY-.085,grateY+.085,.109)
 for(const y of [-.079,0,.079])rect(path,-.74,-.26,grateY+y-.009,grateY+y+.009,.111)
 // Dark bed margins, broken by grass and leaf litter.
 for(const k of [-1,1]){
  path.use('grass',0,'#606039')
  rect(path,k*2.51,k*5.31,42.71,45.008,.048)
  // Seal the joints between the vertical stone finishes and the inner landing.
  gEdge(k)
  for(let i=0;i<115;i++){
   const x=k*(2.52+rand()*2.73),y=42.72+rand()*2.23
   path.use('leaf',0,rand()<.6?'#9a852e':'#604b24')
   path.tri(point(x,y,.052),point(x+.032,y+.013,.053),point(x+.054*rand(),y+.081*rand(),.054))
  }
 }
 function gEdge(k){
  path.use('limestone',0,'#514f4c')
  const edgeX=k*half
  path.quad(point(edgeX,endY,.003),point(edgeX,48.57,.003),point(edgeX,48.57,landing),point(edgeX,endY,landing))
  path.quad(point(k*2.73,48.57,.18),point(k*half,48.57,.18),point(k*half,48.57,landing),point(k*2.73,48.57,landing))
  // Low bollards flank the path where it reaches the plaza.
  path.use('ironwork',0,'#222b29')
  const xB=k*3.03
  path.shaft(point(xB,33.35,.012),point(xB,33.35,.565),.057,.049,10)
  path.shaft(point(xB,33.35,.56),point(xB,33.35,.611),.061,.041,10)
  path.shaft(point(xB,33.35,.609),point(xB,33.35,.623),.043,.003,10)
 }
 path.add(false)
}
export function fitWalk(w,routes=[]){
 // The upper-level tour shares its last points with the west stair route.
 for(const p of new Set(routes.flat())){
  const [x,y]=p,r=Math.hypot(x,y)
  if(r<=42.6||r>=52.08||y<=28||x>=-4||Math.abs(c*x+s*y)>=20.3)continue
  if(Math.abs(r-45.4)<.01)p.splice(0,2,x*49.2/r,y*49.2/r)
  else p.splice(0,2,...adjust(x,y,0).slice(0,2))
 }
 w.floor=w.floor.filter(b=>!(Math.abs(b[0]*c+b[1]*s)<.01&&((Math.abs(b[3]-4.09)<.01&&Math.abs(b[4]-21.61)<.01)||(Math.abs(b[3]-3.4535)<.001&&Math.abs(b[4]-4.09)<.01))))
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
 entryFloors(w)
 for(const sign of [-1,1])w.solid.push([...point(2.01*sign,48.365,landing),1.51,.115,2.65,a])
}
export function entrance(parent,mat,pal){
 forecourt(parent,mat,pal)
 const scene=new T.Group()
 scene.position.z=portalLift
 parent.add(scene)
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
 for(const k of [-1,1]){
  brick(k*4.44,48.54,.18,2.81,.36,3.33)
  brick(k*2.91,48.21,.18,.39,.77,3.25)
 }
 brick(0,47.82,3.35-portalLift,5.49,.32,.91)
 stone(0,47.638,4.205-portalLift,5.49,.073,.058,'#dad2bf')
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
 ['kfront','克俭楼 · 正门全景',...point(0,13.9,8.7),...point(0,47,3.62),26],
 ['kdoor','克俭楼 · 人行通道',...point(0,37,1.73),...point(0,48,1.74),53],
 ['kplan','克俭楼 · 门前俯视',...point(0,39,44),...point(0,39.01,0),54],
 ['kdetail','克俭楼 · 玻璃正门近景',...point(0,40.5,3.47),...point(0,48.35,1.73),34],
 ['kside','克俭楼 · 门框侧视',...point(-2.68,44.59,1.76),...point(0,48.35,1.64),56],
 ['kstone','克俭楼 · 三级石阶',...point(.16,40.35,1.86),...point(0,46.83,.72),36],
 ['kway','克俭楼 · 广场人行带',...point(-.12,29.8,4.63),...point(0,41.95,.72),44],
 ['kair','展演广场 · 俯瞰环路',-1,-18.8,62,0,24.2,0,56],
 ['kramp','克俭楼 · 侧廊坡道',...point(6.01,41.07,1.91),...point(6.61,45.68,.93),56],
 ['kgrate','克俭楼 · 路面嵌条与排水箅',...point(.44,33.61,1.71),...point(-.28,37.35,.065),49],
 ['kreturn','克俭楼 · 坡道回望正门',...point(11.3,44.87,1.75),...point(4.88,46.07,1.19),61]]

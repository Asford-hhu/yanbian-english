import * as T from './three.module.js'
import {batch} from './gardens.js?rev=bc8c4741f4'

// Local X follows the front of the hall. Increasing Y goes into the dining room.
export const a=.5049003653,c=Math.cos(a),s=Math.sin(a)
// Shared by the gallery paths and the direction of the brick courses.
export const leftAngle=1.265159875,rightAngle=1.16166049
// Common radial spacing for the stone lip, grey courses and brick shader.
export const lip=25.05,course=1.82,roadCourse=1.92
export const innerLine=lip+3*course,outerLine=innerLine+3*roadCourse
export const point=(x,y,z)=>[c*x-s*y,s*x+c*y,z]
export const entryY=48.365,landing=.416
const wing=6.269,levelEnd=49.28,gradeEnd=54.46
const floorAt=y=>landing-(landing-.186)*T.MathUtils.clamp((y-levelEnd)/(gradeEnd-levelEnd),0,1)

// The base file also contains three old open door bays. Retire their entire lower
// assembly, including handles and transoms, but keep the floor beam and upper storey.
export function formerDoor(name,xyz,m,ids,keys){
 if(name!=='JIE|克俭楼')return null
 const mask=new Uint8Array(ids.length)
 for(let i=0;i<ids.length;i++){
  const X=xyz[3*i],Y=xyz[3*i+1],Z=xyz[3*i+2]
  const x=m[0]*X+m[4]*Y+m[8]*Z+m[12],y=m[1]*X+m[5]*Y+m[9]*Z+m[13],z=m[2]*X+m[6]*Y+m[10]*Z+m[14]
  const u=Math.abs(c*x+s*y),v=c*y-s*x
  if(u>6.12||v<51.58||v>52.38||z>4.25)continue
  const k=keys[ids[i]]
  if(k==='frame'||k==='glass'||k==='chrome'||k==='pool'||(k==='oldred'&&u<2.44))mask[i]=1
 }
 return mask
}

const tables=[],theta=.53,tx=Math.cos(theta),ty=Math.sin(theta)
for(const k of [-1,1])for(let row=0;row<5;row++){
 for(let j=0;j<2;j++){
  const shift=k<0&&row===0?.17:0
  const x=k*(2.713+2.409*tx*j)+shift*tx,y=51.61+2.086*row+ty*(k*2.409*(j-.5)+shift)
  if(x<0&&!j&&(row===1||row===2))continue
  if(x<0&&j&&row===4)continue
  if(x>0&&j&&row===3)continue
  tables.push([x,y])
 }
}
tables.push([-7.87,53.98],[-9.164,56.18],[7.66,54.12],[7.67,56.19])
export function hallWalk(w){
 w.solid=w.solid.filter(([x,y,z,width,depth,height])=>{
  const u=Math.abs(c*x+s*y),v=c*y-s*x
  if(u<7.02&&v>47&&v<47.95&&Math.abs(height-4.52)<.001&&Math.abs(width-.689)<.01)return false
  return !(u<6.09&&v>51.6&&v<52.11&&Math.abs(z-.18)<.001&&width<.66)
 })
 // The middle of the former curved passage is now part of the hall.
 w.inside=w.inside.filter(([x,y,z,,,,,room])=>!(room==='克俭楼 · 一层弧廊'&&z<1&&Math.abs(c*x+s*y)<6.1))
 const room=[...point(0,50.46,.18),12.45,4.1,3.91,a,'克俭楼 · 南区食堂',1]
 w.inside.unshift(room)
 const floor=(from,to,z,dz)=>w.floor.push([...point(0,(from+to)/2,z),wing*2,to-from,dz,a])
 floor(entryY,levelEnd,landing,0)
 floor(levelEnd,gradeEnd,landing,.186-landing)
 floor(gradeEnd,62.1,.186,0)
 const solid=(x,y,wid,depth,h)=>w.solid.push([...point(x,y,.185),wid,depth,h,a])
 for(const k of [-1,1]){
  solid(k*1.987,entryY,1.455,.14,2.88)
  solid(k*4.53,48.36,3.66,.487,3.92)
  solid(k*6.46,50.10,.683,4.08,3.92)
  solid(k*4.83,48.822,2.81,.61,1.11)
 }
 w.solid.push([...point(-7.113,56.228,.18),.588,.588,4,0])
 for(const [x,y] of tables)w.solid.push([...point(x,y,floorAt(y)-.023),2.345,1.342,.91,a+theta])
}

// One sheet per opening. A shallow reflection on the courtyard side, clear from inside.
export function clearGlass(){
 const mat=new T.MeshStandardMaterial({color:0x94aaa8,side:T.DoubleSide,
  transparent:true,opacity:.15,depthWrite:false,roughness:.14,metalness:.15,forceSinglePass:true})
 mat.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   float grazing=pow(1.0-abs(dot(normal,normalize(vViewPosition))),3.);
   float outer=1.-smoothstep(48.18,48.53,dot(cameraPosition.xy,vec2(-${s},${c})));
   diffuseColor.a=mix(.062,.658,outer)+.22*grazing;
   outgoingLight*=mix(.69,.065,outer);
   #include <opaque_fragment>`)
 }
 return mat
}

// The same model supplies both the WebGL view and the Blender export.
export function dining(scene,mat,pal,glass){
 hallLight(mat)
 const shell=batch(scene,mat,pal,'KJ15 | 单层门厅与侧窗')
 const fixtures=batch(scene,mat,pal,'KJ15 | 流理台、灯管与风扇')
 const seats=batch(scene,mat,pal,'KJ15 | 绿面长桌与黄凳')
 const tile=batch(scene,mat,pal,'KJ15 | 米色防滑地砖')
 const glazing=batch(scene,glass,pal,'KJ15 | 百叶下玻璃')
 let g=shell
 let location=point
 function block(x,y,z,w,d,h,key,color,style,ao=1){
  g.use(key,style,color,ao)
  const v=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>location(x+i*w/2,y+j*d/2,z))
  const high=v.map(([x,y])=>[x,y,z+h])
  g.quad(...high)
  g.quad(v[3],v[2],v[1],v[0],.79)
  for(let j=0;j<4;j++){const i=(j+1)%4;g.quad(v[j],v[i],high[i],high[j])}
 }
 function rod(p,q,r,key,color,n=8){
  g.use(key,null,color);g.shaft(point(...p),point(...q),r,r,n)
 }
 const cream=(x,y,z,w,d,h)=>block(x,y,z,w,d,h,'paint','#f0eee5')
 const frame=(x,y,z,w,d,h)=>block(x,y,z,w,d,h,'frame','#252931')
 const steel=(x,y,z,w,d,h)=>block(x,y,z,w,d,h,'steel','#969893',76)
 // The two corners are part of the masonry. Trace a single continuous wall
 // around each window, including the jamb, sill, head and full-depth return.
 function corner(k){
  const face=48.135,back=48.584,base=.178,top=4.145
  const jamb=2.708,left=3.653,right=5.937,end=6.802,reveal=6.159
  const endY=52.087,sill=1.215,head=3.014
  const p=(x,y,z)=>point(k*x,y,z)
  const panel=(x,y,u,v,z,h)=>shell.quad(p(x,y,z),p(u,v,z),p(u,v,h),p(x,y,h))
  const cap=(x,u,y,v,z)=>shell.quad(p(x,y,z),p(u,y,z),p(u,v,z),p(x,v,z))
  shell.use('brick',0,'#87442f')
  panel(jamb,face,left,face,base,top)
  panel(left,face,right,face,base,sill)
  panel(left,face,right,face,head,top)
  panel(right,face,end,face,base,top)
  panel(end,face,end,endY,base,top)
  panel(end,endY,reveal,endY,base,top)
  panel(reveal,endY,reveal,back,base,top)
  panel(jamb,back,jamb,face,base,top)
  for(const x of [left,right])panel(x,face,x,back,sill,head)
  cap(left,right,face,back,head)
  cap(left,right,face,back,sill)
  for(const z of [base,top]){
   cap(jamb,end,face,back,z)
   cap(reveal,end,back,endY,z)
  }
  // A shallow brick fascia meets the existing second-floor parapet.
  const depth=x=>Math.sqrt(47.79**2-x*x)
  panel(jamb,depth(jamb),end,depth(end),3.386,top)
  panel(end,depth(end),end,face,3.386,top)
  panel(jamb,face,jamb,depth(jamb),3.386,top)
  shell.quad(p(jamb,depth(jamb),3.386),p(end,depth(end),3.386),p(end,face,3.386),p(jamb,face,3.386))
  shell.use('paint',0,'#eceae2')
  panel(jamb,back,left,back,base,top)
  panel(left,back,right,back,base,sill)
  panel(left,back,right,back,head,top)
  panel(right,back,reveal,back,base,top)
 }
 const Y=entryY
 cream(0,Y+.207,3.005,12.54,.165,1.232)
 cream(0,50.28,4.105,12.55,4.3,.124)
 for(const k of [-1,1]){
  const x=k*4.795
  corner(k)
  cream(k*6.149,50.275,.187,.078,3.796,4.045)
  cream(k*6.01,51.75,.18,.088,.86,4.045)
  cream(k*6.321,52.113,.18,.678,.094,4.045)
  cream(k*3.195,Y+.251,.31,.974,.09,2.744)
  cream(k*6.07,Y+.251,.31,.394,.09,2.744)
  cream(x,Y+.253,.31,2.46,.087,.936)
  cream(k*2.731,Y+.151,.4,.064,.31,2.617)
  block(k*3.198,Y+.304,.403,1.011,.025,.981,'wall_tile','#e3dfd8')
  block(k*6.091,50.217,.25,.032,3.805,1.128,'wall_tile','#dedbd6')
  block(k*3.207,Y+.322,.407,1.01,.034,.076,'granite','#68645f',0)
  // Four sliding lights, dark louvres above and a stainless trough below.
  for(let j=-2;j<=2;j++){
   const f=x+j*.571
   frame(f,Y+.068,1.185,.04,.138,1.84)
  }
  for(const z of [1.2,2.541,3.005])frame(x,Y+.075,z,2.34,.144,.052)
  for(let i=0;i<9;i++)frame(x,Y+.096,2.59+i*.047,2.3,.096,.036)
  glazing.use('window',0,'#cfdadd')
  glazing.quad(point(x-1.142,Y+.053,1.22),point(x+1.142,Y+.053,1.22),point(x+1.142,Y+.053,2.545),point(x-1.142,Y+.053,2.545))
 }
 // Slightly graded infill joins the existing dining slab without an extra step.
 const tileRow=(y0,y1,x0,x1,offset)=>{
  const at=(x,y)=>point(x,y,floorAt(y)+offset)
  tile.quad(at(x0,y0),at(x1,y0),at(x1,y1),at(x0,y1))
 }
 for(const [from,to,count] of [[Y+.059,levelEnd,2],[levelEnd,gradeEnd,8],[gradeEnd,62.1,12]]){
  tile.use('honey',0,'#857b68')
  tileRow(from,to,-wing,wing,-.002)
  const d=(to-from)/count,w=wing/10
  for(let j=0;j<count;j++)for(let i=-10;i<10;i++){
   const base=['#bea982','#c1ab88','#bda784','#c1ac88','#bca885'][(i*17+j*37+200)%5]
   tile.use('honey',71,base,.97-.12*(Math.abs(i+.5)>9))
   tileRow(from+j*d+.0018,from+(j+1)*d-.0018,i*w+.0018,(i+1)*w-.0018,0)
  }
 }
 shell.add(true);tile.add(false)
 const details=new T.Group()
 details.name='KJ15 | 饭堂近景'
 scene.add(details)
 if(typeof document!=='undefined')floorShadows(details)
 const windowMesh=glazing.add(false)
 windowMesh.renderOrder=2
 g=fixtures
 for(const k of [-1,1]){
  const x=k*4.795,y=48.859
  steel(x,y,1.078,2.58,.555,.046)
  steel(x,y-.246,1.114,2.583,.057,.203)
  steel(x,y+.253,1.087,2.59,.042,.108)
  steel(x,y+.241,1.186,2.602,.078,.019)
  steel(x,y-.24,1.314,2.592,.085,.016)
  block(x,y+.263,1.084,2.58,.031,.024,'black','#49463f')
  for(const u of [-1.24,0,1.24]){
   steel(x+u,y,1.08,.052,.546,.119)
   for(const v of [-.188,.188])steel(x+u,y+v,.409,.052,.055,.675)
  }
  for(let i=-2;i<=2;i++){
   const u=x+i*.493
   rod([u,y-.178,1.208],[u,y-.178,1.433],.017,'chrome')
   rod([u,y-.178,1.419],[u,y+.015,1.419],.017,'chrome')
   rod([u,y+.012,1.418],[u,y+.012,1.346],.017,'chrome')
   block(u,y-.174,1.421,.071,.058,.022,'pool','#345d7e',0)
   block(u,y-.211,1.183,.32,.022,.077,'paint',i%2?'#f5f1d9':'#344d68')
   block(u,y-.211,1.228,.095,.028,.038,'paint','#f3ead7')
   block(u,y-.139,1.225,.299,.025,.069,'paint',i%2?'#193560':'#d5dcd2')
   for(let j=0;j<2;j++)block(u,y-.125,1.239+j*.027,.235,.005,.008,'paint',i%2?'#cadbea':'#244177')
   block(u+.017,y-.163,1.454,.029,.105,.014,'steel','#c1c0b8',76)
   rod([u,y+.035,1.123],[u,y+.035,1.129],.034,'ironwork','#3d403e',12)
   rod([u,y+.035,1.129],[u,y+.035,1.131],.025,'black','#1a1d1a',12)
  }
  for(const u of [-.842,.842]){
   rod([x+u,y,.412],[x+u,y,1.087],.029,'steel')
   rod([x+u,y,.522],[x+u,y-.249,.522],.03,'steel')
  }
  // Green ceiling fans and linear surface-mounted lamps.
  const fx=k*4.42,fy=50.17
  rod([fx,fy,3.234],[fx,fy,4.136],.012,'ironwork','#2d5141')
  rod([fx,fy,3.191],[fx,fy,3.289],.09,'steel','#286447',12)
  for(let n=0;n<3;n++){
   const t=n*Math.PI*2/3+k*.867
   const v=(w,d,z)=>point(fx+w*Math.cos(t)-d*Math.sin(t),fy+w*Math.sin(t)+d*Math.cos(t),z)
   fixtures.use('steel',0,'#366348')
   fixtures.quad(v(.036,-.022,3.216),v(.746,-.044,3.228),v(.746,.069,3.209),v(.036,.022,3.216))
  }
 }
 // Plumbing, conduit, switch bank, and the exit marker on the inside face only.
 rod([-6.12,Y+.361,3.714],[6.12,Y+.361,3.714],.022,'ironwork','#594f44')
 rod([-6.12,Y+.351,3.645],[6.12,Y+.351,3.645],.015,'paint','#d3c7b4')
 rod([2.8,Y+.365,3.62],[2.8,Y+.365,.428],.018,'paint','#c1b9a3')
 rod([-6.08,51.57,3.77],[6.08,51.57,3.77],.054,'paint','#862f22',12)
 for(const x of [-4.91,-1.65,1.65,4.91]){
  rod([x,51.57,3.764],[x,51.57,4.14],.013,'ironwork','#403632')
  cream(x,50.08,4.028,1.24,.11,.084)
  block(x,50.08,4.006,1.193,.083,.037,'cool','#eff8ff',5)
 }
 for(const x of [-3.19,3.19]){
  cream(x,50.358,3.827,.257,3.836,.28)
  cream(x,Y+.339,1.445,.221,.06,.161)
  for(let i=-1;i<=1;i++)block(x+.065*i,Y+.384,1.49,.052,.029,.066,'paint','#d5cbbb')
 }
 frame(0,Y+.323,3.047,.324,.074,.162)
 block(0,Y+.369,3.061,.273,.028,.121,'cool','#30b566',5)
 cream(.018,Y+.39,3.081,.065,.024,.079)
 for(const k of [-1,1]){
  cream(k*.093,Y+.389,3.109,.067,.02,.015)
  block(k*.111,Y+.39,3.096,.024,.02,.042,'cool','#c8f2cb',5)
 }
 // Existing interior column with a monitor, a red riser and a porcelain dado.
 const cx=-3,cy=55.173
 rod([cx+.457,cy,3.699],[cx+.457,cy,.196],.056,'paint','#872e22',12)
 rod([cx+.457,cy,3.699],[cx+.457,51.57,3.77],.057,'paint','#852e22',12)
 frame(cx-.358,cy+.445,1.839,.638,.086,.446)
 block(cx-.358,cy+.493,1.863,.603,.018,.407,'window','#0c141b',0)
 block(cx-.117,cy+.437,1.019,.324,.052,.224,'paint','#d7d2c0')
 for(let u=0;u<4;u++)for(let q=0;q<2;q++)cream(cx-.223+u*.071,cy+.467,1.054+q*.084,.058,.034,.067)
 // This tiled column and screen flank the camera in the interior panorama.
 const col=(u,v,z)=>point(-7.113+c*u+s*v,56.228-s*u+c*v,z)
 function post(u,v,z,w,d,h,key,tint,kind){
  const at=(i,j,k)=>col(u+i*w/2,v+j*d/2,z+k*h)
  const ring=[[-1,-1],[1,-1],[1,1],[-1,1]]
  g.use(key,kind,tint)
  for(let j=0;j<4;j++){
   const p=ring[j],q=ring[(j+1)%4]
   g.quad(at(...p,0),at(...q,0),at(...q,1),at(...p,1))
  }
  g.quad(...ring.map(p=>at(...p,1)))
 }
 post(0,0,.18,.56,.56,4.04,'paint','#eeeae4')
 post(0,0,.18,.586,.586,1.34,'wall_tile','#f2f0e9')
  for(const z of [.48,.78,1.08,1.38])post(0,0,z,.587,.587,.0026,'paint','#c8c4bb')
 post(.041,.291,1.527,.233,.038,.206,'paint','#d8d2bf')
 for(let i=0;i<3;i++)for(let j=0;j<2;j++)post(i*.067-.026,.314,1.55+j*.083,.057,.025,.073,'paint','#f0ecd6')
 post(.306,-.098,1.919,.103,.665,.553,'frame','#151b1e')
 post(.36,-.098,1.95,.011,.597,.487,'window','#111823',0)
 post(-.289,.009,1.496,.041,.198,.131,'paint','#d9cfb9')
 post(-.281,.016,1.98,.032,.408,.815,'paint','#e4c558')
 // Wall fittings beside the outer sidelights.
 frame(-3.243,48.748,2.152,.237,.075,.214)
 for(let j=0;j<6;j++)block(-3.243,48.79,2.176+j*.03,.21,.014,.009,'cool','#5263a1',5)
 block(-3.241,48.733,2.608,.226,.092,.118,'paint','#d9d5ba')
 for(const u of [-3.31,-3.18])rod([u,48.73,2.748],[u,48.815,2.748],.044,'steel')
 block(-3.236,48.728,1.991,.222,.037,.094,'paint','#d9b76b')
 rod([-3.523,48.727,.412],[-3.523,48.727,3.724],.013,'ironwork','#6a6255')
 for(const k of [-1,1]){
  // Cream tiled sill and a dark strip under the steel sink.
  block(k*4.794,48.674,.412,2.401,.099,.683,'wall_tile','#dbd9cd')
  block(k*4.794,48.722,.418,2.404,.028,.083,'granite','#5b5851',0)
 }
 // A small red safety cabinet and a freestanding directory beside the left return.
 block(3.303,48.829,.418,.476,.292,1.44,'red','#9d281b',0)
 block(3.303,48.982,.519,.416,.032,1.198,'red','#b33122',0)
 block(3.155,49.009,1.062,.025,.041,.146,'chrome','#b59b68')
 block(3.741,49.127,.449,.438,.074,.772,'brass','#a68350')
 block(3.741,49.176,.472,.398,.012,.721,'paint','#e9e5dd')
 for(const u of [3.574,3.904])rod([u,49.133,1.18],[u,49.493,.424],.013,'brass')
 // Short ceiling beams extend from the original frame to the outer wall.
 for(const x of [-4.91,-1.65,1.65,4.91]){
  cream(x,53.826,3.839,3.28,.216,.34)
  cream(x,53.371,4.062,1.443,.123,.105)
  block(x,53.371,4.023,1.402,.095,.045,'cool','#f5f8ff',5)
 }
 for(const k of [-1,1]){
  rod([k*4.59,51.57,3.72],[k*4.59,51.57,4.188],.019,'paint','#711e18')
  rod([k*4.59,51.563,3.765],[k*4.59,55.72,3.765],.046,'paint','#892d21')
 }
 signs(details,col)
 details.add(fixtures.add(true))
 g=seats
 for(const [x,y] of tables){
  const z=floorAt(y)
  location=(u,v,h)=>point(x+(u-x)*tx-(v-y)*ty,y+(u-x)*ty+(v-y)*tx,h)
  // A narrow bevel catches the strip lights even on a grazing view.
  function board(v,h,l,w,d,key,tint,style){
   const edge=.009
   block(x,v,h,l,w,d-edge,key,tint,style)
   const rim=(size,top)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>
    location(x+i*(l*.5-size),v+j*(w*.5-size),top))
   const lo=rim(0,h+d-edge),hi=rim(edge,h+d)
   seats.quad(...hi)
   for(let j=0;j<4;j++){
    const i=(j+1)%4
    seats.quad(lo[j],lo[i],hi[i],hi[j],1.14)
   }
  }
  board(y,z+.729,2.343,.612,.061,'dining','#1b6039',72)
  for(const side of [-1,1]){
   board(y+side*.546,z+.436,2.32,.248,.049,'benchgold','#dbab37',73)
   block(x+side*.893,y,z+.188,.053,1.129,.055,'black','#202320')
   for(const q of [-1,1])block(x+side*.893,y+q*.541,z-.062,.055,.058,.519,'black','#1f2421')
   block(x+side*.893,y,z-.046,.06,.064,.794,'black','#22251f')
  }
  block(x,y,z+.654,2.18,.058,.075,'black','#202320')
  for(const k of [-1,1]){
   seats.use('paint',0,'#e4e36e')
   seats.quad(location(x-.065,y,z+.887),location(x+.065,y,z+.887),location(x+.065,y+k*.041,z+.792),location(x-.065,y+k*.041,z+.792))
   seats.use('paint',0,'#888b36')
   seats.quad(location(x-.024,y+k*.015,z+.856),location(x+.024,y+k*.015,z+.856),location(x+.024,y+k*.032,z+.815),location(x-.024,y+k*.032,z+.815))
  }
 }
 details.add(seats.add(true))
 return details
}
// Ground the furniture without another shadow-map pass. Rebuild once from
// the same list that lays out the tops and the supports.
function floorShadows(scene){
 const n=512,scale=n/16,raw=new Uint8Array(n*n).fill(255)
 function shade(x,y,w,h,f,blur,co=1,si=0){
  const radius=Math.hypot(w,h)+blur
  const bound=u=>Math.min(n,Math.max(0,Math.floor(scale*u)))
  for(let j=bound(y-47-radius);j<bound(y-47+radius);j++){
   for(let i=bound(x+8-radius);i<bound(x+8+radius);i++){
    const a=(i+.5)/scale-8-x,b=(j+.5)/scale+47-y
    const u=Math.max(0,Math.abs(co*a+si*b)-w),v=Math.max(0,Math.abs(co*b-si*a)-h)
    const fall=Math.max(0,1-(u*u+v*v)/(blur*blur))
    raw[j*n+i]*=1-f*fall*fall
   }
  }
 }
 for(const [x,y] of tables){
  shade(x,y,1.07,.52,.48,.61,tx,ty)
  for(const u of [-.893,.893]){
   for(const v of [-.541,0,.541])shade(x+u*tx-v*ty,y+u*ty+v*tx,.031,.027,.58,.145,tx,ty)
  }
 }
 for(const k of [-1,1]){
  shade(k*4.8,48.81,1.21,.32,.58,.46)
  shade(k*6.22,50.33,.18,1.91,.51,.43)
 }
 shade(-3,55.173,.39,.39,.79,.56,c,-s)
 shade(-7.113,56.228,.31,.31,.84,.54,c,-s)
 // A separate three-strip decal keeps the main WebGL shader within its
 // texture-unit budget on phones and integrated GPUs.
 const pixels=new Uint8Array(n*n*4)
 for(let i=0;i<raw.length;i++)pixels[4*i+3]=255-raw[i]
 const map=new T.DataTexture(pixels,n,n)
 map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true
 const xyz=[],uv=[],indices=[]
 for(const v of [entryY+.09,levelEnd,gradeEnd,62.04]){
  for(const u of [-wing,wing]){
   xyz.push(...point(u,v,floorAt(v)+.0025))
   uv.push((u+8)/16,(v-47)/16)
  }
 }
 for(const i of [0,2,4])indices.push(i,i+1,i+2,i+2,i+1,i+3)
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geo.setIndex(indices)
 const shadow=new T.Mesh(geo,new T.MeshBasicMaterial({map,transparent:true,opacity:.81,depthWrite:false,toneMapped:false}))
 shadow.name='KJ15 | 餐桌与墙脚接触阴影'
 shadow.renderOrder=1
 scene.add(shadow)
}
// Daylight through the glazing and broad, rough reflections of those openings.
// Reuses the campus material so the sun, room lights, fog and weather stay in sync.
function hallLight(mat){
 const compile=mat.onBeforeCompile
 mat.onBeforeCompile=function(shader,renderer){
  compile.call(this,shader,renderer)
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec2 axis=vec2(${c},${s});
   vec2 inward=vec2(-axis.y,axis.x);
   vec2 hall=vec2(dot(campusPoint.xy,axis),dot(campusPoint.xy,inward));
   float indoorView=smoothstep(48.35,49.95,dot(cameraPosition.xy,inward))*
    (1.-smoothstep(6.35,8.8,abs(dot(cameraPosition.xy,axis))))*(1.-smoothstep(3.2,4.25,cameraPosition.z));
   if(hall.y>48.38 && hall.y<64. && abs(hall.x)<8.8 && campusPoint.z<4.24){
    float fromGlass=max(0.,hall.y-48.39);
    float room=smoothstep(48.38,48.66,hall.y)*(1.-smoothstep(60.,64.,hall.y))*(1.-smoothstep(6.1,8.8,abs(hall.x)));
    float rear=.62+.38*exp(-.19*fromGlass);
    float ceiling=1.-smoothstep(3.25,4.19,campusPoint.z);
    float dim=1.-night*.6;
    float joint=1.-smoothstep(.06,.49,min(fromGlass,abs(4.12-campusPoint.z)));
    outgoingLight*=1.-.245*joint*room;
    outgoingLight+=room*diffuseColor.rgb*vec3(.28,.298,.32)*rear*dim*(.49+.51*ceiling)*(.26+.74*indoorView);
    if(style==76.){
     float h=campusPoint.z;
     float metal=.28+.49*smoothstep(1.087,1.173,h)+.14*cos(h*67.+5.*front.z);
     float tap=pow(abs(dot(front,vec3(.58,.24,.777))),6.);
     float stripe=pow(.5+.5*cos(11.*hall.x+5.*viewRay.x),8.);
     outgoingLight=dim*(outgoingLight*.34+vec3(.73,.79,.85)*(metal*.32+tap*.41+stripe*.095));
    }
    if(style==5.)outgoingLight+=diffuseColor.rgb*1.4;
    bool floorTile=style==71.||(style==15.&&campusPoint.z<.44&&n.z>.9);
    if(floorTile||style==72.||style==73.){
     float wood=floorTile?0.:1.;
     vec2 r=vec2(dot(viewRay.xy,axis),dot(viewRay.xy,inward));
     float reach=fromGlass/max(.15,r.y);
     vec2 hit=vec2(hall.x-r.x*reach,campusPoint.z+abs(viewRay.z)*reach);
     float smear=mix(.45,.11,wood)+reach*.015;
     float border=1.-smoothstep(2.66-smear,2.66+smear,abs(hit.x));
     float sideWin=(1.-smoothstep(1.14-smear,1.14+smear,abs(abs(hit.x)-4.795)))*smoothstep(1.19-smear,1.19+smear,hit.y);
     float pane=(border+sideWin)*(1.-smoothstep(2.64-smear,3.02+smear,hit.y))*smoothstep(.01,.55,r.y);
     float frame=abs(fract(hit.x/1.26)-.5)*1.26;
     pane*=.74+.26*smoothstep(.005,smear,frame);
     float gloss=pow(1.-clamp(abs(viewRay.z),0.,1.),3.);
     float skyGain=(.27+.73*indoorView)*(1.-.96*night);
     float visibility=smoothstep(.91,.985,n.z);
     if(floorTile){
      outgoingLight*=vec3(.91,.872,.77)*(.75+.25*smoothstep(.03,.55,fromGlass));
     }else{
      outgoingLight*=mix(.52,1.,n.z);
      outgoingLight+=smoothstep(.55,.69,n.z)*(1.-smoothstep(.73,.86,n.z))*.135*dim;
     }
     float soft=visibility*(.62+.27*grain+.23*patina8(hall*12.));
     outgoingLight+=vec3(.91,.96,1.)*pane*skyGain*soft*mix(.56,.58,wood)*(.26+gloss);
     float tube=(1.-smoothstep(.32,.86,abs(mod(hall.x+1.25,2.58)-1.29)))*(1.-smoothstep(.02,.27,abs(mod(hall.y+1.32,3.36)-1.68)));
     outgoingLight+=vec3(.045,.046,.047)*tube*soft*wood;
    }
   }else if(indoorView>.01 && hall.y<48.4){
    float backlight=(1.-night)*indoorView*(1.-smoothstep(48.12,48.4,hall.y));
    outgoingLight=outgoingLight*(1.+2.15*backlight)+vec3(.128,.139,.119)*backlight;
   }
   if(hall.y>44.&&hall.y<78.&&abs(hall.x)<28.&&campusPoint.z>7.&&n.z>.63){
    float weathering=patina8(campusPoint.xy*.36);
    float run=patina8(vec2(hall.x*.7,hall.y*.21));
    outgoingLight*=.75+.24*weathering+.13*run;
    if(tex==5.)outgoingLight*=.85+.27*grain;
   }
   if(style==80.){
    vec2 p=campusPoint.xy;
    float wear=patina8(p*.79);
    outgoingLight*=(.78+.34*wear+.14*patina8(p*9.))*(1.+.35*grit(p,103.)+.25*grit(p,42.));
   }
   if(style==74.||style==75.||(style>=77.&&style<=79.)){
    vec2 d=campusPoint.xy-vec2(0.,7.);
    float radius=length(d);
    vec2 along=inward;
    if(style==77.)along=vec2(-${Math.sin(leftAngle)},${Math.cos(leftAngle)});
    if(style==78.)along=vec2(${Math.sin(rightAngle)},${Math.cos(rightAngle)});
    if(style==79.)along=vec2(axis.y,axis.x);
    float ring=${innerLine};
    float row=(min(radius,ring)-${lip})*${17/course}+max(radius-ring,0.)*${18/roadCourse}+.5;
    vec2 field=vec2(dot(vec2(along.y,-along.x),d)*4.6,row);
    if(style==74.)field=vec2(atan(d.x,d.y)*floor(radius*3.8)*.31831,radius*5.);
    if(style==75.)field=vec2(atan(d.x,d.y)*floor(radius*9.34)*.5,radius*9.34);
    vec2 fw=max(fwidth(field),vec2(.0001));
    if(style==75.)fw.x=length(fwidth(d))*4.67;
    field.x+=.5*mod(floor(field.y),2.);
    vec2 edge=.5-abs(fract(field)-.5);
    vec2 halfGap=vec2(.015,.029);
    vec2 seam=1.-smoothstep(max(vec2(0.),halfGap-.5*fw),halfGap+.5*fw,edge);
    seam*=min(vec2(1.),2.*halfGap/fw)*(1.-smoothstep(vec2(.29),vec2(.98),fw));
    float mask=1.-smoothstep(.21,1.2,max(fw.x,fw.y));
    float age=patina8(campusPoint.xy*.73);
    float slab=fleck(floor(field));
    outgoingLight*=(.79+.31*age+.08*patina8(campusPoint.xy*7.)+.29*mask*(slab-.5))*(1.-.47*max(seam.x,seam.y));
    outgoingLight*=1.+.29*grit(campusPoint.xy,103.)+.23*grit(campusPoint.xy,42.);
   }
   #include <opaque_fragment>`)
 }
}

// One small locally drawn atlas. No panorama pixels or personal photos are embedded.
function signs(scene,col){
 const vertices=[],uv=[],idx=[]
 function plane(a,b,c,d,x,y,w,h){
  const n=vertices.length/3
  vertices.push(...a,...b,...c,...d)
  const u=x/1024,U=(x+w)/1024,v=1-(y+h)/1024,V=1-y/1024
  uv.push(u,v,U,v,U,V,u,V)
  idx.push(n,n+1,n+2,n,n+2,n+3)
 }
 const poster=(left,right,z0,z1,region,v)=>plane(col(left,v,z0),col(right,v,z0),col(right,v,z1),col(left,v,z1),...region)
 poster(.239,-.239,1.896,3.177,[0,0,380,1024],.29)
 poster(.235,-.155,.757,.902,[399,0,599,212],.302)
 plane(col(-.311,.204,2.0),col(-.311,-.204,2.0),col(-.311,-.204,2.777),col(-.311,.204,2.777),408,247,319,623)
 plane(point(.154,48.767,3.052),point(-.154,48.767,3.052),point(-.154,48.767,3.188),point(.154,48.767,3.188),399,0,599,212)
 plane(point(3.468,49.009,1.11),point(3.175,49.009,1.11),point(3.175,49.009,1.502),point(3.468,49.009,1.502),742,254,261,355)
 let map=null
 if(typeof document!=='undefined'){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1024
  const g=canvas.getContext('2d')
  function rect(x,y,w,h,fill){g.fillStyle=fill;g.fillRect(x,y,w,h)}
  function word(t,x,y,px,color,bold='bold'){
   g.font=bold+' '+px+'px "Microsoft YaHei",sans-serif'
   g.textAlign='center';g.fillStyle=color;g.fillText(t,x,y)
  }
  rect(0,0,1024,1024,'#f1ecd9')
  rect(0,0,380,1024,'#1d538f');rect(21,27,338,937,'#faf6e9')
  word('文明就餐',190,145,58,'#262931')
  word('【饭后六不急】',190,231,39,'#7d3023')
  ;['不急于洗澡','不急于上床','不急于散步','不急于饮茶','不急于吃水果','不急于松裤带'].forEach((t,i)=>word(t,190,302+i*61,37,'#284267'))
  rect(21,802,338,162,'#7ea355')
  for(const [x,y,r,tone] of [[91,791,69,'#63923a'],[252,750,82,'#b3c14e'],[165,787,88,'#ca5033'],[264,854,69,'#90241c'],[122,870,67,'#9cbd51']]){
   const grad=g.createRadialGradient(x-.39*r,y-.42*r,3,x,y,r)
   grad.addColorStop(0,'#fff5bb');grad.addColorStop(.43,tone);grad.addColorStop(1,'#46441f')
   g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=grad;g.fill()
  }
  word('合理膳食　健康生活',190,993,17,'#f4f4ef')
  rect(399,0,599,212,'#050f09');word('安全出口',579,115,55,'#b5ef82')
  word('EXIT',579,163,34,'#b5ef82');word('➜',866,169,170,'#b5ef82')
  rect(406,245,323,630,'#dec039');rect(421,270,293,388,'#fff0aa')
  word('文明餐桌',568,434,47,'#903a22')
  word('厉行节约',568,525,47,'#903a22')
  word('珍惜粮食',568,784,38,'#764a1b')
  rect(738,250,272,370,'#ac3529');word('消火栓',873,406,65,'#fff5dd')
  word('火警 119',873,486,39,'#fff5dd')
  map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geo.setIndex(idx);geo.computeVertexNormals()
 const m=new T.Mesh(geo,new T.MeshBasicMaterial({map,color:0xcacac4,side:T.DoubleSide}))
 m.name='KJ15 | 室内标识';m.userData.print=true
 scene.add(m)
}

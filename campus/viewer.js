import * as T from './three.module.js'
import {route as square,south,north,gallery,upper,west,east,garden,staffWay,hall,exit,fromGate,gym,teaching,bridgeA,bridgeB,bridgeC,terrace,circuit,backstage} from './routes.js?rev=796d2ddf'
import {world} from './walk.js?rev=796d2ddf'
const $=id=>document.getElementById(id)
const keys=new Set()
const V=T.Vector3
T.Object3D.DEFAULT_UP.set(0,0,1)
const source=async(name,type='json')=>{
 const response=await fetch(name,{cache:'no-cache'})
 if(!response.ok)throw Error(name+' '+response.status)
 return response[type]()
}
async function unpackMesh(){
 const r=await fetch('./mesh.bin?rev=796d2ddf')
 if(!r.ok)throw Error('模型读取失败 '+r.status)
 const buf=await r.arrayBuffer()
 if(new Uint8Array(buf)[0]!==31)return buf
 if(typeof DecompressionStream==='undefined')throw Error('请使用新版浏览器打开三维校园')
 return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
async function start(){
 const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFShadowMap
 renderer.shadowMap.autoUpdate=false
 const canvas=renderer.domElement
 document.body.prepend(canvas)
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(55,1,.12,1350),pos=cam.position
 const hemi=new T.HemisphereLight(0xf3f7ff,0xe6ddce,1.57)
 const sun=new T.DirectionalLight(0xffefda,2.4)
 sun.castShadow=true
 sun.shadow.mapSize.set(2048,2048)
 sun.shadow.normalBias=.045
 sun.shadow.bias=-.00012
 scene.add(hemi,sun,sun.target)
 scene.fog=new T.FogExp2(0xd3e3ec,.0023)
 const [data,bin]=await Promise.all([source('world.json?rev=796d2ddf'),unpackMesh()])
 const physics=world(data)
 $('progress').textContent='正在构建连廊、窗格和梁柱…'
 const loader=new T.TextureLoader()
 const maps=await Promise.all(data.textures.map(n=>loader.loadAsync(n+'.jpg')))
 const size=512,texels=new Uint8Array(size*size*maps.length)
 const c=document.createElement('canvas')
 c.width=c.height=size
 const ctx=c.getContext('2d',{willReadFrequently:true})
 maps.forEach((m,i)=>{
  ctx.drawImage(m.image,0,0,size,size)
  const rgba=ctx.getImageData(0,0,size,size).data
  for(let j=0;j<size*size;j++)texels[j+i*size*size]=Math.min(255,110*Math.pow((rgba[4*j]*.25+rgba[4*j+1]*.65+rgba[4*j+2]*.1)/255,2.2)/data.means[i])
  m.dispose()
 })
 const atlas=new T.DataArrayTexture(texels,size,size,maps.length)
 atlas.format=T.RedFormat
 atlas.wrapS=atlas.wrapT=T.RepeatWrapping
 atlas.minFilter=T.LinearMipMapLinearFilter
 atlas.magFilter=T.LinearFilter
 atlas.generateMipmaps=true
 atlas.needsUpdate=true
 // Soft contact shadows for the covered courts and refectory, in ground-plane metres.
 const mask=document.createElement('canvas')
 mask.width=mask.height=1024
 const pen=mask.getContext('2d')
 pen.fillStyle='#fff';pen.fillRect(0,0,1024,1024)
 pen.fillStyle='#999';pen.shadowBlur=8;pen.shadowColor='#000b'
 for(const [x,y,z,w,d,h,a] of data.solid){
  if(z>1||z+h<.25||x< -134||x> -6||y< -14||y>90)continue
  pen.setTransform(8,0,0,8,8*(x+134),8*(y+14))
  pen.rotate(a);pen.fillRect(-w/2,-d/2,w,d)
 }
 const contact=new T.CanvasTexture(mask)
 contact.flipY=false
 const night={value:0},snow={value:0}
 const material=new T.MeshStandardMaterial({flatShading:true,side:T.DoubleSide,vertexColors:true,roughness:.86})
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{atlas:{value:atlas},contact:{value:contact},night,snow})
  const coord='varying vec3 campusPoint;\n'
  shader.vertexShader=coord+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
   campusPoint=(modelMatrix*vec4(position,1.)).xyz;`)
  shader.fragmentShader=coord+'uniform sampler2D contact;\n'+shader.fragmentShader
  shader.vertexShader='attribute vec4 info; varying vec4 tag; varying vec3 gridPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
  tag=info; gridPos=position;`)
  shader.fragmentShader='uniform highp sampler2DArray atlas; uniform float night,snow; varying vec4 tag; varying vec3 gridPos;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   vec3 n=abs(normalize(cross(dFdx(gridPos),dFdy(gridPos))));
   float style=round(tag.w);
   if(tag.x>-.5){
    vec2 uv=n.z>max(n.x,n.y)?gridPos.xy:(n.y>n.x?gridPos.xz:gridPos.yz);
    float detail=texture(atlas,vec3(uv/tag.y,round(tag.x))).r*2.318;
    diffuseColor.rgb*=mix(1.,clamp(detail,.42,1.7),tag.z*.78);
   }
   if(style==1. || style==11.) discard;
   if(style==15. && n.z>.9){
    vec2 p=campusPoint.xy;
    vec2 tile=gridPos.xy/.6;
    vec2 aa=max(fwidth(tile),vec2(.0002));
    vec2 seam=abs(fract(tile+.5)-.5);
    vec2 lines=1.-smoothstep(vec2(.003),vec2(.003)+aa,seam);
    lines*=min(vec2(1.),.009/aa);
    diffuseColor.rgb*=1.-.23*max(lines.x,lines.y);
    if(campusPoint.z<1.){
     float shade=texture2D(contact,(p+vec2(134.,14.))/128.).r;
     float edge=p.y<20.?abs(p.y-4.92)/12.85:0.;
     float bounce=pow(clamp(edge,0.,1.),3.)*(1.-night);
     diffuseColor.rgb*=shade;
     totalEmissiveRadiance+=diffuseColor.rgb*(.046+.52*bounce);
    }
   }
   if(style==9.){
    float wave=gridPos.y*13.+sin(4.1*gridPos.x+gridPos.y)+.67*sin(gridPos.x*7.-gridPos.y*1.8);
    float ripple=(.026*sin(wave)+.016*sin(wave*2.24+gridPos.x*.66))*(1.-smoothstep(.36,2.,fwidth(wave)));
    float glare=1.-abs(dot(normalize(vViewPosition),normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)))));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.63,.72),clamp(.05+.34*glare+ripple,.01,.52));
   }
   if(style==2. || style==6.){
    float glare=pow(1.-abs(dot(normalize(vViewPosition),normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))))),3.);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.48,.67,.82),glare*.64);
    totalEmissiveRadiance+=night*vec3(.84,.63,.32)*step(.51,fract(sin(dot(floor(gridPos/vec3(4.,4.,3.9)),vec3(1.3,2.9,5.7)))*32.));
   }
   if(style==4.||style==5.||style==10.)totalEmissiveRadiance+=diffuseColor.rgb*(.62+night*1.8);
   if(style==7.)diffuseColor.rgb*=.83+.08*sin(8.*gridPos.z+gridPos.x*8.)+.09*sin(14.*gridPos.y+gridPos.x*11.);
   if(snow>.0 && (style==7.||style==14.||tag.x==4.||tag.x==5.))diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.91,.98),snow*n.z);
  `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   if(style==15.)roughnessFactor=.28;
   if(style==9.)roughnessFactor=.12;`)
 }
 const palette=Object.values(data.palette).map(([hex,t,scale,k,r,m,style])=>[...new T.Color('#'+hex).toArray(),t,scale,k,style])
 const towerGlass=new T.MeshStandardMaterial({color:0x315d71,transparent:true,opacity:.48,depthWrite:false,side:T.DoubleSide,roughness:.16,metalness:.18});
 const groups=[]
 const matrix=new T.Matrix4()
 for(const [name,off,count,len,instances] of data.meshes){
  const isTowerGlass=name.includes("透明梯塔玻璃");
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(new Float32Array(bin,off,count*3),3))
  const index=new Uint32Array(bin,off+count*12,len),ids=new Uint8Array(bin,off+count*12+len*4,count)
  const colors=new Uint8Array(count*3),tags=new Float32Array(count*4)
  for(let i=0;i<count;i++){
   const p=palette[ids[i]]
   for(let k=0;k<3;k++)colors[i*3+k]=Math.round(p[k]*255)
   for(let k=0;k<4;k++)tags[i*4+k]=p[k+3]
  }
  // Omit clear panes and fine net fabric from depth and shadow passes.
  let end=0
  for(let i=0;i<len;i+=3){
   const style=palette[ids[index[i]]][6]
   if(!isTowerGlass&&(style===1||style===11))continue
   index[end++]=index[i];index[end++]=index[i+1];index[end++]=index[i+2]
  }
  geo.setIndex(new T.BufferAttribute(index.subarray(0,end),1))
  geo.computeVertexNormals()
  geo.setAttribute('color',new T.BufferAttribute(colors,3,true))
  geo.setAttribute('info',new T.BufferAttribute(tags,4))
  const single=instances.length===1
  const mat=isTowerGlass?towerGlass:material
  const mesh=single?new T.Mesh(geo,mat):new T.InstancedMesh(geo,mat,instances.length)
  mesh.name=name
  if(single){mesh.matrixAutoUpdate=false;mesh.matrix.fromArray(instances[0])}
  else{
   instances.forEach((m,i)=>mesh.setMatrixAt(i,matrix.fromArray(m)))
   mesh.computeBoundingSphere()
   if(/木桌|双层床|升降桌|网罩|报告席|books_|室内·|场馆座椅|绿面黄凳|seat_|课堂|餐桌|课桌|置物|书桌|讲台|空间网架/.test(name))groups.push([mesh,instances,38])
   else if(/班窗|双门|AC·|花槽|阳台/.test(name))groups.push([mesh,instances,104])
  }
  mesh.castShadow=!isTowerGlass&&!/LAND|远山/.test(name)
  mesh.receiveShadow=true
  scene.add(mesh)
 }
 const dome=new T.Mesh(new T.SphereGeometry(1190,56,32),new T.MeshBasicMaterial({side:T.BackSide,fog:false,depthWrite:false}))
 dome.rotation.x=Math.PI/2
 const skies=['kloofendal_38d_partly_cloudy_puresky','qwantani_sunset_puresky','kloofendal_overcast_puresky'].map(n=>{
  const t=loader.load(n+'.jpg',()=>dirty=true)
  t.colorSpace=T.SRGBColorSpace;t.repeat.y=1.88;t.offset.y=-.88;return t
 })
 scene.add(dome)
 const drops=new Float32Array(1600*3)
 for(let i=0;i<drops.length;i++)drops[i]=Math.random()*32-16
 const weather=new T.Points(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(drops,3)),new T.PointsMaterial({size:.052,transparent:true,opacity:.56}))
 scene.add(weather)
 let dirty=true,fly=true,yaw=0,pitch=0,foot=0,eye=1.62,jumpH=0,jumpV=0,jumpBase=0,drag=null,place='',poi,hidden=false
 const last=new V(Infinity,0,0),direction=new V()
 function light(){
  const i=$('sky').selectedIndex
  night.value=[0,.32,1,.05,0][i];snow.value=+(i===4)
  dome.material.map=skies[[0,1,2,2,2][i]]
  dome.material.color.set([0xffffff,0xffdfcc,0x203457,0xa9bbc9,0xe3ebfa][i])
  dome.material.needsUpdate=true
  sun.color.set([0xfff0d9,0xffb37a,0xacc6ff,0xd7ebff,0xe0edff][i])
  sun.intensity=[2.74,2.5,.39,.56,.96][i];hemi.intensity=[1.39,1.21,.56,1.82,1.96][i]
  direction.set(i===1?-1:.49,-.7,i===1?.28:1.14).normalize()
  scene.fog.color.set([0xd9e6eb,0xfab694,0x192d47,0x9cafbb,0xe6eef4][i])
  scene.fog.density=[.00185,.0026,.0033,.0043,.0036][i]
  weather.visible=i>2;weather.material.size=i===4?.075:.034
  last.x=Infinity;dirty=true
 }
 function refresh(){
  for(const [mesh,instances,r] of groups){
   let k=0
   for(const a of instances)if((renderer.localClippingEnabled && /绿面黄凳/.test(mesh.name)) || (pos.x-a[12])**2+(pos.y-a[13])**2+(pos.z-a[14])**2<r*r)mesh.setMatrixAt(k++,matrix.fromArray(a))
   mesh.count=k;mesh.visible=k>0;mesh.instanceMatrix.needsUpdate=true
  }
  const h=Math.max(0,pos.z-23),r=Math.min(355,58+h*2.05)
  const center=pos.clone().add(new V(-Math.sin(yaw),Math.cos(yaw),0).multiplyScalar(h*1.12))
  center.z=Math.min(center.z,12)
  sun.position.copy(center).addScaledVector(direction,540)
  sun.target.position.copy(center)
  Object.assign(sun.shadow.camera,{left:-r,right:r,bottom:-r,top:r,near:1,far:1120})
  sun.shadow.camera.updateProjectionMatrix()
  renderer.shadowMap.needsUpdate=true
  last.copy(pos)
 }
 const section=new T.Plane(new V(0,0,-1),3.23)
 function cut(enabled){
  renderer.localClippingEnabled=enabled
  material.clippingPlanes=enabled?[section]:null
  material.clipShadows=enabled;material.needsUpdate=true
  $('cut').setAttribute('aria-pressed',String(enabled))
  section.constant=preset===158?7.18:3.23
  $('cut').textContent=enabled?'恢复全楼':preset===158?'查看二层':'只看一层'
  last.x=Infinity;dirty=true
 }
 $('cut').onclick=()=>cut(!renderer.localClippingEnabled)
 // Project the same points used by the walking test into the first-floor cutaway.
 const labels=[
  ['行雅书吧',-73.78,-40.8],['叠泉池',-73.78,-22.89],['行知楼 · 乒乓球外场',-80,1],
  ['生物园',-139,-24],['长廊',-101,-18.5],['克俭楼',-48,49],['八字外梯',-23.4,39],['行雅中庭',-71.5,-65.4],
  ['行雅楼',-79,-89],['五常中庭',0,-77],['行修楼',0,-102],['清正报告厅',6,-49],['小广场',0,-2],['正门',15.33,-58],['后门斜坡',-26.0,-38.72],['立达楼',-121,52],['钟楼',-46,1],
  ['淑婉楼',67,-48],['明诚楼',83,-8],['十字廊',46.89,-11],['行美楼',-142,-97],['立德 A',38,112],['立德 B',55,150],['立德 C',67,187],['二楼平台',46,130],['弧廊',10,134]
 ].map(([s,x,y])=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg','text')
  el.textContent=s;$('plan').appendChild(el)
  return [el,x,y]
 })
 const spurs=[gym,staffWay,teaching,hall,square,
  [[-9.24,-63],[-9.24,-92],[9.24,-92],[9.24,-63]],[[0,-92],[0,-108]]
 ]
 function plan(){
  const show=renderer.localClippingEnabled && fly && pos.z>37 && pitch<-.6 && (pos.y<42||preset===158) && !hidden
  $('plan').style.display=show?'block':'none'
  if(!show)return false
  cam.updateMatrixWorld()
  const screen=([x,y])=>{
   const v=new V(x,y,.4).project(cam)
   return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2]
  }
  const line=p=>'M'+p.map(screen).join('L')
  const focus=place.startsWith('书吧至食堂')||place.startsWith('叠泉池')||place.startsWith('生物园')
  const isNorth=preset===158
  const others=isNorth?[bridgeA,bridgeB,bridgeC,north]:focus?[garden,south,staffWay,teaching]:[gallery,garden,...spurs]
  const main=isNorth?circuit:focus?gallery:preset===143?hall:south
  $('links').setAttribute('d',others.map(line).join(''))
  for(const id of ['mainline','outline'])$(id).setAttribute('d',line(main))
  $('plan').setAttribute('aria-label',isNorth?'平台与弧廊环线':focus?'书吧经乒乓球外场到克俭楼':main===hall?'经清正报告厅到小广场':'由书吧通往明诚楼')
  for(const [el,x,y] of labels){
   const [u,v]=screen([x,y])
   const pad=el.textContent.length*6.5+5
   el.style.display=u<pad||u>innerWidth-pad||v<78||v>innerHeight-49?'none':''
   el.setAttribute('x',u);el.setAttribute('y',v+4)
  }
  return true
 }
 const trails={
  hall:[hall,'行雅书吧',.18,'小广场'],
  fromGate:[fromGate,'行雅过街 · 五常直廊',.18,'小广场'],
  exit:[exit,'清正报告厅 · 后排内门',3.37,'小广场'],
  backstage:[backstage,'小广场 · 左梯后台',.18,'报告厅后台'],
  staff:[staffWay,'行雅书吧',.18,'立达楼'],
  teaching:[teaching,'行美楼 · 行雅转廊',.18,'行雅楼'],
  gym:[gym,'行雅书吧',.18,'行健楼'],
  bridgeA:[bridgeA,'立德 A · 二层西廊',4.33,'弧廊 A 口'],
  bridgeB:[bridgeB,'立德 B · 二层弧廊口',4.33,'弧廊 B 口'],
  bridgeC:[bridgeC,'立德 C · 北口',4.33,'弧廊 C 口'],
  terrace:[terrace,'立德楼 · 二楼平台',4.33,'立德 C 座'],
  circuit:[circuit,'立德 A · 二层西廊',4.33,'立德 A 座'],
  south:[south,'行雅书吧',.18,'明诚楼'],
  gallery:[gallery,'行雅书吧',.18,'克俭楼'],
  upper:[upper,'行雅书吧',.18,'克俭楼二楼'],
  west:[west,'克俭楼 · 钟楼侧梯脚',.18,'克俭楼二楼'],
  east:[east,'克俭楼 · 跨路侧梯脚',.18,'克俭楼二楼'],
  garden:[garden,'生物园',.13,'生物园西岸亭'],
  square:[square,'钟楼出檐',.15,'十字廊北段'],
  north:[north,'北区食堂',4.33,'立德楼']
 }
 let route=south,finish='',tour=0,arrived=false
 // On portrait screens keep the garden and both stair feet within the frame.
 const widths={3:108,17:83,123:77,125:159,131:67,135:156,136:46,143:355,158:152}
 let preset=null
 function frame(i,a){
  cam.fov=a[8]
  pos.fromArray(a,1)
  if(a[7] && widths[i]){
   const target=new V().fromArray(a,4)
   if(cam.aspect<1.15 && i!==125)cam.fov=Math.max(cam.fov,Math.min(92,cam.fov/Math.max(.58,cam.aspect)))
   const width=2*pos.distanceTo(target)*Math.tan(cam.fov*Math.PI/360)*cam.aspect
   if(width<widths[i])pos.sub(target).multiplyScalar(widths[i]/width).add(target)
  }else if(cam.aspect<.75 && [45,46,61,62,103,115,138,139,146,149,151].includes(i))cam.fov=Math.min(96,cam.fov*1.26)
  cam.updateProjectionMatrix()
 }
 function stop(){
  arrived=false;tour=0;$('tour').textContent='沿廊漫游'
 }
 function jump(i,starting=false){
  stop()
  jumpH=0;jumpV=0;jumpBase=0
  const a=data.spot[i]||data.spot[0]
  if(!starting){
   const name=a[0]
   if(name.includes('左梯后台'))$('trail').value='backstage'
    else if(name.includes('行雅中庭') && i>=166)$('trail').value='gallery'
    else if(name.includes('清正报告厅') && i>=161)$('trail').value='exit'
    else if(i===152||i===153||i===154)$('trail').value=['bridgeA','bridgeB','bridgeC'][i-152]
   else if(i>=149&&![155,156,159].includes(i))$('trail').value='circuit'
   else if([7,8,101,119,137,138,139,143].includes(i))$('trail').value='fromGate'
   else if([140,141,142].includes(i))$('trail').value='exit'
   else if(i===144)$('trail').value='staff'
   else if(i===145)$('trail').value='teaching'
   else if(i===148)$('trail').value='gym'
   else if(/跨路侧梯脚/.test(name))$('trail').value='east'
   else if(/外梯|钟楼侧梯脚|二楼平台/.test(name)&&name.includes('克俭楼'))$('trail').value='west'
   else if(name.includes('生物园'))$('trail').value='garden'
   else if(/书吧至食堂|南区食堂|北接食堂|三栋楼/.test(name))$('trail').value='upper'
   else if(/书吧|乒乓球|叠泉池|长廊回望|行知楼|克俭楼|钟楼至饭堂/.test(name))$('trail').value='gallery'
   else $('trail').value=a[2]>91?'north':a[2]>-5&&Math.abs(a[1])<51&&a[2]<65?'square':'south'
  }
  preset=starting?null:i
  cut(i===143 || i===158 || a[0]==='南区 · 教学至宿舍' || a[0].endsWith('一层俯视') || a[0].endsWith('两窗之间'))
  frame(i,a);fly=!!a[7];place=a[0]
  const dx=a[4]-pos.x,dy=a[5]-pos.y
  yaw=Math.atan2(-dx,dy);pitch=Math.atan2(a[6]-pos.z,Math.hypot(dx,dy))
  foot=physics.floor(pos.x,pos.y,pos.z-1.4)
  eye=Math.max(1.35,Math.min(1.8,pos.z-foot))
  if(!fly && physics.recoverFloor(pos.x,pos.y)!==null && pos.z<foot+eye)pos.z=foot+eye
  $('spots').selectedIndex=i;last.x=Infinity;dirty=true
 }
 data.spot.forEach(([name],i)=>$('spots').add(new Option(name,i)))
 $('spots').onchange=e=>{jump(+e.target.value);e.target.blur()}
 $('sky').onchange=e=>{light();e.target.blur()}
 $('home').onclick=()=>jump(0)
 $('trail').onchange=()=>{stop();dirty=true;$('trail').blur()}
 $('tour').onclick=()=>{
  if(tour){stop();return}
  const [points,origin,z,destination]=trails[$('trail').value]
  jump(data.spot.findIndex(v=>v[0]===origin),true)
  route=points;finish=destination
  foot=physics.floor(...route[0],z)
  pos.set(...route[0],foot+1.62);eye=1.62;pitch=(route===west||route===east) ? .29 : .028
  yaw=Math.atan2(route[0][0]-route[1][0],route[1][1]-route[0][1])
  tour=1;$('tour').textContent='停止漫游';$('tour').blur()
 }
 function follow(distance){
  while(tour && distance>.00001){
   const [x,y]=route[tour],dx=x-pos.x,dy=y-pos.y,L=Math.hypot(dx,dy)
   if(L<.0001){if(++tour>=route.length){stop();arrived=true;dirty=true}continue}
   const step=Math.min(.057,distance,L)
   const a=pos.x+dx/L*step,b=pos.y+dy/L*step
   const h=physics.step(a,b,foot)
   if(h===null){stop();return}
   const slope=(h-foot)/step
   pitch+=((slope>.19 ? .28 : slope<-.19 ? -.23 : .018)-pitch)*Math.min(1,step*.84)
   pos.set(a,b,h+eye);foot=h;distance-=step
   let j=tour
   while(j<route.length-1 && Math.hypot(route[j][0]-a,route[j][1]-b)<2.1)j++
   const [u,v]=route[j]
   // Enter from the straight cross passage, glance right at the stage, then follow the stepped aisle west.
   const glance=(route===hall||route===fromGate) && Math.abs(pos.x-15.3333)<.15 && pos.y>-59.65 && pos.y<-47
   const turn=(glance?Math.atan2(pos.x-20.4,-47.65-pos.y):Math.atan2(pos.x-u,v-pos.y))-yaw
   yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*Math.min(.34,step*.95)
   dirty=true
  }
 }
 $('mode').onclick=()=>{
  preset=null
  stop()
  jumpH=0;jumpV=0;jumpBase=0
  if(fly){
   foot=physics.floor(pos.x,pos.y,renderer.localClippingEnabled?1:pos.z-1.38)
   if(physics.blocked(pos.x,pos.y,foot).length){$('place').textContent='此处有遮挡，请移至通道上方';return}
   if(renderer.localClippingEnabled)cut(false)
   pos.z=foot+1.62;eye=1.62;pitch=.025
  }
  fly=!fly;dirty=true
 }
 $('portal').onclick=()=>{
  if(!poi)return
  jumpH=0;jumpV=0;jumpBase=0
  pos.fromArray(poi,3);foot=pos.z;pos.z+=1.62;fly=false;yaw=poi[7];pitch=0;dirty=true
 }
 $('hide').onclick=()=>{
  hidden=!hidden;dirty=true
  document.querySelectorAll('header,footer,#pad').forEach(el=>el.style.display=hidden?'none':'')
 }
 canvas.onpointerdown=e=>{stop();preset=null;if(hidden)$('hide').click();canvas.setPointerCapture(e.pointerId);drag=e}
 canvas.onpointermove=e=>{
  if(!drag)return
  yaw-=(e.clientX-drag.clientX)*.004
  pitch=T.MathUtils.clamp(pitch-(e.clientY-drag.clientY)*.004,-1.552,1.552)
  drag=e;dirty=true
 }
 canvas.onlostpointercapture=()=>drag=null
 canvas.onwheel=e=>{preset=null;cam.fov=T.MathUtils.clamp(cam.fov+Math.sign(e.deltaY)*3,28,98);cam.updateProjectionMatrix();dirty=true}
 window.onkeydown=e=>{
  if(e.target.tagName==='SELECT')return
  if(e.code==='Space'&&!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)&&!e.target.isContentEditable){
   e.preventDefault()
   if(!e.repeat){
    if(poi)$('portal').click()
    else if(jumpH===0&&jumpV===0){stop();preset=null;jumpBase=fly?pos.z:0;jumpV=4.8}
   }
  }
  if(!e.repeat&&e.code==='KeyF')$('mode').click()
  if(!e.repeat&&e.code==='KeyH')$('hide').click()
  keys.add(e.code)
 }
 window.onkeyup=e=>keys.delete(e.code)
 window.onblur=()=>keys.clear()
 for(const b of document.querySelectorAll('#pad button')){
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.k)}
  b.onlostpointercapture=()=>keys.delete(b.dataset.k)
 }
 window.onresize=()=>{
  renderer.setPixelRatio(Math.min(1.5,devicePixelRatio,1700/innerWidth))
  renderer.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();dirty=true
  if(preset!==null && data.spot[preset])frame(preset,data.spot[preset])
 }
 window.onresize();light()
 const initial=location.hash?Number(location.hash.slice(1)):149
 window.onhashchange=()=>jump(Number(location.hash.slice(1))||0)
 jump(data.spot[initial]?initial:0)
 let prev=performance.now()
 const down=code=>+keys.has(code)
 function loop(t){
  requestAnimationFrame(loop)
  const elapsed=(t-prev)*.001,dt=Math.min(.085,elapsed);prev=t
  const u=down('KeyD')-down('KeyA'),v=down('KeyW')-down('KeyS'),w=down('KeyE')-down('KeyQ')
  const speed=dt*(down('ShiftLeft')||down('ShiftRight')?2.7:1)*(fly?Math.max(8,pos.z*.24):3.65)
  const c=Math.cos(yaw),s=Math.sin(yaw)
  if(tour)follow(Math.min(.4,Math.max(dt,elapsed))*4.32)
  if(u||v||w){
   preset=null
   stop()
   const dx=(c*u-s*v)*speed,dy=(s*u+c*v)*speed
   if(fly){pos.x+=dx;pos.y+=dy;pos.z=Math.max(1.62,(physics.recoverFloor(pos.x,pos.y)??-Infinity)+1.35,pos.z+w*speed)}
   else{
    const steps=Math.max(1,Math.ceil(speed/.077))
    for(let i=0;i<steps;i++){
     const x=pos.x+dx/steps,y=pos.y+dy/steps
     let z=physics.step(x,pos.y,foot)
     if(z!==null){pos.x=x;foot=z}
     z=physics.step(pos.x,y,foot)
     if(z!==null){pos.y=y;foot=z}
    }
    pos.z=foot+eye
   }
   dirty=true
  }
  if(jumpH>0||jumpV!==0){
   jumpV-=16*dt;jumpH+=jumpV*dt
   if(jumpH<=0){jumpH=0;jumpV=0}
   pos.z=(fly?jumpBase:foot)+jumpH+(fly?0:eye)
   dirty=true
  }
  if(weather.visible){
   for(let i=2;i<drops.length;i+=3){drops[i]-=dt*(snow.value?1.5:12);if(drops[i]<-16)drops[i]+=32}
   weather.geometry.attributes.position.needsUpdate=true;weather.position.copy(pos);dirty=true
  }
  if(!dirty)return
  cam.near=pos.z>38?.94:.115;cam.updateProjectionMatrix()
  cam.lookAt(pos.x-Math.sin(yaw)*Math.cos(pitch),pos.y+Math.cos(yaw)*Math.cos(pitch),pos.z+Math.sin(pitch))
  dome.position.copy(pos)
  if(last.distanceTo(pos)>(pos.z>40?14:4))refresh()
  poi=data.portal.find(([x,y,z])=>Math.hypot(pos.x-x,pos.y-y,pos.z-z-1.62)<2.3)
  $('portal').hidden=!poi;if(poi)$('portal').textContent=poi[6]+'　空格'
  $('mode').textContent=fly?'切换步行':'切换飞行'
  const inPlan=plan()
  const start=data.spot[$('spots').selectedIndex]
  const nearSpot=(place.startsWith('南区 · ')||place.startsWith('北区 · ')) && Math.hypot(pos.x-start[1],pos.y-start[2])<7
  $('place').textContent=(inPlan?((preset===158?'北区二层　':'南区一层　')+$('plan').getAttribute('aria-label')):arrived?finish+' · 已到达':tour&&route===square?(pos.x<-41?'钟楼弧廊':pos.x<-9?'克俭楼一层弧廊':pos.x<15?'跨路长廊':pos.y>34?'谦益楼架空段':'十字廊北段'):fly?place:physics.room(pos.x,pos.y,foot)||(tour&&route===north?'北区外廊':nearSpot?place:'校园步道'))+'　·　'+(fly?'飞行':'步行')+' '+pos.z.toFixed(1)+' m'
  renderer.render(scene,cam);dirty=false
 }
 loop(prev);$('load').remove()
}
start().catch(e=>{$('progress').textContent='载入失败 · '+e.message;console.error(e)})



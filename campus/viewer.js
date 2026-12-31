import {fitPorch,fitWalk,entrance,doorViews,entryTrees} from './kejian13.js?rev=14d'
import {gardenViews} from './garden-views.js'
import {markSills} from './facade.js?rev=334d54e9c8'
import {nearbyFoliage} from './breeze.js?rev=1202cc92bd'
import {planting,plantedMeshes} from './planting.js?rev=ed3b00f94a'
import {detailAtlas} from './finishes.js?rev=baf26a5c25'
import {gardenFinish} from './gardens.js?rev=bc8c4741f4'
import {weatherLayer,weatherInputs} from './weather.js?rev=d1581b366f'
import {visibility} from './visibility.js?rev=14d'
import {chestRig,damp,groundMotion,newGroundState} from './chest.js?rev=v06-dot-controls-1228a'
import {connectAlbum,selectPhoto} from './album.js?rev=v061-j05'
import {canopy} from './canopy.js?rev=eb75d04781'
import {waterView,reflectionInputs} from './reflections.js?rev=v12c'
import {cascadeGeometry,makeFilm,springMist} from './cascade.js?rev=992400fd7d'
import {paletteOf,surfaces,groundLight,skyMaterial} from './surfaces.js?rev=e6639f6371'
import * as T from './three.module.js'
import {route as square,south,north,gallery,upper,west,east,garden,staffWay,hall,exit,fromGate,gym,teaching,bridgeA,bridgeB,bridgeC,terrace,circuit,backstage} from './routes.js?rev=6a4e2411'
import {world} from './walk.js?rev=7f76e64d'
const $=id=>document.getElementById(id)
const keys=new Set()
const V=T.Vector3
T.Object3D.DEFAULT_UP.set(0,0,1)
const source=async(name,type='json')=>{
 const response=await fetch(name,{cache:'no-cache'})
 if(!response.ok)throw Error(name+' '+response.status)
 return response[type]()
}
async function unpackMesh(file){
 const revision=file==='details'?'97b0f276':'7f76e64d'
 const r=await fetch('./'+file+'.bin?rev='+revision)
 if(!r.ok)throw Error('模型读取失败 '+r.status)
 const buf=await r.arrayBuffer()
 if(new Uint8Array(buf)[0]!==31)return buf
 if(typeof DecompressionStream==='undefined')throw Error('请使用新版浏览器打开三维校园')
 return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
async function start(){
 const quality=$('quality')
 quality.value=matchMedia('(pointer:coarse)').matches||navigator.hardwareConcurrency<=4?'low':'high'
 let high=quality.value==='high'
 const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFShadowMap
 renderer.shadowMap.autoUpdate=false
 const canvas=renderer.domElement
 document.body.prepend(canvas)
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(55,1,.12,1350),pos=new V()
 const hemi=new T.HemisphereLight(0xf3f7ff,0xe6ddce,1.57)
 const sun=new T.DirectionalLight(0xffefda,2.4)
 sun.castShadow=true
 sun.shadow.mapSize.set(2048,2048)
 sun.shadow.normalBias=.045
 sun.shadow.bias=-.00012
 scene.add(hemi,sun,sun.target)
 scene.fog=new T.FogExp2(0xd3e3ec,.0023)
 const [data,bin,detail,ambient,landscape,grounds]=await Promise.all([
    source('world.json?rev=0339b079'),unpackMesh('mesh'),unpackMesh('details'),unpackMesh('ambient'),unpackMesh('landscape'),source('landscape.json?rev=7f76e64d')
 ])
 // 相册机位按导出时的顺序取值，保留已分享的旧场景编号。
 const photoIds=data.spot.flatMap((s,i)=>s[9]==='PHOTO'?[i]:[])
 const photoIndex=new Map(photoIds.map((id,i)=>[id,i]))
 const photoSpot=i=>photoIndex.has(i)
 const extra=new Set(data.extraMeshes)
 const outdoor=new Set(grounds.map(m=>m[0]))
 data.meshes.push(...grounds)
 fitWalk(data,[west,east,upper])
 const physics=world(data)
 const gardenStart=data.spot.length
 for(const [id,label,x,y,z,tx,ty,tz,f] of [...gardenViews,...doorViews]){
   data.spot.push([label,x,y,z,tx,ty,tz,+['gover','gstone','ghead','gnorth','kfront','kplan','kdetail','kway','kair','kramp'].includes(id),f,'GARDEN'])
 }
 const isGarden=i=>Number.isInteger(i)&&i>=gardenStart
 const isEntry=i=>isGarden(i)&&i>=gardenStart+gardenViews.length
 if(data.decorativeStone){
   const {addStoneInscription}=await import('./stone_art.js?rev=7f76e64d')
   const art=await addStoneInscription(T,scene,data.decorativeStone)
   // 景石可能先出现在倒影里。加载时准备线性反射与屏幕两套程序，避免首次转身才上传整组贴图。
   const linear=new T.WebGLRenderTarget(1,1)
   const prevTarget=renderer.getRenderTarget()
   try{
     renderer.setRenderTarget(linear)
     renderer.compile(art,cam,scene)
   }finally{
     renderer.setRenderTarget(prevTarget)
     linear.dispose()
   }
   const stoneMaterials=renderer.compile(art,cam,scene)
   // 本包的 Three.js 在首次读取 uniform 时才完成链接检查。
   for(const program of renderer.info.programs)program.getUniforms()
   for(const mat of stoneMaterials){
     for(const map of [mat.map,mat.normalMap,mat.roughnessMap])if(map)renderer.initTexture(map)
   }
 }
 $('progress').textContent='正在构建连廊、窗格和梁柱…'
 const loader=new T.TextureLoader()
 const [maps,paverMaps]=await Promise.all([
    Promise.all(data.textures.map(n=>loader.loadAsync(n+'.jpg'))),
    Promise.all([1,2,3,4].map(i=>loader.loadAsync('paver_'+i+'.jpg')))
 ])
 for(const t of paverMaps){t.wrapS=t.wrapT=T.RepeatWrapping;t.flipY=false;t.colorSpace=T.NoColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());}
 if(maps.length!==14)throw Error('材质库与场景版本不一致')
  const size=512,texels=new Uint8Array(size*size*(maps.length+6))
 const c=document.createElement('canvas')
 c.width=c.height=size
 const ctx=c.getContext('2d',{willReadFrequently:true})
 maps.forEach((m,i)=>{
  ctx.drawImage(m.image,0,0,size,size)
  const rgba=ctx.getImageData(0,0,size,size).data
  for(let j=0;j<size*size;j++)texels[j+i*size*size]=Math.min(255,110*Math.pow((rgba[4*j]*.25+rgba[4*j+1]*.65+rgba[4*j+2]*.1)/255,2.2)/data.means[i])
  m.dispose()
 })
 detailAtlas(ctx,texels,size,data)
  const atlas=new T.DataArrayTexture(texels,size,size,maps.length+6)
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
 const night={value:0},snow={value:0},rain={value:0},direction=new V()
 const uniforms={
   paverField:{value:paverMaps[0]},paverBand:{value:paverMaps[1]},paverHall:{value:paverMaps[2]},paverNeck:{value:paverMaps[3]},
   atlas:{value:atlas},contact:{value:contact},lightField:{value:groundLight(data)},
   ...reflectionInputs(),...weatherInputs(),
   cloudMap:{value:null},cloudTint:{value:new T.Color()},azimuth:{value:0},sunDir:{value:direction},
   night,snow,rain,clockT:{value:0},skyMode:{value:0}
 }
 const {main:material,glass,waterside,foliage}=surfaces(uniforms)
 const palette=paletteOf(data)
  const materialKeys=Object.keys(data.palette)
  const materials=Object.fromEntries(materialKeys.map((name,i)=>[name,palette[i]]))
 const plantPalette=palette.map(p=>p[6]===0&&[-1,6,12].includes(p[3]))
 const pavingId=Object.keys(data.palette).indexOf('广场 · 灰褐砖')
 const paneId=Object.keys(data.palette).indexOf('glass')
 const oldHills=new Set(['ridge0','ridge1','ridge2'].map(k=>Object.keys(data.palette).indexOf(k)))
 const stoneIds=new Set(Object.keys(data.palette).flatMap((k,i)=>k.startsWith('spring_rock')||k==='boulder'?[i]:[]))
 const springFlowClock=uniforms.clockT
 const springFlowBounds=[];
 const springFlowView=new T.Matrix4(),springFlowFrustum=new T.Frustum();
 // Only the existing transparent water-film mesh's true visual bounds can request an idle redraw.
 function springFlowVisible(cam,height){
  if(!springFlowBounds.length||height<=0)return false;
  cam.updateMatrixWorld(true);
  springFlowView.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
  springFlowFrustum.setFromProjectionMatrix(springFlowView);
  const focal=cam.isPerspectiveCamera?height/(2*Math.tan(T.MathUtils.degToRad(cam.fov*.5))):0;
  return springFlowBounds.some(sphere=>{
   if(!springFlowFrustum.intersectsSphere(sphere))return false;
   if(cam.isOrthographicCamera)return sphere.radius*height/Math.max(.001,(cam.top-cam.bottom))>10;
   return sphere.radius*focal/Math.max(.001,cam.position.distanceTo(sphere.center))>15;
  });
 }
 const springFlowMaterial=makeFilm(uniforms)
 const space=visibility(),doorLeaves=[]
 let opening=0
 const matrix=new T.Matrix4()
 $('progress').textContent='正在铺设园路、处理光影…'
 const planted=plantedMeshes(data.meshes)
 planted.forecourt=entryTrees
 const nearLeaves=nearbyFoliage(T,data.meshes)
 const updateKejianDoor=entrance(scene,material,materials)
 let breezeVisible=false
 for(const [name,off,count,len,instances] of planted.meshes){
  if(!instances.length)continue
  const windowTrim=name.startsWith('班窗')||name.includes('窗台')
  const isTowerGlass=name.includes('透明梯塔玻璃')
  const geo=new T.BufferGeometry()
  const buffer=outdoor.has(name)?landscape:extra.has(name)?detail:bin
  geo.setAttribute('position',new T.BufferAttribute(new Float32Array(buffer,off,count*3),3))
  const index=new Uint32Array(buffer,off+count*12,len),ids=new Uint8Array(buffer,off+count*12+len*4,count)
  const colors=new Uint8Array(count*3),tags=new Float32Array(count*4),properties=new Uint8Array(count*3)
  const ao=data.ambient[name]
  if(ao&&ao[1]!==count)throw Error('光影数据与模型版本不一致')
  const occlusion=ao&&new Uint8Array(ambient,ao[0],count)
  for(let i=0;i<count;i++){
    const p=palette[ids[i]]
    for(let k=0;k<3;k++)colors[i*3+k]=Math.round(p[k]*255)
    for(let k=0;k<4;k++)tags[i*4+k]=p[k+3]
    properties[i*3]=occlusion?occlusion[i]:255
    properties[i*3+1]=Math.round(255*p[7])
    properties[i*3+2]=Math.round(255*p[8])
    if(windowTrim&&p[6]===28)tags[i*4+3]=29
    if(isTowerGlass||ids[i]===paneId){
      tags[i*4+3]=1
      colors.set(isTowerGlass?[8,25,38]:[29,58,67],3*i)
    }
  }
  // 坐标判断只用于既有铺装的外观分区。原几何数据、物理面、路线保持只读。
  const ground=name==='LAND|草坪与道路',yard=name==='GREEN|庭园',court=name==='SCOURT|南区教学庭院'
  const curb=name==='V05|校道·标线与侧石'
  const xyz=geo.attributes.position.array
  fitPorch(name,xyz,instances[0],ids,materialKeys)
  // 远景叶片是五顶点叶组，保持叶柄、枝条和簇的包围范围，收窄过大的硬边叶尖。
  if(name.startsWith('VEG|tree|')&&name.endsWith('|far')){
    for(let i=0;i+4<count;){
      if(palette[ids[i]][6]!==7){i++;continue}
      const n=i*3
      for(let j=3;j<15;j++){
        const base=xyz[n+j%3]
        xyz[n+j]=base+.255*(xyz[n+j]-base)
      }
      i+=5
    }
  }
  if(name==='V05|东场·低网围栏与灯架'){
    for(let i=0;i<count;i++){
      const k=materialKeys[ids[i]]
      if(k==='球场深绿'||k==='铁黑')tags[i*4+3]=25
    }
  }
  if(ground||yard||court||curb){
    for(let i=0;i<count;i++){
      const x=xyz[i*3],y=xyz[i*3+1]
      const key=materialKeys[ids[i]]
      if(curb&&key==='路沿石')tags[4*i+3]=24
      if(curb&&key==='路标漆'&&y< -215.38&&y> -215.78&&x> -9.3&&x<12.46){
        xyz[i*3+1]=-211.54
        xyz[i*3]=x<0?x-.22:x-.12
      }
      // 长条石材跨过圆角，按原边线的斜率将末端收至切点。
      if(ground&&key==='limestone'&&x>12&&x<12.32&&y< -216&&y> -216.07){
        xyz[i*3]+=(-211.54-y)*(-.02245)
        xyz[i*3+1]=-211.54
      }
      if(ground&&key==='courtpave'&&y< -106)tags[4*i+3]=21
      if(yard&&key==='透水圃道'&&y< -115)tags[4*i+3]=16
      if(court&&key==='granite'&&y< -114&&y> -217)tags[4*i+3]=16
      if(yard&&key==='granite'&&y< -128&&y> -206)tags[4*i+3]=22
      if(yard&&key==='brick'&&Math.abs(x)<7&&y< -232&&y> -233)tags[4*i+3]=20
    }
  }
  function covered(i,j,k){
    const X=(xyz[3*i]+xyz[3*j]+xyz[3*k])/3
    const Y=(xyz[3*i+1]+xyz[3*j+1]+xyz[3*k+1])/3
    const key=materialKeys[ids[i]]
    if(yard)return key==='granite'&&Math.abs(X)<8.4&&Y< -202&&Y> -206
    if(curb&&key==='路标漆'&&Y< -215.7&&Y> -217.08&&X>5.8&&X<15.5)return true
    if(Y< -211.32&&Y> -217.06&&X> -9.57&&X<12.45){
      if(court||curb||key==='limestone'||key==='line')return true
    }
    return false
  }
  // 窗玻璃分开渲染，不参与阴影深度；保留原模型的喷泉水膜。
  const flowIndices=[],panes=[]
  let end=0,hasWater=false,onlyPlants=true,hasLeaves=false
  for(let i=0;i<len;i+=3){
    const id=ids[index[i]],style=palette[id][6]
    if(style===35||style===9)hasWater=true
    if(style>=38&&style<=41){flowIndices.push(index[i],index[i+1],index[i+2]);continue}
    if(style===1||isTowerGlass){panes.push(index[i],index[i+1],index[i+2]);continue}
    if(style===11||id===pavingId||(name==='GREEN|庭园'&&oldHills.has(id)))continue
    if((ground||yard||court||curb)&&covered(index[i],index[i+1],index[i+2]))continue
    if(style===7)hasLeaves=true
    else if(!plantPalette[id])onlyPlants=false
    index[end++]=index[i];index[end++]=index[i+1];index[end++]=index[i+2]
  }
  geo.setIndex(new T.BufferAttribute(index.subarray(0,end),1))
  geo.computeVertexNormals()
  geo.setAttribute('color',new T.BufferAttribute(colors,3,true))
  geo.setAttribute('info',new T.BufferAttribute(tags,4))
  geo.setAttribute('surfaceData',new T.BufferAttribute(properties,3,true))
  const single=instances.length===1&&!name.startsWith('VEG|')&&!name.startsWith('V05|植栽·')
  function assemble(g,mat){
    const obj=single?new T.Mesh(g,mat):new T.InstancedMesh(g,mat,instances.length)
    if(single){obj.matrixAutoUpdate=false;obj.matrix.fromArray(instances[0])}
    else{
      obj.matrixAutoUpdate=false
    }
    return obj
  }
  const mesh=assemble(geo,hasWater?waterside:onlyPlants&&hasLeaves?foliage:material)
  mesh.name=name
  let pane=null
  if(end){
    mesh.castShadow=!/LAND|远山|滨水人字砖|灰褐砖圈|草叶|校道·标线与侧石|卵石分带|草层落叶/.test(name)&&!name.endsWith('|far')
    mesh.receiveShadow=true
    scene.add(mesh)
  }
  if(panes.length){
    if(windowTrim)markSills(panes,xyz,tags)
    const glassGeo=new T.BufferGeometry()
    for(const key of ['position','normal','color','info','surfaceData'])glassGeo.setAttribute(key,geo.getAttribute(key))
    glassGeo.setIndex(new T.BufferAttribute(new Uint32Array(panes),1))
    pane=assemble(glassGeo,glass)
    pane.name=name+' · 镀膜'
    pane.renderOrder=1
    if(!single)pane.instanceMatrix=mesh.instanceMatrix
    scene.add(pane)
  }
  if(name.startsWith('V06|体育馆后门·')){
    mesh.castShadow=false
    doorLeaves.push([mesh,instances[0],name.endsWith('北扇')?1:-1])
  }else if(end||pane)space.add(mesh,pane,instances)
  if(flowIndices.length){
   const rocks=new Set()
   for(let i=0;i<count;i++)if(stoneIds.has(ids[i])){rocks.add(i);tags[i*4+3]=65}
   const flowGeo=cascadeGeometry(geo,flowIndices,matrix.fromArray(instances[0]),rocks,uniforms)
   springMist(scene,uniforms)
   const flowMesh=single?new T.Mesh(flowGeo,springFlowMaterial):new T.InstancedMesh(flowGeo,springFlowMaterial,instances.length);
   flowMesh.name=name+' · water-film';flowMesh.castShadow=false;flowMesh.receiveShadow=true;
   if(single){flowMesh.matrixAutoUpdate=false;flowMesh.matrix.fromArray(instances[0])}
   else{instances.forEach((m,i)=>flowMesh.setMatrixAt(i,matrix.fromArray(m)));flowMesh.computeBoundingSphere()}
   for(const instance of instances)springFlowBounds.push(flowGeo.boundingSphere.clone().applyMatrix4(matrix.fromArray(instance)))
   scene.add(flowMesh);
  }
 }
 gardenFinish(scene,material,materials)
 const branch=planting(scene,material,materials,uniforms,planted,space)
 const dome=new T.Mesh(new T.SphereGeometry(1190,56,32),skyMaterial(uniforms))
 dome.rotation.x=Math.PI/2
 dome.renderOrder=3
 const skies=['kloofendal_38d_partly_cloudy_puresky','kloofendal_overcast_puresky'].map(n=>{
  const t=loader.load(n+'.jpg',()=>{dirty=true;resetMirror=true})
  t.colorSpace=T.SRGBColorSpace;t.wrapS=T.RepeatWrapping;return t
 })
 scene.add(dome)
 const weather=weatherLayer(scene,renderer,uniforms)
 let dirty=true,fly=true,yaw=0,pitch=0,foot=0,eye=1.62,jumpH=0,jumpV=0,jumpBase=0,place='',poi,hidden=false
 const rig=chestRig(),pose=rig.pose
 const lens=$('lens'),touch=new Map()
 const easy=matchMedia('(prefers-reduced-motion: reduce)')
 lens.value=easy.matches?'steady':'chest'
 try{if(!easy.matches&&localStorage.getItem('qy-lens')==='steady')lens.value='steady'}catch{}
 let aimYaw=0,aimPitch=0,aimFov=55,manualZoom=false,originalFov=55
 let lookChanged=false
 let vx=0,vy=0,vz=0,lastInput=-Infinity,travelling=false
 let shadowReach=0
 const ground=newGroundState()
 const poolView=waterView(renderer,scene,cam,uniforms,weather)
 const last=new V(Infinity,0,0)
 let resetMirror=true
 // 新摄影机位与 Cycles 共用太阳方向。原机位的天色保持不变。
 const directions=[[-.46,-.66,1.93],[.96,-.89,.92],[-.70,-.82,1.43],[.95,-.43,1.18],[.60,-1,.49],null,null,
   [-.24,-.59,1.43],[.16,.43,1.34],[-.66,-.84,1.1],[-.37,-.74,1.3],[-.70,-.82,1.43],[-.70,-.82,1.43],[-.87,.32,1.64],...Array(4).fill([-.66,-.84,1.1])]
 function light(){
  const i=$('sky').selectedIndex
  night.value=[0,.44,1,.127,.031][i]
  snow.value=+(i===4);rain.value=+(i===3)
  uniforms.cloudMap.value=skies[[0,0,0,1,1][i]]
  uniforms.skyMode.value=i
  uniforms.azimuth.value=[.34,.33,.39,.17,.17][i]
  uniforms.cloudTint.value.set([0xf2f6ff,0xfdbbd3,0x6987bb,0xa3b0c0,0xe3ebf6][i]).multiplyScalar([1.19,.72,.73,.9,1.06][i])
  sun.color.set([0xfff0d9,0xffac6e,0xb3ceff,0xd7ebff,0xe0edff][i])
  sun.intensity=[3.28,1.33,.30,.41,.83][i]
  hemi.intensity=[1.47,1.01,.49,1.63,1.86][i]
  hemi.color.set([0xe5efff,0xc8d2ff,0x91a8e7,0xdfeaf7,0xe5f3ff][i])
  hemi.groundColor.set([0xc9b9a6,0xa38177,0x756d7c,0xb1b0ae,0xd7dee6][i])
  const photo=photoIndex.get(preset)??(preset>=data.photoEnd&&!isGarden(preset)?9:-1)
  const set=i===0?directions[photo]:null
  if(i===0&&photo>=7){
    sun.intensity=[2.99,1.94,2.71,2.18,3.23,3.27,3.71,2.71,2.71,2.71,2.71][photo-7]??3.28
    hemi.intensity=[1.79,2.23,1.94,2.04,1.64,1.61,1.64,1.94,1.94,1.94,1.94][photo-7]??1.47
  }
  direction.fromArray(set||[[.49,-.7,1.14],[-1,-.055,.17],[-1,-.34,.23],[-.6,-.3,1],[.4,-.7,.8]][i]).normalize()
  scene.fog.color.set([0xc2d1da,0x908198,0x1c304e,0x9cafbb,0xe1ebf4][i])
  scene.fog.density=[.00148,.0021,.0037,.0077,.0081][i]
  weather.setMode(i)
  last.x=Infinity;dirty=true;resetMirror=true
 }
 function prepare(view,mirror=false){
   const casting=renderer.shadowMap.needsUpdate?shadowReach:0
   const cut=renderer.localClippingEnabled
   const frustum=space.select(view,pos,high&&!travelling,cut,casting,mirror&&!casting,travelling)
   if(view===cam)breezeVisible=!cut&&!easy.matches&&nearLeaves(frustum,pos)
   leaves(pos,$('sky').selectedIndex,high&&!travelling,cut,frustum,casting,mirror&&!casting)
 }
 function refresh(){
  const h=Math.max(0,pos.z-21),r=Math.min(350,(pos.z<6?39:64)+h*1.2)
  const center=pos.clone().add(new V(-Math.sin(yaw),Math.cos(yaw),0).multiplyScalar(Math.max(9,h*.86)))
  center.z=Math.min(center.z,12)
  shadowReach=r+18
  sun.position.copy(center).addScaledVector(direction,540)
  sun.target.position.copy(center)
  Object.assign(sun.shadow.camera,{left:-r,right:r,bottom:-r,top:r,near:45,far:930})
  sun.shadow.camera.updateProjectionMatrix()
  renderer.shadowMap.needsUpdate=true
  last.copy(pos)
 }
 const section=new T.Plane(new V(0,0,-1),3.23)
 const leaves=await canopy(scene,loader,planted,section,uniforms)
 function cut(enabled){
  const changed=renderer.localClippingEnabled!==enabled
  renderer.localClippingEnabled=enabled
  for(const mat of [material,glass,waterside,foliage,springFlowMaterial,branch]){
   mat.clippingPlanes=enabled?[section]:null
   mat.clipShadows=enabled;if(changed)mat.needsUpdate=true
  }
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
  exit:[exit,'清正报告厅 · 后排',3.37,'小广场'],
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
  arch:[[[-130,-27.6],[-130,-16.2],[-134.65,-14.22]],'生物园',.13,'生物园北岸'],
  garden:[garden,'生物园',.13,'生物园西岸亭'],
  square:[square,'钟楼出檐',.15,'十字廊北段'],
  north:[north,'北区食堂',4.33,'立德楼']
 }
 let route=south,finish='',tour=0,arrived=false
 // On portrait screens keep the garden and both stair feet within the frame.
 const widths={3:108,17:83,123:77,125:159,131:67,135:156,136:46,143:355,158:152}
 let preset=null
 function frame(i,a){
  // V06.1 的摄影机使用 36 mm 水平画幅，网页使用垂直视角。
  cam.fov=photoSpot(i)&&i>=data.photoEnd?2*Math.atan(Math.tan(a[8]*Math.PI/360)/1.5)*180/Math.PI:a[8]
  pos.fromArray(a,1)
  if(photoSpot(i) && cam.aspect<1.42){
    const scale=Math.min(1.68,Math.pow(1.5/cam.aspect,.71))
    cam.fov=Math.min(106,T.MathUtils.radToDeg(2*Math.atan(scale*Math.tan(T.MathUtils.degToRad(cam.fov)*.5))))
  }
  if(a[7] && widths[i]){
   const target=new V().fromArray(a,4)
   if(cam.aspect<1.15 && i!==125)cam.fov=Math.max(cam.fov,Math.min(92,cam.fov/Math.max(.58,cam.aspect)))
   const width=2*pos.distanceTo(target)*Math.tan(cam.fov*Math.PI/360)*cam.aspect
   if(width<widths[i])pos.sub(target).multiplyScalar(widths[i]/width).add(target)
  }else if(cam.aspect<.75 && isGarden(i))cam.fov=Math.min(98,cam.fov*1.25)
  else if(cam.aspect<.75 && [45,46,61,62,103,115,138,139,146,149,151].includes(i))cam.fov=Math.min(96,cam.fov*1.26)
  aimFov=originalFov=cam.fov
  manualZoom=false
  cam.updateProjectionMatrix()
 }
 function resetMotion(){
  keys.clear()
  vx=vy=vz=ground.vx=ground.vy=0
  aimYaw=yaw;aimPitch=pitch;aimFov=cam.fov
  lastInput=-Infinity
  rig.reset(yaw,foot)
  touch.clear();lookChanged=false
  dirty=true
 }
 function stop(){
  arrived=false;tour=0;$('tour').textContent='沿廊漫游'
 }
 function jump(i,starting=false){
  if(!data.spot[i])i=0
  stop()
  jumpH=0;jumpV=0;jumpBase=0
  const a=data.spot[i]||data.spot[0]
  if(!starting){
   const name=a[0]
   if(photoSpot(i)){
     const photo=photoIndex.get(i)
     selectPhoto(photo)
     $('sky').selectedIndex=photo===5?1:photo===6?2:0
     $('trail').value=['garden','square','arch','garden','gallery','square','garden','hall','fromGate','gym','fromGate','fromGate','gym'][photo]??'gym'
   }
   else if(isEntry(i))$('trail').value='gallery'
   else if(isGarden(i))$('trail').value='garden'
   else if(i>=data.photoEnd)$('trail').value='gym'
   else if(name.includes('左梯后台'))$('trail').value='backstage'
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
  resetMotion()
  $('spots').value=String(i);light()
  if(!starting&&$('album').open===false&&location.hash!=='#'+i){
    history.replaceState(null,'','#'+i)
  }
 }
 const sceneIds=data.spot.map((s,i)=>i)
 for(const [label,ids] of [
    ['克俭楼 · 展演广场正门',sceneIds.filter(isEntry)],
    ['生物园与禾雀花 · 实景对照',sceneIds.filter(i=>isGarden(i)&&!isEntry(i))],
    ['光影集 · 同机位',photoIds],
    ['行健楼 · 大厅与场室',sceneIds.filter(i=>i>=data.photoEnd&&!photoSpot(i)&&!isGarden(i))],
    ['校园漫游',sceneIds.slice(0,data.photoStart)]]){
  const group=document.createElement('optgroup')
  group.label=label
  for(const i of ids)group.append(new Option(data.spot[i][0].replace('光影 · ',''),i))
  $('spots').append(group)
 }
 document.addEventListener('albumopen',()=>{clearInput();stop()})
 connectAlbum(i=>{
   jump(photoIds[i])
   if(hidden)$('hide').click()
 })
 quality.onchange=()=>{
   high=quality.value==='high'
   quality.blur();resize();light()
 }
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
  fly=false;resetMotion()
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
   let heading=glance?Math.atan2(pos.x-20.4,-47.65-pos.y):Math.atan2(pos.x-u,v-pos.y)
   // 到达北岸前沿桥面转向西岸亭，视线越过水面。
   if(route===trails.arch[0]&&pos.y>-20){
     const t=T.MathUtils.smoothstep(pos.y,-20,-14.25)
     heading=2.31*t
     pitch+=(-.063-pitch)*Math.min(1,step*.98)*t
   }
   const turn=heading-yaw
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
  fly=!fly;resetMotion()
 }
 $('portal').onclick=()=>{
  if(!poi)return
  jumpH=0;jumpV=0;jumpBase=0
  stop();preset=null
  pos.fromArray(poi,3);foot=pos.z;pos.z+=1.62;eye=1.62;fly=false;yaw=poi[7];pitch=0;resetMotion()
 }
 $('hide').onclick=()=>{
  hidden=!hidden;dirty=true
  document.querySelectorAll('header,footer,#pad').forEach(el=>el.style.display=hidden?'none':'')
 }
 function changeLens(){
  try{localStorage.setItem('qy-lens',lens.value)}catch{}
  if(!manualZoom&&rig.pose.mounted)aimFov=lens.value==='chest'?walkFov():originalFov
  lens.blur();dirty=true
 }
 function walkFov(){
   return Math.max(originalFov,cam.aspect<.86?84:70)
 }
 lens.onchange=changeLens
 easy.onchange=e=>{if(e.matches){lens.value='steady';dirty=true}}
 function zoom(factor){
   preset=null;manualZoom=true
   aimFov=T.MathUtils.clamp(aimFov*factor,27,106)
   dirty=true
 }
 // Direct drag applies the exact input angle at the next render, without trailing.
 function dragLook(dx,dy){
   const sensitivity=T.MathUtils.clamp(cam.fov*Math.PI/180/innerHeight*1.55,.0009,.0045)
   const nextYaw=aimYaw-dx*sensitivity
   const nextPitch=T.MathUtils.clamp(aimPitch-dy*sensitivity,-1.552,1.552)
   if(nextYaw===aimYaw&&nextPitch===aimPitch)return
   yaw=aimYaw=nextYaw
   pitch=aimPitch=nextPitch
   lookChanged=true;dirty=true
 }
 let pressX=0,pressY=0,dragged=false
 canvas.onpointerdown=e=>{
   if(e.button!==0&&e.pointerType!=='touch')return
   stop();preset=null
   dragged=touch.size>0;pressX=e.clientX;pressY=e.clientY
   canvas.setPointerCapture(e.pointerId)
   touch.set(e.pointerId,{x:e.clientX,y:e.clientY})
 }
 function pointerMotion(e){
   const before=touch.get(e.pointerId)
   if(!before)return
   const point={x:e.clientX,y:e.clientY}
   if((point.x-pressX)**2+(point.y-pressY)**2>25)dragged=true
   touch.set(e.pointerId,point)
   if(touch.size>1){
     let other
     for(const [id,p] of touch)if(id!==e.pointerId){other=p;break}
     const distance=p=>Math.max(12,Math.hypot(p.x-other.x,p.y-other.y))
     const ratio=distance(before)/distance(point)
     if(ratio!==1)zoom(ratio)
     return
   }
   dragLook(point.x-before.x,point.y-before.y)
 }
 canvas.onpointermove=pointerMotion
 canvas.onpointerup=e=>{pointerMotion(e);touch.delete(e.pointerId)}
 canvas.onpointercancel=canvas.onlostpointercapture=e=>touch.delete(e.pointerId)
 canvas.onclick=()=>{if(hidden&&!dragged)$('hide').click()}
 canvas.onwheel=e=>{
   e.preventDefault()
   const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)
   zoom(Math.exp(T.MathUtils.clamp(delta*(e.ctrlKey?.006:.001),-.22,.22)))
 }
 function clearInput(){
   keys.clear();touch.clear();lookChanged=false;vx=vy=vz=ground.vx=ground.vy=0
   aimYaw=yaw;aimPitch=pitch
 }
 window.onkeydown=e=>{
  if($('album').open)return
  if(e.target.tagName==='SELECT'||e.ctrlKey||e.metaKey||e.altKey)return
  if(e.code==='Space'&&!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)&&!e.target.isContentEditable){
   e.preventDefault()
   if(!e.repeat){
    if(poi)$('portal').click()
    else if(jumpH===0&&jumpV===0){stop();preset=null;jumpBase=fly?pos.z:0;jumpV=4.8}
   }
  }
  if(!e.repeat&&e.code==='KeyC'&&!e.ctrlKey&&!e.metaKey){
   lens.value=lens.value==='chest'?'steady':'chest';changeLens()
  }
  if(!e.repeat&&e.code==='KeyF')$('mode').click()
  if(!e.repeat&&e.code==='KeyH')$('hide').click()
  if(!e.repeat)keys.add(e.code)
 }
 window.onkeyup=e=>keys.delete(e.code)
 window.onblur=clearInput
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput()})
 for(const b of document.querySelectorAll('#pad button')){
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.k)}
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>keys.delete(b.dataset.k)
 }
 let motionTime=0,motionSamples=0,motionLevel=0
 canvas.style.transformOrigin='left bottom'
 canvas.style.willChange='transform'
 function pixelBudget(){
   const side=Math.max(1,innerWidth,innerHeight)
   const full=Math.min(devicePixelRatio,high?1.7:1.1,(high?2140:1230)/side)
   const cap=high?1240-motionLevel*145:912-motionLevel*84
   const ratio=travelling?Math.min(full,cap/side):full
   const width=Math.max(1,Math.floor(innerWidth*full)),height=Math.max(1,Math.floor(innerHeight*full))
   if(canvas.width!==width||canvas.height!==height)renderer.setDrawingBufferSize(width,height,1)
   const w=Math.max(1,Math.floor(innerWidth*ratio+1e-7)),h=Math.max(1,Math.floor(innerHeight*ratio+1e-7))
   renderer.setViewport(0,0,w,h)
   canvas.style.transform='scale('+width/w+','+height/h+')'
   uniforms.mirrorPixel.value.set(2/w,2/h)
   uniforms.sprayPixels.value=uniforms.weatherPixels.value=h*.5
 }
 function resize(){
  canvas.style.width=innerWidth+'px'
  canvas.style.height=innerHeight+'px'
  pixelBudget()
  const shadow=high?2048:1024
  if(sun.shadow.mapSize.x!==shadow){
    sun.shadow.mapSize.set(shadow,shadow)
    if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}
    last.x=Infinity
  }
  resetMirror=true
  cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();dirty=true
  if(preset!==null&&data.spot[preset]&&!tour)frame(preset,data.spot[preset])
 }
 window.onresize=resize
 resize()
 const initial=location.hash?Number(location.hash.slice(1)):data.photoStart
 window.onhashchange=()=>jump(Number(location.hash.slice(1))||0)
 jump(data.spot[initial]?initial:0)
 let prev=performance.now()
 const springFlowEpoch=prev;let springFlowLast=-Infinity;
 // 停步动画播放多帧后，部分驱动第一次重写静态化的实例缓冲区会阻塞。
 // 分三批各保留一个浮点值的动态区，矩阵与已算好的植被筛选结果原样复用。
 const batches=scene.children.filter(m=>m.isInstancedMesh&&!m.instanceColor&&m.material!==glass)
 let batchFrame=0
 function springFlowDraw(t){
  springFlowClock.value=Math.max(0,(t-springFlowEpoch)*.001);
  springFlowLast=t;
  if(!travelling){
    for(let i=batchFrame++%3;i<batches.length;i+=3){
      const m=batches[i],a=m.instanceMatrix
      if(m.visible&&m.count&&!a.updateRanges.length){
        a.addUpdateRange(0,1)
        a.needsUpdate=true
      }
    }
  }
  renderer.render(scene,cam);
 }
 const down=code=>+keys.has(code)
 function loop(t){
  requestAnimationFrame(loop)
  const elapsed=Math.max(0,(t-prev)*.001),dt=Math.min(.085,elapsed);prev=t
  if($('album').open||document.hidden)return
  const u=down('KeyD')-down('KeyA'),v=down('KeyW')-down('KeyS'),w=fly?down('KeyE')-down('KeyQ'):0
  const fast=down('ShiftLeft')||down('ShiftRight')
  // Count a short visible slow frame without catching up long stalls.
  const groundDt=Math.min(.2,elapsed)
  const startX=pos.x,startY=pos.y
  let moving=lookChanged;lookChanged=false
  if(u||v||w){
    if(tour)stop()
    preset=null
  }
  if(tour){
    follow(dt*(fast?3.7:1.74))
    aimYaw=yaw;aimPitch=pitch
    moving=true
  }else{
    if(yaw!==aimYaw||pitch!==aimPitch){
      yaw=damp(yaw,aimYaw,51,dt,.00009)
      pitch=damp(pitch,aimPitch,51,dt,.00009)
      moving=true
    }
    if(u||v||w||vx||vy||vz||ground.vx||ground.vy){
      const c=Math.cos(yaw),s=Math.sin(yaw)
      if(fly){
        const speed=Math.max(8,pos.z*.24)*(fast?2.7:1)/Math.max(1,Math.hypot(u,v,w))
        const rate=u||v||w?13:20
        vx=damp(vx,(c*u-s*v)*speed,rate,dt,.008)
        vy=damp(vy,(s*u+c*v)*speed,rate,dt,.008)
        vz=damp(vz,w*speed,rate,dt,.008)
        pos.x+=vx*dt;pos.y+=vy*dt
        pos.z=Math.max(1.62,(physics.recoverFloor(pos.x,pos.y)??-Infinity)+1.35,pos.z+vz*dt)
      }else{
        foot=groundMotion(ground,pos,foot,physics,u,v,c,s,fast,groundDt)
        pos.z=foot+eye
      }
      moving=!!(moving||pos.x!==startX||pos.y!==startY||vz)
    }
  }
  if(jumpH>0||jumpV!==0){
    jumpV-=16*dt;jumpH+=jumpV*dt
    if(jumpH<=0){jumpH=0;jumpV=0}
    pos.z=(fly?jumpBase:foot)+jumpH+(fly?0:eye)
    moving=true
  }
  const travel=Math.hypot(pos.x-startX,pos.y-startY)
  const chest=!fly&&lens.value==='chest'
  if(chest&&!pose.mounted&&travel>.00001&&!manualZoom)aimFov=walkFov()
  if(travel>.00001&&preset!==null)preset=null
  if(rig.update(!fly&&!tour?groundDt:dt,travel,yaw,foot,eye,!fly&&!jumpH,chest))moving=true
  if(cam.fov!==aimFov){
    cam.fov=damp(cam.fov,aimFov,manualZoom?25:6,dt,.014)
    cam.updateProjectionMatrix();moving=true
  }
  if(moving){
    lastInput=t;dirty=true
  }
  const active=t-lastInput<195
  // Motion has a separate render budget. Steady frames keep the selected full resolution.
  if(travelling&&active&&elapsed>0&&elapsed<.18){
    motionTime+=elapsed;motionSamples++
    if(motionTime>.52){
      const mean=motionTime/motionSamples
      const next=mean>.025?Math.min(2,motionLevel+1):mean<.013?Math.max(0,motionLevel-1):motionLevel
      if(next!==motionLevel){motionLevel=next;pixelBudget();dirty=true}
      motionTime=0;motionSamples=0
    }
  }
  if(active!==travelling){
    motionTime=0;motionSamples=0
    if(active)motionLevel=0
    travelling=active
    if(!active)resetMirror=true
    pixelBudget();dirty=true
  }
  // 中间两扇门按与门洞的距离向体育馆内偏转，双向通行。独立梯间各层为常开门。
  const target=pos.z>.9&&pos.z<4.15&&Math.abs(pos.y+186.91)<1.94?
    1-T.MathUtils.smoothstep(Math.abs(pos.x-59.259),1.15,2.95):0
  if(opening!==target){
    opening=damp(opening,target,14,dt,.0004)
    for(const [leaf,m,side] of doorLeaves){
      leaf.matrix.makeRotationZ(side*opening*Math.PI*.498)
      leaf.matrix.setPosition(m[12],m[13],m[14])
      leaf.matrixWorldNeedsUpdate=true
    }
    dirty=true
    if(opening===target)resetMirror=true
  }
  if(updateKejianDoor(pos,dt))dirty=true
  const wetAnimation=weather.tick(Math.min(.25,elapsed),high)
  if(weather.refreshSurface)dirty=resetMirror=true
  if(!dirty){
    // 停步后仍可见的水流和降水统一按 60 Hz 上限刷新。没有动态内容时保持休眠。
    const due=t-springFlowLast>=1000/60-1.5
    if(due&&(wetAnimation||poolView.moving||breezeVisible||springFlowVisible(cam,renderer.domElement.clientHeight)))springFlowDraw(t)
    return
  }
  const near=pos.z>37?.92:pos.z>9?.31:fly?.115:.075
  if(cam.near!==near){cam.near=near;cam.updateProjectionMatrix()}
  const facing=yaw+pose.yaw,rise=pitch+pose.pitch
  const left=Math.sin(facing),ahead=Math.cos(facing)
  cam.position.set(pos.x+pose.right*ahead-pose.forward*left,pos.y+pose.right*left+pose.forward*ahead,pos.z+pose.height)
  cam.lookAt(cam.position.x-left*Math.cos(rise),cam.position.y+ahead*Math.cos(rise),cam.position.z+Math.sin(rise))
  if(pose.roll)cam.rotateZ(pose.roll)
  dome.position.copy(cam.position)
  if(last.distanceTo(pos)>(pos.z>40?23:12))refresh()
  springFlowClock.value=Math.max(0,(t-springFlowEpoch)*.001)
  weather.capture(prepare,high)
  poolView.update(t,high&&!travelling,resetMirror,travelling,prepare,foot)
  resetMirror=false
  prepare(cam)
  poi=data.portal.find(([x,y,z])=>Math.hypot(pos.x-x,pos.y-y,pos.z-z-1.62)<2.3)
  const hidePortal=hidden||!poi
  if($('portal').hidden!==hidePortal)$('portal').hidden=hidePortal
  if(poi&&$('portal').textContent!==poi[6]+'　空格')$('portal').textContent=poi[6]+'　空格'
  const mode=fly?'切换步行':'切换飞行'
  if($('mode').textContent!==mode)$('mode').textContent=mode
  const inPlan=plan()
   const start=data.spot[+$('spots').value]||data.spot[0]
  const nearSpot=(place.startsWith('南区 · ')||place.startsWith('北区 · ')) && Math.hypot(pos.x-start[1],pos.y-start[2])<7
  const label=photoSpot(preset)&&!inPlan?place.slice(5):preset>=data.photoEnd?place:(inPlan?((preset===158?'北区二层　':'南区一层　')+$('plan').getAttribute('aria-label')):arrived?finish+' · 已到达':tour&&route===square?(pos.x<-41?'钟楼弧廊':pos.x<-9?'克俭楼一层弧廊':pos.x<15?'跨路长廊':pos.y>34?'谦益楼架空段':'十字廊北段'):fly?place:physics.room(pos.x,pos.y,foot)||(tour&&route===north?'北区外廊':nearSpot?place:'校园步道'))
  const status=label+'　·　'+(fly?'飞行':chest&&pose.mounted?'胸挂':'步行')+' '+(pos.z+(chest&&pose.mounted?1.39-eye:0)).toFixed(1)+' m'
  if($('place').textContent!==status)$('place').textContent=status
  springFlowDraw(t);dirty=false
 }
 loop(prev);$('load').remove()
}
start().catch(e=>{
  $('progress').textContent='三维载入失败 · '+e.message
  $('explore').textContent='暂时无法漫游'
  document.querySelector('.splash .line').hidden=true
  console.error(e)
})
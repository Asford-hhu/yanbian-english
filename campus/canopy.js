import {stableFoliage} from './visibility.js?rev=b51d1d1e6a'
import {moveLeaves} from './breeze.js?rev=1202cc92bd'
import * as T from './three.module.js'

// 远景使用母版枝叶的三张透明渲染。树干、近处枝条和草叶保留几何体。
export async function canopy(scene,loader,data,section,u){
  const textures=await Promise.all([0,1,2].map(i=>loader.loadAsync('leaves'+i+'.png')))
  let seed=91245
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const sets=[[],[],[]]
  const add=(x,y,z,w,h,belt=false)=>{
    const bucket=sets[Math.floor(random()*3)]
    const t=random()*Math.PI
    const hue=.624+random()*.427
    const warmth=.94+.129*Math.sin(.46*x+.15*y)+.066*Math.sin(1.3*y)
    const light=belt?new T.Color(.76*hue,.83*hue,.81*hue):new T.Color(hue*warmth,hue+.052,hue*(1.89-warmth))
    const center=new T.Vector3(x,y,z)
    const lean=.16*Math.sin(x*7.17+y*1.93)
    const aspect=1.+.147*Math.cos(y*.59-x*.28)
    for(let i=0;i<(belt?2:3);i++){
      const slope=i===2?.25+lean:1.18+random()*.64+lean
      const rot=new T.Quaternion().setFromEuler(new T.Euler(slope,0,t+i*1.57,'ZXY'))
      const scale=new T.Vector3(w*aspect,(i===2?w*.95:h)*(1.46-.46*aspect),1)
      bucket.push([new T.Matrix4().compose(center,rot,scale),light,belt])
    }
  }
  for(const [key,,,,poses] of data.meshes){
    if(key.startsWith('VEG|tree|')&&key.endsWith('|far')){
      for(const m of poses){
        const x=m[12]+(m[0]+m[4])*.5,y=m[13]+(m[1]+m[5])*.5
        const w=Math.hypot(m[0],m[1]),h=m[10]
        if(h<1.2)continue
        add(x,y,m[14]+h*.48,w*1.52,h*1.51)
      }
    }else if(key==='QY_DETAIL|树冠'){
      for(const m of poses){
        const w=Math.hypot(m[0],m[1])
        add(m[12],m[13],m[14],w*8.5,m[10]*6.74)
      }
    }
  }
  // 校界外只表现远处林带，避免空地与天际线直接相交。
  for(let i=0;i<570;i++){
    const x=-195-random()*43,y=random()*433-216,h=6.7+random()*10
    add(x,y,h*.44,h*1.72,h*1.77,true)
  }
  for(let i=0;i<1580;i++){
    const a=random()*Math.PI*2,d=332+random()*51,h=8+random()*17
    add(d*Math.cos(a),d*Math.sin(a),h*.44,h*1.72,h*1.77,true)
  }
  // 补足远处浓淡相间的植被。画面中的小片白檐和灰瓦只作远景色块。
  for(let i=0;i<313;i++){
    const x=68+random()*213,y=228+random()*82,h=5.2+random()*9.4
    add(x,y,h*.48,h*1.42,h*1.53,true)
  }
  for(let i=0;i<258;i++){
    const x=-295+random()*508,y=280+random()*46,h=6+random()*12
    add(x,y,h*.42,h*1.67,h*1.54,true)
  }
  const plane=new T.PlaneGeometry()
  const meshes=sets.map((items,i)=>{
    const map=textures[i]
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=2
    const mat=new T.MeshBasicMaterial({map,alphaTest:.36,depthWrite:true,side:T.DoubleSide,alphaToCoverage:true})
    // 沿叶簇的受光边缘托雪，透空区域仍由原始叶片的透明度裁切。
    mat.onBeforeCompile=shader=>{
      moveLeaves(shader,u,'far')
      shader.uniforms.snowDepth=u.snowDepth
      shader.uniforms.wetness=u.wetness
      // 俯视时按叶片本身的明暗托雪，减弱交叉叶片的竖向分界。
      shader.vertexShader='varying float overhead;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        overhead=smoothstep(.36,.82,normalize(cameraPosition-instanceMatrix[3].xyz).z);
      `)
      shader.fragmentShader='varying float overhead; uniform float snowDepth,wetness;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float leafLuma=dot(diffuseColor.rgb,vec3(.23,.67,.10));
        float cap=smoothstep(.29,.82,vMapUv.y+.30*leafLuma);
        cap=mix(cap,.24+.69*smoothstep(.045,.43,leafLuma),overhead);
        float snowLine=smoothstep(.05,.30,leafLuma+.065*cap);
        diffuseColor.rgb=mix(diffuseColor.rgb*(1.-wetness*.19),vec3(.53,.64,.73),snowDepth*cap*(.28+.65*snowLine));
      `)
    }
    const mesh=new T.InstancedMesh(plane,mat,items.length)
    mesh.name='校荫 · '+i
    // 镜像和主视口切换会重排树冠，避免驱动把它当作静态缓冲区。
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(items.length*3),3).setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.castShadow=true
    scene.add(mesh)
    return mesh
  })
  // 远景绘片随大气变色，不包含任何通行或室内信息。
  const tile=document.createElement('canvas')
  tile.width=384;tile.height=268
  const ctx=tile.getContext('2d')
  ctx.fillStyle='#9a4b3a';ctx.fillRect(48,95,288,168)
  ctx.fillStyle='#ddd6c4';ctx.fillRect(42,179,300,10)
  ctx.fillStyle='#bfb8aa';ctx.fillRect(46,226,292,34)
  ctx.fillStyle='#584843';ctx.fillRect(47,111,290,9)
  ctx.fillStyle='#efe7d6';ctx.fillRect(20,92,344,19)
  ctx.fillStyle='#344251'
  ctx.beginPath();ctx.moveTo(4,92);ctx.lineTo(79,25);ctx.lineTo(305,25);ctx.lineTo(380,92);ctx.closePath();ctx.fill()
  ctx.strokeStyle='#8b96a2';ctx.lineWidth=2
  for(let x=11;x<377;x+=7){ctx.beginPath();ctx.moveTo(x,91);ctx.lineTo(80+(x-11)*.61,29);ctx.stroke()}
  ctx.fillStyle='#c3b99f';ctx.fillRect(76,22,232,7)
  const distantColor=new T.CanvasTexture(tile)
  distantColor.colorSpace=T.SRGBColorSpace
  const backdrop=new T.Mesh(plane,new T.MeshBasicMaterial({map:distantColor,transparent:true,depthWrite:false}))
  backdrop.position.set(-176,-129.04,3.372);backdrop.rotation.set(Math.PI/2,0,Math.PI/2,'ZXY')
  backdrop.scale.set(9.67,6.85,1)
  backdrop.name='校荫 · 远景屋瓦';scene.add(backdrop)
  const ball=new T.Sphere()
  // 静态枝叶的中心、包围半径及背景密度只需计算一次。
  const views=sets.map((list,i)=>{
    const bounds=new Float64Array(list.length*4)
    const full=[],light=[],reflected=[]
    for(let j=0;j<list.length;j++){
      const [matrix,,belt]=list[j],a=matrix.elements
      const k=4*j
      bounds[k]=a[12];bounds[k+1]=a[13];bounds[k+2]=a[14]
      bounds[k+3]=.71*matrix.getMaxScaleOnAxis()
      if(!belt)reflected.push(j)
      if(!belt||j%3!==2)full.push(j)
      if(!belt||j%3===0)light.push(j)
    }
    const m=meshes[i]
    const slots=stableFoliage(list.length,[m.instanceMatrix,m.instanceColor],(slot,id)=>{
      m.setMatrixAt(slot,list[id][0])
      m.setColorAt(slot,list[id][1])
    })
    return {bounds,full,light,reflected,slots}
  })
  return (pos,mode,high,cut,frustum,shadowRadius,mirror)=>{
    backdrop.visible=!cut&&!mirror&&pos.x> -155&&pos.z<32
    if(backdrop.visible){
      backdrop.material.opacity=T.MathUtils.smoothstep(pos.x,-155,-129)*(1.-T.MathUtils.smoothstep(pos.z,14,32))
      backdrop.material.color.set([0xffffff,0xb18f89,0x63657e,0xb3bfcb,0xd3def2][mode])
    }
    meshes.forEach((m,i)=>{
      m.visible=!cut
      if(cut)return
      const list=sets[i]
      const reach=mirror?85:Math.max(235,pos.z+184)
      const {bounds,full,light,reflected,slots}=views[i]
      const indices=mirror?reflected:high?full:light
      for(let n=0;n<indices.length;n++){
        const j=indices[n],k=4*j
        const x=bounds[k],y=bounds[k+1],z=bounds[k+2]
        const d=(pos.x-x)**2+(pos.y-y)**2+(pos.z-z)**2
        if(!list[j][2]&&(d<12||d>reach*reach))continue
        if(d>shadowRadius*shadowRadius){
          ball.center.set(x,y,z)
          ball.radius=bounds[k+3]
          if(!frustum.intersectsSphere(ball))continue
        }
        slots.keep(j)
      }
      m.material.color.set([0xffffff,0x9697b9,0x424e72,0xb1baca,0xc2cfd4][mode])
      m.count=slots.finish()
      m.visible=m.count>0
      m.castShadow=high&&pos.z<127
    })
  }
}

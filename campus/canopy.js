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
    const hue=.78+random()*.36
    const light=belt?new T.Color(.76*hue,.83*hue,.81*hue):new T.Color(hue,hue+.04,hue*.97)
    const center=new T.Vector3(x,y,z)
    for(let i=0;i<(belt?2:3);i++){
      const slope=i===2?.25:1.18+random()*.64
      const rot=new T.Quaternion().setFromEuler(new T.Euler(slope,0,t+i*1.57,'ZXY'))
      const scale=new T.Vector3(w,i===2?w*.95:h,1)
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
  const plane=new T.PlaneGeometry()
  const meshes=sets.map((items,i)=>{
    const map=textures[i]
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=2
    const mat=new T.MeshBasicMaterial({map,alphaTest:.36,depthWrite:true,side:T.DoubleSide,alphaToCoverage:true})
    // 沿叶簇的受光边缘托雪，透空区域仍由原始叶片的透明度裁切。
    mat.onBeforeCompile=shader=>{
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
    mesh.frustumCulled=false
    mesh.castShadow=true
    scene.add(mesh)
    return mesh
  })
  const ball=new T.Sphere()
  const last=sets.map(s=>new Int32Array(s.length).fill(-1))
  return (pos,mode,high,cut,frustum,shadowRadius,mirror)=>{
    meshes.forEach((m,i)=>{
      m.visible=!cut
      if(cut)return
      let count=0,first=sets[i].length,lastChanged=-1
      const list=sets[i]
      const reach=mirror?85:Math.max(235,pos.z+184)
      for(let j=0;j<list.length;j++){
        const [matrix,color,belt]=list[j]
        // 校外背景保留间隔分布的树丛，减少天际线处的透明重叠。
        if(belt&&(mirror||j%3===2||!high&&j%3===1))continue
        const a=matrix.elements
        const d=(pos.x-a[12])**2+(pos.y-a[13])**2+(pos.z-a[14])**2
        if(!belt&&(d<12||d>reach*reach))continue
        if(d>shadowRadius*shadowRadius){
          ball.center.set(a[12],a[13],a[14])
          ball.radius=.71*matrix.getMaxScaleOnAxis()
          if(!frustum.intersectsSphere(ball))continue
        }
        if(last[i][count]!==j){
          last[i][count]=j
          m.setMatrixAt(count,matrix)
          m.setColorAt(count,color)
          first=Math.min(first,count);lastChanged=count
        }
        count++
      }
      m.material.color.set([0xffffff,0x9697b9,0x424e72,0xb1baca,0xc2cfd4][mode])
      m.count=count
      m.visible=count>0
      m.castShadow=high&&pos.z<127
      if(lastChanged>=first){
        for(const buffer of [m.instanceMatrix,m.instanceColor]){
          let lo=first*buffer.itemSize,hi=(lastChanged+1)*buffer.itemSize
          // Keep pending uploads bounded without dropping any changed slot.
          for(const r of buffer.updateRanges){lo=Math.min(lo,r.start);hi=Math.max(hi,r.start+r.count)}
          buffer.clearUpdateRanges()
          buffer.addUpdateRange(lo,hi-lo)
          buffer.needsUpdate=true
        }
      }
    })
  }
}

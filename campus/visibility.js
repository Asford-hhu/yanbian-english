import * as T from './three.module.js'

// 同一批里的窗、树和桌椅可相距数百米。保存每一件的实际边界，原矩阵只读。
function limits(name){
  const near=name.endsWith('|near')
  if(name.startsWith('VEG|')||name.startsWith('V05|植栽·')){
    if(name.startsWith('V05|'))return [near,/苏铁|竹丛/.test(name)?19:/蕨|阔叶/.test(name)?10:6,66]
    if(name.includes('springPL'))return [near,6,48]
    if(name.startsWith('VEG|tree|'))return [near,22,185]
    return [near,13,86]
  }
  if(/木桌|双层床|升降桌|网罩|报告席|books_|室内·|场馆座椅|绿面黄凳|seat_|课堂|餐桌|课桌|置物|书桌|讲台|空间网架/.test(name))return [false,0,32]
  if(/外机及支架|AC·/.test(name))return [false,0,64]
  if(/班窗|双门|花槽|阳台/.test(name))return [false,0,110]
  if(/实景PL16|实景PL31|实景PL29/.test(name))return [false,0,32]
  if(/实景PL23/.test(name))return [false,0,33]
  if(name==='QY_DETAIL|树冠')return [false,0,49]
  if(name.endsWith('|草叶'))return [false,0,15]
  return [false,0,Infinity]
}

export function visibility(){
  const batches=[],buildings=[]
  const frustum=new T.Frustum(),pv=new T.Matrix4(),matrix=new T.Matrix4(),ball=new T.Sphere()
  function add(body,pane,poses){
    const geo=body.geometry
    if(!body.isInstancedMesh){
      geo.computeBoundingBox()
      buildings.push({body,pane,box:geo.boundingBox.clone().applyMatrix4(body.matrix)})
      return
    }
    const bounds=new Float32Array(poses.length*4)
    if(!geo.boundingSphere)geo.computeBoundingSphere()
    for(let i=0;i<poses.length;i++){
      ball.copy(geo.boundingSphere).applyMatrix4(matrix.fromArray(poses[i]))
      ball.center.toArray(bounds,i*4)
      bounds[4*i+3]=ball.radius+.12
    }
    body.instanceMatrix.setUsage(T.DynamicDrawUsage)
    body.frustumCulled=false
    if(pane)pane.frustumCulled=false
    const [near,transition,reach]=limits(body.name)
    const ids=new Int32Array(poses.length).fill(-1)
    batches.push({body,pane,poses,bounds,ids,near,transition,reach,
      tree:body.name.startsWith('VEG|tree|'),seats:body.name.includes('绿面黄凳')})
  }

  // 反射使用镜像相机。只在重建日照时保留视野以外、仍能投影到身边的物件。
  function select(camera,eye,high,cut,shadowRadius=0,mirror=false){
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const scale=mirror?.55:high?1:.73
    const skyView=eye.z>91
    const range=mirror?88:Infinity
    for(const {body,pane,box} of buildings){
      const inView=frustum.intersectsBox(box)&&(!mirror||box.distanceToPoint(eye)<range)
      body.visible=inView||!!shadowRadius&&body.castShadow
      if(pane)pane.visible=inView
    }
    for(const {body,pane,poses,bounds,ids,near,transition,reach,tree,seats} of batches){
      const radius=transition*scale
      const far=tree&&!mirror?(skyView?Infinity:Math.max(eye.z+118,reach*scale)):
        cut&&seats?Infinity:Math.min(range,reach*scale)
      const cast=shadowRadius&&body.castShadow?shadowRadius*shadowRadius:0
      let n=0,first=poses.length,lastChanged=-1
      for(let i=0;i<poses.length;i++){
        const a=poses[i]
        const d=(eye.x-a[12])**2+(eye.y-a[13])**2+(eye.z-a[14])**2
        if(d>far*far||transition&&near!==(d<radius*radius))continue
        if(d>cast){
          const off=i*4
          ball.center.fromArray(bounds,off)
          ball.radius=bounds[off+3]
          if(!frustum.intersectsSphere(ball))continue
        }
        if(ids[n]!==i){
          ids[n]=i
          body.instanceMatrix.array.set(a,n*16)
          first=Math.min(first,n);lastChanged=n
        }
        n++
      }
      body.count=n
      body.visible=n>0
      if(pane){pane.count=n;pane.visible=n>0}
      if(lastChanged>=first){
        const m=body.instanceMatrix
        let lo=first*m.itemSize,hi=(lastChanged+1)*m.itemSize
        // Preserve not-yet-uploaded slots when a pass culls the mesh.
        for(const r of m.updateRanges){lo=Math.min(lo,r.start);hi=Math.max(hi,r.start+r.count)}
        m.clearUpdateRanges()
        m.addUpdateRange(lo,hi-lo)
        m.needsUpdate=true
      }
    }
    return frustum
  }
  return {add,select}
}

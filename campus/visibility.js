import * as T from './three.module.js'

// 同一批里的窗、树和桌椅可相距数百米。保存每一件的实际边界，原矩阵只读。
function limits(name){
  if(name.startsWith('V09|林下'))return [false,0,42]
  const near=name.endsWith('|near')
  if(name.startsWith('Garden | petals '))return [near,3.75,24]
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

// 保留上次尚未被相机绘制的范围，避免反射和主画面交替时漏传。
function updateSpan(buffer,first,last){
  let lo=first*buffer.itemSize,hi=(last+1)*buffer.itemSize
  for(const r of buffer.updateRanges){lo=Math.min(lo,r.start);hi=Math.max(hi,r.start+r.count)}
  buffer.clearUpdateRanges()
  buffer.addUpdateRange(lo,hi-lo)
  buffer.needsUpdate=true
}

// 草叶和经过透明度裁切的树冠按深度写入。用末尾实例补空位，不移动其余整排。
// state 的 0、1、2 分别指不在列表、上一帧保留、这一帧可见。
export function stableFoliage(size,buffers,write){
  const ids=[],state=new Uint8Array(size)
  let previous=0
  function keep(id){
    if(state[id]===0)ids.push(id)
    state[id]=2
  }
  function finish(){
    let first=-1,last=-1
    for(let i=0;i<ids.length;i++){
      const old=ids[i]
      while(i<ids.length&&state[ids[i]]===1){
        state[ids[i]]=0
        const tail=ids.pop()
        if(i<ids.length)ids[i]=tail
      }
      if(i>=ids.length)break
      const id=ids[i]
      state[id]=1
      if(i<previous&&old===id)continue
      write(i,id)
      if(first<0)first=i
      last=i
    }
    if(first>=0)for(const a of buffers)updateSpan(a,first,last)
    previous=ids.length
    return previous
  }
  return {keep,finish}
}

export function visibility(){
  const batches=[],buildings=[]
  // 主画面和反射各用一份邻域。每次只缓存可能入选的物体，最终距离和视锥仍逐帧判断。
  const cache=[{},{}],step=2.5
  const region=n=>({items:new Int32Array(n),size:0})
  const frustum=new T.Frustum(),pv=new T.Matrix4(),matrix=new T.Matrix4(),ball=new T.Sphere()
  function add(body,pane,poses){
    const geo=body.geometry
    if(!body.isInstancedMesh){
      if(!geo.boundingBox)geo.computeBoundingBox()
      buildings.push({body,pane,box:geo.boundingBox.clone().applyMatrix4(body.matrix)})
      return
    }
    const bounds=new Float32Array(poses.length*4)
    const origins=new Float64Array(poses.length*3)
    if(!geo.boundingSphere)geo.computeBoundingSphere()
    for(let i=0;i<poses.length;i++){
      ball.copy(geo.boundingSphere).applyMatrix4(matrix.fromArray(poses[i]))
      for(let k=0;k<3;k++)origins[i*3+k]=poses[i][12+k]
      ball.center.toArray(bounds,i*4)
      bounds[4*i+3]=ball.radius+.12
    }
    body.instanceMatrix.setUsage(T.DynamicDrawUsage)
    body.frustumCulled=false
    if(pane)pane.frustumCulled=false
    const [near,transition,reach]=limits(body.name)
    const ids=new Int32Array(poses.length).fill(-1)
    const regions=[region(poses.length),region(poses.length)]
    const grass=body.name.endsWith('|草叶')&&!pane?
      stableFoliage(poses.length,[body.instanceMatrix],(slot,i)=>body.instanceMatrix.array.set(poses[i],slot*16)):null
    batches.push({body,pane,poses,bounds,ids,near,transition,reach,origins,regions,grass,
      tree:body.name.startsWith('VEG|tree|'),seats:body.name.includes('绿面黄凳')})
  }

  // 反射使用镜像相机。只在重建日照时保留视野以外、仍能投影到身边的物件。
  function select(camera,eye,high,cut,shadowRadius=0,mirror=false,moving=false){
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const scale=mirror?.55:moving?.62:high?1:.73
    const skyView=eye.z>91
    const garden=!cut&&eye.z<8&&eye.x>-171&&eye.x<-98&&eye.y>-49&&eye.y<49
    const range=mirror?(garden?60:88):garden&&moving?90:Infinity
    const pass=mirror?1:0
    const last=cache[pass]
    const refresh=last.moving!==moving||last.high!==high||last.cut!==cut||last.sky!==skyView||last.garden!==garden||eye.distanceToSquared(last)>step*step
    if(refresh)Object.assign(last,{x:eye.x,y:eye.y,z:eye.z,high,moving,cut,sky:skyView,garden})
    for(const {body,pane,box} of buildings){
      const detail=body.userData.detailRange
      const limit=detail?Math.min(detail*scale,range):garden?Math.min(range,high?132:115):range
      const inView=frustum.intersectsBox(box)&&(limit===Infinity||box.distanceToPoint(eye)<limit)
      body.visible=inView||!!shadowRadius&&body.castShadow&&(!garden||box.distanceToPoint(eye)<shadowRadius+18)
      if(pane)pane.visible=inView
    }
    for(const {body,pane,poses,bounds,ids,near,transition,reach,tree,seats,origins,regions,grass} of batches){
      const radius=transition*scale
      const localReach=garden&&!seats&&!tree&&reach===110?(high?75:64):reach
      const far=tree&&!mirror?(skyView?Infinity:Math.max(eye.z+118,reach*scale)):
        cut&&seats?Infinity:Math.min(range,localReach*scale)
      const cast=shadowRadius&&body.castShadow?shadowRadius*shadowRadius:0
      const local=regions[pass]
      if(refresh){
        // 树木最远距离还随视点高度改变，所以预留两倍位移。跨过俯视阈值立即重选。
        const limit=transition&&near?radius:far
        const outer=(limit+2*step)**2
        local.size=0
        for(let i=0;i<poses.length;i++){
          const k=3*i
          const d=(eye.x-origins[k])**2+(eye.y-origins[k+1])**2+(eye.z-origins[k+2])**2
          if(d<=outer)local.items[local.size++]=i
        }
      }
      let n=0,first=poses.length,lastChanged=-1
      for(let j=0;j<local.size;j++){
        const i=local.items[j],k=i*3
        const d=(eye.x-origins[k])**2+(eye.y-origins[k+1])**2+(eye.z-origins[k+2])**2
        if(d>far*far||transition&&near!==(d<radius*radius))continue
        if(d>cast){
          const off=i*4
          ball.center.fromArray(bounds,off)
          ball.radius=bounds[off+3]
          if(!frustum.intersectsSphere(ball))continue
        }
        if(grass){grass.keep(i);continue}
        if(ids[n]!==i){
          ids[n]=i
          body.instanceMatrix.array.set(poses[i],n*16)
          first=Math.min(first,n);lastChanged=n
        }
        n++
      }
      if(grass)n=grass.finish()
      body.count=n
      body.visible=n>0
      if(pane){pane.count=n;pane.visible=n>0}
      if(lastChanged>=first)updateSpan(body.instanceMatrix,first,lastChanged)
    }
    return frustum
  }
  return {add,select}
}

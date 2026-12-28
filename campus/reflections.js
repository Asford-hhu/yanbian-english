import * as T from './three.module.js'

// 高画质在近处复用同一张倒影贴图。水面有波纹，门厅的抛光地砖保持静止。
const ponds=[
  {bounds:new T.Box3(new T.Vector3(41,-199,.99),new T.Vector3(59.3,-160.65,1.02)),level:.994,hall:true},
  {bounds:new T.Box3(new T.Vector3(51,-158.53,.164),new T.Vector3(59.35,-143.14,.185)),level:.17,hall:true},
  {bounds:new T.Box3(new T.Vector3(-148.32,-29.45,.13),new T.Vector3(-111.68,-14.55,.14)),level:.134},
  {bounds:new T.Box3(new T.Vector3(-80.65,-26.71,.5),new T.Vector3(-66.91,-19.42,.51)),level:.502}
]
export function waterView(renderer,scene,cam,u,weather){
  const virtual=new T.PerspectiveCamera()
  const plane=new T.Plane(),cut=new T.Vector4(),q=new T.Vector4()
  const frustum=new T.Frustum(),pv=new T.Matrix4()
  const eye=new T.Vector3(),up=new T.Vector3(),axis=new T.Vector3()
  let target=null,stamp=-Infinity,visible=false
  function update(t,high,reset,moving,prepare){
    visible=false
    cam.updateMatrixWorld()
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
    const pool=ponds.find(({bounds,hall,level})=>{
      // 只计算相机所在半层的倒影，两个地坪共用同一张贴图。
      if(hall){
        if((cam.position.y>-159.59)!==(level<.5))return false
        if(cam.position.z>5.51||cam.position.x+cam.position.y< -140.75||bounds.distanceToPoint(cam.position)>4.6)return false
        if(cam.position.x<50.62 && cam.position.y>-177.)return false
      }
      return bounds.distanceToPoint(cam.position)<39&&frustum.intersectsBox(bounds)
    })
    if(!pool||cam.position.z<pool.level+.09){
      u.reflectionZ.value=-30
      return
    }
    visible=!pool.hall&&high&&pool.bounds.distanceToPoint(cam.position)<20
    if(!high||renderer.localClippingEnabled){u.reflectionZ.value=-30;return}
    if(!reset&&Math.abs(u.reflectionZ.value-pool.level)<.01&&(!moving||t-stamp<(pool.hall?155:192)))return
    stamp=t
    const h=pool.level
    if(!target)target=new T.WebGLRenderTarget(720,480,{depthBuffer:true})
    eye.copy(cam.position)
    eye.z=2*h-eye.z
    cam.getWorldDirection(axis);axis.z*=-1
    up.setFromMatrixColumn(cam.matrixWorld,1);up.z*=-1
    virtual.position.copy(eye)
    virtual.up.copy(up)
    virtual.lookAt(eye.add(axis))
    virtual.projectionMatrix.copy(cam.projectionMatrix)
    virtual.updateMatrixWorld()
    // 镜面为虚拟相机的斜近平面，排除水下部分和水面本身。
    plane.normal.set(0,0,1);plane.constant=-h-.009
    plane.applyMatrix4(virtual.matrixWorldInverse)
    cut.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant)
    const proj=virtual.projectionMatrix.elements
    q.set((Math.sign(cut.x)+proj[8])/proj[0],(Math.sign(cut.y)+proj[9])/proj[5],-1,(1+proj[10])/proj[14])
    cut.multiplyScalar(2/cut.dot(q))
    proj[2]=cut.x;proj[6]=cut.y;proj[10]=cut.z+1;proj[14]=cut.w
    virtual.projectionMatrixInverse.copy(virtual.projectionMatrix).invert()
    u.reflectionVP.value.multiplyMatrices(virtual.projectionMatrix,virtual.matrixWorldInverse)
    const prev=renderer.getRenderTarget(),show=weather.visible
    weather.visible=false
    u.reflectionZ.value=-30
    u.reflectionTex.value=null
    try{
      prepare(virtual,true)
      renderer.setRenderTarget(target)
      renderer.render(scene,virtual)
    }finally{
      renderer.setRenderTarget(prev)
      weather.visible=show
    }
    u.reflectionTex.value=target.texture
    u.reflectionZ.value=h
  }
  return {update,get moving(){return visible}}
}
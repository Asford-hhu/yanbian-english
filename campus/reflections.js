import * as T from './three.module.js'

// 保留原高光地坪范围。池水和室外湿地共用带深度的扩展视野。
const ponds=[
  {bounds:new T.Box3(new T.Vector3(41,-199,.99),new T.Vector3(59.3,-160.65,1.02)),level:.994,hall:true},
  {bounds:new T.Box3(new T.Vector3(51,-158.53,.164),new T.Vector3(59.35,-143.14,.185)),level:.17,hall:true},
  {bounds:new T.Box3(new T.Vector3(-151,-34,.13),new T.Vector3(-110.5,-13.5,.14)),level:.134},
  {bounds:new T.Box3(new T.Vector3(-80.65,-26.71,.5),new T.Vector3(-66.91,-19.42,.51)),level:.502},
  {bounds:new T.Box3(new T.Vector3(-154,-11.4,.13),new T.Vector3(-124,43.25,.14)),level:.134,garden:true}
]
export function reflectionInputs(){
  return {
    reflectionVP:{value:new T.Matrix4()},reflectionTex:{value:null},reflectionZ:{value:-30},
    reflectionDepth:{value:null},depthRow:{value:new T.Vector4()},
    liveMirrorVP:{value:new T.Matrix4()},mirrorEye:{value:new T.Vector4()},
    mirrorPixel:{value:new T.Vector2()},springHits:{value:Array.from({length:4},()=>new T.Vector3())},
    iceBasins:{value:ponds.filter(p=>!p.hall).map(({bounds:b})=>{
      const mid=b.getCenter(new T.Vector3()),size=b.getSize(new T.Vector3())
      return new T.Vector4(mid.x,mid.y,2/size.x,2/size.y)
    })},
    sprayPixels:{value:1}
  }
}

export function waterView(renderer,scene,cam,u,weather){
  const virtual=new T.PerspectiveCamera()
  const plane=new T.Plane(),cut=new T.Vector4(),q=new T.Vector4()
  const frustum=new T.Frustum(),pv=new T.Matrix4()
  const eye=new T.Vector3(),up=new T.Vector3(),axis=new T.Vector3()
  const lastEye=new T.Vector3(),lastDir=new T.Vector3()
  const basis=new T.Matrix4()
  const ground={level:0,ground:true}
  let target=null,visible=false,lastFov=0,previous=null
  // 每一帧都用实时镜头构造反射射线。缓存只保存周围景物的颜色和深度。
  function project(h){
    basis.copy(cam.matrixWorld).setPosition(0,0,0)
    const e=basis.elements
    e[2]*=-1;e[6]*=-1;e[10]*=-1;e[15]=0
    u.liveMirrorVP.value.multiplyMatrices(u.reflectionVP.value,basis).multiply(cam.projectionMatrixInverse)
    u.mirrorEye.value.set(eye.x,eye.y,eye.z,1).applyMatrix4(u.reflectionVP.value)
    u.reflectionZ.value=h
  }
  function update(t,high,reset,moving,prepare,foot=0){
    visible=false
    cam.updateMatrixWorld()
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
    let pool=ponds.find(({bounds,hall,level})=>{
      if(hall){
        if((cam.position.y>-159.59)!==(level<.5))return false
        if(cam.position.z>5.51||cam.position.x+cam.position.y< -140.75||bounds.distanceToPoint(cam.position)>4.6)return false
        if(cam.position.x<50.62 && cam.position.y>-177.)return false
      }
      return bounds.distanceToPoint(cam.position)<39&&frustum.intersectsBox(bounds)
    })
    cam.getWorldDirection(axis)
    if(!pool && u.wetness?.value>.035 && cam.position.z<15 && axis.z<.5){
      ground.level=Math.round(foot*5)*.2
      pool=ground
    }
    if(!pool||cam.position.z<pool.level+.09||renderer.localClippingEnabled){
      u.reflectionZ.value=-30
      previous=null
      return
    }
    visible=!pool.hall&&!pool.ground&&pool.bounds.distanceToPoint(cam.position)<33
    if(!high&&pool.hall){u.reflectionZ.value=-30;previous=null;return}
    const h=pool.level
    eye.copy(cam.position);eye.z=2*h-eye.z
    axis.z*=-1
    const tangent=Math.tan(cam.fov*Math.PI/360)
    const turn=Math.min(.235,.28*tangent*Math.min(1,cam.aspect))
    const travel=pool.hall?.31:pool.ground?1.65:.84
    const reuse=!reset&&previous===pool&&eye.distanceToSquared(lastEye)<travel*travel&&
      axis.dot(lastDir)>Math.cos(turn)&&tangent<lastFov*1.23&&tangent>lastFov*.69
    if(reuse){project(h);return}
    // 流畅档只提高两处池水的倒影采样，雨天地面仍沿用原分辨率。
    const width=high?(pool.ground?672:1024):pool.ground?512:768
    const height=Math.round(width/Math.max(.79,Math.min(1.78,cam.aspect)))
    if(!target){
      target=new T.WebGLRenderTarget(width,height,{depthBuffer:true})
      target.depthTexture=new T.DepthTexture(width,height,T.UnsignedIntType)
    }else target.setSize(width,height)
    virtual.position.copy(eye)
    up.setFromMatrixColumn(cam.matrixWorld,1);up.z*=-1
    virtual.up.copy(up)
    virtual.lookAt(eye.x+axis.x,eye.y+axis.y,eye.z+axis.z)
    virtual.projectionMatrix.copy(cam.projectionMatrix)
    virtual.projectionMatrix.elements[0]/=1.36
    virtual.projectionMatrix.elements[5]/=1.36
    virtual.updateMatrixWorld()
    // 斜近裁面只保留反射面上方的几何体。
    plane.normal.set(0,0,1);plane.constant=-h-(pool.ground?.085:.009)
    plane.applyMatrix4(virtual.matrixWorldInverse)
    cut.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant)
    const proj=virtual.projectionMatrix.elements
    q.set((Math.sign(cut.x)+proj[8])/proj[0],(Math.sign(cut.y)+proj[9])/proj[5],-1,(1+proj[10])/proj[14])
    cut.multiplyScalar(2/cut.dot(q))
    proj[2]=cut.x;proj[6]=cut.y;proj[10]=cut.z+1;proj[14]=cut.w
    virtual.projectionMatrixInverse.copy(virtual.projectionMatrix).invert()
    const inv=virtual.projectionMatrixInverse.elements
    u.depthRow.value.set(inv[3],inv[7],inv[11],inv[15])
    u.reflectionVP.value.multiplyMatrices(virtual.projectionMatrix,virtual.matrixWorldInverse)
    const prev=renderer.getRenderTarget(),show=weather.visible
    weather.visible=false
    u.reflectionZ.value=-30
    u.reflectionTex.value=null
    u.reflectionDepth.value=null
    try{
      prepare(virtual,true)
      renderer.setRenderTarget(target)
      renderer.render(scene,virtual)
    }finally{
      renderer.setRenderTarget(prev)
      weather.visible=show
    }
    u.reflectionTex.value=target.texture
    u.reflectionDepth.value=target.depthTexture
    lastFov=tangent;lastDir.copy(axis);lastEye.copy(eye);previous=pool
    project(h)
  }
  return {update,get moving(){return visible}}
}

// 缓存深度结合当前反射射线做视差校正。镜头移动时，不用上一次取景的屏幕坐标。
export const mirrorCode=`
uniform sampler2D reflectionDepth;
uniform vec4 depthRow,mirrorEye;
uniform vec2 mirrorPixel;
uniform mat4 liveMirrorVP;
uniform vec3 springHits[4];
#ifdef QY_OPEN_WATER
uniform vec4 iceBasins[3];
// 只在冰层上绘制稀疏细纹。两块冰晶的距离差给出裂纹位置，边缘宽度随像素变化。
float frostSeam(vec2 p,float footprint){
  vec2 block=floor(p),local=fract(p);
  vec2 dist=vec2(10.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 o=vec2(float(x),float(y));
    vec3 h=fract((block+o).xyx*vec3(.1031,.11369,.13787));
    h+=dot(h,h.yzx+31.32);
    vec2 off=fract((h.xx+h.yz)*h.zy);
    vec2 d=o+.08+.84*off-local;
    float q=dot(d,d);
    dist=vec2(min(q,dist.x),min(max(q,dist.x),dist.y));
  }
  float line=sqrt(dist.y)-sqrt(dist.x);
  float width=.0027+.32*min(footprint,.06);
  return (1.-smoothstep(.0,width*1.6,line))*(1.-smoothstep(.006,.049,footprint));
}
#endif
float inverseDistance(vec2 st){
  float z=textureLod(reflectionDepth,st,0.).r;
  if(z>=.999999)return 0.;
  return max(0.,dot(depthRow,vec4(vec3(st,z)*2.-1.,1.)));
}
vec3 sceneMirror(vec3 p,vec2 bend,vec3 fallback,float blur){
  vec4 ray=liveMirrorVP*vec4(gl_FragCoord.xy*mirrorPixel-1.,1.,1.);
  if(ray.w<.06)return fallback;
  vec4 origin=mirrorEye+2.*(p.z-reflectionZ)*reflectionVP[2];
  vec2 axis=ray.xy/ray.w;
  vec2 uv=axis*.5+.5+bend;
  vec2 parallax=.5*(origin.xy-axis*origin.w);
  if(dot(parallax,parallax)>.00000001){
    float reach=max(.015,abs((reflectionVP*vec4(p,1.)).w));
    float invZ=min(1./reach,inverseDistance(uv+parallax/(reach+4.)));
    vec2 best=uv+parallax*invZ;
    float nearZ=min(1./reach,inverseDistance(best));
    uv+=parallax*mix(invZ,nearZ,.67);
  }
  vec2 edge=min(uv,1.-uv);
  float fade=smoothstep(.005,.070,min(edge.x,edge.y));
  vec3 c=textureLod(reflectionTex,uv,0.).rgb;
  if(blur>.0){
    vec2 q=vec2(.78*blur,blur);
    c=.34*c+.165*(textureLod(reflectionTex,uv+q,0.).rgb+textureLod(reflectionTex,uv-q,0.).rgb
       +textureLod(reflectionTex,uv+vec2(q.x,-q.y),0.).rgb+textureLod(reflectionTex,uv+vec2(-q.x,q.y),0.).rgb);
  }
  return mix(fallback,c,fade);
}
// 有方向的重力波，叠加碎波。高频部分按屏幕像素覆盖范围连续淡出。
vec2 waveSlope(vec2 p,float t,float footprint){
  float swell=sin(dot(p,vec2(3.9,1.2))-t*4.12);
  float crossWave=sin(dot(p,vec2(-1.1,6.4))-t*5.05+.48*swell);
  vec2 phase=p+vec2(swell,crossWave)*.038;
  vec2 w=vec2(.56*swell-.12*crossWave,.24*swell+.62*crossWave);
  vec2 chop=vec2(sin(dot(phase,vec2(12.8,6.3))-t*8.4),cos(dot(phase,vec2(3.2,-16.7))-t*8.95));
  vec2 fine=vec2(sin(dot(phase,vec2(27.,13.))+t*12.1),cos(dot(phase,vec2(8.,32.))-t*12.7));
  return .55*w+.45*chop*(1.-smoothstep(.044,.24,footprint))+.20*fine*(1.-smoothstep(.019,.097,footprint));
}
vec4 springRipples(vec2 p,float t){
  vec4 total=vec4(0.);
  for(int i=0;i<4;i++){
    vec2 delta=p-springHits[i].xy;
    float d=length(delta);
    if(d>2.95)continue;
    vec2 radial=delta/max(.024,d);
    float phase=24.5*d-t*15.45+float(i)*1.72+.34*sin(13.*delta.y+9.*delta.x+t*.84);
    float pulse=sin(phase+.43*radial.y+.34*sin(t*2.98-d*4.9));
    float decay=(1.-smoothstep(.12,2.95,d))/(1.+2.5*d);
    float rough=sin(38.4*d-t*18.7+1.35*radial.x);
    total.xy+=(2.6*pulse+.95*rough)*radial*decay;
    float crest=smoothstep(.52,.99,pulse);
    total.w+=crest*decay*smoothstep(.095,.275,d)*(.69+.31*rough);
    float fall=length(delta*vec2(2.99,5.35));
    total.z+=(1.-smoothstep(.12,1.18,fall))*(.77+.23*rough);
  }
  return total;
}
`
export const waterLight=`
if(style==35. || style==9.){
  vec2 p=campusPoint.xy;
  float footprint=length(fwidth(p));
  float veil=1.-smoothstep(.09,.58,footprint);
  float ice=0.,shore=0.,cloud=0.,crystal=0.,fissure=0.,apron=0.;
  vec2 grainIce=vec2(0.);
  if(snowDepth>.001){
    // 先冻结岸边，中央的水窗逐渐合拢。所有冰纹锁定在世界坐标。
    vec4 basin=style==35.?(campusPoint.y>-12.?iceBasins[2]:iceBasins[0]):iceBasins[1];
    float rim=length((p-basin.xy)*basin.zw);
    if(rim>1.55)rim=0.;
    vec3 a=vec3(.47,.17,0.),b=vec3(-a.y,a.x,0.);
    float coast=4.-(edgeCover(campusPoint+a)+edgeCover(campusPoint-a)+
                    edgeCover(campusPoint+b)+edgeCover(campusPoint-b));
    shore=max(smoothstep(.49,1.055,rim),min(1.,coast*.46));
    vec2 q=mat2(.78,-.626,.626,.78)*p;
    float mip=clamp(log2(max(.001,footprint)*210.),.85,6.);
    float s=textureLod(atlas,vec3(q*.41,3.),mip).r;
    float f=textureLod(atlas,vec3(q*.31,4.),mip).r;
    grainIce=vec2(s,f)-vec2(.405,.36);
    cloud=wearField(q*.84+grainIce*.46);
    crystal=smoothstep(.14,.78,.49*cloud+.46*f+.13*s);
    if(style==9.&&abs(campusPoint.z-springHits[0].z)<.035){
      float nearest=10.;
      for(int j=0;j<4;j++){
        vec2 d=(p-springHits[j].xy)*vec2(2.7,4.7);
        nearest=min(nearest,dot(d,d));
      }
      apron=(1.-smoothstep(.12,1.7,nearest+.29*(s+f-.76)))*smoothstep(.35,.94,snowDepth);
    }
    float onset=.73-.54*shore+.29*(cloud-.5)+.17*(f-.4);
    ice=max(apron,smoothstep(.0,.18,snowDepth-clamp(onset,.045,.805)));
    if(ice>0.&&footprint<.049){
      vec2 cells=q*vec2(.44,.36)+.17*vec2(cloud,wearField(p*1.38))+.038*grainIce;
      fissure=frostSeam(cells,footprint)*smoothstep(.29,.72,cloud+.22*s);
    }
  }
  float liquid=1.-ice;
  vec2 ripple=vec2(0.);
  if(liquid>.0)ripple=waveSlope(p,clockT,footprint)*veil*(.71+.42*rain);
  vec4 rush=vec4(0.);
  if(style==9.&&snowDepth<.74&&abs(campusPoint.z-springHits[0].z)<.035){
    rush=springRipples(p,clockT)*veil*(1.-smoothstep(.19,.74,snowDepth));
    ripple+=rush.xy;
  }
  vec3 bead=vec3(0.);
  if(rain>.0&&liquid>.0&&skyAccess>.0&&footprint<.068){
    bead=ringAt(p,clockT,footprint)*skyAccess;
    ripple+=bead.xy*2.22;
  }
  ripple=ripple*liquid+grainIce*(.68*ice);
  vec3 waterNormal=normalize(vec3(.024*ripple,1.));
  vec3 ray=reflect(-viewRay,waterNormal);
  vec3 mirror=outside(ray);
  if(abs(reflectionZ-campusPoint.z)<.018){
    vec2 warp=(viewMatrix*vec4(ripple,0.,0.)).xy;
    warp.y+=dot(viewRay.xy,ripple)*.62;
    mirror=sceneMirror(campusPoint,warp*vec2(-.004,.009),mirror,ice*(.0014+.002*crystal));
  }
  float fresnel=pow(clamp(1.-abs(dot(viewRay,waterNormal)),0.,1.),4.);
  float sparkle=pow(max(dot(ray,sunDir),0.),635.)*(1.-night)*(1.-.94*rain-.82*snow);
  vec3 deep=outgoingLight*vec3(.83,1.02,1.06)*(.89+.046*ripple.x);
  deep+=vec3(.008,.022,.025)*(1.-night)*(.64+.36*ripple.y);
  outgoingLight=mix(deep,mirror,.126+fresnel*.68)+sparkle*vec3(.92,.82,.69);
  outgoingLight=mix(outgoingLight,vec3(.47,.63,.65)*(1.-night*.79),.31*min(1.,rush.z));
  outgoingLight+=vec3(.034,.052,.056)*rush.w*(1.-.85*night)+vec3(.15,.19,.215)*bead.z*liquid;
  if(ice>.0){
    float rimFrost=smoothstep(.28,.98,shore+.55*(crystal-.5));
    float dust=smoothstep(.69,1.,snowDepth)*clamp(.07+.64*rimFrost+.25*crystal,0.,1.);
    dust=mix(dust,.94,apron);
    vec3 blue=mix(vec3(.083,.195,.237),vec3(.31,.49,.555),crystal);
    vec3 iceLight=mix(blue,vec3(.64,.765,.86),dust);
    iceLight+=vec3(.2,.247,.27)*(fissure+.44*grainIce.x);
    iceLight*=vec3(.89,.966,1.)*(1.-.82*night)*(.79+.21*edgeCover(campusPoint));
    float gloss=(.115+.44*fresnel)*(1.-.72*dust);
    outgoingLight=mix(outgoingLight,mix(iceLight,mirror,gloss),ice);
  }
}`

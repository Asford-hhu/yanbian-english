import {rooftop,roofRain,facadeFinish,eaveDrips} from './envelope.js?rev=7b50745373'
import * as T from './three.module.js'

// 顶视深度仅在 GPU 上生成。使用原场景的实心表面，树叶间允许部分降水穿过。
export function weatherInputs(){
  return {
    roofDepth:{value:null},wetness:{value:0},snowDepth:{value:0},weatherPixels:{value:1},
    wind:{value:new T.Vector2(1,.32)}
  }
}

export const coverCode=`
uniform highp sampler2D roofDepth;
uniform float wetness,snowDepth;
float surfaceZ(vec2 p){
  vec2 uv=p/512.+.5;
  if(max(abs(p.x),abs(p.y))>255.9)return -32.;
  return 128.-160.*textureLod(roofDepth,uv,0.).r;
}
float exposed(vec3 p){
  return 1.-smoothstep(.052,.195,surfaceZ(p.xy)-p.z);
}
// 对四个深度分别作遮挡判定，再插值覆盖率，避免把屋顶和地面混成一个高度。
float edgeCover(vec3 p){
  float size=float(textureSize(roofDepth,0).x);
  if(max(abs(p.x),abs(p.y))>255.7)return 1.;
  vec2 texel=(p.xy/512.+.5)*size-.5;
  ivec2 base=ivec2(floor(texel));
  vec2 f=fract(texel);
  vec4 z=vec4(texelFetch(roofDepth,base,0).r,texelFetchOffset(roofDepth,base,0,ivec2(1,0)).r,
              texelFetchOffset(roofDepth,base,0,ivec2(0,1)).r,texelFetchOffset(roofDepth,base,0,ivec2(1,1)).r);
  vec4 exposed4=1.-smoothstep(.052,.195,128.-160.*z-p.z);
  return mix(mix(exposed4.x,exposed4.y,f.x),mix(exposed4.z,exposed4.w,f.x),f.y);
}
`

// 半径和速度随每次碰撞变化，水面材质与飞起的水珠使用同一格内的落点。
export const dropsCode=`
vec3 rainEvent(vec2 cell,float timeS,bool nextDrop){
  vec3 p=fract(cell.xyx*vec3(.11369,.13787,.10613));
  p+=dot(p,p.yzx+31.59);
  vec3 h=fract((p.xxy+p.yxx)*p.zyx);
  float phase=timeS*(1.23+.52*h.z)+h.x;
  float advance=nextDrop&&fract(phase)>.91?1.:0.;
  vec2 rnd=fract(h.yz+vec2(.618,.417)*(floor(phase)+advance));
  return vec3((cell+.227+.546*rnd)*.66,fract(phase)-advance);
}
`

function captureCeilings(renderer,scene,prepare,high){
  const resolution=Math.min(renderer.capabilities.maxTextureSize,high?3072:2048)
  const rt=new T.WebGLRenderTarget(resolution,resolution,{format:T.RedFormat})
  rt.depthTexture=new T.DepthTexture(resolution,resolution,T.UnsignedIntType)
  const above=new T.OrthographicCamera(-256,256,256,-256,1,161)
  above.up.set(0,1,0)
  above.position.set(0,0,129)
  above.lookAt(0,0,0)
  above.updateMatrixWorld()
  const before=renderer.getRenderTarget(),shadow=renderer.shadowMap.needsUpdate,material=scene.overrideMaterial
  const mask=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false})
  const muted=[]
  try{
    renderer.shadowMap.needsUpdate=false
    prepare(above)
    for(const obj of scene.children){
      if(!obj.visible)continue
      const omit=!obj.isMesh||obj.material.isShaderMaterial||obj.name.includes('water-film')||
        /^(VEG\||校荫 · |QY_DETAIL\|树冠|V05\|植栽|V05\|草叶)|阔叶树|灌丛|岸边梭鱼草|草层落叶/.test(obj.name)
      if(omit){muted.push(obj);obj.visible=false}
    }
    scene.overrideMaterial=mask
    renderer.setRenderTarget(rt)
    renderer.render(scene,above)
  }finally{
    renderer.setRenderTarget(before)
    scene.overrideMaterial=material
    renderer.shadowMap.needsUpdate=shadow
    for(const obj of muted)obj.visible=true
    mask.dispose()
  }
  return rt
}

const particleCommon=coverCode+`
uniform float clockT,snow,weatherPixels;
uniform vec2 wind;
attribute vec4 seed;
varying vec2 uvDrop;
varying float alpha,flake;
vec3 loopBox(vec3 world,vec3 size){
  return cameraPosition+mod(world-cameraPosition+.5*size,size)-.5*size;
}
void rejectDrop(){gl_Position=vec4(2.,2.,2.,1.);}
float pixelWorld(float depth){return depth/max(1.,weatherPixels*projectionMatrix[1][1]);}
`

const flakes=particleCommon+`
void main(){
  uvDrop=position.xy*2.;
  float layer=seed.w;
  float range=layer<.19?7.2:(layer<.55?16.5:37.);
  vec3 size=vec3(2.*range,2.*range,min(2.*range,36.));
  float time=clockT;
  float angle=6.2831853*seed.y;
  float spin=time*(1.5+seed.z*2.)+angle;
  vec2 windMotion=wind*time+vec2(.93*sin(.53*time),.61*sin(.43*time+.3));
  float speed=mix(6.6+seed.z*4.,.52+1.13*seed.z,snow);
  vec3 drift=vec3(windMotion*(.74+.46*seed.x)*mix(1.,.5,snow),-speed*time);
  drift.xy+=snow*(.12+.24*seed.z)*vec2(sin(spin),cos(.82*spin+angle));
  vec3 point=loopBox(seed.xyz*size+drift,size);
  vec4 v=viewMatrix*vec4(point,1.);
  float distanceToEye=length(v.xyz);
  float depth=-v.z;
  if(depth<.25||distanceToEye>range){rejectDrop();return;}
  float floorHeight=surfaceZ(point.xy);
  float above=point.z-floorHeight;
  if(above<.027){rejectDrop();return;}
  float px=pixelWorld(depth);
  float fade=smoothstep(.25,1.32,distanceToEye)*(1.-smoothstep(range*.68,range,distanceToEye));
  fade*=1.-smoothstep(12.,18.,abs(point.z-cameraPosition.z));
  float diameter=.008+.024*seed.x;
  flake=seed.z;
  if(snow>.5){
    float turn=spin*.6;
    vec2 shape=position.xy*vec2(.51+.49*abs(cos(spin)),1.);
    vec2 d=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*shape;
    float nearBlur=1.-smoothstep(.46,2.25,distanceToEye);
    v.xy+=d*max(px*1.45,diameter*(1.+nearBlur*.56));
    alpha=fade*(.52+.46*seed.z)*min(1.,1.22*diameter/px)*(.71+.29*abs(sin(spin)));
    alpha*=smoothstep(.015,.13,above)*(1.-nearBlur*.46);
  }else{
    vec2 windNow=wind+vec2(.49*cos(.53*time),.26*cos(.43*time+.3));
    vec3 velocity=vec3(windNow*(.74+.46*seed.x),-speed);
    vec3 vel=(viewMatrix*vec4(velocity,0.)).xyz;
    vec2 trail=vel.xy+v.xy*(vel.z/depth);
    float projected=length(trail);
    vec2 tangent=trail/max(.001,projected);
    float len=min(projected*(.008+.007*seed.y),min(above*1.86,px*39.));
    float width=max(px*1.55,.0014+.0026*seed.y);
    v.xy+=tangent*position.y*len+vec2(tangent.y,-tangent.x)*position.x*width;
    alpha=fade*(.167+.325*seed.z)*(.95-.49*smoothstep(4.,26.,distanceToEye));
  }
  gl_Position=projectionMatrix*v;
}
`
const particleLight=`
uniform float snow;
varying vec2 uvDrop;
varying float alpha,flake;
void main(){
  float a=alpha;
  vec3 color;
  if(snow>.5){
    vec2 q=uvDrop;
    float r2=dot(q,q);
    float edge=.77+.13*sin(atan(q.y,q.x)*6.+flake*5.);
    a*=1.-smoothstep(.04,edge,r2);
    color=mix(vec3(.71,.82,.94),vec3(1.),flake);
  }else{
    a*=(1.-smoothstep(.12,1.,abs(uvDrop.x)))*(1.-smoothstep(.39,1.,abs(uvDrop.y)));
    a*=.83+.17*uvDrop.y;
    color=mix(vec3(.47,.62,.72),vec3(.85,.95,1.),flake);
  }
  if(a<.006)discard;
  gl_FragColor=vec4(color,a);
  #include <colorspace_fragment>
}
`

// 每格一次命中。最后一小段下落、溅起和波纹共用生命周期。
const splash=particleCommon+dropsCode+`
void main(){
  int id=gl_InstanceID/4;
  int k=gl_InstanceID%4;
  vec2 cell=floor(cameraPosition.xy/.66)+vec2(id%40-20,id/40-20);
  vec3 hit=rainEvent(cell,clockT,k==0);
  if(hit.z>.29){rejectDrop();return;}
  vec3 p=vec3(hit.xy,surfaceZ(hit.xy)+.004);
  float dist=distance(p,cameraPosition);
  if(dist>12.||p.z< -20.){rejectDrop();return;}
  // 在世界坐标中固定每滴的散射方向，镜头跨格时水花不会跳位。
  float rnd=fract(dot(hit.xy,vec2(13.449,16.931))+float(k)*.618);
  float angle=(float(k)+.62*rnd)*1.570796;
  float fraction=max(0.,hit.z)/(.14+.115*rnd);
  if(fraction>=1.){rejectDrop();return;}
  if(hit.z<0.){
    float lead=-hit.z*.65;
    p+=vec3(-wind,8.5)*lead;
  }else{
    p.xy+=vec2(sin(angle),cos(angle))*(.032+.046*rnd)*fraction;
    p.z+=4.*fraction*(1.-fraction)*(.017+.046*rnd);
  }
  vec4 view=viewMatrix*vec4(p,1.);
  if(view.z>=-.24){rejectDrop();return;}
  float px=pixelWorld(-view.z);
  if(hit.z<0.){
    vec2 fall=(viewMatrix*vec4(wind,-8.5,0.)).xy;
    vec2 side=normalize(vec2(fall.y,-fall.x)+vec2(.0001));
    view.xy+=side*position.x*max(.0025,px*1.4)+fall*position.y*min(.008,-hit.z);
    alpha=.29*(1.-smoothstep(.047,.089,-hit.z));
  }else{
    view.xy+=position.xy*vec2(1.,2.1-.95*fraction)*max(.005+.006*rnd,px*1.65);
    alpha=(.49+.31*rnd)*(1.-fraction);
  }
  alpha*=1.-smoothstep(5.,12.,dist);
  flake=rnd;
  uvDrop=position.xy*2.;
  gl_Position=projectionMatrix*view;
}
`

function particles(count,shader,u){
  const geo=new T.InstancedBufferGeometry()
  const quad=new T.PlaneGeometry()
  geo.setIndex(quad.index)
  geo.setAttribute('position',quad.getAttribute('position'))
  const a=new Float32Array(count*4)
  let x=3479
  for(let i=0;i<a.length;i++){x=Math.imul(1664525,x)+1013904223>>>0;a[i]=x/4294967296}
  geo.setAttribute('seed',new T.InstancedBufferAttribute(a,4))
  geo.instanceCount=count
  const material=new T.ShaderMaterial({uniforms:u,vertexShader:shader,fragmentShader:particleLight,
    transparent:true,depthWrite:false,depthTest:true})
  const batch=new T.Mesh(geo,material)
  batch.frustumCulled=false
  batch.renderOrder=6
  return batch
}

export function weatherLayer(scene,renderer,u){
  const group=new T.Group()
  const fall=particles(17400,flakes,u)
  const hits=particles(6400,splash,u)
  const drips=particles(2*42*42,particleCommon+eaveDrips,u)
  group.add(fall,hits,drips);group.visible=false
  scene.add(group)
  let mask=null,mode=0
  group.setMode=i=>{
    mode=i
    group.visible=i>=3
    hits.visible=drips.visible=i===3
    if(i===3)u.wetness.value=Math.max(.14,u.wetness.value)
    if(i===4)u.snowDepth.value=Math.max(.08,u.snowDepth.value)
  }
  group.capture=(prepare,high)=>{
    if(!mask&&group.visible){
      mask=captureCeilings(renderer,scene,prepare,high)
      u.roofDepth.value=mask.depthTexture
    }
  }
  group.tick=(dt,high)=>{
    const snow=u.snowDepth,wet=u.wetness
    group.refreshSurface=false
    const changed=group.visible||snow.value>0||wet.value>0
    if(!changed)return false
    const melt=mode===3?.38:.25
    const was=snow.value,priorWet=wet.value
    snow.value=mode===4?Math.min(1,was+dt*.43):Math.max(0,was-dt*melt)
    if(mode===3)wet.value=Math.min(1,wet.value+.81*dt)
    else if(snow.value<was)wet.value=Math.min(1,wet.value+(was-snow.value)*.76)
    else wet.value=Math.max(0,wet.value-(mode===4?.32:.18)*dt)
    // 积雪、融化、变干的终点刷新一次倒影，随后允许非水景停止绘制。
    const settled=snow.value===+(mode===4)&&wet.value===+(mode===3)
    group.refreshSurface=(settled&&(was!==snow.value||priorWet!==wet.value))||
      (priorWet>.035)!==(wet.value>.035)
    fall.geometry.instanceCount=high?(mode===4?13800:17400):(mode===4?7800:10100)
    return true
  }
  return group
}

// 两个同心脉冲沿命中点外扩，超过像素分辨率后衰减，抑制远景闪烁。
export const rainWaves=dropsCode+`
vec3 ringAt(vec2 p,float time,float footprint){
  vec3 e=rainEvent(floor(p/.66),time,false);
  vec2 d=p-e.xy;
  float r=length(d);
  float strength=fract(dot(e.xy,vec2(21.43,33.87)));
  float radius=.009+(.089+.051*strength)*e.z;
  float w=.0026+.0041*e.z+.39*min(.017,footprint);
  float first=(r-radius)/w,second=first+2.9;
  float edge=exp(-first*first)+.39*exp(-second*second);
  float fade=(1.-smoothstep(.36,1.,e.z))*smoothstep(.0,.09,e.z);
  fade*=(.54+.56*strength)*(1.-smoothstep(.010,.048,footprint));
  vec2 normal=d/max(.008,r)*clamp(first,-1.,1.)*edge;
  return vec3(normal*fade,edge*fade*(.51+.49*dot(d/max(.008,r),vec2(.55,.83))));
}
`

export const weatherFinish=`
float puddle=0.,powder=0.,skyAccess=0.,glisten=0.;
vec3 glassFilm=vec3(0.);
bool waterSurface=style==9.||style==35.;
#ifdef QY_OPEN_WATER
if(style==65.&&snowDepth>0.&&front.z>.32){
  float dust=textureLod(atlas,vec3(campusPoint.xy*.98,4.),1.6).r;
  float dryLedge=smoothstep(.17,.64,dust+.22*wearField(campusPoint.xy*6.5))*(1.-smoothstep(.0,.28,moisture));
  powder=.34*snowDepth*edgeCover(campusPoint)*smoothstep(.23,.86,front.z)*dryLedge;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.63,.72,.81),powder);
}
#endif
if((wetness>0.||snowDepth>0.)&&style<65.){
  bool leaves=style==7.||style==14.;
  bool softGround=tex==4.||tex==12.;
  bool hard=style==13.||tex==3.||tex==2.||tex==9.||tex==10.||tex==11.||
            (style>=30.&&style<=33.)||style==36.||style==46.||style==47.||style==48.;
  bool tiled=tex==5.;
  bool roofTrim=style==26.;
  bool sill=style==29.||style==27.;
  bool trim=roofTrim||sill||style==28.||tiled;
  bool brickWall=tex==1.;
  bool glassPane=style==1.||style==2.||style==6.;
  bool highGlass=(glassPane||style==3.)&&campusPoint.z>2.5;
  bool sloped=tiled||roofTrim||style==53.;
  bool collect=hard||softGround||leaves||sloped||sill||highGlass||tex==13.||tex==0.||brickWall;
  if(waterSurface||leaves||(front.z>.31&&collect)){
    vec3 sampleP=campusPoint;
    if(tiled||roofTrim||highGlass)sampleP.z+=.071;
    skyAccess=!waterSurface&&!leaves&&front.z>.89?edgeCover(sampleP):exposed(sampleP);
    if(sill&&front.z>.81&&skyAccess<.8){
      // 窄窗台在大屋檐的投影下，只接少量斜吹进来的雨雪。
      vec3 along=vec3(1.42,0.,.096);
      float ex=max(exposed(campusPoint+along),exposed(campusPoint-along));
      float ey=max(exposed(campusPoint+along.yxz),exposed(campusPoint-along.yxz));
      skyAccess=max(skyAccess,.77*max(ex,ey));
    }
    if(!waterSurface&&skyAccess>.0){
      vec2 worldUV=campusPoint.xy;
      float grainWet=textureLod(atlas,vec3(worldUV*.78,3.),.98).r;
      float flatness=smoothstep(.89,.995,front.z);
      float cover=leaves?.39+.52*max(0.,front.z):smoothstep(.32,.96,front.z);
      if(snowDepth>0.){
        // 斜向的两种尺度相互扰动，保留原有材质在薄雪处的细节。
        vec2 windUV=mat2(.81,-.586,.586,.81)*worldUV;
        float flecks=textureLod(atlas,vec3(windUV*.63,4.),1.35).r;
        float patchToneSnow=textureLod(atlas,vec3(worldUV*.081,12.),2.).r;
        float banking=wearField(windUV*vec2(.34,.58)+vec2(patchToneSnow,flecks)*.59);
        banking=mix(banking,smoothstep(.19,.67,patchToneSnow),.37);
        float snowLine=skyAccess;
        float drift=cover*(.75+.41*flecks+.34*grainWet);
        float amount=snowLine*drift*snowDepth;
        float threshold=.31+.34*banking+.17*grainWet;
        powder=smoothstep(threshold-.23,threshold+.42,amount);
        float scuff=hard?(.56+.398*smoothstep(.16,.68,banking+.19*flecks)):.99;
        powder*=leaves?.59:scuff;
        vec3 frost=vec3(.76,.845,.928)*(.72+.29*grainWet+.27*flecks+.092*banking);
        frost*=mix(.93,1.025,flatness);
        ${rooftop}
        diffuseColor.rgb=mix(diffuseColor.rgb,frost,powder);
        float iceLayer=(grainWet-.4)*.0013+.0019*flecks+.009*banking;
        heightM=mix(heightM,iceLayer+(tiled?.52*heightM:0.),powder);
      }
      if(wetness>0.){
        float soak=skyAccess*wetness*(1.-powder)*cover;
        float sealed=hard||sloped||highGlass||sill?1.:.47;
        moisture=soak*(.6+.36*grainWet)*sealed;
        ${roofRain}
        if(hard&&!softGround&&front.z>.91){
          float terrain=textureLod(atlas,vec3(worldUV*.173,11.),1.65).r;
          float basin=.52*wearField(worldUV*vec2(.47,.68))+.31*terrain+.17*grainWet;
          float low=basin+.072*(grain-.92)+.026*wearField(worldUV*4.);
          float basinEdge=campusPoint.z>6.?.378:.456;
          puddle=smoothstep(basinEdge,.62,low+.12*(wetness-1.))*soak*flatness;
          heightM*=1.-.86*puddle;
        }
        diffuseColor.rgb*=1.-.36*moisture-.12*puddle;
      }
    }
  ${facadeFinish}
  }
}
`

export const wetLight=`
if(puddle>.001){
  float footprint=length(fwidth(campusPoint.xy));
  vec3 bead=vec3(0.);
  if(rain>.0&&footprint<.068)bead=ringAt(campusPoint.xy,clockT,footprint);
  vec2 crease=(viewMatrix*vec4(bead.xy,0.,0.)).xy;
  crease.y+=dot(viewRay.xy,bead.xy)*.72;
  vec2 bend=vec2(.011,-.021)*crease+vec2(.0011,.0027)*(grain-.96)*(1.-.52*puddle);
  vec3 filmNormal=vec3(0.,0.,1.);
  if(campusPoint.z>6.&&rain>.0&&footprint<.065){
    // 高处没有地面镜像。用命中波纹的法线扰动天空，叠加沿风移动的毛细波。
    vec2 uvFilm=campusPoint.xy*1.23-clockT*wind*.124;
    float ripple=textureLod(atlas,vec3(uvFilm,16.),1.65).r-.5;
    vec2 wave=wind*ripple*.068+.225*bead.xy;
    filmNormal=normalize(vec3(wave,1.));
    glisten+=.166*bead.z*puddle;
  }
  vec3 ray=reflect(-viewRay,filmNormal);
  vec3 pool=outside(ray);
  if(abs(reflectionZ-campusPoint.z)<1.06)
    pool=sceneMirror(campusPoint,bend,pool,.0026+.002*(1.-puddle));
  float grazing=pow(1.-clamp(abs(viewRay.z),0.,1.),3.3);
  float sheen=((campusPoint.z>6.?.195:.134)+.62*grazing)*puddle;
  outgoingLight=mix(outgoingLight,pool,sheen)+vec3(.049,.064,.08)*bead.z*puddle;
}
`

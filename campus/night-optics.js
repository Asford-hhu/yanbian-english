
/* Generic indoor-lighting adapter. All samples are supplied by the already loaded application.
   No places, coordinates, plans, routes or new fixtures are stored here. */
import * as T from './three.module.js';
import {collectRooms,bakeRooms,lightShader} from './room-light.js?rev=aad9db78b7';
// Render nearby opaque groups first so they can reject hidden fragments early.
// Retain the viewer's explicit order and the native transparent-glass sort.
function opaqueOrder(a,b){
  return a.groupOrder-b.groupOrder || a.renderOrder-b.renderOrder ||
    Math.floor(750*a.z)-Math.floor(750*b.z) ||
    a.material.id-b.material.id || a.z-b.z || a.id-b.id
}
// A single-mesh leaf material may enter the reflection before the main view.
// Link its linear-output variant once after the initial draw, outside any render pass.
function prepareLeaves(renderer,scene,camera,foliage){
  const leaf=scene.children.find(o=>o.isMesh&&!o.isInstancedMesh&&o.material===foliage)
  if(!leaf)return
  queueMicrotask(()=>{
    const prior=renderer.getRenderTarget()
    const probe=new T.WebGLRenderTarget(1,1)
    try{
      renderer.setRenderTarget(probe)
      renderer.compile(leaf,camera,scene)
      for(const program of renderer.info.programs)program.getUniforms()
    }finally{
      renderer.setRenderTarget(prior)
      probe.dispose()
    }
  })
}
// Bound GPU work in flight on the main canvas only. Selection, camera motion,
// simulation, render size, mirror updates and offscreen passes stay at native cadence.
// While three submissions are outstanding, keep the latest camera instead of a FIFO.
function paceCanvas(renderer,scene,night){
  const gl=renderer.getContext()
  if(!gl.fenceSync||!gl.clientWaitSync)return
  const render=renderer.render
  const waiting=[]
  let retry=0,last=-Infinity,earlier=-Infinity
  function busy(){
    while(waiting.length){
      const state=gl.clientWaitSync(waiting[0],0,0)
      if(state===gl.TIMEOUT_EXPIRED)return waiting.length>=3
      gl.deleteSync(waiting.shift())
    }
    return false
  }
  renderer.render=function(world,camera){
    if(world!==scene||renderer.getRenderTarget()||!camera.isPerspectiveCamera)
      return render.call(renderer,world,camera)
    if(retry){cancelAnimationFrame(retry);retry=0}
    const now=performance.now()
    const backedUp=busy()
    // With the night lighting active a delayed frame can be followed by
    // two rapid submissions. Space the third only while both are still pending.
    const burst=night.value>.95&&waiting.length===2&&now-earlier>27&&now-last<13
    if((backedUp&&now-last<58)||burst){
      // The next live request supersedes this callback. If motion has stopped,
      // the retry still presents the last camera once the GPU is ready.
      retry=requestAnimationFrame(()=>{
        retry=0
        renderer.render(world,camera)
      })
      return
    }
    earlier=last
    last=now
    const out=render.call(renderer,world,camera)
    const done=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
    if(done){waiting.push(done);gl.flush()}
    if(waiting.length>3)gl.deleteSync(waiting.shift())
    return out
  }
  renderer.domElement.addEventListener('webglcontextlost',()=>{
    waiting.length=0
    if(retry)cancelAnimationFrame(retry)
    retry=0
  })
}
let sourceData,roomUniforms;
import {surfaces as baseSurfaces,groundLight as baseGroundLight,paletteOf,skyMaterial}
  from './surfaces.js?rev=e6639f6371&base=1';
export {paletteOf,skyMaterial};
let volume=null,origin=new T.Vector3(),inverseSpan=new T.Vector3(),diningSignature=new Set();
const signature=(r,g,b)=>r+256*g+65536*b;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// The sampling domain is calculated from the application's already loaded generic lamp samples.
// It is not exported, logged or persisted. The transient rectangular texture is only irradiance.
function lightVolume(samples){
 const lamps=samples.filter(x=>x[4]===1||x[4]===4);
 const lo=new T.Vector3(Infinity,Infinity,Infinity),hi=new T.Vector3(-Infinity,-Infinity,-Infinity);
 for(const p of lamps){
  const radius=clamp(p[5]*.87,3.8,6.2);
  lo.min(new T.Vector3(p[0]-radius,p[1]-radius,p[2]-radius));
  hi.max(new T.Vector3(p[0]+radius,p[1]+radius,p[2]+radius));
 }
 if(!lamps.length){lo.set(0,0,0);hi.set(2,2,2);}
 const span=hi.clone().sub(lo);
 const nx=clamp(Math.ceil(span.x/2),1,256),ny=clamp(Math.ceil(span.y/2),1,256),nz=clamp(Math.ceil(span.z),1,64);
 const sx=span.x/nx,sy=span.y/ny,sz=span.z/nz;
 const a=new Float32Array(nx*ny*nz);
 for(const [px,py,pz,power,,reach] of lamps){
  const radius=clamp(reach*.87,3.8,6.2),weight=Math.min(1.36,.50+.47*power);
  const x0=clamp(Math.floor((px-radius-lo.x)/sx),0,nx-1),x1=clamp(Math.ceil((px+radius-lo.x)/sx),0,nx-1);
  const y0=clamp(Math.floor((py-radius-lo.y)/sy),0,ny-1),y1=clamp(Math.ceil((py+radius-lo.y)/sy),0,ny-1);
  const z0=clamp(Math.floor((pz-radius-lo.z)/sz),0,nz-1),z1=clamp(Math.ceil((pz+1.8-lo.z)/sz),0,nz-1);
  for(let z=z0;z<=z1;z++){
   const dz=lo.z+(z+.5)*sz-pz,vertical=dz>0?.30*Math.max(0.,1.-dz/1.8):1.;
   if(vertical<=0.)continue;
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const dx=lo.x+(x+.5)*sx-px,dy=lo.y+(y+.5)*sy-py,d2=dx*dx+dy*dy+dz*dz;
    const decay=Math.max(0.,1.-d2/(radius*radius));
    a[(z*ny+y)*nx+x]+=weight*vertical*decay*decay/(1.+.14*d2);
   }
  }
 }
 const packed=new Uint8Array(a.length);
 for(let i=0;i<a.length;i++)packed[i]=Math.round(255*(1.-Math.exp(-.82*a[i])));
 const result=new T.Data3DTexture(packed,nx,ny,nz);
 result.format=T.RedFormat;result.type=T.UnsignedByteType;result.minFilter=result.magFilter=T.LinearFilter;
 result.wrapS=result.wrapT=result.wrapR=T.ClampToEdgeWrapping;result.unpackAlignment=1;result.needsUpdate=true;
 origin.copy(lo);inverseSpan.set(1/span.x,1/span.y,1/span.z);
 return result;
}
export function groundLight(data){
 sourceData=data;
 volume=lightVolume(data.light||[]);
 const palette=paletteOf(data),keys=Object.keys(data.palette);
 diningSignature=new Set(keys.flatMap((k,i)=>k==='dining'?[signature(...palette[i].slice(0,3).map(x=>Math.round(x*255)))]:[]));
 return baseGroundLight(data);
}
// Existing shared geometry attributes carry only a fractional material flag. Integer style and vertex
// positions stay byte-identical. Generic labels and material signatures are enough to detect finishes.
const seenAttributes=new WeakSet(),seenGeometry=new WeakSet(),kindCache=new WeakMap();
// Group associations are transient and discovered from existing generic semantic/material labels.
// No family names or associations are recorded in any file.
const classroomFamilies=new Set(),diningFamilies=new Set();
const family=label=>label.includes('|')?label.split('|',1)[0]:'';
function kinds(g,label){
 const info=g?.getAttribute('info'),colors=g?.getAttribute('color');
 if(!info||!colors)return null;
 if(kindCache.has(info))return kindCache.get(info);
 const c=colors.array;
 const classroom=/教室外廊·|教室$|教室[.0-9]+$|研习室|实验室|工作室|科技馆|数字馆|电脑室|听说考室|地理室|空教室|心理辅导室/.test(label);
 const windowAssembly=/班窗|双门/.test(label);
 let dining=/餐窗|餐厅|饭堂|食堂/.test(label);
 if(!dining&&diningSignature.size&&c instanceof Uint8Array){
  for(let i=0;i<colors.count;i++){
   if(diningSignature.has(signature(c[3*i],c[3*i+1],c[3*i+2]))){dining=true;break;}
  }
 }
 const kind={classroom,windowAssembly,dining};kindCache.set(info,kind);return kind;
}
function inspectGroup(g,label){
 const kind=kinds(g,label),id=family(label);
 if(!kind||!id)return;
 if(kind.classroom)classroomFamilies.add(id);
 if(kind.dining)diningFamilies.add(id);
}
function markGeometry(g,label){
 const info=g?.getAttribute('info'),colors=g?.getAttribute('color'),pos=g?.getAttribute('position');
 if(!info||!colors||!pos)return;
 const a=info.array,c=colors.array,p=pos.array;
 let updated=false;
 if(!seenAttributes.has(info)){
  seenAttributes.add(info);
  const {classroom,windowAssembly,dining}=kinds(g,label);
  const id=family(label),sharedClass=!!id&&classroomFamilies.has(id),sharedDining=!!id&&diningFamilies.has(id);
  const isDining=dining||sharedDining;
  if(classroom||windowAssembly||dining||sharedClass||sharedDining){
   for(let i=0;i<info.count;i++){
    const j=4*i+3,s=a[j];
    if(s===1||s===2||s===6){if(!/塔玻璃|装饰玻璃/.test(label)){a[j]+=(isDining?.4375:.375);updated=true;}}
    else if(!windowAssembly && s!==7&&s!==10){
     // Shared dining shell is treated conservatively in the shader: the exterior is not a lamp.
     if(classroom||dining){a[j]+=(dining?.25:.125);updated=true;}
    }
   }
  }
 }
 if(!seenGeometry.has(g)){
  seenGeometry.add(g);
  const idx=g.getIndex()?.array;
  if(idx)for(let off=0;off<idx.length;off+=3){
   const i=idx[off],j=idx[off+1],k=idx[off+2],style=Math.round(a[4*i+3]);
   if(style!==2&&style!==6)continue;
   // Only unused scale slots of untextured proxy glazing; ordinary material UVs stay unchanged.
   if(a[4*i]>=-.5||a[4*j]>=-.5||a[4*k]>=-.5)continue;
   const bottom=Math.min(p[3*i+2],p[3*j+2],p[3*k+2]),top=Math.max(p[3*i+2],p[3*j+2],p[3*k+2]);
   if(top-bottom<.18)continue;
   for(const v of [i,j,k])a[4*v+1]=Math.max(0.,p[3*v+2]-bottom);
   updated=true;
  }
 }
 if(updated)info.needsUpdate=true;
}
function edit(shader,from,to){
 if(!shader.fragmentShader.includes(from))throw Error('Indoor optics material interface changed');
 shader.fragmentShader=shader.fragmentShader.replace(from,to);
}
const opticalModel=`
    float roomMask=0.;
    if(roomNight>0.&&!teachingPane&&n.z<.32){
      float source=indoorSample(campusPoint-1.45*front);
      roomMask=max(step(.33,nightClass),smoothstep(.08,.34,source));
    }
    float lighting=roomNight*roomMask;
    vec3 transmitted=vec3(0.);
    if(lighting>0.){
      float neutral=step(nightClass,.40);
      vec3 lamp=mix(vec3(1.,.93,.82),vec3(.84,.93,1.),neutral);
      vec2 tangent=normalize(vec2(-front.y,front.x)+vec2(.00001));
      float vz=dot(viewRay,front);
      float shift=dot(viewRay.xy,tangent)/max(.23,abs(vz));
      float rise=-viewRay.z/max(.23,abs(vz));
      float h=style==1.?clamp(tag.y/1.45,0.,1.):clamp(tag.y/1.55,0.,1.);
      float depth=1.85;
      float backY=h+.68*depth*rise,ceiling=smoothstep(.64,.98,backY);
      float lateral=dot(campusPoint.xy,tangent)-depth*shift;
      float tubeEdge=abs(fract(lateral*.62+.10)-.5);
      float blur=clamp(fwidth(lateral)*.35,.012,.20);
      float tube=1.-smoothstep(.043,.043+blur,tubeEdge);
      float nearCeiling=smoothstep(.69,.88,backY)*(1.-smoothstep(1.08,1.28,backY));
      float spill=.25+.25*ceiling+.10*(1.-smoothstep(.04,.85,abs(backY-.55)));
      transmitted=lamp*(spill+nearCeiling*tube*1.42);
    }
`;
function shade(shader){
 Object.assign(shader.uniforms,roomUniforms);
 shader.uniforms.indoorVolume={value:volume};
 shader.uniforms.fieldOrigin={value:origin};
 shader.uniforms.fieldInvSpan={value:inverseSpan};
 edit(shader,'uniform highp sampler2DArray atlas;',`uniform highp sampler2DArray atlas;
${lightShader}
uniform highp sampler3D indoorVolume;
uniform vec3 fieldOrigin,fieldInvSpan;
float indoorSample(vec3 point){
 vec3 q=(point-fieldOrigin)*fieldInvSpan;
 if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 0.;
 return texture(indoorVolume,q).r;
}`);
 edit(shader,'float style=round(tag.w), tex=round(tag.x);',`float style=round(tag.w), tex=round(tag.x);
float nightClass=tag.w-style,roomNight=smoothstep(.14,.95,night);
bool teachingPane=abs(nightClass-.375)<.015;
bool fixtureFace=style==5.&&abs(nightClass-.3125)<.015;`);
 // Light only the diffuser itself with emission. All receivers use reflected radiance.
 edit(shader,'if(style==4.||style==5.||style==10.) totalEmissiveRadiance+=diffuseColor.rgb*(.18+night*(style==10.?1.58:2.35));',`
if(style==4.||style==5.||style==10.){
  vec3 original=diffuseColor.rgb*(.18+night*(style==10.?1.58:2.35));
  if(fixtureFace && roomNight>0.){
    float across=abs(tag.z);
    float blendAA=smoothstep(.19,.92,fwidth(tag.z));
    float tube=1.-smoothstep(.04,.52,abs(across-.45));
    float edge=1.-.38*smoothstep(.86,1.,abs(tag.y));
    float diffuser=across>1.1?1.:edge*mix(.65+.52*tube,.92,blendAA);
    original=mix(original,2.42*tubeWhite*diffuser,roomNight);
  }
  totalEmissiveRadiance+=original;
}
if(roomNight>0.&&abs(nightClass-.25)<.015&&style!=4.&&style!=5.){
  float source=indoorSample(campusPoint),receiving=1.;
  if(style==28.)receiving=smoothstep(.56,.96,-front.z)*smoothstep(.18,.65,source);
  if(style==13.||tex==1.||style==27.)receiving=0.;
  totalEmissiveRadiance+=roomNight*receiving*.83*source*(.60+.35*finish.r)*vec3(1.,.956,.866)*diffuseColor.rgb;
}`);
 edit(shader,'reflectedLight.directDiffuse*=(.86+.14*ao)*roomShade;',`
reflectedLight.directDiffuse*=(.86+.14*ao)*roomShade;
#ifndef QY_FOLIAGE
#ifndef QY_OPEN_WATER
if(roomNight>0.&&!fixtureFace&&style!=1.&&style!=2.&&style!=6.&&style!=7.&&style!=10.&&tex!=1.){
  float lux=classroomLux(campusPoint,front);
  if(lux>0.){
    // Lambertian diffuse response, linear RGB and a soft highlight shoulder.
    vec3 albedo=diffuseColor.rgb*(1.-metalnessFactor);
    float occlusion=.64+.36*ao;
    vec3 radiance=tubeWhite*albedo*(lux*occlusion/3.14159265);
    reflectedLight.directDiffuse+=roomNight*(1.-exp(-radiance/89.));
  }
}
#endif
#endif`);
 // Fade the original generic randomized tint out only in night mode; daylight/precipitation are identical.
 edit(shader,'totalEmissiveRadiance+=night*warmth*(.018+.39*step(.48,fixture));','if(!teachingPane||roomNight==0.)totalEmissiveRadiance+=night*(1.-roomNight)*warmth*(.018+.39*step(.48,fixture));');
 edit(shader,'totalEmissiveRadiance+=lit*tint*night*.75;','if(!teachingPane||roomNight==0.)totalEmissiveRadiance+=lit*tint*night*(1.-roomNight)*.75;');
 edit(shader,'if(style==1.){\n      float tinted=',opticalModel+'if(style==1.){\n      float tinted=');
 edit(shader,'float base=opacity+.3*tinted;','float base=mix(opacity+.3*tinted,.075+.07*tinted,lighting);');
 edit(shader,'diffuseColor.a=clamp(base+(1.-base)*spec,.24,.938);','diffuseColor.a=clamp(base+(1.-base)*spec,mix(.24,.10,lighting),.938);');
 edit(shader,'    }else outgoingLight=mix(outgoingLight,sheen,.163+.58*grazing);',`
      if(teachingPane&&roomNight>0.){
        // Each side of the existing pane is drawn. Apply Schlick once per interface
        // (n=1.52), plus weak absorption. Only the rendered scene supplies transmission.
        float F=.04258+.95742*pow(1.-face,5.);
        float a=min(.997,F+(1.-F)*(.024+.007*dust)/max(.15,face));
        outgoingLight=mix(outgoingLight,sheen*(F/a),roomNight);
        diffuseColor.a=mix(diffuseColor.a,a,roomNight);
      }
      float distant=smoothstep(17.,48.,length(vViewPosition));
      float supplement=lighting*distant*(1.-grazing);
      outgoingLight=mix(outgoingLight,transmitted,supplement*.65);
      diffuseColor.a=mix(diffuseColor.a,max(diffuseColor.a,.48),supplement);
    }else {
      outgoingLight=mix(outgoingLight,sheen,.163+.58*grazing);
      outgoingLight=mix(outgoingLight,transmitted,lighting*(.86-.69*grazing));
    }`);
}
export function surfaces(uniforms){
 const bundle=baseSurfaces(uniforms);
 const scanned=new WeakSet();
 for(const material of Object.values(bundle)){
  const beforeCompile=material.onBeforeCompile;
  material.onBeforeCompile=function(shader,renderer){
   beforeCompile.call(this,shader,renderer);shade(shader);
  };
  // One-time scan before subsequent renders. Only existing material attributes are marked;
  // this neither changes positions nor allocates new vertex buffers or dynamic lights.
  const beforeRender=material.onBeforeRender;
  material.onBeforeRender=function(renderer,scene,camera,geometry,object,group){
   if(!scanned.has(scene)){
    scanned.add(scene);
    renderer.setOpaqueSort(opaqueOrder)
    prepareLeaves(renderer,scene,camera,bundle.foliage)
    paceCanvas(renderer,scene,uniforms.night);
    scene.traverse(o=>{if(o.geometry)inspectGroup(o.geometry,o.name||'')});
    scene.traverse(o=>{if(o.geometry)markGeometry(o.geometry,o.name||'')});
    if(sourceData){
      roomUniforms=bakeRooms(collectRooms(scene,sourceData));
      sourceData=null;
    }
   }
   markGeometry(geometry,object.name||'');
   beforeRender.call(this,renderer,scene,camera,geometry,object,group);
  };
 }
 return bundle;
}

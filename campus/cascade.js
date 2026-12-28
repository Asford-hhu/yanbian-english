import * as T from './three.module.js'

// 已有水膜按每行 29 个点排列，沿水流方向有 63 行。
// 只修改透明水膜的副本。斜投影中 u 沿坡向下，v 指向岩面外。
export function drapeFilm(film,rock,ids,component,motion){
  const width=29,rows=component.length/width
  if(!Number.isInteger(rows)||rows<3)return 0
  const p=film.getAttribute('position'),mid=i=>component[i*width+14]
  const side=Math.sign(p.getY(mid(rows-1))-p.getY(mid(0)))
  const positions=rock.getAttribute('position'),idx=rock.index.array
  const u=new Float32Array(rows),v=new Float32Array(rows)
  const half=.18,cx=p.getX(mid(0))
  for(let i=0;i<rows;i++){
    const j=mid(i),y=side*p.getY(j),z=p.getZ(j)
    u[i]=Math.max(i?u[i-1]+.009:-Infinity,y-z)
    v[i]=y+z
  }
  const originalEnd=p.getY(mid(rows-1)),surface=p.getZ(mid(rows-1))
  const rockVertex=i=>[positions.getX(i),side*positions.getY(i)-positions.getZ(i),side*positions.getY(i)+positions.getZ(i)]
  // 在每条扫描线求石面最外值，避免水帘被台沿切成几段。
  for(let f=0;f<idx.length;f+=3){
    const a=idx[f],b=idx[f+1],c=idx[f+2]
    if(!ids.has(a))continue
    const ax=positions.getX(a),bx=positions.getX(b),cx1=positions.getX(c)
    if(Math.min(ax,bx,cx1)>cx+half||Math.max(ax,bx,cx1)<cx-half)continue
    const [x,y,z]=rockVertex(a),[x1,y1,z1]=rockVertex(b),[x2,y2,z2]=rockVertex(c)
    const dx=x1-x,dy=y1-y,ex=x2-x,ey=y2-y,area=dx*ey-ex*dy
    if(Math.abs(area)<1e-9)continue
    const lo=Math.min(y,y1,y2),hi=Math.max(y,y1,y2)
    for(let i=0;i<rows;i++){
      const t=u[i]
      if(t<lo||t>hi)continue
      for(let k=-5;k<=5;k++){
        const q=cx+half*k/5-x
        const l=(q*ey-(t-y)*ex)/area,r=((t-y)*dx-q*dy)/area
        if(l>=0&&r>=0&&l+r<=1)v[i]=Math.max(v[i],z+l*(z1-z)+r*(z2-z)+.031)
      }
    }
  }
  // 限制前后斜率，使下落与越过斜台的轨迹连续，最后一行伸入水面。
  // 用圆滑的外包络过渡到自由下落段，避免逐块贴住石面形成直角。
  const raw=v.slice()
  for(let i=0;i<rows;i++){
    for(let k=0;k<rows;k++){
      const arc=.12
      v[i]=Math.max(v[i],raw[k]+.78*(arc-Math.hypot(arc,u[i]-u[k])))
    }
  }
  for(let pass=0;pass<4;pass++){
    const next=v.slice()
    for(let i=1;i<rows-1;i++){
      const f=(u[i]-u[i-1])/(u[i+1]-u[i-1])
      v[i]=Math.max(raw[i]-.007,.24*next[i]+.76*(next[i-1]*(1.-f)+next[i+1]*f))
    }
  }
  for(let i=rows-2;i>=0;i--)v[i]=Math.max(v[i],v[i+1]-.87*(u[i+1]-u[i]))
  for(let i=1;i<rows;i++)v[i]=Math.max(v[i],v[i-1]-.81*(u[i]-u[i-1]))
  let time=0,prevY,prevZ,speed=.66
  for(let i=0;i<rows;i++){
    const depth=v[i]
    const y=.5*(depth+u[i])-(i===0?.045:0),z=i===rows-1?surface-.005:.5*(depth-u[i])
    if(i){
      const ds=Math.hypot(y-prevY,z-prevZ)
      const fall=Math.max(0,prevZ-z)
      speed=Math.min(4.2,Math.sqrt(speed*speed+19.62*fall))*(1.-.21*T.MathUtils.smoothstep(ds-fall,.015,.058))
      time+=ds/Math.max(.6,speed)
    }
    for(let col=0;col<width;col++){
      const j=component[i*width+col],s=col/(width-1)
      const waviness=.0013*Math.sin(18*s+i*.31)+.0017*Math.cos(32*s-i*.16)
      p.setY(j,side*(y+waviness))
      p.setZ(j,z+waviness)
      motion[j*2]=s
      motion[j*2+1]=time
    }
    prevY=y;prevZ=z
  }
  return side*prevY-originalEnd
}

// 小水珠逐颗沿重力抛物线飞出，投影大小与离眼距离有关。
export function springMist(scene,u){
  const seeds=[]
  let n=1907
  function sample(){n=Math.imul(n,1664525)+1013904223>>>0;return n/4294967296}
  for(let j=0;j<4;j++)for(let k=0;k<76;k++)seeds.push(j,sample(),sample(),sample())
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(seeds.length/4*3),3))
  geometry.setAttribute('seed',new T.Float32BufferAttribute(seeds,4))
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:u,
    vertexShader:`
      uniform vec3 springHits[4];
      uniform float clockT,sprayPixels,snowDepth;
      attribute vec4 seed;
      varying float alpha;
      void main(){
        int idx=int(seed.x);
        float phase=clockT*(1.40+seed.y*1.62)+seed.z;
        float age=fract(phase);
        float rand=fract(sin(floor(phase)+seed.w*55.)*4123.3);
        float angle=6.28318*fract(seed.y+.42*rand);
        float vz=.45+1.38*rand;
        float t=age*2.*vz/9.81;
        vec3 pt=springHits[idx];
        pt.xy+=vec2(.33*(seed.z-.5),.096*(seed.w-.5))+t*(.21+.72*seed.w)*vec2(cos(angle),sin(angle));
        pt.z+=.005+t*(vz-4.905*t);
        vec4 v=viewMatrix*vec4(pt,1.);
        gl_Position=projectionMatrix*v;
        float diameter=(.002+.012*seed.y)*sprayPixels*projectionMatrix[1][1]/max(.06,-v.z);
        gl_PointSize=clamp(diameter,1.,7.);
        alpha=(1.-smoothstep(.19,.74,snowDepth))*(.49+.47*seed.w)*smoothstep(0.,.14,age)*(1.-smoothstep(.74,1.,age))*min(diameter,1.)*(1.-smoothstep(11.,29.,-v.z));
      }`,
    fragmentShader:`
      uniform float night;
      varying float alpha;
      void main(){
        vec2 d=gl_PointCoord-.5;
        float a=alpha*(1.-smoothstep(.055,.25,dot(d,d)));
        if(a<.01)discard;
        gl_FragColor=vec4(vec3(.79,.94,.98)*(1.-.65*night),a);
        #include <colorspace_fragment>
      }`
  })
  const spray=new T.Points(geometry,material)
  spray.renderOrder=3
  const box=new T.Box3().setFromPoints(u.springHits.value).expandByScalar(.52)
  geometry.boundingSphere=box.getBoundingSphere(new T.Sphere())
  scene.add(spray)
}

// 行进时间沿水膜累积。流速从薄层到自由落体自然变化。
const filmColor=`
  float st=round(flowTag.w);
  float t=springFlowTime;
  float frozen=smoothstep(.19,.74,snowDepth);
  if(st!=38.&&frozen>=1.)discard;
  if(st==38.){
    float s=motionParam.x,down=motionParam.y;
    vec3 faceN=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
    float rim=pow(clamp(1.-abs(dot(normalize(vViewPosition),faceN)),0.,1.),2.);
    float turbulence=flowNoise(vec2(26.*s,down*41.-t*29.));
    vec2 q=vec2(s*23.+flowP.x*1.6+.67*turbulence,(down-t)*14.8);
    float wobble=flowNoise(vec2(s*6.1,(down-t*.965)*6.));
    q.x+=.75*wobble+.29*sin(s*13.+3.*(t-down));
    float sheet=flowNoise(q);
    float thread=flowNoise(q*vec2(2.4,1.84)+vec2(3.1,18.42));
    float streak=smoothstep(.39,.84,.59*sheet+.41*thread);
    float ruffle=smoothstep(.36,.76,flowNoise(vec2(s*8.,down*42.-t*6.1)));
    float braid=smoothstep(.08,.69,.59*flowNoise(vec2(s*11.,t*.8-down))+.41*sheet);
    float glint=pow(streak,4.)*(.38+.62*ruffle);
    float air=smoothstep(.1,.5,down)*(.024+.26*thread)*ruffle;
    vec3 thick=vec3(.109,.222,.233)+vec3(.14,.18,.2)*wobble;
    diffuseColor.rgb=mix(thick,vec3(.85,.95,.975),clamp(.04+.42*streak+air+.17*rim+.22*turbulence,0.,1.));
    totalEmissiveRadiance+=vec3(.55,.73,.8)*(.036+.41*glint+.083*rim)*(1.-.76*night);
    float edge=smoothstep(.004,.098,min(s,1.-s)+.064*(wobble-.5));
    diffuseColor.a=clamp(.06+.18*braid+.30*streak+.15*glint+.12*rim+.16*turbulence,.055,.86)*edge;
  }else if(st==41.){
    float age=fract(t*(2.38+motionParam.y*1.04)+motionParam.y);
    float streak=1.-smoothstep(.015,.105,abs(motionParam.x-age));
    float life=max(0.,sin(3.14159265*age));
    diffuseColor=vec4(.72,.90,.94,.68*streak*sqrt(life));
  }else{
    vec2 uv=motionParam;
    float r=length(uv);
    vec2 f=flowP.xy;
    float fizz=flowNoise(f*96.+vec2(t*5.,-t*9.));
    float mass=flowNoise(f*28.+vec2(-t*1.8,t*4.3));
    float noiseR=r+.38*(mass-.5)+.28*(fizz-.5);
    if(st==39.){
      float body=1.-smoothstep(.21,.94,noiseR);
      float flash=smoothstep(.46,.86,fizz)*(.4+.6*mass);
      diffuseColor.rgb=mix(vec3(.30,.52,.54),vec3(.94,.99,1.),.43*mass+.49*fizz);
      diffuseColor.a=(.23+.52*mass+.66*flash)*body;
      totalEmissiveRadiance+=vec3(.55,.73,.8)*(.055+.26*flash)*(1.-.72*night);
    }else{
      float bubbles=smoothstep(.53,.79,fizz)*smoothstep(.14,.38,r);
      diffuseColor=vec4(.71,.88,.90,(.028+.55*bubbles)*(.32+.68*mass)*(1.-smoothstep(.37,1.,noiseR)));
    }
  }
  if(st==38.&&frozen>0.){
    // 冰挂保留贴石水膜的轮廓，纵纹、气泡和边缘都不再随时间流动。
    float s=motionParam.x,h=motionParam.y;
    float x=s*15.+flowP.x*4.+sign(flowP.y)*1.73;
    float ribs=flowNoise(vec2(x+.32*sin(h*11.),h*4.));
    float air=flowNoise(vec2(2.4*x,64.*h));
    float foot=1.-smoothstep(.0,.148,flowP.z);
    float edge=smoothstep(.026,.122,min(s,1.-s)+.12*(ribs-.51)+.055*(air-.52));
    float frost=smoothstep(.22,.88,.61*ribs+.39*air+.40*foot);
    vec3 iceTint=mix(vec3(.175,.345,.406),vec3(.70,.83,.91),frost);
    // 末端随实际水位散开，霜纹逐渐接入池面，避免整齐的截断线。
    edge*=smoothstep(.0,.053+.038*air,flowP.z);
    diffuseColor=mix(diffuseColor,vec4(iceTint,edge*(.55+.39*frost)),frozen);
    totalEmissiveRadiance=mix(totalEmissiveRadiance,vec3(.043,.069,.079)*frost*(1.-.82*night),frozen);
  }else diffuseColor.a*=1.-frozen;
  if(diffuseColor.a<.009)discard;
`
export function makeFilm(u){
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false,roughness:.29,metalness:.012,forceSinglePass:true})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.springFlowTime=u.clockT
    shader.uniforms.night=u.night
    shader.uniforms.snowDepth=u.snowDepth
    shader.uniforms.springHits=u.springHits
    const common='uniform float springFlowTime,snowDepth; varying vec2 motionParam; varying vec4 flowTag; varying vec3 flowP;\n'
    shader.vertexShader=common+'uniform vec3 springHits[4]; attribute vec4 info; attribute vec2 flowMotion;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      motionParam=flowMotion;
      flowP=position;
      flowTag=info;
      if(info.w==38.){
        float tau=flowMotion.y-springFlowTime;
        float flutter=sin(tau*35.4+flowMotion.x*16.)*.0031+cos(tau*63.6-flowMotion.x*28.)*.0031;
        float moving=1.-smoothstep(.19,.74,snowDepth);
        flowP.z=(modelMatrix*vec4(position,1.)).z-springHits[0].z;
        float toe=1.-smoothstep(.0,.14,flowP.z);
        transformed.x+=(1.-moving)*.092*toe*(flowMotion.x-.5);
        flutter*=moving;
        transformed.x+=moving*(.005*sin(tau*22.+position.x*17.2)+.003*sin(tau*41.3-flowMotion.x*9.));
        transformed.y+=sign(position.y)*flutter;
        transformed.z+=flutter;
      }`)
    shader.fragmentShader=common+`
      uniform float night;
      float flowHash(vec2 p){
        vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      float flowNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(flowHash(i),flowHash(i+vec2(1.,0.)),f.x),mix(flowHash(i+vec2(0.,1.)),flowHash(i+1.),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',filmColor)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n if(flowTag.w>38.5)roughnessFactor=.35;')
  }
  return mat
}

// 用连通分量分离四股薄流、各自的泡沫和已有的抛物线飞溅条带。
export function cascadeGeometry(geo,flowIndices,matrix,rockIds,u){
  const film=new T.BufferGeometry()
  const p=geo.getAttribute('position').clone(),tag=geo.getAttribute('info')
  film.setAttribute('position',p)
  film.setAttribute('info',tag)
  film.setAttribute('color',geo.getAttribute('color'))
  film.setIndex(new T.BufferAttribute(new Uint32Array(flowIndices),1))
  const motion=new Float32Array(p.count*2),links=new Map()
  for(let i=0;i<flowIndices.length;i+=3){
    const a=flowIndices[i],b=flowIndices[i+1],c=flowIndices[i+2]
    for(const [j,k] of [[a,b],[b,c],[c,a]]){
      if(!links.has(j))links.set(j,[])
      if(!links.has(k))links.set(k,[])
      links.get(j).push(k);links.get(k).push(j)
    }
  }
  const seen=new Set(),streams=[]
  let drop=0
  for(const first of [...links.keys()].sort((a,b)=>a-b)){
    if(seen.has(first))continue
    const part=[],todo=[first]
    seen.add(first)
    while(todo.length){
      const v=todo.pop()
      part.push(v)
      for(const w of links.get(v))if(!seen.has(w)){todo.push(w);seen.add(w)}
    }
    part.sort((a,b)=>a-b)
    const style=tag.getW(first)
    if(style===38){
      const last=part[part.length-15],x=p.getX(last),y=p.getY(last)
      const level=p.getZ(last)+.003
      const dy=drapeFilm(film,geo,rockIds,part,motion)
      const hit=u.springHits.value[streams.length]
      hit.set(x,y+dy,level).applyMatrix4(matrix)
      streams.push({x,y,dy})
      continue
    }
    const cx=p.getX(part[0]),cy=p.getY(part[0])
    const dist=a=>(a.x-cx)**2+(a.y-cy)**2
    const outlet=streams.reduce((a,b)=>dist(a)<dist(b)?a:b)
    const box=new T.Box3(),point=new T.Vector3()
    for(const j of part){
      p.setY(j,p.getY(j)+outlet.dy)
      box.expandByPoint(point.fromBufferAttribute(p,j))
    }
    if(style===41){
      const rows=part.length/5,phase=(++drop*.61803398875)%1
      part.forEach((j,i)=>{motion[2*j]=Math.floor(i/5)/Math.max(1,rows-1);motion[2*j+1]=phase})
    }else{
      const center=box.getCenter(point),size=box.getSize(new T.Vector3())
      for(const j of part){
        motion[j*2]=(p.getX(j)-center.x)*2/Math.max(.0001,size.x)
        motion[j*2+1]=(p.getY(j)-center.y)*2/Math.max(.0001,size.y)
      }
    }
  }
  film.setAttribute('flowMotion',new T.BufferAttribute(motion,2))
  film.computeVertexNormals()
  const box=new T.Box3(),v=new T.Vector3()
  for(const j of seen)box.expandByPoint(v.fromBufferAttribute(p,j))
  film.boundingSphere=box.getBoundingSphere(new T.Sphere())
  film.boundingSphere.radius+=.05
  return film
}

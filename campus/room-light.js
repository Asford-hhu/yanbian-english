// Derive lighting from the rendered fixture meshes once. All distances are in metres.
// No external assets, world coordinates or cached room descriptions are shipped.
import * as T from './three.module.js'

const teaching = /教室外廊·.*教室|研习室|实验室|工作室|科技馆|数字馆|电脑室|听说考室|地理室|心理辅导室/
const blackboard = /课堂·电子黑板|双板与投影/
const desk = /升降桌网篮|木桌书斗/
const clamp = (x,lo,hi)=>Math.max(lo,Math.min(x,hi))

// Each connected luminous surface is a separate finite source, including the diffusers on
// the blackboard. Never confuse the material named "tube" (metal furniture) with a lamp.
function emitters(geometry){
  const {position,info}=geometry.attributes
  const indices=geometry.index.array
  const parent=new Map()
  function root(i){
    while(parent.get(i)!==i)i=parent.get(i)
    return i
  }
  for(let j=0;j<indices.length;j+=3){
    const a=indices[j],b=indices[j+1],c=indices[j+2]
    if(Math.round(info.getW(a))!==5)continue
    for(const id of [a,b,c])if(!parent.has(id))parent.set(id,id)
    parent.set(root(b),root(a))
    parent.set(root(c),root(a))
  }
  const parts=new Map(),v=new T.Vector3()
  for(const id of parent.keys()){
    const key=root(id)
    if(!parts.has(key))parts.set(key,{box:new T.Box3(),ids:[]})
    const part=parts.get(key)
    part.box.expandByPoint(v.fromBufferAttribute(position,id))
    part.ids.push(id)
  }
  const lamps=[]
  for(const {box,ids} of parts.values()){
    const size=box.getSize(new T.Vector3()),mid=box.getCenter(new T.Vector3())
    const length=Math.max(size.x,size.y),width=Math.min(size.x,size.y)
    if(length<.015||size.z>.3)continue
    // The two unused coordinates of untextured light material describe the opal diffuser.
    for(const id of ids){
      v.fromBufferAttribute(position,id).sub(mid)
      const u=size.x>=size.y?v.x:v.y,t=size.x>=size.y?v.y:v.x
      info.setY(id,2*u/length)
      info.setZ(id,length>.7?2*t/Math.max(.01,width):2.)
      info.setW(id,5.3125)
    }
    lamps.push(box)
  }
  if(lamps.length)info.needsUpdate=true
  return lamps
}

function addLamp(room,box,accent=false){
  const p=box.getCenter(new T.Vector3()).sub(room.center)
  const dim=box.getSize(new T.Vector3())
  const l=Math.max(dim.x,dim.y),w=Math.min(dim.x,dim.y)
  // Nominal delivered lumens per metre of a warm linear luminaire. Small downlights
  // and curved segments use luminous area, not a full tube's flux per segment.
  const flux=accent?1950*l:l>.7?3510*l:Math.min(620,26000*l*w)
  room.lamps.push([p.x,p.y,p.z-dim.z*.5,dim.x,dim.y,flux])
}

export function collectRooms(scene,data){
  const rooms=[],fixtures=[],poses=new Map(data.meshes.map(([name,,,,m])=>[name,m]))
  for(const obj of scene.children){
    if(!obj.geometry?.attributes.info||obj.material?.transparent)continue
    const {geometry:g,name}=obj
    if(blackboard.test(name)||desk.test(name)){fixtures.push(obj);continue}
    if(!teaching.test(name)||obj.isInstancedMesh)continue
    const sources=emitters(g)
    if(!sources.length)continue
    const center=new T.Vector3().setFromMatrixPosition(obj.matrix)
    const bounds=data.inside.find(b=>Math.abs(b[0]-center.x)<.04&&Math.abs(b[1]-center.y)<.04&&Math.abs(b[2]-center.z)<.04)
    if(!g.boundingBox)g.computeBoundingBox()
    const size=bounds?new T.Vector3(...bounds.slice(3,6)):g.boundingBox.getSize(new T.Vector3())
    center.z+=size.z*.5
    const room={center,size,lamps:[],tables:[],feet:[]}
    for(const b of sources)addLamp(room,b.clone().applyMatrix4(obj.matrix))
    rooms.push(room)
  }
  // Use the original poses. The visible instance buffers are culled and reordered every frame.
  const matrix=new T.Matrix4(),point=new T.Vector3()
  for(const obj of fixtures){
    const isBoard=blackboard.test(obj.name),g=obj.geometry
    const lights=isBoard?emitters(g):[]
    if(!g.boundingBox)g.computeBoundingBox()
    const feet=[]
    if(!isBoard){
      const pos=g.attributes.position
      for(let i=0;i<pos.count;i++)if(pos.getZ(i)<g.boundingBox.min.z+.026)
        feet.push(new T.Vector3().fromBufferAttribute(pos,i))
    }
    for(const pose of poses.get(obj.name)||[]){
      matrix.fromArray(pose)
      g.boundingBox.getCenter(point).applyMatrix4(matrix)
      const r=rooms.find(({center:p,size:s})=>Math.abs(p.z-point.z)<s.z*.5&&Math.abs(p.x-point.x)<s.x*.5&&Math.abs(p.y-point.y)<s.y*.5)
      if(!r)continue
      if(isBoard){
        for(const b of lights)addLamp(r,b.clone().applyMatrix4(matrix),true)
      }else{
        const b=g.boundingBox.clone().applyMatrix4(matrix)
        const c=b.getCenter(point).sub(r.center),s=b.getSize(new T.Vector3())
        r.tables.push([c.x,c.y,s.x,s.y,b.max.z-r.center.z])
        for(const foot of feet){
          point.copy(foot).applyMatrix4(matrix).sub(r.center)
          r.feet.push([point.x,point.y])
        }
      }
    }
  }
  return rooms
}

const quantize=values=>values.map(x=>Math.round(x*100)).join(',')
function signature(r){
  return [quantize(r.size.toArray()),...r.lamps.map(quantize).sort(),...r.tables.map(quantize).sort()].join('|')
}

export function templates(rooms){
  const cache=new Map()
  for(const r of rooms){
    const k=signature(r)
    if(!cache.has(k))cache.set(k,r)
    r.pattern=cache.get(k).pattern??(cache.size-1)
  }
  return Array.from(cache.values())
}


// Six cosine lobes store the illuminance on the +/- axes. A lamp contributes
// dE = (dPhi / pi) cos(emission) cos(incidence) / distance^2. Integrate the
// luminous length in three sections, regularising only within a source section.
const W=40,H=16
const plane=W*W
const area=W*W*H
const channels=6
function irradiance(r){
  const I=new Float32Array(area*channels)
  const {x:w,y:d,z:h}=r.size,dx=w/(W-1),dy=d/(W-1),dz=h/(H-1)
  let flux=0
  for(const [x,y,z,sx,sy,power] of r.lamps){
    flux+=power
    const count=Math.max(sx,sy)>.7?3:1
    const core=sx*sy/(Math.PI*count)
    for(let j=0;j<count;j++){
      const t=(j+.5)/count-.5
      const lx=x+w*.5+(sx>=sy?sx*t:0),ly=y+d*.5+(sy>sx?sy*t:0)
      const strength=power/(Math.PI*count)
      for(let k=0;k<H;k++){
        const Z=z+h*.5-dz*k
        if(Z<=0)break
        const scale=Z*strength
        for(let v=0;v<W;v++){
          const Y=ly-dy*v,Y2=Y*Y+Z*Z+core
          const row=channels*(v*W+k*plane)
          for(let u=0;u<W;u++){
            const X=lx-dx*u,r2=X*X+Y2
            const f=scale/(r2*r2),i=row+channels*u
            I[i+(X<0?3:0)]+=Math.abs(X)*f
            I[i+(Y<0?4:1)]+=Math.abs(Y)*f
            I[i+2]+=Z*f
          }
        }
      }
    }
  }
  // First diffuse return from the floor, long glazed walls and painted end walls.
  // Redistribute higher orders with the area-weighted cavity reflectance.
  const walls=h*(w+d),surface=2*(w*d+walls)
  const rho=((.40+.76)*w*d+2*h*(.26*w+.54*d))/surface
  const bounce=flux*.39/(surface*(1-rho))
  const shadow=new Float32Array(area)
  // Project the existing desk envelopes towards the floor from each luminaire.
  // The projected source width sets the penumbra. No shadow texture on a window.
  for(const [x,y,tw,td,top] of r.tables){
    for(const [lx,ly,lz,sx,sy,power] of r.lamps){
      if(lz<=top)continue
      for(let k=0;k<H;k++){
        const z=k*dz-h*.5
        if(z>=top-.045)break
        const ratio=(top-z)/(lz-top)
        const cx=x+(x-lx)*ratio+w*.5,cy=y+(y-ly)*ratio+d*.5
        const rx=.41*tw*(1+ratio),ry=.46*td*(1+ratio)
        const px=.5*(sx*ratio+dx),py=.5*(sy*ratio+dy)
        const x0=Math.max(0,Math.ceil((cx-rx-px)/dx)),x1=Math.min(W-1,Math.floor((cx+rx+px)/dx))
        const y0=Math.max(0,Math.ceil((cy-ry-py)/dy)),y1=Math.min(W-1,Math.floor((cy+ry+py)/dy))
        for(let v=y0;v<=y1;v++)for(let u=x0;u<=x1;u++){
          const fx=clamp(.5+(rx-Math.abs(u*dx-cx))/(2*px),0,1)
          const fy=clamp(.5+(ry-Math.abs(v*dy-cy))/(2*py),0,1)
          const D=lz-z,R=(u*dx-lx-w*.5)**2+(v*dy-ly-d*.5)**2+D*D
          shadow[u+W*v+k*plane]+=fx*fy*power/Math.PI*D*D/(R*R)
        }
      }
    }
  }
  // Read the direct floor estimate before replacing the bottom slice.
  for(let i=area-1;i>=0;i--){
    const j=i*channels
    const blocked=Math.min(.92,shadow[i]/Math.max(.1,I[j+2]))
    const floor=I[(i%plane)*channels+2]
    const local=.82+.18*Math.min(1.65,floor*w*d/Math.max(1,.62*flux))
    for(let c=0;c<6;c++){
      const reflected=bounce*local*(c===5?1.24:c===2?.86:1)
      I[j+c]=I[j+c]*(1-blocked)+reflected*(1-.38*blocked)
    }
  }
  return I
}

// The unused alpha channel of the 16 slices holds 4 x 4 tiles of one finer
// contact field. Adjacent tiles share one row and one column for bilinear filtering.
function floorContact(r){
  const N=4*(W-1)+1
  const a=new Uint8Array(N*N)
  const sx=(N-1)/r.size.x,sy=(N-1)/r.size.y
  for(const [x,y] of r.feet){
    const u=(N-1)*.5+x*sx,v=(N-1)*.5+y*sy
    for(let j=Math.max(0,Math.floor(v-3));j<=Math.min(N-1,v+3);j++)
      for(let i=Math.max(0,Math.floor(u-3));i<=Math.min(N-1,u+3);i++){
        const d2=((i-u)/sx)**2+((j-v)/sy)**2
        const k=j*N+i
        a[k]=Math.max(a[k],Math.round(175*Math.exp(-d2/.0062)))
      }
  }
  return a
}

function volume(data,nx,ny,nz,filter){
  const t=new T.Data3DTexture(data,nx,ny,nz)
  t.format=T.RGBAFormat
  t.type=T.UnsignedByteType
  t.minFilter=t.magFilter=filter
  t.needsUpdate=true
  return t
}

// The grid is only an acceleration structure. The shader tests the exact
// room extents and the receiving face before looking up any irradiance.
export function bakeRooms(rooms){
  const kinds=templates(rooms)
  const bounds=new T.Box3()
  for(const r of rooms)bounds.union(new T.Box3().setFromCenterAndSize(r.center,r.size))
  if(!rooms.length)bounds.set(new T.Vector3(),new T.Vector3(1,1,1))
  bounds.expandByScalar(.08)
  const step=new T.Vector3(2.5,2.5,1.)
  const dim=bounds.getSize(new T.Vector3()).divide(step).ceil()
  const grid=new Uint8Array(dim.x*dim.y*dim.z*4)
  const meta=new Float32Array((rooms.length+1)*8)
  for(const [i,r] of rooms.entries()){
    const id=i+1
    meta.set([...r.center.toArray(),r.pattern,...r.size.toArray(),0],8*id)
    const box=new T.Box3().setFromCenterAndSize(r.center,r.size).expandByScalar(.035)
    const a=box.min.sub(bounds.min).divide(step).floor(),b=box.max.sub(bounds.min).divide(step).floor()
    for(let z=a.z;z<=b.z;z++)for(let y=a.y;y<=b.y;y++)for(let x=a.x;x<=b.x;x++){
      const start=4*((z*dim.y+y)*dim.x+x)
      let k=start
      while(k<start+4&&grid[k])k++
      if(k>=start+4||id>255)throw Error('Indoor lighting grid capacity')
      grid[k]=id
    }
  }
  const atlasW=6*W,atlasD=4*W,atlasH=H*Math.max(1,Math.ceil(kinds.length/12))
  const atlas=new Uint8Array(atlasW*atlasD*atlasH*4)
  for(const room of kinds){
    const I=irradiance(room),p=room.pattern,contact=floorContact(room)
    const offset=(p%3)*2*W+(Math.floor(p/3)%4)*W*atlasW+Math.floor(p/12)*H*atlasW*atlasD
    for(let z=0;z<H;z++)for(let y=0;y<W;y++)for(let x=0;x<W;x++){
      const j=channels*(x+W*y+plane*z)
      const target=4*(offset+x+atlasW*(y+atlasD*z))
      const u=x+(z%4)*(W-1),v=y+Math.floor(z/4)*(W-1)
      atlas[target+3]=contact[u+v*(4*(W-1)+1)]
      for(let c=0;c<6;c++){
        const v=Math.sqrt(Math.min(1,I[j+c]/3200))
        atlas[target+(c<3?c:W*4+c-3)]=Math.round(255*v)
      }
    }
  }
  const table=new T.DataTexture(meta,2,rooms.length+1,T.RGBAFormat,T.FloatType)
  table.needsUpdate=true
  return {
    roomIds:{value:volume(grid,dim.x,dim.y,dim.z,T.NearestFilter)},
    roomTable:{value:table},
    irradianceAtlas:{value:volume(atlas,atlasW,atlasD,atlasH,T.LinearFilter)},
    roomMin:{value:bounds.min},roomStep:{value:step},roomCount:{value:dim}
  }
}


// Keep the two lobes aligned with the world-space geometric normal. Box membership
// is evaluated on the receiving side so a lit ceiling cannot illuminate the floor above it.
export const lightShader=`
uniform highp sampler3D roomIds,irradianceAtlas;
uniform highp sampler2D roomTable;
uniform vec3 roomMin,roomStep,roomCount;
const vec3 tubeWhite=vec3(1.,.627,.325);
float classroomLux(vec3 p,vec3 n){
  vec3 side=p+.034*n;
  vec3 cell=floor((side-roomMin)/roomStep);
  if(any(lessThan(cell,vec3(0.)))||any(greaterThanEqual(cell,roomCount)))return 0.;
  // A cell contains up to four candidate volumes. Select the first valid
  // receiver before evaluating the light atlas, keeping all filtering outside the loop.
  vec4 ids=texelFetch(roomIds,ivec3(cell),0);
  if(ids.x==0.)return 0.;
  vec4 room;
  vec3 size;
  for(int k=0;k<4;k++){
    int id=int(ids.x*255.+.5);
    if(id==0)return 0.;
    room=texelFetch(roomTable,ivec2(0,id),0);
    size=texelFetch(roomTable,ivec2(1,id),0).xyz;
    if(all(lessThanEqual(abs(side-room.xyz),.5*size+.012)))break;
    if(k==3)return 0.;
    ids=ids.yzwx;
  }
  vec3 f=clamp(.5+(p-room.xyz)/size,0.,1.);
  vec3 block=vec3(mod(room.w,3.)*2.,mod(floor(room.w/3.),4.),floor(room.w/12.));
  vec3 pitch=vec3(${W}.,${W}.,${H}.);
  vec3 at=block*pitch+f*(pitch-1.)+.5;
  vec3 inv=1./vec3(textureSize(irradianceAtlas,0));
  vec3 pos=textureLod(irradianceAtlas,at*inv,0.).rgb;
  vec3 neg=textureLod(irradianceAtlas,(at+vec3(pitch.x,0.,0.))*inv,0.).rgb;
  vec3 lobe=mix(neg,pos,step(vec3(0.),n));
  float lux=3200.*dot(n*n,lobe*lobe);
  if(f.z<.045&&n.z>.9){
    vec2 tile=min(floor(4.*f.xy),vec2(3.));
    vec3 offset=vec3((4.*f.xy-tile)*(pitch.xy-1.),tile.x+4.*tile.y);
    float contact=textureLod(irradianceAtlas,(block*pitch+offset+.5)*inv,0.).a;
    lux*=1.-contact*(1.-smoothstep(.015,.045,f.z));
  }
  return lux;
}
`

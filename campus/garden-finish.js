// Garden surface finish. Work only with local mesh attributes supplied by the renderer.
// Original terrain, collisions, room records and navigation data remain untouched.
import * as T from './three.module.js'
import {planting as basePlanting,plantedMeshes as baseMeshes} from './planting.js?rev=ed3b00f94a&base=1'
import {plantBorder} from './garden-flora.js?rev=94fdece523'

const V=T.Vector3, tau=2*Math.PI
const mix=(a,b,f)=>a.clone().lerp(b,f)
const vec=m=>new V().fromArray(m,12)
const rowName='滨水人字砖'
const mean=pts=>pts.reduce((s,p)=>s.add(p),new V()).multiplyScalar(1/pts.length)

// Use the existing understory and closest mature tree as the border's local frame.
// Avoid retaining both the old hedge and replacement foliage in the same patch.
export function plantedMeshes(groups){
  const result=baseMeshes(groups)
  const poses=groups.find(([name])=>name.includes('矮干放射羽叶丛'))?.[4]
  if(!poses?.length||!groups.some(r=>r[0].includes(rowName)))return result
  const center=mean(poses.map(vec))
  const trees=groups.filter(r=>r[0].startsWith('香樟')).flatMap(r=>r[4].map(vec))
  const tree=trees.sort((a,b)=>a.distanceToSquared(center)-b.distanceToSquared(center))[0]
  if(!tree||tree.distanceTo(center)>4)return result
  const y=center.clone().sub(tree).setZ(0).normalize(),x=new V(y.y,-y.x,0)
  const origin=tree.clone().addScaledVector(x,1.43).setZ(center.z)
  const local=(a,b,h=0)=>origin.clone().addScaledVector(x,a).addScaledVector(y,b).add(new V(0,0,h))
  const floating=p=>p.z>origin.z+.44&&p.distanceTo(origin)<22
  const high=groups.filter(([key])=>key.startsWith('VEG|green|')&&key.endsWith('|near'))
    .flatMap(r=>r[4].map(vec)).filter(floating)
  const gap=high.length?mean(high).setZ(origin.z):null
  result.bed={tree,origin,x,y,local,gap,blooms:[],buds:[],saplings:[]}
  result.meshes=result.meshes.map(r=>{
    const [key,off,n,len,list]=r
    if(/^VEG\|springPL.+\|azalea\|/.test(key)){
      const flowers=list.map(m=>m.slice())
      result.bed.blooms.push([flowers,key.endsWith('|near')])
      return [key,off,n,len,flowers]
    }
    if(key.includes('丛生窄长叶小乔木')){
      const saplings=list.map(m=>m.slice())
      result.bed.saplings.push(...saplings)
      return [key,off,n,len,saplings]
    }
    if(key.startsWith('VEG|blossom|fuchsia|')){
      const buds=list.map(m=>m.slice())
      result.bed.buds.push(...buds)
      return [key,off,n,len,buds]
    }
    if(key.startsWith('VEG|green|')){
      const kept=list.filter(m=>{
        if(floating(vec(m)))return false
        const p=vec(m).sub(origin)
        return (p.dot(x)/5.64)**2+(p.dot(y)/4.61)**2>1
      })
      return [key,off,n,len,kept]
    }
    if(gap&&key.endsWith('|草叶')){
      return [key,off,n,len,list.filter(m=>vec(m).distanceTo(gap)>1.64)]
    }
    if(key.includes('矮干放射羽叶丛')){
      // Keep the existing cycads together in the planted margin, outside the finish.
      const arranged=list.map((m,i)=>{
        const a=m.slice()
        local(4.67+i*1.36,-2.91+.47*Math.cos(i*2.6),-.051).toArray(a,12)
        return a
      })
      return [key,off,n,len,arranged]
    }
    return r
  })
  return result
}

// Derive paired finish edges from the two mortar beds and the aggregate in between.
// The repeated bevels on the old overlay are not used to infer the edge.
function readBands(mesh,deck){
  const {position,info}=mesh.geometry.attributes
  const pt=i=>new V().fromBufferAttribute(position,i).applyMatrix4(mesh.matrix)
  const rows=[]
  for(let i=0;i+19<position.count;i+=20){
    if(info.getW(i)!==13||info.getW(i+4)!==0||info.getW(i+8)!==13)break
    rows.push([pt(i),pt(i+11)])
    if(i+24>=position.count||info.getW(i+24)!==0)rows.push([pt(i+1),pt(i+10)])
  }
  if(rows.length<4)return []
  // Finish the existing transverse joint flush with the deck's facing edge.
  if(deck){
    const box=new T.Box3(),a=deck.geometry.attributes
    for(let i=0;i<a.position.count;i++)if(a.info.getW(i)===36)
      box.expandByPoint(new V().fromBufferAttribute(a.position,i).applyMatrix4(deck.matrix))
    const last=rows.at(-1),middle=mean(last)
    if(!box.isEmpty()&&box.distanceToPoint(middle)<1.6){
      const d=box.getCenter(new V()).sub(middle)
      const k=Math.abs(d.x)>Math.abs(d.y)?'x':'y',other=k==='x'?'y':'x'
      const side=d[k]>0?box.min:box.max
      const seam=last.map(p=>{
        const v=p.clone()
        v[k]=side[k]
        v[other]=T.MathUtils.clamp(v[other],box.min[other]+.01,box.max[other]-.01)
        return v
      })
      // Align the last course with the slab, without an extra skew joint.
      rows[rows.length-1]=seam
    }
  }
  // Short, matched fillets soften a sharp mitre without moving the surrounding borders.
  const smooth=[rows[0]]
  smooth.joints=[]
  for(let j=1;j<rows.length-1;j++){
    const a=rows[j-1],b=rows[j],c=rows[j+1]
    const u=mean(a).sub(mean(b)),v=mean(c).sub(mean(b))
    if(u.dot(v)<-.95*u.length()*v.length()||Math.min(u.length(),v.length())<1){
      smooth.push(b);continue
    }
    const t=Math.min(.48,1.55/u.length(),1.55/v.length())
    smooth.joints.push([smooth.length,b[0]])
    for(let h=0;h<=12;h++)smooth.push(b.map((p,i)=>
      new T.QuadraticBezierCurve3(mix(p,a[i],t),p,mix(p,c[i],t)).getPoint(h/12)))
  }
  smooth.push(rows.at(-1))
  return smooth
}

// A single indexed finish, with world-fixed clay joints and arc-length kerbs.
// Shared edges have exactly matching heights, including caps and cut blocks.
function finishMesh(){
  const xyz=[],tag=[],idx=[]
  function vertex(p,type,u=0,v=0){
    xyz.push(p.x,p.y,p.z)
    tag.push(-type,u,v,13)
    return xyz.length/3-1
  }
  function ribbon(a,b,type){
    let dist=0
    for(let j=0;j<a.length;j++){
      if(j)dist+=(a[j].distanceTo(a[j-1])+b[j].distanceTo(b[j-1]))*.5
      const k=vertex(a[j],type,dist,0)
      vertex(b[j],type,dist,1)
      if(j)idx.push(k-2,k-1,k,k,k-1,k+1)
    }
  }
  function fan(corner,arc){
    const center=vertex(corner,6)
    for(let i=0;i<arc.length;i++){
      const k=vertex(arc[i],6)
      if(i)idx.push(center,k-1,k)
    }
  }
  function panel(rim,inner){
    const paths=[rim.slice(),inner.slice()]
    const faces=T.ShapeUtils.triangulateShape(paths[0],paths.slice(1)),offset=xyz.length/3
    for(const path of paths)for(const p of path)vertex(p,2)
    for(const f of faces)idx.push(...f.map(i=>i+offset))
  }
  function skirt(a){
    ribbon(a,a.map(p=>p.clone().setZ(p.z-.15)),5)
  }
  function build(){
    const g=new T.BufferGeometry()
    const white=new Uint8Array(xyz.length).fill(255),surface=new Uint8Array(xyz.length)
    for(let i=0;i<surface.length;i+=3){surface[i]=255;surface[i+1]=197}
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    g.setAttribute('color',new T.BufferAttribute(white,3,true))
    g.setAttribute('surfaceData',new T.BufferAttribute(surface,3,true))
    g.setAttribute('info',new T.Float32BufferAttribute(tag,4))
    // Match the winding of the triangular infill to the surrounding horizontal bands.
    for(let k=0;k<idx.length;k+=3){
      const a=3*idx[k],b=3*idx[k+1],c=3*idx[k+2]
      const z=(xyz[b]-xyz[a])*(xyz[c+1]-xyz[a+1])-(xyz[b+1]-xyz[a+1])*(xyz[c]-xyz[a])
      if(z<0)[idx[k+1],idx[k+2]]=[idx[k+2],idx[k+1]]
    }
    g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere()
    return g
  }
  return {ribbon,panel,skirt,build,fan}
}

export function finishGeometry(mesh,deck,bed){
  const rows=readBands(mesh,deck)
  if(!rows.length)return null
  const surface=finishMesh(),{ribbon,skirt}=surface
  const {origin,x,local}=bed
  const elevation=rows.at(-1)[0].z+.006
  bed.lift=elevation-origin.z
  const q=(u,v)=>local(u,v,bed.lift)
  const up=p=>p.clone().setZ(p.z+.006)
  // Interpolate the long spans in the flared panel. Both original outlines stay put.
  const fine=[]
  for(const [i,row] of rows.entries()){
    const prev=rows[i-1]
    if(i&&row[0].distanceTo(origin)<9&&row[0].clone().sub(origin).dot(x)>-.8){
      const n=Math.ceil(prev[0].distanceTo(row[0])/.25)
      for(let j=1;j<n;j++)fine.push(row.map((v,k)=>mix(prev[k],v,j/n)))
    }
    fine.push(row)
  }
  const near=fine.map(s=>up(s[0])),far=fine.map(s=>up(s[1]))
  const along=t=>near.map((p,i)=>mix(p,far[i],t))
  const merge=far.findIndex(p=>p.clone().sub(origin).dot(x)<8.55)
  if(merge<=1||merge>=far.length-3)return false
  // The material changes at a transverse joint. The original outside
  // edges, total surface, support heights and collision mesh stay fixed.
  const joint=bed.gap?bed.gap.distanceTo(origin)+2.4:0
  const split=Math.max(0,Math.min(merge,near.findIndex(p=>p.distanceTo(origin)<joint)))
  const trim=along(.058),outer=along(.946)
  const stripe=t=>near.map((p,i)=>{
    // Sweep the accent through the wide brick panel, then taper back at the ends.
    const f=T.MathUtils.clamp((p.clone().sub(origin).dot(x)+.84)/8.33,0,1)
    const bow=i>merge?.72*Math.sin(Math.PI*f)**2:0
    return mix(p,far[i],t+bow)
  })
  const left=stripe(.277),wash=stripe(.334),sand=stripe(.675),right=stripe(.732)
  const rest=a=>a.slice(split)
  ribbon(near,trim,4)
  if(split){
    const end=a=>mix(a[split],a[split-1],Math.min(.78,.116/a[split].distanceTo(a[split-1])))
    const u=end(trim),v=end(outer)
    ribbon([...trim.slice(0,split),u],[...outer.slice(0,split),v],8)
    ribbon([u,v],[trim[split],outer[split]],4)
  }
  ribbon(rest(trim),rest(left),2);ribbon(rest(left),rest(wash),4)
  ribbon(rest(wash),rest(sand),3);ribbon(rest(sand),rest(right),4)
  skirt(near)
  for(const [j,point] of rows.joints)surface.fan(up(point),rows.slice(j,j+13).map(pair=>up(pair[0])))
  ribbon(right.slice(split,merge+1),outer.slice(split,merge+1),2)
  ribbon(outer.slice(0,merge+1),far.slice(0,merge+1),4)
  skirt(far.slice(0,merge+1))
  // The broad brick border uses the existing tree lawn as a cut-out.
  const edge=[far.at(-1)]
  function arc(a,b,c){
    const curve=new T.CubicBezierCurve3(edge.at(-1),q(...a),q(...b),c.isVector3?c:q(...c))
    for(let i=1;i<=18;i++)edge.push(curve.getPoint(i/18))
  }
  arc([-2.33,4.25],[-2.21,3.34],[-2.62,2.53])
  arc([-3.02,1.79],[-5.04,1.33],[-5.04,-.44])
  arc([-5.04,-2.84],[-2.08,-3.88],[.54,-3.88])
  arc([3.15,-3.88],[4.8,-2.27],[5.24,-.12])
  arc([5.72,2.26],[6.26,3.38],far[merge])
  const inset=edge.map((p,j)=>{
    if(j===edge.length-1)return outer[merge]
    const v=edge[Math.min(edge.length-1,j+1)].clone().sub(edge[Math.max(0,j-1)])
    return p.clone().addScaledVector(new V(-v.y,v.x,0).normalize(),.115)
  })
  const ring=(a,b)=>Array.from({length:112},(_,i)=>q(a*Math.cos(tau*i/112),b*Math.sin(tau*i/112)))
  const rim=ring(2.88,1.75),leaf=ring(2.76,1.63)
  const loop=a=>[...a,a[0]]
  ribbon(loop(rim),loop(leaf),4);skirt(loop(leaf))
  ribbon(edge,inset,4);skirt(edge)
  surface.panel([...right.slice(merge),...inset],rim)
  bed.edge=edge;bed.leaf=leaf;bed.rows=rows
  const g=surface.build()
  g.applyMatrix4(mesh.matrix.clone().invert())
  return g
}

// Keep the same shadow, rain, snow and wet-reflection pipeline as the rest of the ground.
// All three materials use the existing mipmapped atlas. The clay bond is planar, so it
// cannot stretch or reverse at a junction. Only the coping follows the arc length.
const materials=`
if(style==13.&&tex<=-2.){
  vec2 gp=campusPoint.xy;
  float stain=patina8(gp*.136)*.72+patina8(gp*.69)*.28;
  float fine=textureGrad(atlas,vec3(gp*1.17,11.),uvDx*1.17,uvDy*1.17).r;
  float grit11=grit(gp,168.)+.38*grit(gp,71.);
  if(tex==-2.){
    mat2 turn=mat2(.846,.533,-.533,.846);
    vec2 st=turn*gp/1.735;
    float bond=textureGrad(atlas,vec3(st,14.),turn*uvDx/1.735,turn*uvDy/1.735).r;
    float seam=1.-smoothstep(.173,.498,bond+.068*(fine-.46));
    float oxide=smoothstep(.30,.71,stain);
    vec3 brick=mix(vec3(.264,.122,.074),vec3(.212,.133,.099),oxide);
    vec3 mortar=mix(vec3(.061,.046,.036),vec3(.025,.041,.012),smoothstep(.515,.727,stain));
    float clay=.242+1.53*bond*bond;
    float bloom=smoothstep(.65,.83,.54*stain+.46*fine+.14*grit11);
    brick=mix(brick,vec3(.452,.316,.244),bloom*.62);
    diffuseColor.rgb=mix(brick*clay,mortar,seam)*(.58+.77*fine+.33*grit11);
    roughDelta=.095*seam+.17*(stain-.52);
    heightM=.0017*fine-.0055*seam+.0007*grit11;
  }else if(tex==-3.||tex==-8.||tex==-9.){
    // Washed aggregate: uneven binder, bleached grains, darker margins and
    // hairline movement joints. Distances run along the surface, not the camera.
    float tone=textureGrad(atlas,vec3(gp*1.61,13.),uvDx*1.61,uvDy*1.61).r;
    float salt=textureGrad(atlas,vec3(gp*.87,17.),uvDx*.87,uvDy*.87).r;
    float wide=step(tex,-7.5);
    float dist=min(tag.z,1.-tag.z);
    float edge=1.-smoothstep(.0,mix(.14,.073,wide),dist);
    float faded=smoothstep(.34,.69,.62*patina8(gp*.34)+.38*fine);
    vec3 pebble=mix(vec3(.179,.127,.059),vec3(.34,.264,.14),smoothstep(.29,.66,stain));
    pebble=mix(pebble,vec3(.36,.313,.237),wide*(.23+.57*faded));
    vec3 gravel=pebble*(.065+.62*tone+.67*fine+.71*salt+.56*grit11);
    float aa=max(.0001,fwidth(tag.y));
    float jointDist=abs(fract(tag.y/2.46+.5)-.5)*2.46;
    float hair=(1.-smoothstep(.002,.004+.5*aa,jointDist))*min(1.,.012/aa);
    float coping=tex==-9.?1.-smoothstep(.039,.042+fwidth(tag.z),dist):0.;
    vec3 stone=vec3(.258,.24,.209)*(.50+.96*fine+.29*grit11);
    float scoring=straightGrid(vec2(tag.y,0.08),vec2(.232,.142),.005);
    diffuseColor.rgb=mix(gravel*(1.+.068*edge-.35*hair),stone*(1.-.42*scoring),coping);
    heightM=.0024*salt+.0011*tone+.0015*grit11-.003*hair-.003*coping*scoring;
    roughDelta=.091;
  }else if(tex==-6.){
    diffuseColor.rgb=vec3(.474,.435,.381)*(.64+.74*fine+.18*grit11);
    heightM=.0022*fine;
  }else{
    float joint=straightGrid(vec2(tag.y,tag.z*.113),vec2(.193,.113),.005);
    float tint=fleck(vec2(floor(tag.y/.193),.44))-.5;
    float chalk=smoothstep(.50,.81,stain+.14*fine);
    vec3 stone=mix(vec3(.194,.179,.150),vec3(.379,.361,.329),chalk);
    diffuseColor.rgb=stone*(.49+.96*fine+.24*tint+.38*grit11)*(1.-.66*joint);
    if(tex==-5.)diffuseColor.rgb*=.61;
    heightM=.002*fine-.0038*joint;
    roughDelta=-.057;
  }
}
`
// Only assign finish coordinates on the existing horizontal paving. Use the
// rim's own bounds to identify adjoining faces. Never regenerate a path.
export function springFinishes(pool,yard){
  if(!pool||!yard)return
  const point=(o,i)=>new V().fromBufferAttribute(o.geometry.attributes.position,i).applyMatrix4(o.matrix)
  const granite=(a,i)=>a.getW(i)===13&&a.getX(i)===2&&a.getY(i)>4
  const a=pool.geometry.attributes.info,rim=[],box=new T.Box3(),cap=new T.Box3()
  const edge=[]
  let soil=-Infinity
  for(let i=0;i<a.count;i++){
    if(granite(a,i)){
      rim.push(i)
      box.expandByPoint(point(pool,i))
    }else if(a.getX(i)===4)soil=Math.max(soil,point(pool,i).z)
  }
  if(rim.length<16||rim.length%4||!isFinite(soil))return
  const mid=box.getCenter(new V()),top=[]
  for(let i=0;i<a.count;i++)if(a.getX(i)===11&&a.getW(i)===0&&a.getZ(i)<.4){
    const v=point(pool,i)
    if(v.z>soil){cap.expandByPoint(v);top.push(i)}
  }
  const ring=rim.map(i=>point(pool,i))
  for(let k=0;k<ring.length;k+=4){
    if(ring[k].distanceToSquared(mid)>ring[k+1].distanceToSquared(mid))return
  }
  for(let k=0;k<ring.length;k+=4){
    const ids=rim.slice(k,k+4)
    const [p,q,r,s]=ring.slice(k,k+4)
    edge.push(q)
    const w=p.distanceTo(q),h=r.distanceTo(s)
    a.setXYZ(ids[0],-7,w,0);a.setXYZ(ids[1],-7,0,w)
    a.setXYZ(ids[2],-7,0,h);a.setXYZ(ids[3],-7,h,0)
  }
  if(cap.max.x-cap.min.x>1)for(const i of top){
    const v=point(pool,i)
    a.setXYZW(i,-10,(v.x-cap.min.x)/(cap.max.x-cap.min.x),v.y-cap.min.y,13)
  }
  a.needsUpdate=true
  const info=yard.geometry.attributes.info,ids=yard.geometry.index.array
  const patches=[new Set(),new Set()]
  for(let j=0;j<ids.length;j+=3){
    const i=ids[j]
    const isSand=info.getX(i)===11&&Math.abs(info.getY(i)-2.5)<.01&&info.getW(i)===0
    if(!isSand&&!granite(info,i))continue
    const face=[i,ids[j+1],ids[j+2]]
    const pts=face.map(k=>point(yard,k))
    if(!pts.every(p=>Math.abs(p.z-mid.z)<.05)||!pts.some(p=>box.distanceToPoint(p)<.06))continue
    if(pts.some(p=>p.x<mid.x)!==pts.every(p=>p.x<mid.x))continue
    for(const k of face)patches[+(pts[0].x>mid.x)].add(k)
  }
  for(const patch of patches){
    const pts=[...patch].map(i=>point(yard,i))
    if(pts.length<4)continue
    const b=new T.Box3().setFromPoints(pts)
    const width=b.max.y-b.min.y
    if(width<.8||width>3.5)continue
    for(const i of patch){
      const p=point(yard,i)
      info.setXYZW(i,-9,Math.abs(p.x-mid.x),(p.y-b.min.y)/width,13)
    }
  }
  info.needsUpdate=true
  return {mid,edge,soil,cap,ring:rim.length,panels:patches.map(g=>g.size)}
}
// Rectangular offset courses cut against the original curved rim.
const springStone=`
if(style==13.&&tex==-10.){
  float across=tag.y*3.;
  float seam=abs(fract(across+.5)-.5);
  float joint=(1.-smoothstep(.0018,.004+fwidth(across),seam))*step(.06,tag.y)*step(tag.y,.94);
  vec2 stoneUV=campusPoint.xy+vec2(.73,1.12)*campusPoint.z;
  float grain=texture(atlas,vec3(stoneUV*1.33,11.)).r;
  float shift=.94+.07*patina8(campusPoint.xy*.81)+.03*floor(across);
  diffuseColor.rgb=vec3(.288,.304,.315)*shift*(.53+.92*grain+.21*grit(stoneUV,134.))*(1.-.46*joint);
  heightM=.0014*grain-.003*joint;
  roughDelta=.057;
}else if(style==13.&&tex==-7.){
  vec2 gp=campusPoint.yx;
  float tone;
  float joint=courses(gp,vec2(.548,.264),.005,tone);
  float mineral=texture(atlas,vec3(gp*1.14,11.)).r;
  float flecks=grit(gp,128.);
  float rim=1.-smoothstep(.086,.09+fwidth(tag.y),tag.y);
  float dark=1.-smoothstep(.015,.41,tag.z);
  float worn=patina8(gp*.31);
  vec3 slab=mix(vec3(.334,.329,.305),vec3(.469,.421,.354),.15+.6*worn+.12*tone);
  slab*=.66+.68*mineral+.124*tone+.18*flecks;
  slab=mix(slab,vec3(.54,.527,.475)*(.78+.42*mineral),rim);
  diffuseColor.rgb=slab*(1.-.36*joint*(1.-rim))*(1.-.31*dark);
  heightM=.0014*mineral+.00035*flecks-.003*joint*(1.-rim);
  roughDelta=.092*worn;
}
`
export function planting(scene,material,pal,u,planted,space){
  const sprigs=basePlanting(scene,material,pal,u,planted,space)
  const mesh=scene.children.find(o=>o.name.includes(rowName))
  const deck=scene.children.find(o=>o.name.startsWith('BIO|'))
  if(!planted.bed||!mesh)return sprigs
  const finish=finishGeometry(mesh,deck,planted.bed)
  if(!finish)return sprigs
  // Register the new finish with its own bounds. The old narrow box could disappear
  // from the frustum while a broad section of visible brick was still in front.
  const surface=new T.Mesh(finish,material)
  surface.name=mesh.name+' · finish'
  surface.matrixAutoUpdate=false;surface.matrix.copy(mesh.matrix)
  surface.receiveShadow=true
  scene.remove(mesh);scene.add(surface)
  space.add(surface,null,[])
  const spring=scene.children.find(o=>o.name.startsWith('SPRING|')&&!o.name.includes('water-film'))
  const yard=scene.children.find(o=>o.name.startsWith('SCOURT|'))
  const border=springFinishes(spring,yard)
  if(border){
    const wet=spring.material,prior=wet.onBeforeCompile
    wet.onBeforeCompile=function(shader,renderer){
      prior.call(this,shader,renderer)
      const anchor='float roughDelta=0.;'
      shader.fragmentShader=shader.fragmentShader.replace(anchor,anchor+springStone)
    }
    planted.bed.spring=border
  }
  const before=material.onBeforeCompile
  material.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer)
    const anchor='float roughDelta=0.;'
    if(!shader.fragmentShader.includes(anchor))throw Error('Surface shader changed')
    shader.fragmentShader=shader.fragmentShader.replace(anchor,anchor+materials)
    const turf='vec3 field=texture2D(lightField,fieldUV).rgb;'
    shader.fragmentShader=shader.fragmentShader.replace(turf,turf+`
      if(tex==4.&&field.b>.002&&front.z>.78){
        float tuft=texture(atlas,vec3(campusPoint.xy*.88,18.)).r;
        float blade=texture(atlas,vec3(campusPoint.xy*.62,17.)).r;
        float dry=smoothstep(.52,.82,patina8(campusPoint.xy*.374));
        vec3 grass=mix(vec3(.066,.118,.018),vec3(.17,.152,.029),dry);
        grass*=.13+1.09*tuft+.93*blade+.31*grit(campusPoint.xy,71.);
        diffuseColor.rgb=mix(diffuseColor.rgb,grass*(1.-.31*moisture),field.b*(1.-powder));
        heightM+=.006*blade*field.b*(1.-powder);
      }
    `)
  }
  const foliage=scene.children.find(o=>o.name.includes('梭鱼草'))?.material
  plantBorder(scene,material,foliage||material,pal,sprigs,planted.bed,u.lightField.value,finish)
  return sprigs
}

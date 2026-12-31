import {trimGarden} from './garden-trim.js'
import {woodland} from './garden-grove.js'
import {gardenDetails} from './garden-detail.js'
// Small-leaf groundcover, shrubs and feather palms. All offsets are local to the
// existing planted border. The leaf atlas, wind, light and seasons come from the viewer.
import * as T from './three.module.js'
import {batch,seed8} from './gardens.js?rev=bc8c4741f4'

const V=T.Vector3, tau=2*Math.PI, cos=Math.cos,sin=Math.sin
const polar=(p,a,d,h)=>p.clone().add(new V(d*cos(a),d*sin(a),h))
const mix=(a,b,f)=>a.clone().lerp(b,f)
const array=p=>p.toArray()

function sprays(scene,mat){
  const pos=[],tone=[],uv=[],index=[]
  function add(p,w,h,a,tilt,tile,light,tint=1,bloom=false){
    const off=pos.length/3
    const u=tile%4*.25,v=(3-Math.floor(tile/4))*.25
    const ax=new V(cos(a),sin(a),0),up=new V(-sin(a)*sin(tilt),cos(a)*sin(tilt),cos(tilt))
    for(const [i,j] of [[0,0],[1,0],[1,1],[0,1]]){
      const q=p.clone().addScaledVector(ax,w*(i-.5)).addScaledVector(up,h*(j-.5))
      pos.push(q.x,q.y,q.z)
      uv.push(u+.002+i*.246,v+.002+j*.246)
      const l=light*(.68+.48*j)
      if(bloom)tone.push(.46*l,.056*l,.205*l)
      else tone.push(l*tint,l,l*(2-tint))
    }
    index.push(off,off+1,off+2,off,off+2,off+3)
  }
  function finish(name='Garden | leafy margins'){
    if(!index.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('color',new T.Float32BufferAttribute(tone,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere()
    const m=new T.Mesh(g,mat)
    m.name=name
    m.castShadow=m.receiveShadow=true;m.matrixAutoUpdate=false
    scene.add(m)
  }
  return {add,finish}
}

// A blade has two joined halves and four or five longitudinal sections.
// Keep every triangle, sharing corners along the midrib and section boundaries.
export function bladeFinish(mesh,plan){
  const g=mesh.geometry,{position,info,color,surfaceData}=g.attributes
  const n=position.count
  if(n%8||g.index.count!==n*1.5)return
  const points=position.array
  const same=(a,b)=>points[3*a]===points[3*b]&&points[3*a+1]===points[3*b+1]&&points[3*a+2]===points[3*b+2]
  const groups=[0]
  for(let i=0;i<n;i+=8){
    if(!same(i+1,i+4)||!same(i+2,i+7))return
    if(i&&(!same(i,i-5)||!same(i+1,i-6)||!same(i+5,i-2)))groups.push(i)
  }
  groups.push(n)
  const blades=[]
  let strips=0
  for(let i=1;i<groups.length;i++){
    const start=groups[i-1],end=groups[i]
    let blocked=false
    if(plan)for(let j=start;j<end;j++){
      const x=points[3*j],y=points[3*j+1]
      const u=x-plan.root.x,v=y-plan.root.y
      if(Math.abs(u-15)<1.26&&v>9.95&&v<18.16||
         (j===start||j===end-2||j===end-5)&&plan.onPath({x,y},.065)){
        blocked=true
        break
      }
    }
    if(!blocked){blades.push([start,end]);strips+=(end-start)/8}
  }
  const count=3*(strips+blades.length)
  g.userData.removedBlades=groups.length-1-blades.length
  const xyz=new Float32Array(3*count),tint=new Uint8Array(3*count),finish=new Uint8Array(3*count)
  const tag=new Float32Array(4*count),faces=new Uint32Array(strips*12)
  let k=0,f=0
  function corner(i,u,t){
    for(let j=0;j<3;j++){
      xyz[3*k+j]=points[3*i+j]
      tint[3*k+j]=color.array[3*i+j]
      finish[3*k+j]=surfaceData.array[3*i+j]
    }
    tag.set([-2,u,t,info.getW(i)],4*k++)
  }
  for(const [start,end] of blades){
    corner(start,-1,0);corner(start+1,0,0);corner(start+5,1,0)
    for(let i=start;i<end;i+=8){
      const t=(i+8-start)/(end-start)
      const j=k-3
      corner(i+3,-1,t);corner(i+2,0,t);corner(i+6,1,t)
      for(const v of [0,1,4,0,4,3,1,2,5,1,5,4])faces[f++]=j+v
    }
  }
  g.setAttribute('position',new T.BufferAttribute(xyz,3))
  g.setAttribute('color',new T.BufferAttribute(tint,3,true))
  g.setAttribute('surfaceData',new T.BufferAttribute(finish,3,true))
  g.setAttribute('info',new T.BufferAttribute(tag,4))
  g.setIndex(new T.BufferAttribute(faces,1))
  g.deleteAttribute('normal')
  g.computeVertexNormals()
  g.computeBoundingSphere()
  g.computeBoundingBox()
  return blades.length
}

const blades=`
  if(tex==-2.){
    float blade=abs(tag.y),h=tag.z;
    float a=max(fwidth(blade),.008);
    float rib=1.-smoothstep(.005,.025+a,blade);
    float strand=(1.-smoothstep(.008,.059,a))*(.5+.5*sin(95.*blade+7.*h));
    float streak=texture(atlas,vec3(vec2(1.87*tag.y,.34*h),16.)).r;
    float light=.34+.88*smoothstep(.0,.82,h)+.14*smoothstep(.77,.99,h);
    float curl=.8+.16*tag.y+.28*blade*blade;
    diffuseColor.rgb*=light*curl*vec3(.88,1.08,.95)*(.73+.48*streak+.12*strand);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.231,.315,.063)*light,.51*rib);
  }
`

function detailLeaves(scene,plan){
  const mesh=scene.children.find(m=>m.name.includes('梭鱼草'))
  if(!mesh||!bladeFinish(mesh,plan))return
  const m=mesh.material,before=m.onBeforeCompile
  m.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer)
    const anchor='if(style==7.){'
    if(!shader.fragmentShader.includes(anchor))throw Error('Leaf shader changed')
    shader.fragmentShader=shader.fragmentShader.replace(anchor,anchor+blades)
  }
}

// Fill the *planted* side of the spring's stone edging. Use a separate
// bounding sphere for the flower clusters so distant views can cull them.
function flowers(scene,material,{spring,blooms,buds,saplings}){
  if(!spring||!blooms.length||spring.cap.isEmpty())return
  const {cap,soil,edge}=spring
  const leaf=sprays(scene,material)
  const rnd=seed8(8487),r=(a,b)=>a+(b-a)*rnd()
  const small=new T.Line3(),point=new V(),rim=new V()
  function nearest(p){
    let best=Infinity
    for(let i=0;i<edge.length;i++){
      small.set(edge[i],edge[(i+1)%edge.length]).closestPointToPoint(p,true,point)
      const d=p.distanceTo(point)
      if(d<best){rim.copy(point);best=d}
    }
    return best
  }
  // Only the clump rooted just inside the paving needs the grass-side offset.
  for(const m of saplings){
    const p=new V(m[12],m[13],edge[0].z)
    if(nearest(p)>.7)continue
    const outward=rim.clone().sub(spring.mid).setZ(0).normalize()
    if(p.sub(rim).dot(outward)<0){
      m[12]=rim.x+.56*outward.x
      m[13]=rim.y+.56*outward.y
    }
  }
  // The fine fuchsia tips are a second set of instances, separate from the shrubs.
  // Move only those overlapping the stone, leaving clearance for the wind shader.
  for(const m of buds){
    point.set(m[12]+.5*m[0],m[13]+.5*m[5],cap.min.z)
    if(cap.distanceToPoint(point)<.5*Math.hypot(m[0],m[5])+.05)
      m[14]=Math.min(m[14],cap.min.z-m[10]-.032)
  }
  for(const [list,near] of blooms)for(const m of list){
    const p=new V(m[12]+.5*m[0],m[13]+.5*m[5],edge[0].z)
    const stone=cap.distanceToPoint(p.clone().setZ(cap.min.z))
    // Keep the original horizontal footprint; buds must not poke through the slab.
    if(stone<.58)m[10]=Math.min(m[10],cap.min.z-m[14]-.022)
    else m[14]+=Math.min(.094,Math.max(0,soil-m[14]-.012))
    if(!near)continue
    const best=nearest(p)
    if(best<.18||best>3.6)continue
    const a=Math.atan2(p.y-rim.y,p.x-rim.x)
    const count=Math.max(2,Math.round(best/.285))
    for(let k=0;k<count;k++){
      const t=(k+.61)/count
      const at=polar(mix(rim,p,t),a+1.57,r(-.103,.103),0)
      if(cap.distanceToPoint(at.clone().setZ(cap.min.z))<.56)continue
      at.z=soil+.008+.157*t+.047*Math.sin(3.2*at.x+at.y)+r(-.042,.063)
      const angle=r(0,tau),light=r(.76,1.39)
      leaf.add(at,.66,.54,angle,.74,8+Math.floor(4*rnd()),light*.86)
      const height=.079+r(0,.068)
      at.z+=height
      const density=.752+.167*Math.cos(2.3*at.x+1.15*at.y)+.08*Math.sin(4.2*at.y)
      for(let i=0;i<3;i++){
        const hue=angle+2.094*i
        const bud=polar(at,hue,.075,r(-.041,.046))
        const open=rnd()<density
        const tile=open?(rnd()<.77?0:2):8+Math.floor(4*rnd())
        leaf.add(bud,r(.44,.65),r(.393,.61),hue,i?.59:1.49,tile,light*r(.61,1.28),1,open)
      }
    }
  }
  leaf.finish('Garden | azalea clusters')
}

export function plantBorder(scene,material,foliage,pal,sprigs,bed,field,finish){
  detailLeaves(scene,bed.plan)
  flowers(scene,sprigs,bed)
  const {origin,local,leaf,lift,edge,rows}=bed
  const rnd=seed8(25343),r=(a,b)=>a+rnd()*(b-a),pick=a=>a[Math.floor(rnd()*a.length)]
  const wood=batch(scene,material,pal,'Garden | stems')
  const green=batch(scene,foliage,pal,'Garden | pinnate leaves')
  const ground=batch(scene,foliage,pal,'Garden | ground cover')
  const spray=sprays(scene,sprigs)
  // Multiply only the indirect-occlusion channel. The red night-light field is unchanged.
  const context=field.image.getContext('2d')
  context.save()
  context.globalCompositeOperation='multiply'
  function contact(p,radius){
    const shade=context.createRadialGradient(p.x,p.y,0,p.x,p.y,radius)
    shade.addColorStop(0,'rgba(255,12,255,.96)')
    shade.addColorStop(.52,'rgba(255,63,255,.65)')
    shade.addColorStop(1,'rgba(255,255,255,0)')
    context.fillStyle=shade
    context.fillRect(p.x-radius,p.y-radius,radius*2,radius*2)
  }
  // Stone seat and inclined back slabs among the planting. They are visual
  // details only, always on the grass side of the coping.
  function seat(p,d,width,aged){
    const side=new V(-d.y,d.x,0)
    function at(x,y,h){return p.clone().addScaledVector(d,x).addScaledVector(side,y).add(new V(0,0,h)).toArray()}
    function slab(x,y,z,w,depth,h,lean=0){
      const rect=[[-1,-1],[1,-1],[1,1],[-1,1]]
      const layer=t=>rect.map(([a,b])=>at(x+a*w*.5,y+b*depth*.5+lean*t,z+h*t))
      const low=layer(0),high=layer(1)
      wood.quad(...high)
      wood.quad(...low,.77)
      for(let j=0;j<4;j++)wood.quad(low[j],low[(j+1)%4],high[(j+1)%4],high[j],j===0?.78:.94)
    }
    wood.use('granite',13,aged?'#a7a392':'#c5c3b9')
    for(const s of [-1,1]){
      slab(s*width*.345,0,.005,.115,.416,.442)
      slab(s*width*.345,0,-.012,.16,.456,.074)
      slab(s*width*.373,-.194,.51,.073,.062,.27,-.052)
    }
    wood.use('granite',13,aged?'#b7b3aa':'#deded7')
    slab(0,0,.443,width,.47,.083)
    slab(0,-.217,.623,width,.072,.334,-.062)
    contact(p,1.05)
    for(const sign of [-1,1])contact(new V(...at(sign*width*.345,0,0)),.54)
  }
  // A feathered mask for turf detail reuses the unused blue field channel.
  context.globalCompositeOperation='lighter'
  function turf(p,r){
    const g=context.createRadialGradient(p.x,p.y,r*.38,p.x,p.y,r)
    g.addColorStop(0,'#0000ff81')
    g.addColorStop(1,'#0000ff00')
    context.fillStyle=g
    context.fillRect(p.x-r,p.y-r,2*r,2*r)
  }
  for(const [i,row] of rows.entries())if(!(i%3))turf(row[0],4.7)
  turf(origin,12.8);turf(origin,10.9)
  context.globalCompositeOperation='multiply'
  const clear=[]
  for(const [j,w,aged] of [[12,1.15,true],[23,1.15,true],[34,1.15,true],[45,1.15,true],[71,1.52,false],[83,1.52,false]]){
    const d=edge[j+1].clone().sub(edge[j-1]).normalize()
    const p=edge[j].clone().addScaledVector(new V(d.y,-d.x,0),.48).setZ(origin.z)
    if(!bed.plan.inStones(p,w*.53)){clear.push([p,w]);seat(p,d,w,aged)}
  }
  function shrub(p,w,h,wine=false){
    if(bed.plan.onPath(p,w*.78))return
    contact(p,w*1.35)
    const count=w>.72?21:14
    for(let j=0;j<count;j++){
      const a=j*2.4,t=(j+.5)/count
      const point=polar(p,a,w*r(.47,.81)*Math.sqrt(1-t*t),h*(.17+.65*t))
      const tone=(.58+1.11*t)*r(.78,1.4)
      const tile=wine?pick([12,13]):pick([8,9,10,11])
      spray.add(point,w*r(1.14,1.56),h*r(.76,1.1),a+1.57,.88*t+r(-.47,.32),tile,tone,wine?1.31:r(.83,1.16))
    }
  }
  // A soft, low mound supports the tiny leaf clusters, including in a grazing view.
  const base=local(0,0,lift+.089)
  for(let i=0;i<leaf.length;i++){
    const a=leaf[i],b=leaf[(i+1)%leaf.length]
    const rim=p=>mix(base,p,.987).setZ(p.z+.044)
    ground.use('leaf2',7,'#526922')
    ground.tri(array(base),array(rim(a)),array(rim(b)),r(.90,1.1))
    ground.quad(array(a),array(b),array(rim(b)),array(rim(a)),.67)
  }
  for(let j=0;j<977;j++){
    const a=tau*rnd(),t=Math.sqrt(rnd()),k=.996*t
    const z=lift+.093+.046*(1-t*t)+.023*cos(4*a)*t+r(-.018,.038)
    const at=local(3.61*k*cos(a),2.59*k*sin(a),z)
    const tilt=j%3===0?r(.51,1.23):r(1.31,1.82)
    spray.add(at,r(.25,.48),r(.22,.36),a+1.57,tilt,pick([8,9,10,11]),r(1.85,2.69),1.07)
  }
  // Small three-leaf shoots break up the much finer undergrowth texture.
  const leafTints=['#80962c','#89a63c','#649326','#a7bd43','#638428','#547220','#78942b']
  for(let i=0;i<1850;i++){
    const a=rnd()*tau,s=Math.sqrt(rnd())
    const at=local(3.61*s*cos(a),2.59*s*sin(a),lift+.123+.054*(1-s*s)+r(-.03,.039))
    const hue=pick(leafTints)
    for(let j=0;j<3;j++){
      const b=a+2.094*j
      const mid=polar(at,b,r(.024,.045),r(.008,.045))
      const tip=polar(mid,b,r(.019,.035),r(-.008,.017))
      const w=r(.009,.022)
      ground.use('leaf0',7,hue)
      for(const sign of [-1,1]){
        const rim=polar(mid,b+sign*1.57,w,-.004)
        ground.tri(array(at),array(rim),array(tip),sign>0?.79:1.08)
      }
    }
  }
  for(let j=0;j<leaf.length;j++){
    const p=mix(leaf[j],base,.024)
    p.z+=.068
    spray.add(p,.278,r(.162,.237),j*tau/leaf.length+1.57,.235,8+(j%4),r(1.46,2.21),1.07)
  }
  // Arching fronds with individual tapering leaflets and a pale, ringed trunk.
  function palm(at,h,size){
    if(bed.plan.onPath(at,1.08))return
    contact(at,1.24)
    const turn=r(0,tau),tip=polar(at,turn,h*r(.031,.081),h)
    const n=Math.ceil(h/.155)
    let last=at
    for(let i=1;i<=n;i++){
      const t=i/n,next=mix(at,tip,t)
      const radius=size*(.052+.029*Math.exp(-12*t)+.009*t)
      wood.use('trunk',0,t>.84?'#707c34':pick(['#978462','#927f64','#ae9874']))
      wood.shaft(array(last),array(next),radius*1.09,radius,8)
      last=next
    }
    const count=h>2?18:12
    for(let j=0;j<count;j++){
      const a=j*2.4+turn,level=(j+r(.04,.94))/count
      const span=size*(1.08-.63*level**4)*r(.83,1.12)
      const bend=r(.78,1.12)*size*(1.-.41*level)
      const branch=t=>polar(tip,a,t*span,size*(level-.49)*.24+t*size*(.59+level*1.12)-bend*1.66*t*t)
      const tint=pick(['#406225','#578535','#264d21','#547627','#335923','#638a2d'])
      const steps=h>2?25:16
      for(let i=0;i<steps;i++){
        const t=i/steps,p=branch(t),q=branch((i+1)/steps)
        green.use('leaf2',7,'#77853c')
        const mid=polar(p,a+1.571,.011*size*(1-t),0)
        green.tri(array(p),array(q),array(mid))
        if(i<2)continue
        for(const side of [-1,1]){
          const d=span*.246*(.32+.68*sin(Math.PI*t)**.66)*r(.89,1.16)
          const angle=a+side*(1.16-.57*t+r(-.061,.061))
          const start=mix(p,q,.18+(side>0?.3:0))
          const knee=polar(start,angle,d*.54,-d*.11)
          const end=polar(start,angle,d,-d*r(.85,1.31))
          const w=span*.0084
          green.use('leaf1',7,tint)
          const l=polar(knee,angle-1.57,w,0),b=polar(knee,angle+1.57,w,0)
          green.quad(array(start),array(l),array(end),array(b),r(.65,1.31))
        }
      }
    }
  }
  // Relieve the outer planting line with open intervals and different heights.
  for(let j=5;j<edge.length-7;j++){
    const a=edge[j],d=edge[j+1].clone().sub(edge[j-1]).normalize()
    const angle=Math.atan2(-d.x,d.y)
    const at=polar(a,angle,r(.22,.36),-lift+.076)
    if(bed.plan.inStones(at,.24))continue
    spray.add(at,r(.38,.65),r(.19,.37),angle+1.57,.18,14,r(1.,1.69))
    if(j%3!==0)continue
    const p=polar(a,angle,r(.88,1.09),-lift-.016)
    const nearSeat=clear.some(([p0,w])=>p.distanceTo(p0)<w*.52+.71)
    if(!nearSeat)shrub(p,r(.45,.74),r(.32,.68),j>=63&&j<76)
    if(j%6===0)shrub(polar(p,angle,nearSeat?1.13:r(.66,.91),0),r(.76,1.21),r(.81,1.72))
  }
  for(const [u,v,h,w] of [[-7.88,-5.17,4.4,1.98],[-5.53,-7.62,5.42,2.18],[-3.64,-8.08,4.77,2.04],[3.32,-8.10,1.7,1.61],[-8.86,-1.98,1.5,1.39],[7.96,2.43,1.13,1.17]]){
    palm(local(u,v,-.035),h,w)
    shrub(local(u+.14,v-.4),.87,.74)
  }
  for(let j=0;j<15;j++){
    const w=r(1.01,1.7)
    shrub(local(-7.32+j*1.09,r(-9.1,-8.43)),w,r(1.13,2.37))
  }
  for(const [u,v,h,w] of [[-5.4,-6.4,2.42,1.57],[-1.26,-6.82,2.82,1.7],[2.21,-6.88,2.35,1.63],[6.04,-5.23,3.62,1.97],[6.62,-4.6,1.78,1.67]]){
    palm(local(u,v-2.35,-.04),h,w)
  }
  // Place the low plants *outward* from the existing edging, never across its top.
  let next=0
  for(let i=1;i<rows.length;i++){
    const [a,b]=rows[i],step=a.distanceTo(rows[i-1][0])
    const dir=b.clone().sub(a).normalize()
    const angle=Math.atan2(dir.y,dir.x)
    for(;next<step;next+=r(.17,.28)){
      const frac=next/step
      const point=mix(rows[i-1][0],a,frac),other=mix(rows[i-1][1],b,frac)
      if(bed.plan.approach.at(0)[0].distanceTo(other)<2.14||bed.plan.approach[0][1].distanceTo(other)<2.14)continue
      const dist=point.distanceTo(origin)
      const zo=origin.z-point.z
      if(dist>9.4&&dist<42){
        const turf=polar(other,angle,r(.21,.4),zo+.092)
        spray.add(turf,r(.36,.66),r(.17,.33),angle+1.57,.23,14,r(1.04,1.65))
        if(rnd()<.226)shrub(polar(other,angle,r(.84,1.37),zo),r(.49,.77),r(.37,.82),sin(dist*1.42)>.66)
      }
      if(dist<4.45||dist>42||step>2.8||bed.gap&&point.distanceTo(bed.gap)<2.32)continue
      if(rnd()<.77){
        const grass=polar(point,angle+Math.PI,r(.26,.43),zo+.096)
        spray.add(grass,r(.38,.66),r(.28,.5),angle+1.57,.18,14,r(1.09,1.84))
      }
    }
    next-=step
  }
  // Two separate patches of paired, grass-jointed treads. End the stone in the lawn.
  const {plan}=bed
  for(const {start,count,angle,depth} of plan.stones){
    for(let j=0;j<count;j++){
      const d=depth*(j+.54)
      const z=.053+.047*(1-T.MathUtils.smoothstep(j,0,3))+r(-.003,.003)
      const x=start.x+angle*d,y=start.y-d
      contact(new V(x,y,0),.92)
      for(const side of [-1,1]){
        wood.use('granite',13,pick(['#aea88d','#ada78e','#939279','#aea690','#9c9a83']))
        wood.box(x+side*.453,y+r(-.012,.012),-.016,r(.82,.871),depth*r(.66,.73),z+.016)
      }
      for(let i=0;i<9;i++){
        const a=new V(x+r(-.93,.93),y+.48*depth,.042)
        spray.add(a,.25,r(.08,.135),r(-.3,.3),.12,14,1.27)
      }
    }
  }
  // Leaf litter sits on the actual horizontal finish, not under the old grass mesh.
  const geo=finish.attributes,indices=finish.index.array
  for(let j=0;j<indices.length;j+=3){
    const id=indices[j]
    if(geo.info.getX(id)!==-2)continue
    const [a,b,c]=[0,1,2].map(k=>new V().fromBufferAttribute(geo.position,indices[j+k]))
    const count=new T.Triangle(a,b,c).getArea()*.51
    for(let k=0;k<Math.floor(count+rnd());k++){
      const p=mix(mix(a,b,rnd()),c,1-Math.sqrt(rnd()))
      p.z+=.003
      const angle=rnd()*tau,length=r(.041,.11)
      const e=polar(p,angle,length,.002),z=mix(p,e,.58)
      z.z+=r(.003,.009)
      wood.use('leaf2',7,pick(['#b6a73a','#c4a444','#79682c','#ad8134','#875421','#b4aa64']))
      for(const s of [-1,1]){
        const mid=polar(z,angle+s*1.57,length*.221,-.002)
        wood.tri(array(p),array(mid),array(z),s>0?.81:1)
        wood.tri(array(z),array(mid),array(e),s>0?.84:1.06)
      }
    }
  }
  gardenDetails(scene,material,foliage,pal,spray,plan,
    (p,r)=>{context.globalCompositeOperation='multiply';contact(p,r)},
    (p,r)=>{context.globalCompositeOperation='lighter';turf(p,r)})
  wood.add(true);green.add(true);ground.add(false)
  woodland(scene,material,pal,spray,bed.plan,
    (p,r)=>{context.globalCompositeOperation='multiply';contact(p,r)},
    (p,r)=>{context.globalCompositeOperation='lighter';turf(p,r)})
  trimGarden(scene,material,foliage,pal,bed,contact)
  context.restore()
  field.needsUpdate=true
  spray.finish()
}


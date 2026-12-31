import {batch,seed8} from './gardens.js?rev=bc8c4741f4'
import {grassClumps} from './growth.js?rev=9ec8b371a4'
import {tau,radial,blade} from './garden-craft.js'

// The blue disc on the low part of the trunk is legible only as a shape.
// The stone joints use the same ellipse as the corrected tree bed.
export function trimGarden(scene,material,foliage,pal,bed,contact){
  const {plan,tree}=bed,{q,onPath}=plan
  const lateral=plan.trellis.x-14.96
  const stone=batch(scene,material,pal,'Garden | rim and tree tag')
  const herbs=batch(scene,foliage,pal,'Garden | shade herbs')
  const rnd=seed8(130283),r=(a,b)=>a+rnd()*(b-a)
  const {sin,cos,PI}=Math
  const p=tree.clone().setZ(.839)
  const at=(d,z=0)=>radial(p,.848,d,z)
  const pc=at(.242)
  stone.use('granite',0,'#363730')
  stone.shaft(at(.072).toArray(),pc.toArray(),.009,.009,6)
  for(let j=0;j<36;j++){
    const edge=(a,t,dep)=>radial(at(.238+dep),.848+PI/2,.096*t*cos(a),.085*t*sin(a)).toArray()
    const u=tau*j/36,v=tau*(j+1)/36
    stone.use('white',0,'#3066a0')
    stone.tri(pc.toArray(),edge(u,.945,.004),edge(v,.945,.004))
    stone.use('white',0,'#9bafba')
    stone.quad(edge(u,.945,.004),edge(u,1,0),edge(v,1,0),edge(v,.945,.004))
  }
  const ring=n=>plan.arcsAt(n).flatMap((arc,j)=>j?arc.slice(1):arc)
  const inner=ring(3.79),outer=ring(3.66)
  for(let j=1;j<inner.length;j++){
    const step=inner[j].distanceTo(inner[j-1])
    const a=inner[j-1].clone().setZ(inner[j-1].z+.0031)
    const b=outer[j-1].clone().setZ(outer[j-1].z+.0031)
    const c=outer[j].clone().setZ(outer[j].z+.0031)
    const d=inner[j].clone().setZ(inner[j].z+.0031)
    const l=step>.015?.0026/step:.06
    const t=(j*137)%23
    stone.use('granite',0,['#a39f90','#988e83','#bdb2a0','#a29b8d','#b1aa99'][t%5])
    stone.quad(a.clone().lerp(d,l).toArray(),b.clone().lerp(c,l).toArray(),c.clone().lerp(b,l).toArray(),d.clone().lerp(a,l).toArray())
  }
  const points=[[-12.1,4.67],[-10.3,11.4],[-6.93,7.1],[-4.5,29.13],[.03,34.3],
    [-5.6,38.3],[-9.1,71.84],[12.62,74.26],[15.46,73.44],[18.39,73.45],[21.31,73.42],
    [24.31,73.52],[26.82,73.52],[18.19,78.71],[21.04,78.75],[24.85,78.56],[26.46,79.56]]
  for(const [x,y] of points){
    const b=q(y>72&&x>11?x+lateral:x,y,.008)
    if(onPath(b,.17)||x<0&&y<9&&x>-8)continue
    grassClumps(herbs,b.x,b.y,b.z,1.35,.86,plan.studio?517:107,.079)
  }
  // Broken shadow edges and fallen flower parts at the seating line.
  for(const side of [-1,1])for(let j=0;j<136;j++){
    const x=r(15.07,26.39),y=76.14+side*r(1.23,1.76)
    const p=q(x+lateral,y,r(.027,.035))
    if(onPath(p,.01))continue
    herbs.use('leaf2',7,['#674428','#996333','#896537','#907840','#4e5726'][j%5])
    blade(herbs,p,r(0,tau),r(.039,.112),.0019,r(.008,.022),.006,.04,3)
  }
  for(let i=0;i<38;i++){
    const side=i%2?1:-1,low=rnd()<.81
    const x=r(15.12,25.89),y=76.14+side*(low?r(1.02,1.212):r(1.22,1.458))
    if(!low&&Math.abs((x-14.96)%2.97-1.48)>1.18)continue
    herbs.use('leaf1',7,x>20.54?'#b8a35e':'#672a28')
    blade(herbs,q(x+lateral,y,low?.151:.613),r(0,tau),r(.025,.061),.001,.011,.009,.37,4)
  }
  stone.add(true);herbs.add(false)
  // The shaded earth under both seats is lower than the paving, with an irregular outer edge.
  const earth=batch(scene,material,pal,'Garden | root mulch')
  for(const s of [-1,1]){
    const edge=j=>q(14.91+lateral+.116*j,76.14+s*(1.84+.134*sin(.244*j)+.088*cos(.45*j)+.047*sin(j*2.61)),.0035)
    const inner=j=>q(14.91+lateral+.116*j,76.14+s*1.239,.026)
    const middle=j=>q(14.91+lateral+.116*j,76.14+s*1.492,.031+.009*sin(.81*j))
    earth.use('trunk',0,'#4d392b',.81)
    for(let j=0;j<104;j++){
      earth.quad(inner(j).toArray(),inner(j+1).toArray(),middle(j+1).toArray(),middle(j).toArray(),r(.82,1.13))
      earth.quad(middle(j).toArray(),middle(j+1).toArray(),edge(j+1).toArray(),edge(j).toArray(),r(.91,1.26))
    }
    for(let j=0;j<330;j++){
      const t=r(.02,103.88),p=middle(t)
      if(j%2)p.lerp(inner(t),rnd());else p.lerp(edge(t),rnd()*.83)
      const size=r(.003,.012)
      const color=['#83786c','#4f3d30','#92735d','#60483b','#aa986d'][j%5]
      earth.use('limestone',0,color)
      const ring=Array.from({length:4},(_,i)=>radial(p,1.57*i,size*.88,.0023).toArray())
      for(let i=0;i<4;i++)earth.tri(ring[i],ring[(i+1)%4],p.clone().setZ(p.z+size*.88).toArray())
    }
  }
  earth.add(false)
}

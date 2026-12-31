import {pavilion} from './garden-pavilion.js'
import {arborDetails} from './garden-arbor.js'
// Local scenery only. Follow the existing paved span, with no new connections.
// The four pergola photographs show pale columns, stone seats, exposed rafters
// and trailing flower clusters. Repetitions are a visual approximation.
import {seed8} from './gardens.js?rev=bc8c4741f4'

export function gardenDetails(scene,material,foliage,pal,spray,plan,contact,turf){
  const {q,lake,waterside,border,onPath}=plan
  const rnd=seed8(12716),r=(a,b)=>a+(b-a)*rnd()
  const {sin,cos,PI}=Math
  const center=([a,b])=>a.clone().lerp(b,.5)
  arborDetails(scene,material,foliage,pal,spray,plan,contact)
  pavilion(scene,material,foliage,pal,spray,plan,contact)
  // Bank vegetation follows the existing outlines. Avoid the paving, including
  // the ends of the stepping stones. Do not draw over the open water.
  function clump(p,w,h,wine=false){
    if(onPath(p,w+.1))return
    contact(p,w*1.23)
    for(let j=0;j<13;j++){
      const a=j*2.4,t=j/13,d=w*.49*Math.sqrt(1-t*t)
      const at=p.clone().set(p.x+d*cos(a),p.y+d*sin(a),p.z+h*(.28+.51*t))
      spray.add(at,w*r(.76,1.17),h*r(.72,1.06),a+1.57,t*r(.7,1.34),wine?12+j%2:8+j%4,r(.81,1.31)*(.66+.66*t),wine?1.24:1.03)
    }
  }
  const inside=pt=>{
    let flag=false
    for(let i=0,j=lake.length-1;i<lake.length;j=i++){
      const a=lake[i],b=lake[j]
      if((a.y>pt.y)!==(b.y>pt.y)&&pt.x<(b.x-a.x)*(pt.y-a.y)/(b.y-a.y)+a.x)flag=!flag
    }
    return flag
  }
  for(const [i,p] of lake.entries()){
    const a=lake[(i+1)%lake.length].clone().sub(lake[(i+lake.length-1)%lake.length]).normalize()
    const normal=a.clone().set(-a.y,a.x,0)
    if(inside(p.clone().addScaledVector(normal,.14)))normal.multiplyScalar(-1)
    if(i%3===0)turf(p,4.1)
    for(let j=0;j<3;j++){
      const at=p.clone().addScaledVector(normal,r(.08,.44)).addScaledVector(a,r(-.37,.37)).setZ(.21)
      if(!onPath(at,.33))spray.add(at,r(.38,.72),r(.32,.55),r(0,PI),r(.03,.47),14,r(.89,1.61))
    }
    if(sin(i*.23)+.48*cos(i*.49)>.04)clump(p.clone().addScaledVector(normal,r(.59,1.02)).setZ(.02),r(.54,1.12),r(.53,1.36))
  }
  // The airborne views show one low, double-lobed patch rising from the pool.
  for(let i=0;i<53;i++){
    const t=i/53,a=i*2.4,d=Math.sqrt(rnd())*(.7+.54*Math.abs(2*t-1))
    const p=q(3.5+3.45*t+d*cos(a),61.4-1.35*t+d*sin(a),.116)
    if(inside(p))clump(p,.84,r(.48,.84))
  }
  for(const [i,row] of border.entries()){
    if(i%3)continue
    const dir=row[1].clone().sub(row[0]).normalize()
    const at=row[1].clone().addScaledVector(dir,r(.83,1.34)).setZ(.01)
    if(!inside(at)&&i>18&&i<117)clump(at,r(.62,1.02),r(.52,1.19),i>40&&i<86)
  }
  for(let i=0;i<waterside.length;i+=7)turf(center(waterside[i]),4.9)
}

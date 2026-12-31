// Crown groups visible in the aerial frames. Root offsets are visual estimates.
// All new planting stays clear of the documented paved runs and water.
import {batch,seed8} from './gardens.js?rev=bc8c4741f4'
import {matureTree} from './growth.js?rev=9ec8b371a4'
import {radial,tau} from './garden-craft.js'

export function woodland(scene,material,pal,spray,plan,contact,turf){
  const {q,lake,onPath}=plan
  const rnd=seed8(190866),r=(a,b)=>a+rnd()*(b-a)
  const {sin,cos}=Math
  const wet=p=>{
    let inside=false
    for(let i=0,j=lake.length-1;i<lake.length;j=i++){
      const a=lake[i],b=lake[j]
      if((a.y>p.y)!==(b.y>p.y)&&p.x<a.x+(p.y-a.y)*(b.x-a.x)/(b.y-a.y))inside=!inside
    }
    return inside
  }
  const plants={spray:([x,y,z],w,h,a,tilt,tile,l,tint)=>
    spray.add(plan.root.clone().set(x,y,z),w,h,a,tilt,tile,l*1.21,tint)}
  function bush(p,size,height,burgundy=false){
    if(onPath(p,size*1.04)||wet(p))return
    const n=size>.8?18:11
    contact(p,size*1.68)
    for(let j=0;j<n;j++){
      const a=j*2.4,t=j/n
      const v=radial(p,a,size*(1-t*t)*r(.37,.62),height*(.34+.51*t))
      spray.add(v,size*r(.93,1.36),height*r(.79,1.07),a+1.57,.21+.68*t,
        burgundy?12+j%2:8+j%4,r(.73,1.31)*(.73+.66*t),burgundy?1.21:r(.97,1.14))
    }
  }
  const sites=[
    [-17,-1,7],[-21,4,8],[-15.2,5,5.8],[-20,11,7.5],[-24,16,9],[-17.8,17.1,8.2],
    [-21,21,6.5],[-14,24,9.2],[-18.1,27,8.4],[-23.5,30,8.1],[-14.9,33,6.6],[-20,36,9],
    [-12,39.6,7.1],[-17,44.6,8.7],[-22,43,6.8],[-10,47.3,5.9],[-15.7,51,8.6],
    [-20.7,55.5,7.8],[-12.8,57.6,8.5],[-17,62,7.3],[-23,66,9.8],[-14,68,8.8],[-18,74,8.2],
    [-5.1,28.3,6.6],[-2.45,32.1,4.8],[-4.7,37.8,7.1],[-.35,40.23,6.6],[-4,49.9,5.3],
    [-6,73.1,5.3],[1.13,75.1,4.4],[10.4,75.55,6.8],[22.64,69.93,6.25],
    [20.75,65.44,4.05],[20.52,59,5.1],[15.22,53.2,6.5],[13.03,47.61,4.85],
    [23.4,3.88,5.8],[28.41,4,6.77],[30.7,18.63,5.4],[1.18,-10.49,5.5],[-6.81,-11.77,6.09]
  ]
  const b=batch(scene,material,pal,'Garden | grove boughs')
  const twigs={use:b.use,shaft:(a,z,s,t,n)=>{
    if(s>.017||plan.studio)b.shaft(a,z,s,t,s<.047?4:n)
  }}
  let trees=0
  for(const [x,y,h] of sites){
    const p=q(x,y,.018)
    if(onPath(p,.71)||wet(p))continue
    matureTree(twigs,plants,p.x,p.y,p.z,h,h*r(.315,.465))
    contact(p,2.24);turf(p,5.2);trees++
    const n=Math.floor(r(3,10))
    for(let j=0;j<n;j++){
      const a=radial(p,j*2.4,r(.81,3.51))
      bush(a,r(.74,1.66),r(.65,2.02),j%9===4&&y<38)
    }
  }
  const stem=b.add(true)
  stem.userData.trees=trees
  for(const [x,y,w,d,h,red] of [
    [-13,1.16,2.6,1.75,.92,1],[-10.51,3.9,1.35,1.59,.72,1],[-8.56,12.9,1.83,1.82,.83,1],
    [-12,18.52,2.88,3.11,1.25,0],[-6.28,23.72,2.42,1.91,.905,0],
    [-.56,31.7,2.26,2.32,.96,1],[-3.27,39.82,2.62,2.42,1.03,0],
    [-7.81,46.35,2.65,2.78,1.56,0],[-8,52.27,1.9,2.82,1.12,0],
    [21.41,70.41,1.72,1.95,1.23,0],[22.46,63.12,2.33,3.61,1.05,0],
    [14.35,52.19,1.76,3.21,1.31,0],[12.17,42.49,.95,2.47,1.21,0],
    [4.67,75.95,3.09,.89,.86,0],[27.21,72.13,2.25,1.98,.86,0],
    [33.37,76.13,.63,1.43,.79,0],[20.55,79.83,3.49,.77,.63,1],[17.71,79.65,2.45,.79,.81,0],
    [8.3,-6.65,1.31,1.78,.86,0],[16.4,3.92,2.64,1.3,1.35,0]
  ]){
    for(let j=0;j<26;j++){
      const f=Math.sqrt(rnd()),a=2.4*j
      const at=q(x+w*cos(a)*f,y+d*sin(a)*f,.021)
      bush(at,r(.44,.92),h*(1-.46*f*f)*r(.81,1.23),red&&f<.875)
    }
  }
}

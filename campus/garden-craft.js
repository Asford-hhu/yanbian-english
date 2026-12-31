// Joint-free stems, folded leaf blades, turned stonework. Units are metres.
import {Vector3 as V,CatmullRomCurve3} from './three.module.js'
export const tau=Math.PI*2
const {sin,cos}=Math
export const radial=(p,a,l,z=0)=>new V(p.x+l*cos(a),p.y+l*sin(a),p.z+z)

export function branch(b,points,radius,tip,n=6,flute=0){
  if(points.length>2&&radius>.01){
    const curve=new CatmullRomCurve3(points)
    points=curve.getPoints((points.length-1)*(b.highDetail?4:2))
    if(b.highDetail)n=Math.max(10,n+4)
  }
  const N=points.length-1
  let u,prev
  for(let i=0;i<=N;i++){
    const p=points[i],f=i/N
    const axis=points[Math.min(N,i+1)].clone().sub(points[Math.max(0,i-1)]).normalize()
    u??=Math.abs(axis.z)>.85?new V(1,0,0):new V(0,0,1)
    u.addScaledVector(axis,-u.dot(axis)).normalize()
    const v=axis.clone().cross(u),ring=[]
    for(let j=0;j<n;j++){
      const a=tau*j/n
      const r=(radius+(tip-radius)*f)*(1+flute*(sin(a*4+f*10)+.45*cos(a*3-f*8)))
      ring.push(p.clone().addScaledVector(u,r*cos(a)).addScaledVector(v,r*sin(a)).toArray())
    }
    if(prev)for(let j=0;j<n;j++){
      const k=(j+1)%n
      b.quad(prev[j],prev[k],ring[k],ring[j],1+.13*sin(2.4*j+f*3))
    }
    prev=ring
  }
}

export function turned(b,p,profile,n=32){
  const vertex=(a,[z,r])=>[p.x+r*cos(a),p.y+r*sin(a),p.z+z]
  for(let i=0;i<n;i++){
    const a=tau*i/n,c=tau*(i+1)/n
    for(let j=1;j<profile.length;j++){
      const l=profile[j-1],h=profile[j]
      if(!h[1])b.tri(vertex(a,l),vertex(c,l),vertex(c,h))
      else if(!l[1])b.tri(vertex(a,l),vertex(c,h),vertex(a,h))
      else b.quad(vertex(a,l),vertex(c,l),vertex(c,h),vertex(a,h))
    }
  }
}

// A folded blade has a ridged midline, two independently shaded sides and a drooping tip.
export function blade(b,p,a,reach,rise,width,arch,roll=0,n=4,shape=.75){
  const ux=cos(a),uy=sin(a)
  let m,L,R
  for(let j=0;j<=n;j++){
    const t=j/n,f=sin(t*Math.PI),d=width*(j===n||!j?0:Math.pow(f,shape))*(1.13-.26*t)
    const x=p.x+ux*reach*t,y=p.y+uy*reach*t,z=p.z+rise*t+arch*f
    const edge=s=>[x-s*uy*d,y+s*ux*d,z+d*(s*roll-.24+.075*sin(8*t))]
    const l=edge(-1),r=edge(1),k=[x,y,z],shade=.62+.44*t
    if(j===1){b.tri(m,l,k,shade);b.tri(m,k,r,shade*.84)}
    else if(j===n){b.tri(L,k,m,shade);b.tri(m,k,R,shade*.84)}
    else if(j){b.quad(L,l,k,m,shade);b.quad(m,k,r,R,shade*.84)}
    m=k;L=l;R=r
  }
}

export function beam(b,x,y,z,w,d,h){
  b.box(x,y,z,w,d,h)
  b.quad([x-w/2,y-d/2,z],[x-w/2,y+d/2,z],[x+w/2,y+d/2,z],[x+w/2,y-d/2,z],.8)
}

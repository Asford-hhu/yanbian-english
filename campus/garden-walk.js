// Reuse the original solver. The landscaped surface and camera use the same rows.
import {Vector3 as V} from './three.module.js'
import {world as originalWorld} from './walk.js?rev=7f76e64d&base=1'
import {garden} from './routes.js?rev=6a4e2411'
import {layout,oldBeds,plantClearance} from './garden-layout.js'

const mid=([a,b])=>a.clone().lerp(b,.5)
function support(floors,rows){
  for(let i=1;i<rows.length;i++){
    const a=mid(rows[i-1]),b=mid(rows[i])
    const d=Math.hypot(b.x-a.x,b.y-a.y)
    const angle=Math.atan2(b.y-a.y,b.x-a.x)
    const tangent=new V(Math.cos(angle),Math.sin(angle),0)
    const offsets=[rows[i-1][0].clone().sub(a),rows[i][0].clone().sub(b)]
    const width=2*Math.max(...offsets.map(v=>Math.abs(tangent.x*v.y-tangent.y*v.x)))
    const extension=2*Math.max(...offsets.map(v=>Math.abs(v.dot(tangent))))
    floors.push([(a.x+b.x)/2,(a.y+b.y)/2,a.z,width,d+.052+extension,b.z-a.z,angle-Math.PI/2])
  }
}
export function world(data){
  const plan=layout(data)
  if(!plan)return originalWorld(data)
  const {incoming,waterside,step,outside,ring,q}=plan
  plantClearance(data,plan)
  const {posts,benches,walls}=plan.fittings
  const box=(x,y,w,d,h)=>data.solid.push([...q(x,y,0).toArray(),w,d,h,0])
  for(const [x,y] of posts)box(x,y,.359,.359,2.92)
  for(const item of benches)box(...item,.612)
  for(const item of walls)box(...item,.76)
  const floor=oldBeds(data.floor,plan)
  for(const rows of plan.lanes)support(floor,rows)
  const inner=plan.arcsAt(3.79)
  for(const [i,arc] of outside.entries())support(floor,arc.map((p,j)=>[p,inner[i][j]]))
  // Preserve the shared start and destination of the existing garden tour.
  const approach=waterside.slice(0,1+Math.round((waterside.open[0][1]+waterside.open[0][2])/2))
  const promenade=[...incoming.map(mid),...ring,...approach.map(mid),...step.map(mid),q(-5,8)]
  const bends=promenade.map(p=>[p.x,p.y])
  garden.splice(2,garden.length-2,...bends)
  const scene=data.spot.find(s=>s[0].includes('南岸园路俯视'))
  if(scene)scene.splice(0,9,'生物园 · 树池至禾雀花全景',...q(6,35,87).toArray(),...q(5.3,35,0).toArray(),1,42)
  const view=data.spot.find(s=>s[0]==='生物园')
  const a=mid(incoming[18]),b=mid(incoming[50])
  if(view)view.splice(1,6,a.x,a.y,a.z+1.62,b.x,b.y,1.45)
  return originalWorld({...data,floor})
}


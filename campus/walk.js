// Coordinates stay in Blender metres, Z up. Stairs have a smooth walking surface.
export function world(data){
 const grid=new Map()
 const key=(x,y)=>Math.floor(x/6)+1024*Math.floor(y/6)
 for(const type of ['solid','floor','inside'])for(const box of data[type]){
  const [x,y,z,w,d,h,a]=box,c=Math.cos(a),s=Math.sin(a)
  const dx=(Math.abs(w*c)+Math.abs(d*s))/2+.35,dy=(Math.abs(w*s)+Math.abs(d*c))/2+.35
  const obj={x,y,z,w:w/2,d:d/2,h,c,s,type,label:box[7]}
  for(let i=Math.floor((x-dx)/6);i<=Math.floor((x+dx)/6);i++)
   for(let j=Math.floor((y-dy)/6);j<=Math.floor((y+dy)/6);j++){
    const id=i+1024*j
    if(!grid.has(id))grid.set(id,[])
    grid.get(id).push(obj)
   }
 }
 function nearby(x,y,z,type,pad=0){
  const list=[]
  for(const b of grid.get(key(x,y))||[]){
   if(type!==b.type)continue
   const u=(x-b.x)*b.c+(y-b.y)*b.s,v=(y-b.y)*b.c-(x-b.x)*b.s
   if(Math.abs(u)>b.w+pad||Math.abs(v)>b.d+pad)continue
   if(type==='floor'){
    const h=b.z+b.h*Math.min(1,Math.max(0,.5+v/(2*b.d)))
    if(h<=z+.29)list.push(h)
   }else if(z+(type==='solid'?1.59:1)>b.z && z+.16<b.z+b.h)list.push(b)
  }
  return list
 }
 // Report hall rear corridor: selecting walk mode from below the slope must restore its actual floor.
 const recoverFloor=(x,y)=>{
  let h=null
  for(const [cx,cy,z,w,d,rise,a] of data.walk_recover||[]){
   const c=Math.cos(a),s=Math.sin(a),u=(x-cx)*c+(y-cy)*s,v=(y-cy)*c-(x-cx)*s
   if(Math.abs(u)>w*.5+.028||Math.abs(v)>d*.5+.028)continue
   const q=z+rise*Math.min(1,Math.max(0,.5+v/d))
   h=h===null?q:Math.max(h,q)
  }
  return h
 }
 const floor=(x,y,z)=>Math.max(0,...nearby(x,y,z,'floor',.028),recoverFloor(x,y)??0)
 const blocked=(x,y,z)=>nearby(x,y,z,'solid',.185)
 function step(x,y,z){
  const next=floor(x,y,z)
  return next<z-.41||blocked(x,y,next).length?null:next
 }
 return {floor,step,blocked,recoverFloor,room:(x,y,z)=>nearby(x,y,z,'inside')[0]?.label}
}

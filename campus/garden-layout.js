// All offsets are local to the garden model. Photo-derived proportions, not survey data.
import * as T from './three.module.js'
const V=T.Vector3
const {sin,cos,PI}=Math
const mix=(a,b,t)=>a.clone().lerp(b,t)
const between=(a,b,n)=>Array.from({length:n+1},(_,i)=>a+(b-a)*i/n)
const mid=([a,b])=>mix(a,b,.5)
const cache=new WeakMap()

// Centrelines and seams are shared by the mesh, the walk surface and the planting mask.
function course(first,curves,width){
  const centers=[first],rows=[]
  for(const [a,b,c] of curves){
    const curve=new T.CubicBezierCurve3(centers.at(-1),a,b,c)
    centers.push(...curve.getSpacedPoints(Math.ceil(curve.getLength()/.285)).slice(1))
  }
  for(const [i,p] of centers.entries()){
    const d=centers[Math.min(i+1,centers.length-1)].clone().sub(centers[Math.max(i-1,0)])
    const n=new V(-d.y,d.x,0).normalize()
    const w=typeof width==='number'?width:width(p,i,centers)
    rows.push([p.clone().addScaledVector(n,w/2),p.clone().addScaledVector(n,-w/2)])
  }
  return rows
}
function join(rows,i,edge){
  const k=i<0?rows.length+i:i
  const [a,b]=rows[k]
  rows[k]=a.distanceToSquared(edge[0])<b.distanceToSquared(edge[0])?edge.slice():edge.slice().reverse()
}
// A side walk starts at the actual edge of a wider band. Leave its kerb open there.
function mouth(rows,side,p,span){
  const near=v=>rows.reduce((best,r,i)=>r[side].distanceToSquared(v)<rows[best][side].distanceToSquared(v)?i:best,0)
  const j=near(p),d=rows[j+1][side].clone().sub(rows[j-1][side]).normalize()
  const start=near(p.clone().addScaledVector(d,-span/2)),end=near(p.clone().addScaledVector(d,span/2))
  const a=rows[start][side],b=rows[end][side]
  for(let i=start+1;i<end;i++)rows[i][side]=mix(a,b,(i-start)/(end-start))
  ;(rows.open??=[]).push([side,start,end])
  return [a,b]
}
export function layout(data){
  const groups=data.meshes
  if(cache.has(groups))return cache.get(groups)
  const pivot=groups.find(r=>r[0].startsWith('BIO|'))?.[4][0]
  if(!pivot)return null
  const root=new V(pivot[12]-15,pivot[13]-14.05,0)
  const q=(x,y,z=.142)=>new V(root.x+x,root.y+y,z)
  const local=(x,y,z=0)=>q(.33+.995*x+.099875*y,-1.31-.099875*x+.995*y,z)
  const oval=(t,inset=0)=>local((7.44-inset)*cos(t),(6.42-inset)*sin(t),.142)
  const angle=-.229,exit=2.716
  const arcs=[[angle-.205,angle+.205,8],[angle+.205,exit-.153,84],
              [exit-.153,exit+.153,6],[exit+.153,2*PI+angle-.205,96]]
  const arcsAt=d=>arcs.map(([a,b,n])=>between(a,b,n).map(t=>oval(t,d)))
  const outside=arcsAt(0)
  for(const j of [0,2]){
    const arc=outside[j]
    for(let i=1;i<arc.length-1;i++)arc[i]=mix(arc[0],arc.at(-1),i/(arc.length-1))
  }
  const end=j=>[outside[j][0],outside[j].at(-1)]
  const incoming=course(q(46.11115,14.4444,.17),[
    [q(39.6,14.4444,.166),q(35.56,7.31),q(31.2,2.38)],
    [q(26.84,-2.55),q(23.3,-3.23),q(17.7,-3.23)],
    [q(14.2,-3.23),q(10.45,-3.18),mid(end(0))]
  ],(p,i,c)=>1.92+.66*T.MathUtils.smoothstep(i,c.length-12,c.length-1))
  incoming[0]=[q(46.11115,13.4844,.17),q(46.11115,15.4044,.17)]
  join(incoming,-1,end(0))
  const branch=mouth(incoming,1,q(13.36,-2.27),2.12)
  const approach=course(mid(branch),[
    [q(13.05,.33),q(15.15,3.71),q(15,8.4)],
    [q(15,9.35),q(15,9.88,.155),q(15,10.30,.158)]
  ],(p,i,c)=>1.31+.88*T.MathUtils.smoothstep(i,c.length-12,c.length-1)+.72*(1-T.MathUtils.smoothstep(i,0,9)))
  join(approach,0,branch)
  // The opposite bank shows an apron and a narrow strip. No continuous link
  // to the other pond is visible. Keep the existing bridge tour's end on it.
  const farEnd=course(q(15,17.8,.158),[
    [q(15,19.25),q(15.04,19.64),q(13.57,20.31)],
    [q(12.38,20.86,.116),q(11.4,21.55,.085),q(10.13,21.87,.064)]
  ],(p,i)=>2.22-1.34*T.MathUtils.smoothstep(i,4,15))
  // Six separate pale slabs are visible in the oblique photo. One short
  // surface per stone keeps grass gaps open in both the mesh and the solver.
  const treads=Array.from({length:6},(_,i)=>{
    const along=new V(.92,-.392,0).normalize()
    const across=new V(-along.y,along.x,0)
    const center=q(1.55,24.67,.065).addScaledVector(along,i*.64)
    return [-.213,.213].map(d=>[-.50,.50].map(w=>
      center.clone().addScaledVector(along,d).addScaledVector(across,-w)))
  })
  // The eaves sit over the deck. The walk sweeps around the lawn, clear of the deck.
  const waterside=course(mid(end(2)),[
    [q(-8.45,3.96),q(-9.77,5.96),q(-9.77,9.86)],
    [q(-9.77,18.43),q(-5.48,21.71),q(-.64,25.04)],
    [q(3.19,27.67),q(5.22,30.99),q(5.22,36.3)],
    [q(5.22,45.62),q(.07,49.54),q(-4.57,53.04)],
    [q(-10.17,57.27),q(-10.68,63.26),q(-10.68,69.7)],
    [q(-10.68,70.56),q(-10.68,71.68),q(-10.68,72.64)]
  ],(p,i)=>1.54+.35*(1-T.MathUtils.smoothstep(i,0,9)))
  join(waterside,0,end(2))
  const deckMouth=mouth(waterside,1,q(-8.96,8),1.92)
  const step=course(mid(deckMouth),[[q(-8.49,8),q(-8.18,8,.162),q(-7.695,8,.224)]],1.85)
  join(step,0,deckMouth)
  // Keep the thin planted-border path where it meets the pavilion bend.
  // The old lawn loop and its second opening have no photographic support.
  const grassMouth=mouth(waterside,0,q(-10.05,12.89),1.14)
  const groveMouth=mouth(waterside,0,q(1.89,47.98),1.18)
  const border=course(mid(grassMouth),[
    [q(-11.65,13.14),q(-12.17,13.38),q(-12.04,14.39)],
    [q(-11.53,18.4),q(-7.86,17.99),q(-8.91,26.95)],
    [q(-9.7,33.7),q(-7.95,39.54),q(-4.68,42.38)],
    [q(-2.62,44.16),q(.14,45.46),mid(groveMouth)]
  ],.89)
  join(border,0,grassMouth)
  join(border,-1,groveMouth)
  // North bank. The two aerials establish the ends. The surveyed-looking
  // corners under the trellis are a reading of the plan, not surveyed points.
  const corridor=data.floor.find(([x,y,z,w,d])=>Math.abs(x+97.5556)<.01&&Math.abs(y-32.2222)<.01&&z===.17&&w>27&&d<4)
  if(!corridor)throw Error('Missing north corridor floor')
  const outX=corridor[0]-corridor[4]/2-root.x,outY=corridor[1]-root.y
  const half=1.245,lo=72.64,hi=76.18,west=-4.45
  const trellis={x:24.52,y:76.14,length:11.89}
  const turn1=trellis.x-1.36,turn2=trellis.x+trellis.length+1.36
  // Interpolate both edges together, preserving the mitres and a square apron.
  function bands(cuts){
    const rows=[cuts[0]]
    for(let i=1;i<cuts.length;i++){
      const a=cuts[i-1],b=cuts[i]
      const n=Math.ceil(mid(a).distanceTo(mid(b))/.26)
      for(let j=1;j<=n;j++)rows.push(b.map((p,k)=>mix(a[k],p,j/n)))
    }
    return rows
  }
  const apron=bands([-11.82,-11.45,-9.91,west-half,west+half].map(x=>[q(x,hi),q(x,lo)]))
  const idx=x=>apron.findIndex(([p])=>Math.abs(p.x-root.x-x)<.0001)
  apron.open=[[1,idx(-11.45),idx(-9.91)],[0,idx(west-half),idx(west+half)]]
  const cross=(x,y,u,v,z=.142)=>[q(x+u,y+v,z),q(x-u,y-v,z)]
  const arbor=bands([
    cross(west,hi,-half,0),
    cross(west,80.55,-half,half),
    cross(8.29,80.55,0,half),
    cross(8.35,81.195,0,half+.645),
    cross(10.81,81.195,0,half+.645),
    cross(10.87,81.84,0,half),
    cross(turn1,81.84,half,half),
    cross(turn1,trellis.y,half,half),
    cross(turn2,trellis.y,half,half),
    cross(turn2,outY,half,half),
    cross(outX-3,outY,0,half),
    cross(outX,outY,0,half,corridor[2])
  ])
  // Discrete grass joints. The stepping stones stay separate from the main walk.
  const northSlabs=[]
  const slab=(x,y,w,d,h=.071)=>northSlabs.push([-1,1].map((sign)=>
    [q(x+sign*w/2,y+d/2,h),q(x+sign*w/2,y-d/2,h)]))
  slab(-10.98,80.55,3.23,3.24,.092)
  for(let i=0;i<5;i++)slab(-9.94,76.49+.531*i,1.01,.366)
  for(let i=0;i<6;i++)slab(-9.05+.552*i,80.55,.377,1.02)
  for(let i=0;i<4;i++)slab(-10.98,82.46+.51*i,.99,.345)
  // Reuse these centres for the visible piers and for walking clearance.
  const frames=[
    {x:turn1,ys:[trellis.y-1.36,trellis.y+1.36,78.99+1.36,81.84+1.36],side:1},
    {x:turn2,ys:[trellis.y+1.36,trellis.y-1.36,72.14,69.5,outY-1.36],side:-1}
  ]
  const posts=[],benches=[]
  for(const s of [-1,1])for(let i=0;i<5;i++){
    const x=trellis.x+trellis.length*i/4,y=trellis.y+s*1.36
    posts.push([x,y])
    if(i<4)benches.push([x+trellis.length/8,y,trellis.length/4-.073,.367])
  }
  const wings=[]
  for(const f of frames)for(const s of [-1,1]){
    const x=f.x+s*1.36
    const ys=f.ys
    for(let i=0;i<ys.length;i++){
      if(i>1||s!==f.side){posts.push([x,ys[i]]);wings.push([x,ys[i]])}
      if(i>=1&&i<ys.length-1&&!(s===-f.side&&i===ys.length-2))benches.push([x,(ys[i]+ys[i+1])/2,.367,Math.abs(ys[i+1]-ys[i])-.073])
    }
  }
  const walls=[[-6.03,77.77,.23,2.98],[-12.58,76.53,2.98,.22],[-1.56,82.08,7.9,.24]]
  const fittings={frames,posts,benches,wings,walls}
  const approachNorth=[q(-10.68,(lo+hi)/2),q(west,(lo+hi)/2)]
  // Ease into the existing slanted seam at the oval.
  const a=incoming.length-11
  for(let i=1;i<10;i++)incoming[a+i]=incoming[a].map((p,k)=>mix(p,incoming.at(-1)[k],i/10))
  const lanes=[incoming,waterside,approach,farEnd,step,arbor,border,...treads,apron,...northSlabs]
  for(const rows of lanes)rows.open?.sort((a,b)=>a[1]-b[1])
  const ring=arcsAt(1.68)[1]
  const guide=[...incoming.map(mid),...ring,...waterside.map(mid),...approachNorth,...arbor.map(mid)]
  // Narrowed end between the ponds, broad planted bay and a low island.
  const shore=[[4.84,26.38],[9.43,25],[11.95,27.56],[11.82,33.91],[10.92,39.79],
    [12.37,45.81],[12.54,51.08],[16.24,55.45],[19.03,60.91],[20.04,68.15],[17.53,72.81],
    [14.8,76.72],[12.95,78.72],[10.93,79.02],[6.49,79.05],[2.31,79.03],[.8,78.84],
    [-.29,76.73],[-1.04,72.5],[-2.83,70.19],[-5.2,71.83],[-7.24,71.81],[-8.59,66.14],
    [-6.5,58.4],[-1.69,53.19],[4.68,47.6],[6.73,40.5],[6.69,31.34]]
  const lake=new T.CatmullRomCurve3(shore.map(([x,y])=>q(x,y,.134)),true).getPoints(168).slice(0,-1)
  const stones=[
    {start:outside[3][59],count:11,angle:-.045,depth:.54},
    {start:incoming.reduce((a,[b])=>Math.abs(a.x-root.x-15.1)<Math.abs(b.x-root.x-15.1)?a:b,incoming[0][0]),count:14,angle:.039,depth:.568}
  ]
  const inStones=(p,pad=0)=>stones.some(({start,count,angle,depth})=>{
    const d=start.y-p.y
    return d>-.15-pad&&d<depth*count+pad&&Math.abs(p.x-start.x-angle*d)<.93+pad
  })
  const result={fittings,northSlabs,apron,trellis,stones,inStones,root,q,local,arcsAt,outside,lanes,incoming,waterside,approach,farEnd,treads,step,arbor,border,guide,ring,lake}
  cache.set(groups,result)
  return result
}


// The old garden was split across three batches. Keep the actual bridge, rockwork,
// masonry, bank plants and deck. Only the superseded floor triangles are retired.
export function oldBeds(floors,plan){
  const {root}=plan
  const retired=new Set()
  plan.lime=[]
  for(const row of floors){
    const [x,y,z,w,d]=row,u=x-root.x,v=y-root.y
    if(u>-28&&u<45&&v>-9&&v<83&&z>=.0589&&z<=.0598&&(d===2.9||d===2.5)){
      plan.lime.push(row)
      retired.add(row)
    }
    if(u>-14&&u<47&&v>-4&&v<27&&z>=.132&&z<.171&&
      (d===1.92||d===2.37||w===1.92))retired.add(row)
  }
  return floors.filter(a=>!retired.has(a))
}
function cut(obj,reject){
  const g=obj.geometry,ix=g.index.array,{position,info}=g.attributes
  const z=i=>position.getZ(i)+obj.matrix.elements[14]
  const out=[]
  for(let i=0;i<ix.length;i+=3){
    const a=ix[i],b=ix[i+1],c=ix[i+2]
    if(!reject(a,b,c,position,info,z))out.push(a,b,c)
  }
  g.setIndex(out)
}
export function stripOld(land,bio,pond,plan){
  const {root}=plan
  // These are whole material runs in the frozen V11 LAND batch. A wider
  // distance mask also clips triangles from the adjacent paving at the ends.
  const pos=land.geometry.attributes.position
  if(pos.count!==36874||plan.lime.length!==13)throw Error('Garden base revision changed')
  const oldPaving=i=>(i>=15952&&i<16104)||(i>=25784&&i<26842)||(i>=26906&&i<26930)
  cut(land,(a,b,c,pos,info)=>info.getX(a)===2&&oldPaving(a)&&oldPaving(b)&&oldPaving(c))
  cut(bio,(a,b,c,pos,info,z)=>{
    const kind=info.getX(a),size=info.getY(a)
    if(kind===11&&Math.abs(size-2.5)<.01||kind===2&&size>4)return true
    return kind===2&&Math.max(z(a),z(b),z(c))<.18
  })
  bankMesh(bio,plan,true)
  cut(pond,(a,b,c,pos,info)=>pos.getX(a)>root.x-22&&pos.getX(a)<root.x+10&&
    pos.getY(a)>root.y+40&&pos.getY(a)<root.y+80&&(info.getW(a)===9||info.getX(a)===11))
}

export function pave(surface,plan,bed){
  const {ribbon,skirt}=surface
  const {arcsAt,outside,lanes,incoming,arbor,local,treads,approach,farEnd}=plan
  // Paired seams on each strip. Do not lay a kerb across the mouth of another strip.
  for(const rows of lanes){
    if(treads.includes(rows)||plan.northSlabs.includes(rows)){
      const [a,b]=rows
      ribbon([a[0],b[0]],[a[1],b[1]],6)
      skirt([a[0],a[1],b[1],b[0],a[0]])
      continue
    }
    const curb=rows===plan.border?.042:.089
    if(rows===farEnd)skirt(rows.at(-1))
    if(rows===plan.apron){skirt(rows[0]);skirt(rows.at(-1))}
    const inner=side=>rows.map(([a,b])=>{
      const t=curb/a.distanceTo(b)
      return mix(a,b,side?1-t:t)
    })
    const left=inner(0),right=inner(1)
    const type=rows===arbor||rows===plan.apron?2:rows===plan.border||rows===farEnd||rows===approach?11:8
    ribbon(left,right,type)
    for(const side of [0,1]){
      const rim=rows.map(r=>r[side]),edge=side?right:left
      let from=0
      for(const [j,start,end] of rows.open||[])if(j===side){
        ribbon(rim.slice(from,start+1),edge.slice(from,start+1),4)
        skirt(rim.slice(from,start+1))
        ribbon(rim.slice(start,end+1),edge.slice(start,end+1),type)
        from=end
      }
      ribbon(rim.slice(from),edge.slice(from),4)
      skirt(rim.slice(from))
    }
  }
  const line=n=>arcsAt(n).flatMap((a,j)=>j?a.slice(1):a)
  const leaf=line(3.79),lip=line(3.66)
  const bands=[lip,line(2.26),line(2.14),line(1.22),line(1.1),line(.184)]
  ribbon(leaf,lip,4);skirt(leaf)
  for(const [i,t] of [2,4,3,4,2].entries())ribbon(bands[i],bands[i+1],t)
  const edge=arcsAt(.184)
  for(const [i,arc] of outside.entries()){
    if(i%2){ribbon(arc,edge[i],4);skirt(arc)}
    else ribbon(arc,edge[i],2)
  }
  bed.edge=outside[3];bed.leaf=leaf.slice(0,-1);bed.rows=incoming
  bed.lift=leaf[0].z-bed.origin.z
  bed.plan=plan
  return surface.build()
}


// Clearance from the real kerbs, sampled once while loading, never per frame.
export function marginMask(plan){
  const cells=new Map(),{root}=plan
  for(const rows of plan.lanes)for(const [l,r] of rows){
    const x=(l.x+r.x)*.5,y=(l.y+r.y)*.5,w=l.distanceTo(r)*.5
    for(let i=Math.floor((x-3.8)/4);i<=Math.floor((x+3.8)/4);i++)
      for(let j=Math.floor((y-3.8)/4);j<=Math.floor((y+3.8)/4);j++){
        const k=i+128*j
        if(!cells.has(k))cells.set(k,[])
        cells.get(k).push([x,y,w])
      }
  }
  return (p,pad=0)=>{
    if(plan.inStones(p,pad))return true
    const u=p.x-root.x-.33,v=p.y-root.y+1.31
    if((.995*u-.099875*v)**2/(7.44+pad)**2+(.099875*u+.995*v)**2/(6.42+pad)**2<1)return true
    const list=cells.get(Math.floor(p.x/4)+128*Math.floor(p.y/4))
    return !!list&&list.some(([x,y,w])=>(p.x-x)**2+(p.y-y)**2<(w+pad+.018)**2)
  }
}

// The tree growing at the old north mitre moves together with its canopy and trunk.
// The other small trees are decorative batches with independent branch/crown meshes.
export function plantClearance(data,plan){
  const {q,root}=plan
  const onPath=plan.onPath=marginMask(plan)
  const tree=q(8,23,0)
  const relocations=plan.moves=[
    [q(-4.4,14.6),q(-7.27,13.31)],
    [q(21.8,6.73),q(19.05,4.57)],
    [q(-1.7,2.8),q(-11.48,3.54)],
    [q(-4,22.6),q(-6.33,24.98)],
    [q(6,22.8),q(4.22,25.07)],
    [q(-10.8,14),q(-12.48,16.88)],
    [q(-11,8),q(-12.07,7.75)]
  ]
  for(const b of data.solid){
    if(Math.abs(b[0]-tree.x)<.05&&Math.abs(b[1]-tree.y)<.05&&b[3]===.28)b[1]+=1.27
    if(b[4]===.24&&b[5]===.61&&Math.abs(b[0]-root.x-15)<19&&Math.abs(b[1]-root.y-14)<9){
      const [x,y,z,w,d,h,angle]=b
      const edge=s=>bankPoint(plan,x+s*w*cos(angle)/2,y+s*w*sin(angle)/2)
      const l=edge(-1),r=edge(1)
      b[0]=(l.x+r.x)/2;b[1]=(l.y+r.y)/2
      b[3]=l.distanceTo(r);b[6]=Math.atan2(r.y-l.y,r.x-l.x)
    }
  }
  for(const row of data.meshes){
    const [key,,,,list]=row
    const trunk=key.startsWith('香樟'), crown=key==='QY_DETAIL|树冠',bulk=key.startsWith('VEG|tree|')
    if(/^实景PL2[46]/.test(key))for(const m of list){
      if(Math.abs(m[12]-root.x-15)>20||Math.abs(m[13]-root.y-14)>10)continue
      const at=bankPoint(plan,m[12],m[13])
      m[12]=Math.max(at.x,root.x-1.65);m[13]=at.y
    }
    if(trunk||crown||bulk){
      for(const m of list){
        const x=m[12]+(bulk?.5*(m[0]+m[4]):0),y=m[13]+(bulk?.5*(m[1]+m[5]):0)
        if(Math.hypot(x-tree.x,y-tree.y)<(bulk?3.92:.22))m[13]+=1.27
        if(crown)for(const [a,b] of relocations)if(Math.hypot(x-a.x,y-a.y)<.26){
          m[12]+=b.x-a.x;m[13]+=b.y-a.y;break
        }
      }
    }else if(key.startsWith('VEG|green|')||key.endsWith('|草叶')||/^实景PL2[346]/.test(key)){
      const big=key.startsWith('VEG|')
      const pad=big?.68:key.endsWith('|草叶')?.18:.53
      row[4]=list.filter(m=>{
        const x=m[12]+(big?.5*(m[0]+m[4]):0),y=m[13]+(big?.5*(m[1]+m[5]):0)
        if(x<root.x-25||x>root.x+46||y<root.y-10||y>root.y+85)return true
        return !(onPath({x,y},pad)||big&&onPath({x:m[12],y:m[13]},.18))
      })
    }
  }
}
export function alignBranches(mesh,plan){
  const attr=mesh.geometry.attributes.position
  // Eight trunk faces followed by the crown's woody branches.
  if(attr.count%152!==0)return
  for(let first=0;first<attr.count;first+=152){
    let x=0,y=0
    for(let j=0;j<32;j+=4){
      x+=attr.getX(first+j)/8
      y+=attr.getY(first+j)/8
    }
    for(const [a,b] of plan.moves)if(Math.hypot(x-a.x,y-a.y)<.26){
      for(let j=first;j<first+152;j++)attr.setXY(j,attr.getX(j)+b.x-a.x,attr.getY(j)+b.y-a.y)
      break
    }
  }
  attr.needsUpdate=true
  mesh.geometry.computeBoundingBox()
  mesh.geometry.computeBoundingSphere()
}


// Widen the two planted lobes of the existing pond without moving the arch or deck.
function bankPoint(plan,x,y){
  const u=x-plan.root.x,v=y-plan.root.y
  const rise=T.MathUtils.smoothstep
  const side=1-rise(u,0,9)
  const apron=(1-rise(u,4,12))*rise(u,-4,.1)
  const east=rise(u,16.35,22.75)*(1-rise(u,25,34))
  const correction=(2.36*apron+4.93*east)*(1-rise(v,10,16.65))
  return new V(x-side*(1.42+.47*(1-rise(v,11,16))),y-correction,0)
}
export function bankMesh(mesh,plan,pond=false){
  const g=mesh.geometry,{position,info}=g.attributes
  const ox=mesh.matrix.elements[12],oy=mesh.matrix.elements[13]
  for(let i=0;i<position.count;i++){
    const a=info.getX(i),b=info.getY(i),style=info.getW(i)
    const z=position.getZ(i),x=position.getX(i)+ox,y=position.getY(i)+oy
    if(pond){
      const bankStone=a===2&&z<.209
      const rock=a===11&&Math.abs(b-1.5)<.01
      if(!bankStone&&!rock&&style!==35&&style!==7&&!(style===0&&a===-1))continue
      if(z>1.2||style===36)continue
      if(rock)position.setZ(i,.105+(z-.13)*.48)
      if(bankStone)position.setZ(i,z*.72)
    }
    const point=bankPoint(plan,x,y)
    position.setXY(i,point.x-ox,point.y-oy)
  }
  position.needsUpdate=true
  g.computeVertexNormals()
  g.computeBoundingBox()
  g.computeBoundingSphere()
}


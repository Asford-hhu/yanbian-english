// 米、弧度、秒。只输出相对机身位姿，地面、通行和路线始终使用原物理坐标。
export function damp(value,target,rate,dt,tolerance=.0001){
  const next=target+(value-target)*Math.exp(-rate*dt)
  return Math.abs(next-target)<tolerance?target:next
}
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
export function chestRig(){
  const pose={right:0,forward:0,height:0,yaw:0,pitch:0,roll:0,mounted:false}
  let phase,weight,mount,lean,pace,previousPace,heave,floorZ,heading
  function reset(yaw,z){
    phase=weight=mount=lean=pace=previousPace=heave=0
    floorZ=z;heading=yaw
    for(const key of ['right','forward','height','yaw','pitch','roll'])pose[key]=0
    pose.mounted=false
  }
  function update(dt,travel,yaw,floor,eye,grounded,enabled){
    const walking=grounded&&travel>.00001
    if(walking)pose.mounted=true
    const target=enabled&&pose.mounted?1:0
    mount=damp(mount,target,8,dt)
    const physical=walking?travel/Math.max(dt,.001):0
    // Preserve the original measured walking and running cadence at the new travel speeds.
    const speed=physical<2.6?physical*(1.58/2.6):1.58+(physical-2.6)*(3.68-1.58)/(5.9-2.6)
    previousPace=pace
    pace=damp(pace,Math.min(4.5,speed),13,dt)
    weight=damp(weight,walking&&enabled?Math.min(1.36,speed/1.47):0,walking?12:15,dt)
    // 左右脚交替，按实际位移计步。抵墙或腾空不会继续走步。
    const stride=.735+clamp((pace-1.5)*.19,0,.63)
    if(walking)phase=(phase+Math.PI*Math.min(4.5,speed)*dt/stride)%(2*Math.PI)
    const turn=Math.atan2(Math.sin(yaw-heading),Math.cos(yaw-heading))/Math.max(.001,dt)
    heading=yaw
    lean=damp(lean,clamp(turn,-2,2)*weight,10,dt)
    heave=damp(heave,clamp((pace-previousPace)/Math.max(dt,.001),-9,9)*mount,13,dt)
    floorZ=grounded?damp(floorZ,floor,19,dt):floor
    const sway=Math.sin(phase),step=2*phase
    pose.forward=.043*mount+.0045*weight*Math.sin(step-.45)
    pose.right=.012*weight*sway-.0015*lean
    pose.height=mount*(1.39-eye+clamp(floorZ-floor,-.09,.09))
      +weight*(-.011*Math.cos(step)-.0018*Math.cos(2*step-.45))
    pose.yaw=.0016*weight*Math.sin(phase-.57)
    pose.pitch=-.022*mount+.0022*weight*Math.sin(step-.82)-.00042*heave
    pose.roll=.0034*weight*Math.sin(phase+.47)-.0025*lean
    return mount!==target||weight>0||lean!==0||heave!==0||pace>0||floorZ!==floor
  }
  reset(0,0)
  return {pose,reset,update}
}

// Analytically integrate velocity in metres/second. Collision resolution still runs
// through the existing floor/slide test in increments of no more than 7.7 cm.
export function newGroundState(){return {vx:0,vy:0}}
export function groundMotion(g,pos,foot,physics,u,v,c,s,fast,dt){
 const held=!!(u||v)
 const speed=(fast?5.9:2.6)/Math.max(1,Math.hypot(u,v))
 const tx=(c*u-s*v)*speed,ty=(s*u+c*v)*speed
 const rate=held?14:32
 const k=-Math.expm1(-rate*dt)
 const dx=tx*dt+(g.vx-tx)*k/rate,dy=ty*dt+(g.vy-ty)*k/rate
 g.vx+=(tx-g.vx)*k;g.vy+=(ty-g.vy)*k
 if(!held&&Math.hypot(g.vx,g.vy)<.001){g.vx=0;g.vy=0}
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.077))
 for(let i=0;i<steps;i++){
   const x=pos.x+dx/steps,y=pos.y+dy/steps
   let z=physics.step(x,pos.y,foot)
   if(z!==null){pos.x=x;foot=z}
   z=physics.step(pos.x,y,foot)
   if(z!==null){pos.y=y;foot=z}
 }
 return foot
}

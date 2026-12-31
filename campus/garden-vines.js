import {petalLibrary} from './garden-petals.js'
// Mucuna. The two colours grow in separate drifts, directly from old wood.
// The flower count and exact individual twining paths are artistic reconstructions.
import {batch,seed8} from './gardens.js?rev=bc8c4741f4'
import {tau,radial,branch,blade} from './garden-craft.js'
const {PI,sin,cos}=Math

export function mucuna(scene,material,foliage,pal,spray,plan,contact,a,span){
  const wood=batch(scene,material,pal,'Garden | twining lianas')
  const racemes=batch(scene,foliage,pal,'Garden | Mucuna racemes')
  const leaves=batch(scene,foliage,pal,'Garden | trifoliate canopy')
  const understory=batch(scene,foliage,pal,'Garden | cordylines and ferns')
  const rnd=seed8(612914),r=(x,y)=>x+rnd()*(y-x)
  const pick=A=>A[Math.floor(A.length*rnd())]
  const pt=(u,v,h)=>a.clone().set(a.x+u,a.y+v,h)
  const studio=plan.studio
  const library=plan.detailSpace?petalLibrary(scene,material,pal,plan.detailSpace):null
  wood.highDetail=studio
  const greens=['#456023','#354f22','#2b481e','#587329','#597024','#365c21','#668232','#7e8c39']
  const dark=['#681c24','#732330','#641c2a','#7e2730','#812738','#56222c']
  const ivory=['#e6d577','#ece0a1','#d4c35d','#ffecab','#e2ce6e','#ebdb83']
  const stem=(path,w,h=.003,n=5)=>{
    wood.use('trunk',0,pick(['#54402a','#675138','#483422','#786143','#473323','#635337']))
    branch(wood,path,w,h,n,w>.025?.107:.028)
  }

  function flower(p,a,k,gold,opening){
    const ux=cos(a)*k,uy=sin(a)*k
    const at=(x,y,z)=>[p.x+x*ux-y*uy,p.y+x*uy+y*ux,p.z+z*k]
    const calyx=gold?'#aaa349':pick(['#ad9253','#b7985f','#bea36a','#886840'])
    const tone=pick(gold?ivory:dark)
    if(library){library.add(p,a,k,gold,opening);return}
    // Four-sided sepals, a folded standard, paired convex wings and upturned keel.
    racemes.use('leaf1',7,calyx)
    const o=at(0,0,0),A=at(.030,-.016,-.012),B=at(.030,0,.002)
    const C=at(.030,.016,-.012),D=at(.030,0,-.023)
    racemes.tri(o,A,B);racemes.tri(o,B,C,.9);racemes.tri(o,C,D,.75);racemes.tri(o,D,A,.69)
    const beak=at(.112,0,-.047+.034*opening),keel=at(.076,0,-.061)
    const cap=at(.068,0,-.019+.013*opening)
    for(const s of [-1,1]){
      racemes.use('leaf1',7,tone)
      const root=s<0?A:C
      const shoulder=at(.049,s*.022,-.017)
      const wing=at(.076,s*(.013+.014*opening),-.036)
      const tip=at(.104,s*(.015+.018*opening),-.052+.016*opening)
      const back=at(.050,s*.014,-.044)
      racemes.quad(B,root,shoulder,cap,1.29)
      racemes.quad(root,D,back,shoulder,.86)
      racemes.quad(shoulder,back,keel,wing,1.1)
      racemes.quad(shoulder,wing,beak,cap,1.18)
      racemes.tri(wing,keel,tip,.79);racemes.tri(wing,tip,beak,1.36)
      racemes.use('leaf1',7,gold?'#b3a148':'#44162b')
      racemes.tri(D,keel,back);racemes.tri(keel,beak,tip)
      if(studio){
        racemes.use('leaf1',7,gold?'#fff7cb':'#bd6865')
        racemes.tri(cap,at(.070,s*.002,-.019+.013*opening),beak)
        racemes.use('leaf1',7,gold?'#c9bc6c':'#8d5557')
        racemes.tri(o,at(.015,s*.006,.004),B)
      }
    }
  }
  let strings=0,flowers=0
  function truss(p,gold,length,width=1,axis=null){
    strings++
    const phase=r(0,tau),sway=r(.023,.105),drop=r(.04,.145)
    const at=t=>{
      const v=radial(p,phase+t*1.22,sway*(t+.12*sin(8*t)),-length*t)
      if(!axis)return v
      const c=axis((v.z+.052)/3.57)
      const delta=v.clone().sub(c).setZ(0)
      const angle=Math.atan2(delta.y,delta.x)
      return radial(c,angle,Math.max(.219,delta.length()))
    }
    const line=Array.from({length:9},(_,j)=>at(j/8))
    wood.use('trunk',0,gold?'#7b803c':'#644628')
    branch(wood,line,.0054,.0019,4)
    const n=Math.floor(length*r(53,79))
    for(let i=0;i<n;i++){
      const t=drop+(1-drop)*(i+.5)/n
      const angle=phase+i*2.39996+r(-.19,.19)
      const size=width*(1-.7*t**5)*r(.81,1.13)
      const base=at(t)
      let facing=angle
      if(axis){
        const c=axis((base.z+.052)/3.57)
        const outward=Math.atan2(base.y-c.y,base.x-c.x)
        facing=outward+.713*Math.atan2(sin(angle-outward),cos(angle-outward))
      }
      flower(base,facing,size,gold,r(.37,1))
      flowers++
    }
  }

  function triad(p,a,scale){
    const tip=radial(p,a,.082*scale,r(-.033,.036))
    wood.use('trunk',0,'#676a2c')
    wood.shaft(p.toArray(),tip.toArray(),.0028,.0017,3)
    for(const s of [-1,0,1]){
      const angle=a+s*r(.92,1.28),l=scale*r(.127,.195)*(s?.86:1)
      leaves.use('leaf1',7,pick(greens))
      blade(leaves,tip,angle,l,l*r(-.68,.31),.32*l,.19*l,r(-.81,.75),studio?8:4,.78)
    }
  }
  // Offsets from the first pair of columns. The lower flowers stay outboard of the seats.
  for(const [i,s,dx,gold,count] of [[0,1,.53,0,0],[1,-1,.46,0,23],[2,-1,.51,1,19],[3,-1,-.31,1,4],[2,1,-.62,0,4],[4,1,-.36,0,0]]){
    const u=i*span/4+dx
    const P=t=>pt(u+.13*sin(t*5.67+i)-dx*.36*t,s*(1.94+.132*cos(t*6+i)+.14*sin(4.28*t)),3.57*t-.052)
    contact(P(0),.83)
    for(let k=0;k<5;k++){
      const path=[]
      for(let j=0;j<=28;j++){
        const t=j/28,beta=k*1.257+sin(t*9.23+k)*.66+t*(8.4+.61*k)
        path.push(radial(P(t),beta,(.096-.058*t)*(1+.29*cos(6*k+t*13))))
      }
      stem(path,k?.041:.092,k?.013:.047,k?6:10)
      if(k<3){
        const roots=[path[1]]
        for(let j=1;j<=5;j++)roots.push(radial(path[1],k*1.8+.3*j,.155*j,-.038*j))
        stem(roots,.053,.007,7)
      }
    }
    for(let j=0;j<count;j++){
      const t=.35+.57*(j+rnd())/count,h=r(.34,.73)
      const orig=P(t),angle=r(0,tau),offset=r(.221,.259),lift=r(.017,.1)
      const dest=radial(P(t+lift/3.57),angle,offset)
      stem([orig,dest],.012,.005)
      truss(dest,gold,h,r(.78,1.09),P)
    }
    for(let j=0;j<12;j++){
      const t=r(.17,.91),sign=j%2?1:-1
      const start=P(t),stop=pt(u+sign*r(.71,2.46),s*r(1.77,2.64),r(2.81,3.58))
      const path=[]
      for(let k=0;k<=10;k++){
        const f=k/10,v=start.clone().lerp(stop,f)
        v.z-=sin(PI*f)*(.53+.19*sin(6*f+i))
        v.y+=sin(f*9+j)*.093*f
        path.push(v)
        if(k>3&&rnd()<.72)triad(v,r(0,tau),r(.77,1.48))
      }
      stem(path,r(.013,.038),.005)
    }
  }
  // Small crossing tendrils with a natural catenary, behind the hanging racemes.
  const tendril=seed8(1961)
  for(let j=0;j<19;j++){
    const u=3.28+tendril()*.19,v=6.26+tendril()*.18
    const start=.53+2.71*tendril(),end=.71+2.4*tendril(),drop=.085+.53*tendril()
    const points=[]
    for(let k=0;k<=28;k++){
      const t=k/28,loop=sin(t*PI)
      points.push(pt(u+(v-u)*t,-2.01-.32*loop-.06*sin(13*t+j),start+(end-start)*t-drop*loop+.034*sin(19*t+j+.13)))
    }
    wood.use('trunk',0,j%2?'#413122':'#65472a')
    branch(wood,points,.0062+.008*tendril(),.0029,5)
  }
  // Cross-runners can be seen through the rafters, with gaps in the far bay.
  for(let i=0;i<9;i++){
    const path=[]
    for(let k=0;k<=62;k++){
      const t=k/62
      const v=pt(span*t,(i-4)*.444+.173*sin(12*t+i)+.152*cos(21*t+4*i),3.416+.051*cos(i+29*t)+.03*sin(6*t+i))
      path.push(v)
      if(k%2===0&&rnd()<.27+.6*sin(PI*t)){
        const w=radial(v,r(0,tau),r(.1,.36),r(.088,.27))
        stem([v,w],.014,.003)
        triad(w,r(0,tau),r(1,1.48))
      }
      if(k%2||rnd()>.195+.184*sin(6*t)||Math.abs(i-4)>3||t>.86)continue
      const start=v.clone().setX(a.x+(Math.floor(32*t)+.52)*span/32)
      start.y=Math.max(a.y-1.165,Math.min(a.y+1.165,start.y))
      start.z=3.082
      stem([v,start.clone().setZ(3.40),start],.009,.005)
      truss(start,t>.48&&i<4,r(.253,.69),r(.68,1.01))
    }
    stem(path,r(.032,.053),.014,7)
  }
  // Thin pendant twigs break up the foliage silhouette on both sides.
  for(let j=0;j<162;j++){
    const t=rnd(),s=rnd()<.5?-1:1
    const p=pt(span*t,s*r(1.7,2.29),3.52)
    const length=r(.46,1.42)*(t<.71?1:.58),a=r(0,tau)
    const path=[p]
    for(let k=1;k<=8;k++){
      const f=k/8,v=radial(p,a+.6*sin(6*f),f*.29,-length*f)
      path.push(v)
      if(k%2||studio)triad(v,a+(k%3)*2.29,r(.78,1.32))
    }
    stem(path,.008,.0017,4)
  }
  for(let i=0;i<782;i++){
    const t=rnd(),s=rnd()>.5?1:-1
    if(rnd()>.78+.24*sin(5.1*t)+.16*cos(12*t))continue
    const p=pt(t*span,s*r(.04,2.32),r(3.45,3.83))
    spray.add(p,r(.79,1.49),r(.78,1.5),r(0,tau),r(.35,1.57),8+i%4,r(.61,1.31),1.08)
  }
  for(const s of [-1,1])for(let j=0;j<88;j++){
    const u=r(.2,span-.2),v=s*r(2.28,3.94)
    if(s===-1&&(u<7.9||rnd()<.68))continue
    const p=pt(u,v,.008)
    if(plan.onPath(p,.5))continue
    const red=s>0&&u>3.04&&u<8.77&&v>2.93&&rnd()<.77
    contact(p,.47)
    const base=p.clone().setZ(red?r(.27,.54):.026)
    stem([p,base],.016,.01)
    const n=red?15:19
    for(let i=0;i<n;i++){
      const t=i/n,h=(.15+t*.46)*r(.7,1.22)
      understory.use('leaf1',7,pick(red?['#692c38','#994052','#82323c','#7d4137','#a04b5a']:greens))
      blade(understory,base,i*2.4,r(.29,.59)*(1-.66*t),h*(red?1:.61),red?r(.04,.089):r(.009,.026),.18*(1.18-t),r(-.43,.44),studio?9:5,red?.88:.52)
    }
    if(!red)spray.add(p.clone().setZ(.22),.68,.47,r(0,tau),.19,14,r(.9,1.37))
  }
  // A lightweight layer of small terminal twigs and leaf shadows below the runners.
  for(let j=0;j<490;j++){
    const u=r(.17,span-.24),side=j%2?1:-1,dist=r(1.72,2.46)
    const p=pt(u,dist*side,r(2.56,3.41)-.42*sin(u*.327))
    spray.add(p,r(.49,1.06),r(.45,1.03),r(0,tau),r(.15,1.49),8+(j%4),r(.57,1.19),1.05)
  }
  for(let j=0;j<108;j++){
    const u=r(.28,span-.27)
    const w=pt(u,r(-1.15,1.15),3.15+r(0,.15))
    spray.add(w,r(.47,.89),r(.56,.85),r(0,tau),1.35,8+j%4,r(.62,1.09),1.07)
  }
  wood.add(true)
  const blooms=racemes.add(true)
  if(library)library.finish()
  else {blooms.userData.sprays=strings;blooms.userData.flowers=flowers}
  leaves.add(true);understory.add(true)
}

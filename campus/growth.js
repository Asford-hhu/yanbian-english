import {seed8} from './gardens.js?rev=bc8c4741f4'

const PI=Math.PI, cos=Math.cos, sin=Math.sin
const offset=([x,y,z],a,d,h)=>[x+d*cos(a),y+d*sin(a),z+h]
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
const seed=(x,y)=>Math.imul(Math.round(x*73),1009)^Math.imul(Math.round(y*89),1973)

// 用原树根与冠幅生成分枝。每棵树有单独的随机序列，邻株增减不会改变它的外观。
export function matureTree(wood,green,x,y,z,h,w){
  const rnd=seed8(seed(x,y))
  const r=(a,b)=>a+(b-a)*rnd()
  const root=[x,y,z],lean=r(0,2*PI),girth=h*r(.015,.022)
  const rank=r(.76,1.15),spread=r(.89,1.11),trunk=r(.239,.36)
  const warmth=r(.87,1.12),bark=rnd()<.42?'#514337':'#45382c'
  const p=offset(root,lean,.014*h,.126*h)
  const fork=offset(p,lean+.62,r(.009,.029)*h,trunk*h-.126*h)
  wood.use('trunk',0,bark)
  wood.shaft([x,y,z-.052],p,girth*1.44,girth,11)
  wood.shaft(p,fork,girth,girth*.813,10)
  for(let i=0;i<8;i++){
    const a=lean+i*2.4
    const heel=offset(root,a,girth*r(1.08,1.46),.061)
    wood.shaft(mix(root,p,.26),heel,.48*girth,.42*girth,5)
    wood.shaft(heel,offset(root,a+r(-.29,.29),girth*r(2.,4.2),-.038),.43*girth,.014,5)
  }
  // 枝干由下向上收窄，中间保留不规则透空。侧枝朝向株间光照更充足的一侧。
  const tips=seed8(seed(y,x))
  let leader=fork
  const count=8+Math.floor(5*rnd())
  for(let i=0;i<count;i++){
    const t=i/count,a=lean+2.4*i+r(-.5,.5)
    const baseRadius=girth*(.8-.71*t)
    const end=offset(leader,a+.62,r(.042,.123)*w,h*(.78-trunk)/count)
    wood.use('trunk',0,bark)
    wood.shaft(leader,end,baseRadius,baseRadius-.71*girth/count,7)
    const reach=w*spread*r(.64,1.06)*Math.sqrt(1-t*t)*(1+.19*cos(2*a-lean))
    const rise=h*r(.089,.231)*(1-.23*t)*(1-.33*t**4)
    const knuckle=offset(leader,a+r(-.53,.53),reach*r(.24,.43),rise*r(.21,.83))
    const out=offset(leader,a,reach*.71,rise)
    const elbow=offset(out,a+r(-.69,.69),.18*reach,r(-.02,.068)*h)
    wood.use('bough',0,bark)
    wood.shaft(leader,knuckle,.66*baseRadius,.492*baseRadius,6)
    wood.shaft(knuckle,out,.502*baseRadius,.218*baseRadius,5)
    wood.shaft(out,elbow,.233*baseRadius,.093*baseRadius,4)
    // 沿主干上部接住冠顶，在长枝外缘留出小片天空。
    if(t>.47){
      for(let j=0;j<7;j++){
        const b=a+2.4*j,reach=w*(.08+tips()*.24)
        const bud=offset(end,b,reach,reach*(tips()-.19))
        wood.shaft(end,bud,.014,.003,3)
        green.spray(bud,.364*w,.326*w,b+1.37,tips()*2.-1.,4+Math.floor(tips()*4),(.45+t*.4)*(.81+.5*tips()),warmth)
      }
    }
    if(t>.51){
      // 主梢与侧枝之间长出细枝，避免高处的叶团悬在冠层上方。
      for(let j=0;j<5;j++){
        const az=a+1.48*j,span=w*(.37+.21*tips())
        const branch=offset(end,az,span,h*(.032+.088*tips()))
        wood.shaft(end,branch,baseRadius*.26,.004,4)
        for(let k=0;k<3;k++){
          const node=mix(end,branch,.41+.28*k)
          green.spray(node,.48*w,.42*w,az+2.4*k,tips()*1.73-.71,4+Math.floor(tips()*4),(.55+.32*t)*(.77+.4*tips()),warmth)
        }
      }
    }
    leader=end
    const lateral=5+Math.floor(4*rnd())
    for(let j=0;j<lateral;j++){
      const v=j/lateral
      const b=j===0?elbow:v<.6?mix(knuckle,out,v*1.66):mix(out,elbow,(v-.6)*2.5)
      const az=a+(j%2?1:-1)*r(.47,1.81)
      const l=r(.15,.38)*w
      const tip=offset(b,az,l,Math.min(l*r(-.46,1.16),h*(.947-.059*t)+z-b[2]))
      const mid=offset(mix(b,tip,.51),az-1.2,l*r(.02,.21),l*.124)
      wood.shaft(b,mid,.14*baseRadius,.069*baseRadius,4)
      wood.shaft(mid,tip,.08*baseRadius,.003,3)
      const light=(.366+.62*t+.23*v)*r(.68,1.33)
      const sprays=3+Math.floor(rank*r(2.,5.3))
      for(let k=0;k<sprays;k++){
        const dir=az+2.4*k+r(-.54,.54),extent=r(.06,.22)*w
        const loc=offset(k===0?mid:tip,dir,extent,extent*r(-.76,1.12))
        const size=w*r(.19,.37)*rank
        if(k>0&&k<4)wood.shaft(tip,loc,.009,.0017,3)
        green.spray(loc,size,size*r(.55,1.),dir+1.38,r(-1.21,1.32),4+Math.floor(4*rnd()),light*r(.72,1.22),warmth)
      }
    }
  }
}

// 贴着既有草皮生长，外沿的草更短。茎基部比叶尖暗，不使用垂直绿墙。
export function grassClumps(mesh,x,y,z,rx,ry,number,height=.064){
  const rnd=seed8(seed(x,y))
  const shades=['#677532','#718435','#526524','#748348','#465720','#9b954f']
  for(let i=0;i<number;i++){
    const dx=rnd()*2-1,dy=rnd()*2-1
    const a=x+dx*rx,b=y+dy*ry
    const edge=Math.max(Math.abs(dx),Math.abs(dy))
    const field=.55+.23*sin(a*2.4+b)*sin(b*3.3)+.16*sin(a*5.7-b*3.2)
    if(field<.27||rnd()<.17*edge)continue
    const h=height*(.41+rnd())*(.57+field)*(1-.32*edge**6)
    const c=[a,b,z-.009]
    mesh.use('leaf1',7,shades[Math.floor(rnd()*5+(field<.46?1:0))],.83)
    for(let j=0;j<4;j++){
      const angle=i*2.4+j*1.28+rnd()*.74
      const start=offset(c,angle,h*rnd()*.31,0)
      const mid=offset(start,angle,h*(.07+.18*rnd()),h*.65)
      const tip=offset(start,angle,h*(.18+.63*rnd()),h*(.72+.69*rnd()))
      const left=offset(mid,angle+1.57,.0036,0),right=offset(mid,angle-1.57,.0036,0)
      mesh.tri(start,left,right,.75)
      mesh.tri(right,tip,left,.88+.24*rnd())
    }
  }
}


// 主干、十二簇近叶与远叶沿同一棵树的根点共同变化。缓存一次结果，漫游时不再配对。
export function treeForms(rows){
  const roots=[]
  for(const [key,,,,list] of rows){
    if(!key.startsWith('香樟'))continue
    for(const m of list){
      const rnd=seed8(seed(m[12],m[13]))
      const a=rnd()*2*PI,lean=.009+.078*rnd()
      roots.push({m,x:m[12],y:m[13],dx:lean*cos(a),dy:lean*sin(a),rx:.81+.36*rnd(),ry:.81+.35*rnd(),h:.9+.19*rnd(),crowd:.89+.19*rnd()})
    }
  }
  const trunks=new Map(roots.map(t=>[t.m,t]))
  function adjust(m,trunk){
    let t=trunks.get(m)
    if(!trunk){
      const x=m[12]+.5*(m[0]+m[4]),y=m[13]+.5*(m[1]+m[5])
      let best=18
      for(const r of roots){
        const d=(x-r.x)**2+(y-r.y)**2
        if(d<best){best=d;t=r}
      }
    }
    if(!t)return m
    const a=m.slice()
    const rnd=seed8(seed(m[12],m[13]))
    const w=trunk?1:t.crowd*(.83+.34*rnd())
    // 每簇绕自身中心调整高度，根部不动。
    const h=trunk?t.h:t.h*w*(.94+.13*rnd())
    const dx=m[12]-t.x,dy=m[13]-t.y,dz=m[14]-t.m[14]
    a[0]*=t.rx*w;a[1]*=t.ry*w;a[4]*=t.rx*w;a[5]*=t.ry*w
    a[8]+=m[10]*t.dx;a[9]+=m[10]*t.dy;a[10]*=h
    a[12]+=dx*(t.rx-1)+dz*t.dx+(1-w)*.5*t.rx*(m[0]+m[4])
    a[13]+=dy*(t.ry-1)+dz*t.dy+(1-w)*.5*t.ry*(m[1]+m[5])
    a[14]+=dz*(t.h-1)+.5*m[10]*(t.h-h)
    return a
  }
  const crowns=new Map()
  return rows.map(row=>{
    const [name,o,n,l,list]=row
    if(name.startsWith('香樟'))return [name,o,n,l,list.map(m=>adjust(m,true))]
    if(!name.startsWith('VEG|tree|'))return row
    const key=name.slice(0,name.lastIndexOf('|'))
    let group=crowns.get(key)
    if(!group){group=list.map(m=>adjust(m,false));crowns.set(key,group)}
    return [name,o,n,l,group]
  })
}

// 树脚、根颈和细侧枝沿用树干的实例矩阵，随原有距离和视锥缓存选择。
export function stemDetails(mesh,variant){
  const rnd=seed8((variant+17)*73009)
  const root=[0,0,-.016]
  const bark=['#4b3c2f','#493f36','#463828','#534433','#41372c'][variant]
  mesh.use('trunk',0,bark,.79)
  mesh.shaft(root,[.014,.012,.48],.275,.183,10)
  for(let i=0;i<8;i++){
    const az=2.4*i+rnd()*.53
    const p=offset(root,az,.22+.051*rnd(),.077)
    const q=offset(root,az+.37*(rnd()-.5),.41+.25*rnd(),-.011)
    mesh.shaft([0,0,.18+.26*rnd()],p,.087,.059,5)
    mesh.shaft(p,q,.067,.012,4)
  }
  mesh.use('bough',0,bark,.85)
  for(let i=0;i<6+variant;i++){
    const az=i*2.4+rnd()
    const foot=[.106,.074,2.36+1.59*rnd()]
    const fork=offset(foot,az,.39+.72*rnd(),.68+.42*rnd())
    const joint=offset(fork,az+.62*(rnd()-.5),.26+.51*rnd(),.22+.62*rnd())
    mesh.shaft(foot,fork,.067,.035,5)
    mesh.shaft(fork,joint,.036,.021,4)
    for(let j=-1;j<=1;j++){
      mesh.shaft(joint,offset(joint,az+j*.92,.29+.41*rnd(),.35+.69*rnd()),.018,.004,3)
    }
  }
  for(let i=0;i<21;i++){
    const a=rnd()*2*PI
    const p=offset(root,a,.25+.54*rnd(),.039+.005*rnd())
    const t=offset(p,a,.036+.044*rnd(),.008)
    mesh.use('leaf0',7,rnd()<.43?'#93723e':'#75602f',.74)
    mesh.quad(offset(p,a,-.016,0),offset(p,a+1.57,.018,.003),t,offset(p,a-1.57,.019,.005))
  }
  grassClumps(mesh,.0,.0,.019,.53,.48,36,.097)
}


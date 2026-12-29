import * as T from './three.module.js'

// 仅向渲染场景提供装饰。所有尺寸在既有草带、庭院及边带上取样，和漫游碰撞数据分离。
export function seed8(n){
  return ()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296)
}

// 一片景观共用一个静态网格，继承建筑的阴影、天气与夜间照明。
export function batch(scene,material,palette,name){
  const coords=[],colors=[],tags=[],finish=[],idx=[]
  let p,style,tint,ao=1
  function use(key,kind,color,occlusion=1){
    p=palette[key];style=kind??p[6]
    tint=color?new T.Color(color).toArray():p
    ao=occlusion
  }
  function vertex(pt,shade=1){
    coords.push(...pt)
    colors.push(tint[0]*shade,tint[1]*shade,tint[2]*shade)
    tags.push(p[3],p[4],p[5],style)
    finish.push(ao,p[7],p[8])
  }
  function tri(a,b,c,s=1){
    const n=coords.length/3
    vertex(a,s);vertex(b,s);vertex(c,s);idx.push(n,n+1,n+2)
  }
  function quad(a,b,c,d,s=1){
    const n=coords.length/3
    vertex(a,s);vertex(b,s);vertex(c,s);vertex(d,s)
    idx.push(n,n+1,n+2,n,n+2,n+3)
  }
  const rect=(x,y,z,w,h,s=1)=>quad([x-w*.5,y-h*.5,z],[x+w*.5,y-h*.5,z],[x+w*.5,y+h*.5,z],[x-w*.5,y+h*.5,z],s)
  function box(x,y,z,w,d,h){
    const pts=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[x+.5*w*a,y+.5*d*b,z])
    const top=pts.map(([a,b])=>[a,b,z+h])
    quad(...top)
    for(let i=0;i<4;i++){
      const j=(i+1)%4
      quad(pts[i],pts[j],top[j],top[i])
    }
  }
  function shaft(a,b,r,t=r,n=5){
    const axis=new T.Vector3(...b).sub(new T.Vector3(...a)).normalize()
    const u=new T.Vector3(Math.abs(axis.z)>.92?1:0,0,Math.abs(axis.z)>.92?0:1).cross(axis).normalize()
    const v=axis.clone().cross(u)
    const at=(i,o,w)=>u.clone().multiplyScalar(Math.cos(i)*w).addScaledVector(v,Math.sin(i)*w).add(new T.Vector3(...o)).toArray()
    let l=at(0,a,r),h=at(0,b,t)
    for(let i=1;i<=n;i++){
      const j=i*2*Math.PI/n,L=at(j,a,r),H=at(j,b,t)
      quad(l,L,H,h);l=L;h=H
    }
  }
  function add(shadow=false,poses=null,space=null){
    if(!idx.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(coords,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('info',new T.Float32BufferAttribute(tags,4))
    g.setAttribute('surfaceData',new T.Float32BufferAttribute(finish,3))
    g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere()
    const m=poses?new T.InstancedMesh(g,material,poses.length):new T.Mesh(g,material)
    m.name=name;m.matrixAutoUpdate=false
    m.castShadow=shadow;m.receiveShadow=true
    if(poses)space.add(m,null,poses)
    scene.add(m)
    return m
  }
  return {use,tri,quad,rect,box,shaft,add}
}

function ends(mesh){
  const {use,tri,quad,rect}=mesh
  // 圆角的砖带、倒角压顶和侧面共用同一条弧线，避免直角贴片穿过边缘。
  const corners=(left,right,y,r,sign)=>{
    const a=[]
    for(const side of [-1,1]){
      const x=side<0?left+r:right-r
      for(let i=0;i<=20;i++){
        const t=(side<0?i:20-i)*Math.PI/40
        a.push((d,z)=>[x+side*(r+d)*Math.cos(t),y+sign*(r+d)*Math.sin(t),z])
      }
    }
    return a
  }
  const curb=(A,mark)=>{
    for(let i=1;i<A.length;i++){
      const a=A[i-1],b=A[i]
      const strip=(d,z,e,t,s)=>quad(a(d,z),b(d,z),b(e,t),a(e,t),s)
      use('路沿石',24)
      const v=.89+.16*((i*137)%53)/53
      strip(-.17,.164,-.025,.164,v);strip(-.025,.164,0,.139,v)
      strip(0,.139,0,.032,v*.81)
      if(mark){
        use('asphalt');strip(0,.057,.54,.057,1)
        use('line');strip(.159,.062,.285,.062,.89)
      }
    }
  }
  const a=corners(-9.15,12.03,-211.54,4.55,-1)
  use('透水圃道',18)
  const center=[1.36,-208.9,.149]
  for(let i=1;i<a.length;i++)tri(center,a[i-1](-.17,.149),a[i](-.17,.149))
  const l=a[0](-.17,.149),r=a.at(-1)(-.17,.149)
  const l0=[-8.99,-204.94,.149],r0=[8.99,-204.94,.149]
  tri(center,l0,l);tri(center,r,r0);tri(center,r0,l0)
  curb(a,true)
  // 两侧余角是沥青面。原三角网只参与原有标高与碰撞计算。
  use('asphalt')
  for(const side of [-1,1]){
    const j=side<0?0:21
    const tip=[side<0?-9.53:12.44,-216.56,.054]
    for(let i=0;i<20;i++)tri(tip,a[j+i](0,.054),a[j+i+1](0,.054))
  }
  use('路沿石',24)
  for(const [x0,x1] of [[-9.15,-9.29],[12.03,12.16]]){
    quad([x0,-211.54,.164],[x1,-205.14,.138],[x1-.175,-205.14,.138],[x0-.175,-211.54,.164])
  }
  // 另一端沿原草皮相接。收边在地块内完成。
  const b=corners(-9.87,10.08,-130.96,3.79,1)
  use('grass')
  for(let i=1;i<b.length;i++)tri([0,-130.96,.104],b[i-1](-.17,.104),b[i](-.17,.104))
  rect(.105,-132.02,.104,19.61,2.13)
  curb(b,false)
  use('透水圃道',16)
  for(let side of [-1,1])rect(side*8.1,-130.64,.148,1.51,5.16)
  use('granite',17)
  rect(0,-123.6,.137,16.41,7.56)
  // 靠近字碑的两列板材和碑座的方形收边。
  use('granite',22)
  for(let side of [-1,1]){
    rect(0,-184+side*4.27,.157,14.74,1.61)
    rect(side*4.13,-184,.157,1.41,6.93)
  }
  use('路沿石',24)
  for(let side of [-1,1]){
    mesh.box(0,-184+side*3.25,.109,6.63,.155,.18)
    mesh.box(side*3.25,-184,.109,.155,6.37,.18)
  }
  // 补齐原绿带上的草坪横向薄板间隙，不改变可走区域。
  for(const [y,x,w] of [[-139,-1.45,6.42],[-151,0,13.8],[-163,2.5,8.93],[-175,-1.69,7.52],[-198.8,1.74,8.62]]){
    use('granite',22);rect(x,y,.133,w,.46)
  }
}

function stone(mesh,x,y,z,w,h,d,kind){
  const g=new T.IcosahedronGeometry(1,kind===19?18:3).getAttribute('position')
  const p=t=>Math.sign(t)*Math.pow(Math.abs(t),.561)
  function point(i){
    const a=g.getX(i),b=g.getY(i),c=g.getZ(i)
    const n=.029*Math.sin(a*11+b*6+c*3)+.022*Math.sin(b*12-c*7+a*4)+.011*Math.cos(21*a-3*b+14*c)
    const seam=.061*Math.exp(-Math.abs(a*.86-c*.79+.21)*33)
    return [x+w*(p(a)*(.98+n)+.093*c+.055*b),
      y+d*(p(b)*(.98+n-seam)+.04*c+.017*Math.sin(4*c+2*a)),
      z+h*(p(c)*(.95+n*1.3-seam)+.05*a-.04*b)]
  }
  mesh.use('boulder',kind,'#a29b89')
  for(let i=0;i<g.count;i+=3)mesh.tri(point(i),point(i+1),point(i+2))
}

function lamp(m,x,y,z){
  m.use('路灯黑',0,'#24282b')
  m.shaft([x,y,z],[x,y,z+.58],.124,.092,8)
  m.shaft([x,y,z+.5],[x,y,z+3.02],.067,.052,8)
  m.shaft([x,y-.475,z+2.85],[x,y+.475,z+2.85],.031,.031)
  for(const side of [-1,1]){
    const a=y+side*.425
    m.use('路灯黑')
    m.shaft([x,y,z+2.54],[x,a,z+2.91],.021,.032)
    m.shaft([x,a,z+2.83],[x,a,z+2.969],.065,.126,6)
    m.shaft([x,a,z+3.31],[x,a,z+3.485],.242,.048,6)
    for(let j=0;j<6;j++){
      const c=Math.cos(j*Math.PI/3),s=Math.sin(j*Math.PI/3)
      m.shaft([x+c*.113,a+s*.113,z+2.96],[x+c*.185,a+s*.185,z+3.32],.014,.015,3)
    }
    m.use('warm',4,'#b8b9aa');m.shaft([x,a,z+2.96],[x,a,z+3.31],.105,.171,6)
  }
}

// 草丛内的两尊浅色园林小鹿，采用连续的椭球轮廓。
function deer(m,x,y,direction,shade){
  m.use('limestone',0,shade)
  function oval(a,b,c,w,d,h){
    const g=new T.IcosahedronGeometry(1,2).getAttribute('position')
    const pt=i=>[x+a+w*g.getX(i),y+(b+d*g.getY(i))*direction,c+h*g.getZ(i)]
    for(let i=0;i<g.count;i+=3)m.tri(pt(i),pt(i+1),pt(i+2))
  }
  oval(0,0,.796,.166,.452,.209)
  oval(0,-.31,.804,.183,.18,.234)
  for(const i of [-1,1])for(const j of [-1,1]){
    const a=[x+.097*i,y+.293*j,.81],b=[a[0],a[1]+.025*i,.357],c=[b[0],b[1]+.075*j,.026]
    m.shaft(a,b,.086,.033);m.shaft(b,c,.035,.023)
  }
  const p=(a,b,c)=>[x+a,y+b*direction,c]
  m.shaft(p(0,.267,.823),p(0,.526,1.298),.166,.075,8)
  oval(0,.591,1.315,.09,.154,.094)
  m.shaft(p(0,.626,1.317),p(0,.807,1.249),.081,.039,7)
  m.shaft(p(0,-.414,.833),p(0,-.58,.944),.052,.009,5)
  for(const side of [-1,1]){
    m.shaft(p(side*.044,.546,1.356),p(side*.144,.48,1.498),.041,.008)
    m.shaft(p(side*.044,.551,1.386),p(side*.132,.419,1.65),.022,.005)
    m.shaft(p(side*.102,.474,1.52),p(side*.168,.531,1.616),.014,.004)
  }
}

export function gardenFinish(scene,material,pal){
  const make=name=>batch(scene,material,pal,name)
  const ground=make('庭院 · 铺装与侧石')
  ends(ground)
  ground.use('courtpave',21)
  ground.rect(41.29,-199.79,.104,21.3,30.46)
  ground.quad([19.7,-215.02,.104],[30.64,-215.02,.104],[30.64,-173.11,.104],[18.83,-173.11,.104])
  // 表面连续的灰褐镶边和原草带交界。
  ground.use('透水圃道',16)
  for(let side of [-1,1])ground.rect(side*8.1,-205.16,.182,1.77,.69)
  ground.add()
  const rock=make('庭院 · 题刻与配石')
  stone(rock,1.36,-209.16,1.34,3.25,1.59,1.10,19)
  stone(rock,25.14,-130.2,.26,1.06,.39,.71,0)
  stone(rock,24.23,-130.72,.18,.55,.26,.4,0)
  stone(rock,31.27,-132.4,.25,.9,.31,.52,0)
  rock.add(true)
  const edge=make('外饰 · 灯与园林小品')
  lamp(edge,23.42,-132.92,.022)
  lamp(edge,-22.18,-126.39,.022)
  lamp(edge,-64.62,-125.67,.028)
  lamp(edge,-83.04,-115.86,.016)
  deer(edge,30.14,-133.46,-1,'#c7c6b8')
  deer(edge,22.31,-138.93,1,'#a2a496')
  edge.add(true)
}

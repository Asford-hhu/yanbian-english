import {shrubRibbon} from './plaza.js?rev=16b'
import {moveLeaves} from './breeze.js?rev=1202cc92bd'
import * as T from './three.module.js'
import {matureTree,grassClumps,treeForms,stemDetails} from './growth.js?rev=9ec8b371a4'
import {batch,seed8} from './gardens.js?rev=bc8c4741f4'

const TAU=Math.PI*2,cos=Math.cos,sin=Math.sin
// 实景里这两列不是常绿香樟。在模型已有的树根处更换枝叶表现。
function blooming(x,y){
  return x< -47&&x> -174.4&&((y< -110.1&&y> -117.64)||(y< -124.02&&y> -130.93))
}
export function plantedMeshes(groups){
  const roots=[]
  const meshes=groups.map(row=>{
    const [key,o,n,l,list]=row
    if(key.startsWith('香樟')){
      for(const m of list)if(blooming(m[12],m[13]))roots.push(m)
      return [key,o,n,l,list.filter(m=>!blooming(m[12],m[13]))]
    }
    if(key.startsWith('VEG|tree|')){
      return [key,o,n,l,list.filter(m=>!blooming(m[12]+(m[0]+m[4])*.5,m[13]+(m[1]+m[5])*.5))]
    }
    return row
  })
  return {meshes:treeForms(meshes),roots}
}

// 一个图集里画十六种小枝。五瓣花、花蕊和复叶随枝梢分布，不使用整棵树的朝相机贴图。
function sprigs(){
  const c=document.createElement('canvas'),g=c.getContext('2d')
  c.width=c.height=2048
  const rnd=seed8(28037),pick=a=>a[Math.floor(rnd()*a.length)]
  function leaf(x,y,l,w,theta,tone){
    g.save();g.translate(x,y);g.rotate(theta);g.fillStyle=tone
    g.beginPath();g.moveTo(0,0)
    g.bezierCurveTo(l*.12,-w,l*.52,-w,l,0)
    g.bezierCurveTo(l*.42,w*.73,l*.14,w*.91,0,0);g.fill()
    g.fillStyle='rgba(247,255,219,.111)'
    g.beginPath();g.moveTo(0,0);g.bezierCurveTo(l*.12,-w,l*.52,-w,l,0);g.fill()
    if(l>22){
      g.strokeStyle='rgba(220,229,154,.25)';g.lineWidth=.72
      g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(.32*l,-w*.079,.84*l,0);g.stroke()
    }
    g.restore()
  }
  function flower(x,y,r,t){
    const a=rnd()*TAU
    for(let i=0;i<5;i++){
      const b=a+i*TAU/5
      g.fillStyle=t===1?pick(['#fff4fb','#fce3f1','#edb7d6']):pick(['#dda2d0','#ffe2f2','#f1ace5','#f6cefa','#c785bc'])
      g.beginPath();g.ellipse(x+.49*r*cos(b),y+.49*r*sin(b),.63*r,.45*r,b,0,TAU);g.fill()
      g.fillStyle='#ad367d85'
      g.beginPath();g.ellipse(x+.26*r*cos(b),y+.26*r*sin(b),.4*r,.135*r,b,0,TAU);g.fill()
    }
    g.fillStyle='#ffe69e';g.beginPath();g.arc(x,y,.117*r,0,TAU);g.fill()
  }
  const green=['#294627','#687637','#183d21','#396032','#1e4724','#75823a','#345732']
  const spring=['#869641','#697934','#b4b763','#5d7331','#788939','#465c25']
  const small=['#22311b','#3c4b24','#567233','#2c421f','#58672c','#262e17','#4a5525']
  const wine=['#492a23','#402b25','#3b2726','#54342b','#322526','#3b381a']
  for(let t=0;t<16;t++){
    g.save();g.translate(t%4*512,Math.floor(t/4)*512)
    const flowering=t<4,hedge=t>=8&&t<12
    const tones=t===3?spring:t===12||t===13?wine:hedge?small:green
    g.beginPath();g.rect(6,6,500,500);g.clip()
    if(t===14){
      for(let i=0;i<220;i++)leaf(rnd()*480+15,470+rnd()*38,60+rnd()*347,6+14*rnd(),-1.57+(rnd()-.5)*1.57,pick(green))
      g.restore();continue
    }
    const count=flowering?6:hedge?37:24
    for(let j=0;j<count;j++){
      const a=j*2.4+rnd()*.89,r=(.34+.65*Math.sqrt(rnd()))*181
      const x=256+cos(a)*r,y=239+sin(a)*r
      const x0=232+rnd()*45,y0=flowering?369:293
      g.lineWidth=1.1+2.5*rnd();g.strokeStyle=flowering?'#503627':'#483923'
      g.beginPath();g.moveTo(x0,y0);g.quadraticCurveTo(x-30+rnd()*71,y+42,x,y);g.stroke()
      const total=flowering?(t===3?26:8):hedge?38:39
      for(let k=0;k<total;k++){
        const a=rnd()*TAU,b=rnd()*(flowering?43:68),l=(.55+rnd()*.6)*(hedge?29:40)
        leaf(x+cos(a)*b,y+sin(a)*b,l,l*(.24+rnd()*.24),a+.46,pick(tones))
      }
      if(flowering)for(let k=0;k<(t===3?2:t===2?4:7);k++){
        const a=rnd()*TAU,b=rnd()*48
        flower(x+cos(a)*b,y+sin(a)*b,11+rnd()*16,t)
      }
    }
    g.restore()
  }
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=2
  return map
}

function branchMaterial(u){
  const mat=new T.MeshLambertMaterial({map:sprigs(),side:T.DoubleSide,vertexColors:true,alphaTest:.29,alphaToCoverage:true})
  mat.onBeforeCompile=shader=>{
    moveLeaves(shader,u,'sprig')
    shader.uniforms.wetness=u.wetness
    shader.uniforms.snowDepth=u.snowDepth
    shader.uniforms.night=u.night
    shader.uniforms.sunDir=u.sunDir
    shader.fragmentShader='uniform vec3 sunDir; uniform float wetness,snowDepth,night;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float brightness=dot(diffuseColor.rgb,vec3(.24,.64,.12));
      float top=smoothstep(.14,.86,fract(vMapUv.y*4.)+.43*brightness);
      float dust=top*snowDepth*(.29+.64*smoothstep(.039,.38,brightness));
      diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.22*wetness),vec3(.69,.79,.86),dust);
      vec3 toEye=normalize(inverseTransformDirection(vViewPosition,viewMatrix));
      float transmission=pow(max(.0,-dot(toEye,sunDir)),3.3);
      totalEmissiveRadiance+=diffuseColor.rgb*(.133+.39*transmission*vec3(1.09,1.14,.72))*(1.-night*.87);
    `)
  }
  return mat
}

function foliage(scene,mat,name){
  const p=[],uv=[],tone=[],ix=[]
  function spray([x,y,z],w,h,turn,tilt,tile,lum,hue=1){
    const u=(tile%4)*.25,v=(3-Math.floor(tile/4))*.25
    const n=p.length/3
    for(const [i,j] of [[0,0],[1,0],[1,1],[0,1]]){
      const a=w*(i-.5),b=h*(j-.5)
      p.push(x+a*cos(turn)-b*sin(turn)*sin(tilt),y+a*sin(turn)+b*cos(turn)*sin(tilt),z+b*cos(tilt))
      uv.push(u+.002+i*.246,v+.002+j*.246)
      const k=lum*(.78+.33*j)
      tone.push(k*hue,k,k*(2.-hue))
    }
    ix.push(n,n+1,n+2,n,n+2,n+3)
  }
  function add(){
    if(!p.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(tone,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(ix);g.computeVertexNormals();g.computeBoundingSphere()
    const m=new T.Mesh(g,mat)
    m.name="VEG|"+name;m.castShadow=true;m.receiveShadow=true;m.matrixAutoUpdate=false
    scene.add(m)
  }
  return {spray,add}
}

export function planting(scene,material,pal,u,{meshes,roots,forecourt},space){
  for(const [name,,,,poses] of meshes){
    if(!name.startsWith('香樟')||!poses.length)continue
    const twig=batch(scene,material,pal,'V09|林下'+name)
    stemDetails(twig,Number(name.at(-1))%5)
    twig.add(false,poses,space)
  }
  const mat=branchMaterial(u),rnd=seed8(850519)
  const choose=n=>Math.floor(rnd()*n),r=(a,b)=>a+(b-a)*rnd()
  const polar=(p,a,d,h)=>[p[0]+cos(a)*d,p[1]+sin(a)*d,p[2]+h]
  let wood,green,low
  function region(name){
    wood=batch(scene,material,pal,name+' · 枝')
    low=batch(scene,material,pal,name+' · 草')
    green=foliage(scene,mat,name+' · 梢')
  }
  function finish(){wood.add(true);low.add();green.add()}
  function stay(x,y,z,s=1){
    wood.use('bough',0,'#664436')
    const start=r(0,TAU)
    for(let j=0;j<3;j++){
      const a=start+j*TAU/3
      wood.shaft([x+1.22*s*cos(a),y+1.22*s*sin(a),z],[x,y,z+2.15*s],.036,.027,5)
    }
    wood.use('rubber',0,'#292b2c')
    wood.shaft([x,y,z+2.016*s],[x,y,z+2.16*s],.175*s,.175*s,9)
  }
  function shrub(x,y,z,rad,h=rad,light=1){
    const f=[x,y,z+h*.81],v=rad>1?19:13
    wood.use('trunk',0,'#493b2c')
    wood.shaft([x,y,z],f,.05*rad,.037*rad)
    for(let j=0;j<v;j++){
      const a=j*2.4,lat=(j+.5)/v
      const d=rad*Math.sqrt(Math.max(.01,1-(lat*2-1)**2))*.64
      const loc=polar(f,a,d,h*(lat-.43)*.885)
      green.spray(loc,rad*r(1.28,1.66),h*r(.96,1.26),a+1.57,r(-.43,.47)+.82*lat,8+choose(4),light*(.59+.6*lat))
    }
  }
  function agave(x,y,z,size){
    // 从紧密叶心向外弯折，外圈老叶自然下垂。
    const plant=seed8(Math.floor(1113*x+907*y))
    for(let i=0;i<78;i++){
      const a=i*2.4+plant()*.39,t=i/78
      const start=polar([x,y,z],a,.142*size*t,0)
      const span=size*(.27+.49*t)*(.76+.46*plant())
      const high=size*(1.03-.52*t)*(.67+.38*plant())
      const tilt=.39*(plant()-.5)
      const width=size*(.017+.017*plant())
      wood.use('leaf3',7,i%8===0?'#a19c46':t>.86?'#4c581e':i%2?'#6f7f29':'#495c1b')
      let prev
      for(let j=0;j<6;j++){
        const k=j/5
        const loc=polar(start,a+tilt*k,k*span,high*(k+.31*Math.sin(k*Math.PI))-.32*t*t*k*k*size)
        const w=width*(.48+.61*Math.sin(k*3.14))*(1-k**6)
        const u=polar(loc,a+1.57,w,-w*.32),v=polar(loc,a-1.57,w,-w*.34)
        if(prev){
          wood.quad(prev[0],u,loc,prev[1],.55+.47*k)
          wood.quad(prev[1],loc,v,prev[2],.46+.28*k)
        }
        prev=[u,loc,v]
      }
    }
  }
  function tree(x,y,z,h,w,kind='pink',brace=false){
    if(kind==='green'){
      matureTree(wood,green,x,y,z,h,w)
      if(brace)stay(x,y,z,Math.min(1,h/5.9))
      return
    }
    const flowers=kind==='pink',dark=kind==='red',bare=kind==='bare'
    const root=[x,y,z],bend=r(0,TAU),s=h/5.9
    const bloom=seed8(Math.round(x*2017)+Math.round(y*137))
    const blush=flowers?.65+.59*bloom():1
    const wide=flowers?.87+.27*bloom():1
    const tilt=flowers?bloom()*.30-.14:0
    const base=polar(root,bend,s*r(.07,.24),h*r(.34,.413))
    const fork=polar(base,bend+.26,r(.052,.15),h*.16)
    const rad=s*(flowers?.097:.154)
    wood.use('trunk',0,dark?'#463628':'#514237')
    wood.shaft(root,base,rad,rad*.71,8);wood.shaft(base,fork,rad*.72,rad*.54,7)
    if(flowers){
      wood.shaft([x,y,z-.012],polar(root,bend,.017,.26),rad*1.42,rad*.91,8)
      for(let i=0;i<5;i++){
        const a=bend+i*2.4
        wood.shaft([x,y,z+.094],polar(root,a,.18+.17*bloom(),-.018),rad*.61,.012,4)
      }
    }
    const nr=flowers?13:bare?13:12
    for(let j=0;j<nr;j++){
      const a=j*2.4+r(-.34,.34)
      const t=j/nr
      const foot=base.map((v,i)=>v+(fork[i]-v)*t)
      const reach=w*wide*r(.59,1.06)*(1.-.58*t*t)*(1.+.15*cos(a*2+bend)+tilt*sin(a))
      const end=polar(foot,a,reach,h*(.068+.328*t)*r(.72,dark?1.08:1.24)*(1.+tilt*cos(a)))
      const middle=polar(foot,a+r(-.47,.4),reach*.49,(end[2]-foot[2])*r(.29,.87))
      const joint=polar(foot,a+r(-.5,.5),reach*.22,(middle[2]-foot[2])*r(.37,.7))
      wood.use('bough',0,dark?'#453325':'#493627')
      wood.shaft(foot,joint,rad*.46,rad*.35)
      wood.shaft(joint,middle,rad*.36,rad*.226)
      wood.shaft(middle,end,rad*.225,rad*.079,4)
      for(let k=0;k<(flowers?5:bare?3:dark?4:5);k++){
        const branch=k===0?middle:k===1?middle.map((v,i)=>v*.46+end[i]*.54):end
        const az=a+r(-1.51,1.51),len=w*r(.13,dark?.34:.42)
        const tip=polar(branch,az,len,len*r(.15,1.06))
        const twig=polar(tip,az+r(-1.35,1.35),len*.42,len*r(.16,.62))
        wood.shaft(branch,tip,rad*.139,rad*.05,3)
        wood.shaft(tip,twig,rad*.059,.003,3)
        if(flowers||dark)wood.shaft(tip,polar(tip,az+1.95,len*.52,len*.28),rad*.053,.002,3)
        if(bare&&rnd()<.87)continue
        const b=flowers?r(.46,.91)*s*(.78+.25*blush):dark?r(.46,.69)*w:r(.51,.78)*w
        const tone=flowers?r(1.01,1.5):r(.54,1.09)
        const tile=flowers?(rnd()<(y< -122?.214:.70)?3:choose(3)):dark?12+choose(2):4+choose(4)
        green.spray(tip,b,b*r(.74,1.08),az,r(-.8,.71),tile,tone)
        if(!bare)green.spray(twig,b*.89,b*.91,az+1.53,r(-.6,dark?.76:1.31),flowers?(y> -122&&bloom()<.58?3:choose(4)):tile,tone*.93)
        // 红叶树的梢头横向张开，次枝间留有透空，避免侧看时只剩一条薄片。
        if(dark){
          const side=polar(branch,az+1.31,len*.63,len*.35)
          wood.shaft(branch,side,rad*.087,.003,3)
          green.spray(side,b*1.32,b*.88,az+.57,.39,25-tile,tone*.93)
          const crown=branch.map((v,i)=>.69*v+.31*tip[i])
          green.spray(crown,b*1.21,b*1.28,az+1.91,-.33,tile,tone*.97)
          if(k>1)green.spray(twig,b*.91,b*.84,az-.39,.33,25-tile,tone)
          if(k===0)green.spray(joint,b*1.23,b*.97,a+1.16,.21,tile,tone*.83)
        }
        if(flowers&&bloom()<blush*.45){
          const bud=polar(tip,az+1.08,len*.39,len*(.43*bloom()-.16))
          wood.shaft(tip,bud,rad*.057,.002,3)
          const tile=y< -122?(bloom()<.64?2:0):(bloom()<.73?3:1)
          green.spray(bud,b*.9,b*.71,az+1.13,bloom()-.42,tile,tone,1.02)
        }
        if(flowers&&rnd()<.61)green.spray(branch,.72*s,.48*s,a+r(-1.4,1.4),r(-.4,.58),3,r(.66,1.21))
      }
    }
    if(brace)stay(x,y,z,Math.min(1,s))
  }
  function scatter(x,y,z,dx,dy,count,pink=false){
    for(let i=0;i<count;i++){
      const q=[x+r(-dx,dx),y+r(-dy,dy),z+r(.0,.012)]
      const a=r(0,TAU),w=r(.013,.035),l=r(.031,.092)
      low.use('leaf0',7,pink?(rnd()<.5?'#ffcedf':'#f8dced'):(rnd()<.53?'#b78639':'#847139'))
      const tip=polar(q,a,l,.005),tail=polar(q,a+3.14,l*.48,.002)
      const left=polar(q,a+1.57,w*.72,.002),right=polar(q,a-1.57,w*.69,.001)
      const mid=polar(q,a,l*.32,.004)
      low.quad(tail,left,polar(mid,a+1.57,w*.63,.002),tip,.89)
      low.quad(tip,polar(mid,a-1.57,w*.51,.001),right,tail,1.06)
    }
  }
  function verge(x,y,z,length,width,angle){
    for(let j=0;j<length/.34;j++){
      const d=j*.34-length*.5
      const a=x+d*cos(angle),b=y+d*sin(angle)
      green.spray([a,b,z+.19],.81,.575,angle+r(-.53,.53),r(-.44,.19),8+choose(4),r(.91,1.44))
      green.spray([a,b,z+.295],.79,width*1.33,angle,r(1.33,1.78),8+choose(4),r(.86,1.264))
      if(j%2===0)green.spray([a,b,z+.14],width*1.16,.57,angle+1.34,r(-.62,.54),15,.82)
    }
  }
  // 每个花序和落瓣使用确定性种子，切换视角或天气不重建。
  for(const side of [-1,1]){
    region(side<0?'花道 · 球场侧':'花道 · 红墙侧')
    for(const m of roots){
      const x=m[12],y=m[13]
      if((y< -121?-1:1)!==side)continue
      const h=4.92+m[10]*.97+r(-.51,.62)
      tree(x,y,side<0?.063:.01,h,r(1.93,2.47),'pink',rnd()<.28)
      scatter(x,y,side<0?.085:.019,2.71,1.67,86,true)
      grassClumps(low,x,y,side<0?.074:.016,2.84,1.57,151,.078)
      for(let i=0;i<47;i++){
        const v=polar([x,y,side<0?.086:.015],i*2.39,Math.sqrt(rnd())*1.01,.058)
        green.spray(v,.47,.224,r(0,TAU),r(-.4,.7),14,r(.73,1.18))
      }
      if(side>0)scatter(x,-116.33,.02,2.89,1.22,46,true)
      if(side>0&&x> -149&&x< -79){
        shrub(x-2.06,-110.96,.015,r(.46,.86),r(.57,.94))
        if(rnd()<.51)agave(x-1.71,-113.84,.013,.91)
      }
    }
    finish()
  }
  region('景石 · 球灌木与叶丛')
  for(let j=-2;j<=2;j++){
    const x=1.36+j*2.01
    shrub(x,-212.67,.15,r(.51,.64),r(.62,.73),.65)
    grassClumps(low,x,-212.67,.15,.64,.53,68,.083)
  }
  grassClumps(low,1.36,-211.65,.15,5.93,2.69,4230,.041)
  for(const s of [-1,1]){
    grassClumps(low,1.36+s*4.86,-208.11,.15,1.17,1.79,420,.124)
    grassClumps(low,s<0?-5.36:6.49,-204.42,.107,.93,.63,114,.135)
  }
  for(const side of [-1,1]){
    agave(1.36+side*3.53,-209.72,.15,1.73)
    agave(1.36+side*4.13,-209.02,.15,1.16)
    shrub(1.36+side*3.8,-208.56,.15,1.13,1.39,.88)
    tree(side<0?-5.36:6.49,-204.42,.101,side<0?10.4:8.25,side<0?3.9:2.41,'green',true)
    for(let j=0;j<4;j++)shrub(1.36+side*(.32+j*1.016),-207.96,.15,.97,1.35)
  }
  verge(1.36,-210.18,.15,8.72,.68,0)
  scatter(1.36,-212.35,.156,5.82,1.95,166)
  for(let i=0;i<641;i++){
    const x=1.36+r(-5.93,5.93),y=r(-214.28,-205.3)
    green.spray([x,y,.166],r(.165,.245),r(.048,.092),rnd()*TAU,r(-.54,.44),14,1.23)
  }
  finish()
  region('中轴 · 林下草丛')
  for(const side of [-1,1]){
    for(const [j,y] of [-135.8,-142.3,-148.5,-154.7,-161.1,-167.1,-173.6,-192.24,-198.4].entries()){
      const x=(j%3===0?3.6:3.87)*side
      shrub(x,y,.109,r(.74,1.17),r(1.03,1.51),r(.76,.99))
    }
    agave(side*3.42,-130.71,.115,.57)
    grassClumps(low,side*4.85,-145.21,.109,1.74,16.48,1106,.052)
    stay(side*6.22,-136,.103,.86)
    stay(side*6.22,-142.26,.103,.94)
    verge(side*9.1,-145.26,.073,32.73,.92,1.57)
    verge(side*9.14,-181.59,.084,33.65,.71,1.57)
    verge(side*2.73,-184,.52,5.45,.58,1.57)
    verge(0,-184+side*2.73,.52,5.46,.58,0)
  }
  for(let j=0;j<481;j++){
    const x=r(-7,7),y=r(-163.3,-127.72)
    if(Math.abs(y+144.58)<.93||Math.abs(y+156.58)<.96)continue
    green.spray([x,y,.124],.219,.081,rnd()*TAU,r(-.5,.6),14,r(.97,1.31))
  }
  scatter(0,-132.16,.114,6.76,4.01,177)
  finish()

  region('行修楼前 · 绿地')
  for(const i of [-1,1]){
    const x=i*5.72
    tree(x,-131.27,.107,7.1+(i>0?.42:0),2.29,'green',true)
    verge(i*8.93,-130.15,.116,3.89,.84,1.57)
  }
  tree(22.8,-126.74,0,5.67,1.96,'pink',true)
  tree(26.24,-130.11,.02,7.55,2.14,'red')
  tree(31.53,-129.33,0,7.21,1.86,'bare')
  tree(43.1,-130.93,.01,6.16,2.33,'green',true)
  tree(22.95,-115.11,.02,7.27,2.48,'green')
  tree(19.86,-114.16,0,7.44,2.11,'bare')
  agave(24.88,-130.92,.02,.73);agave(26.66,-129.47,.02,.49)
  for(const [x,y] of [[19.13,-135],[27.8,-135],[19.13,-141.64],[27.8,-143],[-19.13,-135],[-19.13,-141.64]])stay(x,y,0,1.18)
  for(const [x,y] of [[29.9,-135],[33.3,-132.2],[23.1,-134],[22.9,-139.2],[31.66,-137.7],[30.64,-128.05],[29.21,-126.55],[36,-127.61]]){
    shrub(x,y,0,r(.6,1.1),r(.8,1.47),.97)
  }
  verge(26.41,-113.86,.03,7.96,.94,0)
  verge(-24.83,-114.75,.03,6.41,.93,0)
  tree(-22.75,-129.16,0,6.74,2.67,'red')
  tree(-22.11,-113.46,0,6.27,2.15,'bare')
  tree(-24.29,-114.29,0,7.07,2.78,'green')
  for(let j=0;j<10;j++){
    const x=-32.3-j*3.49
    if(j%2===0)tree(x,-125.72,0,r(3.89,5.46),r(.97,1.72),'pink',j%4===0)
    else shrub(x,-125.64,.01,r(.53,.814),.77)
  }
  for(const [x,y] of [[-23.3,-126.6],[-21.5,-128.2],[-23.08,-136.7],[-22.95,-144.9],[-22.98,-151.5],[-22.87,-158.05],[-22.74,-171.2],[-22.68,-177.55]]){
    shrub(x,y,0,.68,.87)
    grassClumps(low,x,y,0,.58,.52,21,.092)
  }
  for(const [x,y,dx,dy] of [[24,-132,5.3,4.43],[-21.17,-132.2,2.96,4.58],[31,-128.83,5.62,3.88]]){
    grassClumps(low,x,y,.018,dx,dy,294,.071)
    scatter(x,y,.017,dx,dy,166)
    for(let j=0;j<210;j++)green.spray([x+r(-dx,dx),y+r(-dy,dy),.042],.31,.14,rnd()*TAU,r(-.53,.47),14,.91)
  }
  finish()
  region('外饰 · 植物与树池')
  for(const y of [-175,-183,-191,-199,-207]){
    const x=27.8
    wood.use('limestone',24)
    for(const i of [-1,1]){
      wood.box(x,y+i*1.46,.103,3.02,.128,.248)
      wood.box(x+i*1.46,y,.103,.128,2.79,.248)
    }
    low.use('grass');low.rect(x,y,.269,2.85,2.87)
    for(const side of [-1,1])verge(x,y+side*.945,.232,2.73,.72,0)
  }
  // 球场两侧的绿带宽度不同。沿斜边逐株内移，给树撑和灌木低枝留出余量。
  for(let n=0;n<13;n++){
    const sapling=n%3===1
    const x=(sapling?-22.4:-22.58)+n*.068,y=-134.31-n*6.53
    if(sapling)tree(x,y,0,r(4.7,6.4),r(1.23,2.19),n%2?'green':'bare',true)
    else shrub(x,y,0,.62,.67)
    grassClumps(low,x,y,0,.56,.61,24,.107)
  }
  for(let i=0;i<9;i++){
    const x=-66.15,y=-137.34-i*8.67
    shrub(x,y,0,r(.69,.84),r(.83,1.19))
    grassClumps(low,x,y,0,.71,.64,32,.114)
  }
  finish()
  region('外景 · 疏林')
  for(let i=0;i<33;i++){
    const x=44+rnd()*79,y=-225+rnd()*4
    const t=3.59+3.72*rnd()
    const loc=[x,y,t*.8]
    wood.use('trunk');wood.shaft([x,y,0],loc,.132,.062)
    for(let j=0;j<6;j++){
      const a=j*2.399
      const center=polar(loc,a,r(.47,1.23),r(-.67,1.09))
      green.spray(center,4.78,4.55,a,1.5*rnd()-.69,4+choose(4),r(.63,1.23))
      green.spray(center,3.67,4.32,a+.89,1.1,5,.91)
    }
  }
  for(let i=0;i<29;i++){
    const x=-38.6+i*.19,y=-238.77-i*2.18
    if(y< -277.1)break
    const loc=[x,y,r(2.33,4.31)]
    wood.use('trunk');wood.shaft([x,y,.01],loc,.101,.052)
    for(let j=0;j<8;j++)green.spray(polar(loc,j*2.4,1.08,r(-.57,.91)),r(2.6,3.9),3.41,j*2.4,r(-.8,1.29),4+choose(4),r(.65,1.1))
  }
  finish()
  region('园景 · 色叶与镶边')
  // 以低矮叶簇表现原地坪上的图案。没有新的碰撞体。
  for(const [rad,scale,alt] of [[9.00,12,.38],[10.38,8,.33],[5.38,10,.49]]){
    for(let j=0;j<193;j++){
      const a=j*TAU/193,d=rad===5.38?rad:rad/(1+.101*cos(3*(a-.384)-.69))
      const x=d*cos(a),y=d*sin(a)/.747-260.
      green.spray([x,y,alt-.069+r(-.078,.075)],1.39,.79,a+1.57,r(-.62,.52),scale,r(.67,1.23))
      green.spray([x,y,alt+.033],1.41,rad===5.38?.97:1.53,a+1.57,1.37,scale,r(.69,1.11))
    }
  }
  finish()
  region('题字墙 · 草坪')
  verge(0,-225.95,.025,5.39,1.22,0)
  for(let j=0;j<611;j++){
    const x=r(-2.76,2.76),y=r(-227.32,-223.67)
    green.spray([x,y,.147],r(.27,.58),r(.29,.49),rnd()*TAU,r(-.3,.49),14,1.01)
  }
  finish()
  if(forecourt){
    region('克俭楼 · 入口树池')
    shrubRibbon(green)
    for(const [x,y,z,h,w] of forecourt){
      // Use the actual leaning trunk as the upper attachment for the three braces.
      let anchor
      const trunk={...wood,shaft(lo,hi,...args){
        if(!anchor&&hi[2]>z+1.4)anchor=hi
        wood.shaft(lo,hi,...args)
      }}
      matureTree(trunk,green,x,y,z,h,w)
      if(anchor)stay(anchor[0],anchor[1],z,Math.min(.93,(anchor[2]-z)/2.15))
      grassClumps(low,x,y,z+.016,.94,.68,109,.091)
      scatter(x,y,z+.017,.86,.683,42)
    }
    finish()
  }
  return mat
}
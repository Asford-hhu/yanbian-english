import {batch,seed8} from './gardens.js?rev=bc8c4741f4'
import {tau,radial,branch,blade,turned,beam} from './garden-craft.js'
import {mucuna} from './garden-vines.js'

export function arborDetails(scene,material,foliage,pal,spray,plan,contact){
  const {q,trellis,studio,fittings}=plan
  const a=q(trellis.x,trellis.y),span=trellis.length,y=a.y,z=a.z
  const bay=span/4,rnd=seed8(124742),r=(l,h)=>l+(h-l)*rnd()
  const pick=A=>A[Math.floor(rnd()*A.length)]
  const newPart=name=>batch(scene,material,pal,'Garden | '+name)
  const posts=newPart('limewash and rafters'),seat=newPart('salt granite benches')
  const tile=newPart('vitreous mosaic'),road=newPart('staggered clay'),age=newPart('moss and litter')
  const {cos,sin}=Math
  const stop=a.x+span
  // A dark flush bed hides the earlier herringbone only within the straight bay.
  road.use('limestone',0,'#41382b')
  road.rect((stop+a.x)*.5,y,z+.003,stop-a.x,2.482)
  const pitch=.248,wide=2.48/21
  for(let j=0;j<21;j++){
    const cy=y+(j-10)*wide
    for(let x=a.x-(j%2)*pitch*.5;x<stop;x+=pitch){
      const l=Math.max(a.x,x),h=Math.min(stop,x+pitch)
      if(h-l<.018)continue
      const occl=.98-.29*(Math.abs(j-10)/10)**4
      road.use('limestone',0,pick(['#896253','#865e4d','#926855','#9d7160','#896252','#785648','#745348','#836253']),occl)
      const cx=(l+h)*.5,d=r(.006,.0105)
      const ht=r(.0031,.0049)
      if(studio)road.box(cx,cy,z+.003,h-l-d,wide-d,ht)
      else road.rect(cx,cy,z+.003+ht,h-l-d,wide-d)
    }
  }
  for(let j=0;j<82;j++){
    const s=rnd()>.5?1:-1
    const p=a.clone().set(a.x+r(.08,span-.1),y+s*1.21*(1-rnd()**4),z+.009)
    age.use('leaf2',7,pick(['#97562c','#6c411d','#a78749','#65401e','#aaa35f']))
    blade(age,p,r(0,tau),r(.035,.097),.002,r(.009,.021),.008,r(-.31,.25))
  }
  // The dark tesserae occur singly. Stagger the palette and glaze in each course.
  const N=36,d=tau/N,top=1.258,rows=39
  function post(x,edge){
      const p=a.clone().set(x,edge,0)
      posts.use('limestone',0,'#898c7d')
      turned(posts,p,[[-.025,.177],[top,.177],[top+.004,.167]],N)
      posts.use('white',0,'#e6e3d3',.97)
      turned(posts,p,[[top,.168],[z+2.63,.168],[z+2.66,.181],[z+2.735,.183]],N)
      contact(p,.5)
      for(let j=0;j<rows;j++)for(let k=0;k<N;k++){
        const u=k*d+.006,v=(k+1)*d-.006
        const lo=top*j/rows+.00085,hi=top*(j+1)/rows-.00085
        const pt=(t,h)=>[x+.1789*cos(t),edge+.1789*sin(t),h]
        const shade=.71+.24*Math.min(1,j/15)+.07*sin(k*1.8)*Math.max(0,1-j/13)
        tile.use('white',0,rnd()<.019?pick(['#285740','#20432d','#274339']):pick(['#e7e6dc','#dcdccf','#e3e1d3','#d5dacd','#dde0d1','#e2e1d9']),shade)
        tile.quad(pt(u,lo),pt(v,lo),pt(v,hi),pt(u,hi))
      }
  }
  for(const s of [-1,1]){
    const edge=y+s*1.36
    posts.use('white',0,'#b1b1a2',.87)
    beam(posts,a.x+span*.5,edge,z+2.72,span+.46,.275,.322)
    for(let i=0;i<=4;i++){
      const x=a.x+i*bay,p=a.clone().set(x,edge,0)
      post(x,edge)
      if(i===4)continue
      const cx=x+bay/2
      seat.use('granite',0,'#989697',.95)
      beam(seat,cx,edge,z+.368,bay-.073,.367,.102)
      seat.use('granite',0,'#b4aea0')
      turned(seat,p.clone().setX(cx),[[0,.119],[z+.33,.112],[z+.368,.118]],24)
      contact(p.clone().setX(cx),.41)
    }
    // Narrow irregular runoff marks at the wet upper edge and below rafters.
    for(let j=0;j<240;j++){
      const x=a.x+r(-.17,span+.14),h=z+3.04,w=r(.003,.026)
      const drop=Math.min(.313,r(.02,.14)*(.86+.64*cos(6*x))+.12*rnd())
      const side=edge-s*.1385
      age.use('trunk',0,pick(['#898973','#85856f','#6e7152','#777960','#8d8872']))
      age.quad([x,side,h],[x+w,side,h],[x+w*.65,side,h-drop*.92],[x+w*.13,side,h-drop])
    }
  }
  for(let j=0;j<=32;j++){
    const x=a.x+j*span/32
    posts.use('white',0,pick(['#c6c5b8','#d6d5c7','#c9c9bc','#c0c2af']),.89)
    beam(posts,x,y,z+3.039,.115,3.61,.194)
  }
  // Exposed cross-rafters turn towards the building and the covered corridor.
  // Crossings remain open at both ends of the horizontal bench run.
  const rand=seed8(87193)
  for(const [x,y] of fittings.wings){
    const p=q(x,y)
    post(p.x,p.y)
  }
  for(const [x,y,w,d] of fittings.benches){
    if(w>d)continue
    const p=q(x,y,0)
    seat.use('granite',0,'#989697',.95)
    beam(seat,p.x,p.y,z+.368,w,d,.102)
    seat.use('granite',0,'#b4aea0')
    turned(seat,p,[[0,.119],[z+.33,.112],[z+.368,.118]],20)
    contact(p,.4)
  }
  for(const {x,ys,side} of fittings.frames){
    const h=ys.at(-1)-ys[0],n=Math.ceil(Math.abs(h)/.36)
    const p=q(x,ys[0]),end=q(x,ys.at(-1))
    posts.use('white',0,'#b9b8a8',.91)
    for(const s of [-1,1]){
      beam(posts,p.x+s*1.36,(p.y+end.y)/2,z+2.719,.274,Math.abs(h)+.29,.319)
    }
    for(let j=0;j<=n;j++){
      const at=p.clone().lerp(end,j/n)
      posts.use('white',0,j%3?'#c7c5b6':'#bcbfae',.94)
      beam(posts,p.x,at.y,z+3.039,3.53,.11,.187)
    }
    for(let j=0;j<215;j++){
      const t=rand(),dx=rand()*3.55-1.775
      const n=q(x+dx,ys[0]+t*h,3.484+rand()*.34)
      spray.add(n,.68+rand()*.65,.69+rand()*.58,rand()*tau,.52+rand()*.99,8+j%4,.65+rand()*.54,1.03)
    }
    for(let j=0;j<6;j++){
      const path=[]
      for(let k=0;k<=28;k++){
        const t=k/28
        path.push(q(x+(j-2.5)*.55+.13*sin(13*t+j),ys[0]+h*t,3.434+.043*sin(t*12+j)))
      }
      age.use('trunk',0,'#55412d')
      branch(age,path,.036,.015,6)
    }
  }
  // Masonry and light coping visible beside the stepping stones on the west bank.
  for(const [x,y,w,d] of fittings.walls){
    const v=q(x,y)
    road.use('limestone',0,'#835947',.9)
    road.box(v.x,v.y,-.01,w,d,.719)
    seat.use('granite',0,'#c6bca2')
    seat.box(v.x,v.y,.708,w+.066,d+.066,.069)
  }
  // Low edging and regularly spaced posts in the oblique water-side photograph.
  const edgeY=q(0,79.19).y
  const left=q(1.18,0).x,right=q(12.03,0).x
  seat.use('granite',0,'#928674')
  seat.box((left+right)/2,edgeY,-.009,right-left,.184,.198)
  for(let i=0;i<=5;i++){
    const v=q(1.27+i*2.13,79.19,0)
    seat.use('granite',0,'#a9a391')
    seat.box(v.x,v.y,.161,.112,.106,.538)
    seat.box(v.x,v.y,.697,.123,.117,.023)
    if(i<5)for(const h of [.357,.589]){
      seat.use('limestone',0,'#666055')
      seat.shaft([v.x,edgeY,h],[v.x+2.13,edgeY,h],.009,.009,6)
    }
  }
  posts.add(true);seat.add(true);road.add();tile.add();age.add()
  mucuna(scene,material,foliage,pal,spray,plan,contact,a,span)
}

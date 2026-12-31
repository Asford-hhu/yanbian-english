import {batch,seed8} from './gardens.js?rev=bc8c4741f4'
import {tau,radial,blade,turned,beam} from './garden-craft.js'

export function pavilion(scene,material,foliage,pal,spray,plan,contact){
  const {q,studio}=plan
  const center=q(-5,8),p=(x,y,z)=>q(x-5,y+8,z)
  const rnd=seed8(848597),r=(a,b)=>a+(b-a)*rnd(),pick=A=>A[Math.floor(A.length*rnd())]
  const wood=batch(scene,material,pal,'Garden | redwood joinery')
  const rock=batch(scene,material,pal,'Garden | dressed granite and tea set')
  const bowls=batch(scene,material,pal,'Garden | scalloped urns')
  const blades=batch(scene,foliage,pal,'Garden | bankside broad leaves')
  const stain=['#83392f','#893934','#80342c','#75312a','#80352f','#903c34']
  const oak=['#613322','#753c2d','#7c3e2a','#723a2a','#86462f','#6f3623']
  const {cos,sin,PI}=Math
  const box=(x,y,z,w,d,h)=>beam(wood,center.x+x,center.y+y,z,w,d,h)
  // The light soffit is covered from below, while the original roof structure is retained.
  wood.use('darkwood',0,'#351f17',.67)
  box(0,0,3.205,6.48,6.48,.022)
  for(let i=0;i<49;i++){
    wood.use('darkwood',0,pick(['#543225','#5f3927','#593123','#47291c']),.72)
    box(-3.168+.132*i,0,3.184,.127,6.465,.025)
  }
  wood.use('darkwood',0,'#4e2b1e',.73)
  for(let i=-7;i<=7;i++)box(0,i*.448,3.088,6.454,.082,.106)
  for(const s of [-1,1]){
    box(s*2.081,0,2.922,.203,6.41,.194)
    box(0,s*2.081,2.922,4.6,.203,.194)
    box(s*3.229,0,3.063,.097,6.53,.259)
    box(0,s*3.229,3.063,6.53,.097,.259)
    for(const v of [-1,1]){
      const x=s*2.08,y=v*2.08
      wood.use('darkwood',0,'#4f221c')
      box(x,y,.302,.472,.472,2.742)
      for(const side of [-1,1])for(let j=-2;j<=2;j++){
        wood.use('darkwood',0,pick(stain),.9)
        box(x+side*.243,y+j*.096,.324,.015,.091,2.632)
        box(x+j*.096,y+side*.243,.324,.091,.015,2.632)
      }
      wood.use('darkwood',0,'#56261d')
      box(x,y,.314,.507,.507,.032)
      box(x,y,2.89,.538,.538,.049)
      box(x,y,2.942,.58,.58,.068)
      contact(p(x,y,0),.91)
    }
  }
  // A narrow stone margin with actual expansion joints. Keep the stair opening clear.
  for(const s of [-1,1])for(let j=0;j<11;j++){
    const u=(j-5)*.49
    rock.use('granite',0,pick(['#bfbaab','#c6c0b2','#bdbbae','#bab7aa']))
    rock.box(...p(u,s*2.53,.145).toArray(),.485,.33,.167)
    if(s>0||Math.abs(u)>1.08)rock.box(...p(s*2.53,u*.872,.145).toArray(),.33,.422,.167)
  }
  wood.use('darkwood',0,'#381f16')
  box(0,0,.305,4.782,4.782,.009)
  for(let j=0;j<39;j++){
    wood.use('darkwood',0,pick(oak),.93)
    box((j-19)*.1225,0,.311,.118,4.781,r(.012,.014))
  }
  for(const s of [-1,1]){
    const y=s*2.054
    for(const k of [-1,0,1]){
      wood.use('darkwood',0,pick(oak))
      box(0,y+.102*k,.801,4.632,.098,.047)
    }
    wood.use('darkwood',0,'#582519',.87)
    box(0,y-.138*s,.735,4.21,.053,.073)
    for(const x of [-1.15,0,1.15]){
      box(x,y,.318,.093,.168,.488)
      box(x,y,.762,.168,.286,.045)
    }
  }
  // The tour ends at the original platform centre. Keep a gap there for standing.
  const table=p(0,.586,.324)
  rock.use('granite',0,'#494947')
  turned(rock,table,[[0,.285],[.052,.285],[.097,.21],[.12,.16],[.616,.16],[.659,.21],[.675,.305]],32)
  rock.use('granite',0,'#525252')
  turned(rock,table,[[.665,0],[.665,.494],[.68,.524],[.762,.524],[.773,.511],[.773,0]],56)
  for(let j=0;j<4;j++){
    const at=radial(table,PI*.25+j*PI*.5,.887)
    rock.use('granite',0,'#50504e')
    turned(rock,at,[[0,.18],[.04,.178],[.074,.132],[.107,.112],[.22,.135],[.302,.123],[.339,.162],[.348,.184],[.415,.184],[.428,.174],[.428,0]],32)
    for(let k=0;k<12;k++){
      const b=radial(at,k*tau/12,.127,.155)
      turned(rock,b,[[0,.02],[.055,.033],[.107,.018]],6)
    }
    contact(at,.49)
  }
  contact(table,.76)
  // Two carved basins stand on the planted margin beside the steps.
  for(const [u,v] of [[-7.98,5.82],[-8.07,10.21]]){
    const at=q(u,v,.008)
    if(plan.onPath(at,.384))continue
    bowls.use('limestone',0,'#a39a80')
    bowls.box(at.x,at.y,at.z,.48,.48,.069)
    turned(bowls,at,[[.063,.179],[.109,.189],[.128,.154],[.204,.134],[.309,.198],[.37,.184],[.405,.107],[.468,.104],[.515,.175],[.561,.284],[.65,.338],[.731,.346],[.763,.379],[.789,.382],[.807,.342],[.794,.322],[.707,.286],[.707,0]],40)
    for(let j=0;j<16;j++){
      const x=radial(at,j*tau/16,.277,.556)
      turned(bowls,x,[[0,.013],[.069,.069],[.14,.071],[.18,.048]],10)
    }
    bowls.use('trunk',0,'#51432c')
    turned(bowls,at,[[.72,.307],[.742,.316],[.742,0]],32)
    for(let j=0;j<31;j++){
      const angle=tau*rnd(),v=radial(at,angle,.315*Math.sqrt(rnd()),.812+r(0,.076))
      spray.add(v,.32,.264,angle,.57,8+j%4,r(1,1.84),1.17)
      if(j%3===1)spray.add(v.setZ(v.z+.081),.185,.145,angle,.44,0,r(.84,1.48),1)
    }
    contact(at,.61)
  }
  // Long upright petioles, with each blade folded back from the central vein.
  const hues=['#50732a','#405f21','#687d29','#48681d','#3d5d1c','#61752c','#597426']
  for(let i=0;i<216;i++){
    const side=i>113
    const base=side?q(r(-2.18,-1.29),r(5.09,10.73),.026):q(r(-7.61,-2.31),r(3.71,5.19),.021)
    if(plan.onPath(base,.23))continue
    const h=r(.51,1.01)*(side?1:.71+.09*sin(i*.34))
    for(let j=0;j<9;j++){
      const a=j*2.4+sin(i),f=(j+.5)/9
      const reach=r(.21,.45)*(1-.56*f)
      const tip=radial(base,a,.42*reach,h*r(.23,.51))
      if(plan.onPath(radial(tip,a,reach),.041))continue
      blades.use('leaf1',7,'#6c772d')
      blades.shaft(base.toArray(),tip.toArray(),.008,.005,3)
      blades.use('leaf1',7,pick(hues))
      blade(blades,tip,a,reach,(.21+f*.41)*h,r(.036,.069),.14*(1-f*.7),r(-.91,.91),studio?9:5,.66)
    }
    if(i%4===0)contact(base,.42)
  }
  wood.add(true);rock.add(true);bowls.add(true);blades.add(true)
}

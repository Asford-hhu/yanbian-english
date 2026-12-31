// Per-flower instances. The three petal variants share the same anchoring point
// and scale as the Cycles model, including at the distance transition.
import {batch} from './gardens.js?rev=bc8c4741f4'
import {tau} from './garden-craft.js'
export function petalLibrary(scene,material,pal,space){
  const groups=Array.from({length:6},()=>[])
  const {cos,sin}=Math
  function add(p,a,k,gold,opening){
    const i=Math.min(2,Math.floor((opening-.37)*4.75))+(gold?3:0)
    const c=k*cos(a),s=k*sin(a)
    groups[i].push([c,s,0,0,-s,c,0,0,0,0,k,0,p.x,p.y,p.z,1])
  }
  function finish(){
    for(const [i,poses] of groups.entries()){
      if(!poses.length)continue
      const gold=i>=3,tone=['#591b24','#782230','#68202e','#e3d26f','#edda8a','#f1e2af'][i]
      const sep=gold?'#b6aa55':'#b39252',spread=.62+(i%3)*.18
      for(const near of [false,true]){
        const b=batch(scene,material,pal,'Garden | petals '+i+(near?'|near':'|far'))
        function tube(rings,n=5){
          let prev
          for(const [x,y,z,w,h,shade] of rings){
            const ring=[]
            for(let j=0;j<n;j++)ring.push([x,y+w*cos(j*tau/n),z+h*sin(j*tau/n)])
            if(prev)for(let j=0;j<n;j++){
              const u=(j+1)%n
              b.quad(prev[j],prev[u],ring[u],ring[j],shade*(.9+.16*sin((j+.5)*tau/n)))
            }
            prev=ring
          }
        }
        b.use('leaf1',7,sep)
        tube([[0,0,0,.001,.001,1],[.025,0,-.008,.016,.012,1.21],[.035,0,-.015,.014,.011,1.03]],near?6:3)
        b.use('leaf1',7,tone)
        if(near){
          for(const s of [-spread,spread]){
            tube([[.021,s*.008,-.01,.004,.003,1],[.045,s*.017,-.016,.011,.012,1.11],
              [.063,s*.024,-.024,.009,.014,1.29],[.081,s*.029,-.039,.006,.009,.92],
              [.096,s*.034,-.045,.003,.004,.91],[.104,s*.039,-.04,.0006,.0006,1.17]])
          }
          tube([[.021,0,-.012,.008,.005,1],[.058,0,-.039,.011,.013,.64],
            [.079,0,-.049,.008,.01,.55],[.099,0,-.041,.005,.007,.62],
            [.115,0,-.029+.014*spread,.0004,.0005,.88]])
          tube([[.024,0,-.007,.008,.002,1],[.047,0,-.004,.017,.003,1.29],
            [.065,0,-.012,.014,.003,1.54],[.086,0,-.02,.0007,.0007,1.28]],4)
        }else{
          tube([[.022,0,-.008,.013,.009,1],[.063,0,-.024,.025,.022,1.1],
            [.088,0,-.045,.016,.012,.77],[.114,0,-.026,.0007,.001,.81]],4)
        }
        b.add(true,poses,space)
      }
    }
  }
  return {add,finish}
}

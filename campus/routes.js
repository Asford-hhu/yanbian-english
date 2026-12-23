import layout from './plan.js?v=e7aa40dc'
const {paths,links,stairs,angle,radius}=layout
// The long sides of the north court join at the grass field. The south entrance stays open.
export const arc=(i,j)=>Array.from({length:Math.abs(i-j)+1},(_,k)=>{
 const a=(i+Math.sign(j-i)*k)*Math.PI/90
 return [1.64+42.645*Math.cos(a),178.782-42.645*Math.sin(a)]
})
export const north=[[-18,104.77],[-12.55,104.77],[-12.55,138.8],...arc(54,36),[14.42,138.3],[14.42,118.15],[26,118.15]]
// 走线、校对图和模型均取自同一份已确认平面。
export const gallery=paths.meal, staff=paths.staff, dorm=paths.dorm, teaching=paths.teach
export const entry=paths.entry, exit=paths.exit.slice(0,2)
export const hall=[...entry,[entry.at(-1)[0],exit[0][1]],...exit]
export const clock=[[gallery[3][0],gallery[3][1]],[-45.7778,5.6667],paths.square[0]]
export const front=(u,r=52.6)=>[(r+radius-54)*Math.cos(angle-u),(r+radius-54)*Math.sin(angle-u)]
export const arcade=(u,v,r=52.6)=>Array.from({length:31},(_,i)=>front(u+(v-u)*i/30,r))
export const stair=side=>{
 const [p,q]=stairs[side<0?0:1]
 const at=t=>p.map((v,i)=>v+t*(q[i]-v))
 return [at(-.15),p,q,at(1.13),front(0,49.5),front(0,58)]
}
export const west=stair(-1),east=stair(1)
export const upper=[...gallery,[gallery.at(-1)[0],48.42],[-30.6,48.42],front(0,58),...arcade(0,-.352,47.32),...west]
export const garden=[
 [-88.9,-22.8889],[-96.4444,-22.8889],[-96.4444,-20.86],[-107,-20.86],[-108.3,-17.73],
 [-112,-14.57],[-116.83,-12.62],[-123,-12.77],[-127.5,-15],[-130,-16.2],[-130,-27.6],
 [-136,-31.51],[-143,-31.44],[-146.46,-29.02],[-146.78,-28],[-150,-28]
]
export const route=[...paths.square,[16.72,51.22],[18.85,45.76],[35.92,34.4],[40.26,33.4],...links.CROSSN]
export const south=[...entry.slice(0,-1),links.EX[1],[50.8889,-46.5],[46.8889,-46.5],
 ...links.CROSSS.slice().reverse(),links.CROSS[1],[78.6667,-7.6667]]

export const bridgeA=[[36,118.15],[14.42,118.15],[14.42,138.21],...arc(36,28)]
export const bridgeB=[[49,143.4],[25.49,143.4],...arc(28,18)]
export const bridgeC=[[50,181.7],[44.3,181.7],...arc(0,15)]
export const terrace=[[47.55,118.15],[47.55,143.4],...bridgeB.slice(1),...arc(17,0),[44.3,181.7],[50,181.7]]
export const circuit=[[26,118.15],[47.55,118.15],[47.55,143.4],...bridgeB.slice(1,3),...arc(29,36),[14.42,138.21],[14.42,118.15],[26,118.15]]
export const fromGate=[...entry.slice(2),...hall.slice(entry.length)]
export const staffWay=[...gallery.slice(0,3),...staff.slice(1)]
export const gym=[...entry.slice(0,-1),...dorm.slice(1)]



// Left plaza stair to stage-side backstage landing, user-confirmed connection.
export const backstage=[[19.7,-30.8],[19.7,-35.46],[19.7,-37.22],[19.7,-38.42],[19.7,-39.88]]

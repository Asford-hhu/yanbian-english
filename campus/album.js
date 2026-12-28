const $=id=>document.getElementById(id)
const names=['钟楼与叠泉池','展演广场','生物园水岸','白柱长廊','行知楼','广场晚霞','庭院初灯','林荫校道','五常中庭','行健楼大堂','中庭廊下','中轴绿荫','东侧网球场','红砖小楼','运动剪影','小报告厅舞台','小报告厅座席','行健楼大厅']
const periods=['日间 · 俯瞰','日间 · 俯瞰','日间 · 步行','日间 · 步行','日间 · 远眺','日落 · 西望','入夜 · 庭院','日间 · 行雅楼旁','日间 · 天井','日间 · 体育墙','日间 · 阅览室前','日间 · 南门内','日间 · 行健楼东侧','日间 · 行健楼外','室内 · 运动墙','室内 · 后排望向讲台','室内 · 讲台侧回望','室内 · 高厅望向下厅']
const number=i=>String(i+1).padStart(2,'0')
const photoRev=i=>i<13?'7f76e64d':'v061-j05'
const album=$('album')
let current=0,origin=null
function show(i){
  current=(i+names.length)%names.length
  const id=number(current)
  $('still').src='./photos/'+id+'.jpg?rev='+photoRev(current)
  $('still').alt='清远市第一中学 · '+names[current]+'，三维静帧'
  $('photoName').textContent=names[current]
  $('period').textContent=periods[current]+' · 三维渲染'
  $('counter').textContent=id+' / '+number(names.length-1)
  const film=$('film')
  Array.from(film.children).forEach((b,k)=>b.setAttribute('aria-current',String(k===current)))
  requestAnimationFrame(()=>{
    const thumb=film.children[current]
    if(!album.open||!thumb)return
    const x=thumb.getBoundingClientRect().left-film.getBoundingClientRect().left
    if(x<0||x+thumb.offsetWidth>film.clientWidth)film.scrollLeft+=x+(thumb.offsetWidth-film.clientWidth)/2
  })
}
function toggle(button,panel,visible){
  $(panel).hidden=!visible
  $(button).setAttribute('aria-expanded',String(visible))
}
function closeMenus(){
  toggle('tools','options',false)
  toggle('guide','help',false)
}
for(const [button,panel] of [['tools','options'],['guide','help']]){
  $(button).onclick=()=>{
    const open=$(panel).hidden
    closeMenus()
    toggle(button,panel,open)
  }
}
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#tools,#options,#guide,#help'))closeMenus()
})
$('options').addEventListener('click',e=>{if(e.target.closest('button'))closeMenus()})
$('peek').onclick=()=>openAlbum()
$('photos').onclick=()=>openAlbum()
$('explore').disabled=true
$('explore').textContent='漫游载入中…'
$('close').onclick=()=>album.close()
$('previous').onclick=()=>show(current-1)
$('next').onclick=()=>show(current+1)
$('frame').addEventListener('touchstart',e=>origin=e.touches[0],{passive:true})
$('frame').addEventListener('touchend',e=>{
  if(!origin)return
  const dx=e.changedTouches[0].clientX-origin.clientX
  const dy=e.changedTouches[0].clientY-origin.clientY
  if(Math.abs(dx)>Math.max(42,Math.abs(dy)))show(current-Math.sign(dx))
  origin=null
},{passive:true})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')closeMenus()
  if(album.open){
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();show(current+(e.key==='ArrowRight'?1:-1))}
  }else if(e.code==='KeyP'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&e.target.tagName!=='SELECT')openAlbum()
})
export function openAlbum(){
  closeMenus()
  if(!$('film').children.length){
    names.forEach((label,i)=>{
      const b=document.createElement('button'),thumb=new Image()
      b.setAttribute('aria-label',label)
      b.title=label
      thumb.alt=''
      thumb.decoding='async'
      thumb.src='./photos/'+number(i)+'s.jpg?rev='+photoRev(i)
      b.append(thumb)
      b.onclick=()=>show(i)
      $('film').append(b)
    })
  }
  show(current)
  album.showModal()
  document.dispatchEvent(new Event('albumopen'))
}
export function selectPhoto(i){if(i>=0&&i<names.length)current=i}
export function connectAlbum(explore){
  $('explore').disabled=false
  $('explore').textContent='从这里漫游  ↗'
  $('explore').onclick=()=>{
    album.close()
    explore(current)
  }
}
import {treeLight} from './facade.js?rev=334d54e9c8'

// 附加六层灰度图。与原材料共用数组和 mipmap，远处不采样亚像素砖缝。
export function detailAtlas(ctx,texels,size,data){
  const start=size*size
  const write=layer=>{
    const p=ctx.getImageData(0,0,size,size).data
    for(let i=0;i<start;i++)texels[layer*start+i]=p[4*i]
  }
  let seed=81759
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const gray=v=>'rgb('+v+','+v+','+v+')'
  ctx.fillStyle='#292929'
  ctx.fillRect(0,0,size,size)
  const d=size/16
  for(let y=-2;y<16;y++)for(let x=-2;x<16;x++){
    const h=(x-y)&3
    if(h!==0&&h!==3)continue
    const a=(h===0?2:1)*d,b=(h===0?1:2)*d
    const v=150+Math.floor(67*rnd())
    ctx.fillStyle=gray(v-54)
    ctx.fillRect(d*x+1,d*y+1,a-2,b-2)
    ctx.fillStyle=gray(v)
    ctx.fillRect(d*x+1.7,d*y+1.7,a-3.7,b-3.7)
    ctx.fillStyle='#ffffff42'
    ctx.fillRect(d*x+1.5,d*y+1.5,a-3,1.1)
  }
  write(14)
  ctx.fillStyle='#000';ctx.fillRect(0,0,size,size)
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff'
  ctx.font='110px KaiTi, STKaiti, "Kaiti SC", FangSong, serif'
  for(const [line,words] of ['清正立身跬步致远','胸怀祖国放眼世界'].entries()){
    for(let i=0;i<8;i++){
      const x=64+128*(i%4),y=line*256+Math.floor(i/4)*128+64
      ctx.save();ctx.translate(x,y);ctx.rotate((rnd()-.5)*.09)
      if(!line){ctx.strokeStyle='#fff';ctx.lineWidth=1.85;ctx.strokeText(words[i],0,2,120)}
      ctx.fillText(words[i],0,2,120);ctx.restore()
    }
  }
  write(15)
  // 周期性多尺度色差，兼作岩层、草坪、石灰水痕与磨损的底纹。
  const sum=new Float32Array(start)
  const smooth=t=>t*t*(3-2*t)
  for(let n=4;n<=512;n*=2){
    const noise=Float32Array.from({length:n*n},()=>rnd()-.5)
    const amp=141*(n/4)**(-.38)
    for(let y=0;y<size;y++){
      const fy=y*n/size,j=fy|0,v=smooth(fy-j),a=j*n,b=((j+1)%n)*n
      for(let x=0;x<size;x++){
        const fx=x*n/size,i=fx|0,u=smooth(fx-i),k=(i+1)%n
        sum[y*size+x]+=amp*((noise[a+i]*(1-u)+noise[a+k]*u)*(1-v)+(noise[b+i]*(1-u)+noise[b+k]*u)*v)
      }
    }
  }
  for(let i=0;i<start;i++)texels[16*start+i]=Math.min(255,Math.max(0,128+sum[i]))
  ctx.fillStyle='#636363';ctx.fillRect(0,0,size,size)
  for(let i=0;i<32000;i++){
    const x=size*rnd(),y=size*rnd(),a=rnd()*6.283,h=2+6*rnd()
    ctx.fillStyle=gray(32+Math.floor(rnd()*194))
    ctx.beginPath();ctx.moveTo(x,y)
    ctx.lineTo(x+h*Math.cos(a),y+h*Math.sin(a))
    ctx.lineTo(x-1.7*Math.sin(a),y+1.7*Math.cos(a));ctx.fill()
  }
  write(17)
  // 俯看的短草纤维。明暗成对并跨接纹理边界，倾斜观察时自动使用较低频率。
  ctx.fillStyle='#6f6f6f';ctx.fillRect(0,0,size,size)
  for(let i=0;i<34500;i++){
    const x=rnd()*size,y=rnd()*size,theta=2.89*rnd()+.51*Math.sin(y*.07)
    const length=2.1+rnd()*9.1
    const u=length*Math.cos(theta),v=length*Math.sin(theta)
    ctx.fillStyle=gray(33+Math.floor(rnd()*196))
    for(const a of x<12?[x,x+size]:x>size-12?[x,x-size]:[x]){
      for(const b of y<12?[y,y+size]:y>size-12?[y,y-size]:[y]){
        ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(a+u,b+v)
        ctx.lineTo(a+.24*u-1.86*v/length,b+.24*v+1.86*u/length);ctx.fill()
      }
    }
  }
  write(18)
  treeLight(ctx,data,size)
  write(19)
}

export const finishHelpers=`
float patina8(vec2 p){return texture(atlas,vec3(p,16.)).r;}
float writing8(vec2 p,float line){
  vec2 q=vec2((mod(floor(p.x),4.)+fract(p.x))*.25,(floor(p.x/4.)+p.y)*.25+line*.5);
  // 字间留白。不让 UV 跳行影响笔画的 mip 层。
  float mark=textureGrad(atlas,vec3(q,15.),dFdx(p)*.25,dFdy(p)*.25).r;
  return p.x>=0.&&p.x<8.&&p.y>=0.&&p.y<1.?mark:0.;
}
vec3 slabs8(vec2 p,vec2 unit,vec3 stone,float blotch,out float lift){
  float line=straightGrid(p,unit,.0065);
  float tint=fleck(floor(p/unit))-.5;
  float noise=grit(p,157.)+.6*grit(p,62.);
  float etch=texture(atlas,vec3(p*.71,13.)).r;
  lift=.002*etch+.0007*noise-.005*line;
  return stone*(.71+.30*blotch+.29*etch+.22*tint+.39*noise)*(1.-line*.74);
}
vec3 brick8(vec2 p,vec3 clay,float blotch,out float lift){
  vec2 t=abs(p.x)<8.26&&abs(p.y+123.6)<3.63?p:mat2(.707107,.707107,-.707107,.707107)*p;
  float bond=texture(atlas,vec3(t/1.79,14.)).r;
  float salt=grit(p,104.)+.44*grit(p,44.);
  float moss=smoothstep(.536,.819,blotch);
  lift=.0065*smoothstep(.18,.63,bond)+.0011*salt;
  return mix(clay,vec3(.083,.065,.037),moss*.72)*(.08+1.94*bond*bond)*(.83+.28*blotch+.31*salt);
}
`

// 在原有日照、阴影、积水和积雪之前计算面层。坐标单位为米。
export const finishes=`
vec2 site=campusPoint.xy;
if(tex==2.&&style==13.&&campusPoint.z<.10&&n.z>.9){
  if(site.x>18.9&&site.x<83.&&site.y< -169.85&&site.y> -221.51)style=21.;
  if(site.x< -28.&&site.y< -122.&&site.y> -136.&&site.x> -69.)style=16.;
  if(site.x< -20.&&site.y< -136.)style=21.;
}
if(style==13.&&tex==3.&&site.y< -227.&&campusPoint.z>.081&&campusPoint.z<.085&&abs(site.x)<16.){
  // 原圆形地坪上的园艺图案，所有轮廓按图案的局部坐标着色。
  vec2 r=vec2(site.x,(site.y+260.)*.747);
  vec2 q=mat2(.927,-.375,.375,.927)*r;
  float angle=atan(q.y,q.x);
  float d=length(q)*(1.+.101*cos(3.*angle-.69));
  float tuft=texture(atlas,vec3(site*.82,17.)).r;
  float grainBed=patina8(site*.228);
  if(d<12.51){
    vec3 leaf=mix(vec3(.047,.091,.013),vec3(.155,.218,.033),grainBed);
    if(d>11.24)leaf=vec3(.236,.127,.082)*(1.-straightGrid(site,vec2(.205,.103),.007)*.48);
    else if(d>10.95)leaf=vec3(.286,.251,.203);
    else if(d>9.36)leaf=vec3(.11,.177,.022);
    else if(d>8.42)leaf=vec3(.052,.024,.026);
    float ring=abs(length(vec2(q.x*.94,q.y)) - 5.42);
    float curl=abs(length(q-vec2(-.36,.34))-3.51);
    float crest=min(ring,max(curl,.008-(q.y-.19*q.x)));
    crest=min(crest,abs(q.y-.23*q.x-1.48*cos(q.x*.72))+max(0.,abs(q.x)-3.3));
    leaf=mix(leaf,vec3(.185,.283,.044),1.-smoothstep(.21,.35,crest));
    leaf*=1.-.48*smoothstep(.28,.47,crest)*(1.-smoothstep(.48,.81,crest));
    diffuseColor.rgb=leaf*(.48+tuft*.82+grainBed*.37);
    heightM=.016*tuft;
  }else if(d<12.677)diffuseColor.rgb=vec3(.816,.838,.796);
}
if(tex==2.&&style==13.&&site.y< -125.76&&site.y> -131.5&&site.x< -74.&&site.x> -166.76&&campusPoint.z<.1){
  float strip=site.y-.0194*site.x+124.60;
  if(strip> -1.996){
    float blade=texture(atlas,vec3(site*.689,17.)).r;
    diffuseColor.rgb=vec3(.069,.115,.026)*(.53+.69*patina8(site*.24)+blade*.67);
    heightM=.009*blade;
  }else style=16.;
}
if(tex==4.&&campusPoint.y< -97.&&campusPoint.z<.28){
  float patchValue=patina8(site*.067);
  float tufts=texture(atlas,vec3(site*.73,17.)).r;
  float dry=smoothstep(.635,.875,.7*patchValue+.3*patina8(site*.51));
  diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.69,.76,.60),vec3(.217,.148,.063),dry*.65);
  diffuseColor.rgb*=(.628+.65*patchValue)*(.32+1.51*tufts)*(.75+.49*patina8(site*1.39)+.34*grit(site,52.));
  heightM+=.009*tufts;
}
if((style==16.||style==17.||style==18.||style==21.||style==22.) && n.z>.82){
  vec2 p=site;
  float blotch=patina8(p*.143)*.74+patina8(p*.78)*.26;
  vec3 pink=vec3(.429,.369,.339);
  vec3 grey=vec3(.24,.255,.256);
  if(style==16.&&p.y> -119.99){
    diffuseColor.rgb=slabs8(p,vec2(.63,.411),pink,blotch,heightM);
  }else if(style==16.){
    diffuseColor.rgb=brick8(p,vec3(.296,.218,.129),blotch,heightM);
  }else if(style==17.){
    // 行修楼前，内圈黄褐色人字砖，灰石压边、浅粉花岗岩。
    vec2 k=abs(p-vec2(0.,-123.6));
    if(k.x<5.96&&k.y<1.756){
      diffuseColor.rgb=brick8(p,vec3(.278,.237,.152),blotch,heightM);
    }else{
      bool trim=k.x<6.58&&k.y<2.36||k.x>7.96||k.y>3.61;
      diffuseColor.rgb=slabs8(p+vec2(.01,.06),vec2(.61,.389),trim?grey:pink,blotch,heightM);
      diffuseColor.rgb*=1.-.39*smoothstep(.55,.9,blotch);
      if(abs(k.y-3.17)<.059&&(p.y< -123.6||fract(p.x*1.1)<.78))diffuseColor.rgb=vec3(.84,.84,.78);
    }
  }else if(style==18.){
    // 景石前端与小径交界。
    float x=abs(p.x-1.36*clamp((-p.y-205.0)/3.55,0.,1.));
    if(x<5.98&&p.y< -214.36){
      diffuseColor.rgb=slabs8(p,vec2(.52,.37),pink,blotch,heightM);
      if(p.y< -215.59)diffuseColor.rgb*=1.-straightGrid(p,vec2(.105,4.),.006)*.64;
    }else if(x<mix(7.21,5.98,smoothstep(205.0,209.,-p.y))){
      float blade=texture(atlas,vec3(p*.94,18.)).r;
      float grass=texture(atlas,vec3(p*.32,4.)).r;
      float thin=smoothstep(.68,.974,blotch+.25*smoothstep(5.27,6.,x)+.116*smoothstep(213.9,214.4,-p.y)+.21*(blade-.41));
      diffuseColor.rgb=mix(vec3(.058,.102,.016),vec3(.214,.128,.052),thin)*(.025+1.39*blade+.91*grass)*(.61+.81*patina8(p*.087));
      heightM=.003*blade+.002*grass;
    }else diffuseColor.rgb=brick8(p,vec3(.295,.213,.113),blotch,heightM);
  }else if(style==21.){
    float level;
    float joint=courses(p.yx,vec2(.212,.107),.007,level);
    float dirt=smoothstep(.546,.833,blotch+.07*patina8(p*.81));
    vec3 red=vec3(.303,.126,.081);
    diffuseColor.rgb=red*(.79+.37*grain+.53*level+.22*grit(p,92.))*(1.-.71*dirt)*(1.-.65*joint);
    heightM=.003*grain-.005*joint;
    if(p.x>15.&&abs(fract((p.y+1.55)/4.24)-.5)<.069){
      diffuseColor.rgb=slabs8(p,vec2(.605,.39),pink,blotch,heightM)*(1.-.52*dirt);
    }
  }else{
    diffuseColor.rgb=slabs8(p,vec2(.52,.365),pink,blotch,heightM);
  }
}else if(style==19.){
  // 浅灰石英与黄褐氧化带沿裂隙分布，随不规则石面起伏。
  vec2 st=vec2(site.x+.37*(site.y+209.),campusPoint.z-.42*site.x+.12*site.y);
  float coarse=patina8(st*vec2(.125,.195));
  float mid=patina8(st*vec2(.34,.71));
  float fine=patina8(st*vec2(2.93,4.61));
  float bed=coarse+.28*(mid-.5)+.093*(fine-.5);
  float fissure=(1.-smoothstep(.003,.021,abs(coarse+.09*mid-.526)))*smoothstep(.46,.71,mid);
  float iron=smoothstep(.41,.76,bed);
  float mineral=grit(uv,105.)+.6*grit(uv,27.);
  vec3 clay=mix(vec3(.253,.259,.275),vec3(.388,.263,.134),iron);
  clay=mix(clay,vec3(.498,.432,.339),smoothstep(.54,.72,mid)*.77);
  diffuseColor.rgb=clay*(.57+.18*grain+.32*fine+.18*mineral)*(1.-.36*fissure);
  float x=(site.x-1.36)/.602+4.;
  float gap=step(.18,abs(x-4.));
  if(x<4.)x+=.18;else x-=.18;
  float etch=writing8(vec2(x,(1.85-campusPoint.z)/.681),0.)*step(site.y,-209.37)*gap;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.438,.019,.009)*(.68+.51*fine),etch);
  diffuseColor.rgb*=.47+.53*smoothstep(.08,.69,campusPoint.z);
  heightM=.006*coarse+.0013*mid+.00064*fine+.001*grain-.0013*fissure-.001*etch;
}else if(style==20.){
  vec2 p=vec2(-site.x/1.27+4.,(2.34-campusPoint.z)/1.26);
  float gap=step(.25,abs(p.x-4.));
  if(p.x<4.)p.x+=.25;else p.x-=.25;
  if(gap>0.&&p.x>0.&&p.x<8.&&p.y>0.&&p.y<1.){
    float frame=straightGrid(p,vec2(1.),.038);
    vec3 plaque=vec3(.46,.353,.253)*(.83+.21*grain);
    plaque=mix(plaque,vec3(.047,.185,.355),writing8(p,1.));
    diffuseColor.rgb=mix(plaque,diffuseColor.rgb,frame);
    heightM=.006*(1.-frame);
  }else if(abs(site.x)<5.37&&campusPoint.z<.996&&campusPoint.z>.74)
    diffuseColor.rgb=vec3(.38,.319,.251)*(.83+.23*grain);
}else if(style==25.){
  // 保留既有网片和栏杆尺寸，只调整深绿烤漆及下沿水印。
  float enamel=patina8(uv*vec2(.43,1.19));
  diffuseColor.rgb*=vec3(.792,1.02,.926)*(.73+.48*enamel);
  diffuseColor.rgb*=.61+.39*smoothstep(.04,.59,campusPoint.z);
  heightM=.00044*enamel;
}else if(style==24.){
  float stain=patina8(uv*vec2(.53,1.98));
  diffuseColor.rgb*=.48+.58*stain+.4*grit(uv,89.);
  diffuseColor.rgb*=.65+.35*smoothstep(.02,.147,campusPoint.z);
  heightM+=.002*grain;
}else if(tex==3.&&style==13.&&site.y< -97.&&campusPoint.z<.22){
  float mottled=patina8(site*.092);
  float freckle=patina8(site*.63);
  float wear=smoothstep(.58,.855,.68*mottled+.32*freckle);
  diffuseColor.rgb*=vec3(.98,1.,1.06)*(.90+.22*freckle+.43*grit(uv,198.))*(1.-.24*wear);
}else if(tex==12.&&style==0.&&site.y< -100.&&campusPoint.z<.16){
  diffuseColor.rgb*=.71+.48*patina8(site*vec2(.061,.13));
  if(site.x< -78.&&site.x> -159.&&(site.y> -171.61||site.y< -275.6)){
    diffuseColor.rgb=vec3(.224,.064,.043)*(.59+.54*grain+.26*patina8(site*.18));
  }
}else if(tex==11.&&style==0.&&n.z<.1&&site.y< -98.&&campusPoint.z<5.43){
  float seam=straightGrid(uv,vec2(1.07,.542),.008);
  diffuseColor.rgb*=.91+.13*patina8(uv*.36)-.52*seam;
  diffuseColor.rgb*=.71+.29*smoothstep(.02,.52,campusPoint.z);
  heightM=.001*grain-.007*seam;
}
`

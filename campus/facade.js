// 陶砖、瓦垄、外窗共用原有标准材质，凹凸以米为单位。远处分辨不出的缝和砂粒逐渐消失。
export const clayFace=`
  float fired;
  vec2 p=uv;
  // 砂浆边缘轻微蚀损，强度随像素覆盖率衰减。
  p+=.00115*(vec2(grain,patina8(uv*4.)*2.)-1.);
  float pores=textureGrad(atlas,vec3(p*vec2(2.7,5.3),16.),uvDx*vec2(2.7,5.3),uvDy*vec2(2.7,5.3)).r;
  float flecks=grit(p,183.);
  float stain=patina8(p*vec2(.55,.128));
  float width=.0047+.0015*(pores-.5);
  float joint=courses(p,vec2(.232,.062),width,fired);
  vec2 tile=p/vec2(.232,.062);
  tile.x+=.5*mod(floor(tile.y),2.);
  vec2 d=(.5-abs(fract(tile)-.5))*vec2(.232,.062);
  float fade=1.-smoothstep(.004,.029,max(length(uvDx),length(uvDy)));
  float shoulder=fade*(1.-smoothstep(.0016,.0071,min(d.x,d.y)));
  float salt=smoothstep(.62,.92,stain*.69+.31*pores);
  float scale=.90+.16*stain+.224*fired+.199*(pores-.5)+.159*flecks;
  vec3 clay=diffuseColor.rgb*vec3(1.+.053*fired,1.05-.098*fired,1.09-.12*fired)*scale;
  clay=mix(clay,vec3(.52,.367,.29),.107*salt);
  clay*=1.-.12*shoulder;
  vec3 lime=vec3(.335,.282,.231)*(.69+.32*pores+.13*flecks);
  diffuseColor.rgb=mix(clay,lime,.82*joint);
  heightM=.00093*grain+.00072*pores+.00048*flecks-.00144*joint-.00114*shoulder+.00051*fired;
  roughDelta=.09+.108*fired+.16*(pores-.5)+.172*joint+.058*salt;
`

export const tileFace=`
  vec2 p=n.x>n.y?campusPoint.yx:campusPoint.xy;
  vec2 tile=p/vec2(.35,.306);
  vec2 aa=1.-smoothstep(vec2(.22),vec2(.82),fwidth(tile));
  float crest=.5+.5*cos(6.2831853*tile.x);
  float ridge=crest*crest*(.46+.54*crest)*aa.x;
  float lip=aa.y*smoothstep(.405,.497,abs(fract(tile.y)-.5));
  float weathered=patina8(p*vec2(.62,.25));
  float tone=(fleck(floor(tile+vec2(.5,0.)))-.5)*aa.x*aa.y;
  float glaze=smoothstep(.37,.79,weathered+.12*tone);
  diffuseColor.rgb*=vec3(.86,.884,.934)*(.91+.14*ridge+.174*tone+.15*weathered-.26*lip);
  heightM=.0171*ridge-.0038*lip+.0012*grain+.00079*tone;
  roughDelta=.033+.107*tone+.142*lip-.106*glaze+.083*(1.-crest)*aa.x;
`

// 从既有植被的冠幅和高度烘一层低频遮光，供窗面取反射方向的林冠色。只在加载时执行。
export function treeLight(ctx,data,size){
  ctx.save()
  ctx.fillStyle='#000'
  ctx.fillRect(0,0,size,size)
  ctx.setTransform(size/512,0,0,size/512,size/2,size/2)
  ctx.globalCompositeOperation='lighten'
  for(const [key,,,,poses] of data.meshes){
    const crown=key==='QY_DETAIL|树冠'
    if(!crown&&!(key.startsWith('VEG|tree|')&&key.endsWith('|far')))continue
    for(const m of poses){
      const x=m[12]+(crown?0:(m[0]+m[4])*.5),y=m[13]+(crown?0:(m[1]+m[5])*.5)
      const r=Math.hypot(m[0],m[1])*(crown?4.23:.79)
      const top=m[14]+m[10]*(crown?3.31:1.21)
      if(r<.38||top<1.8)continue
      const g=ctx.createRadialGradient(x,y,0,x,y,r)
      const v=Math.min(255,Math.round(top*12))
      g.addColorStop(0,'rgb('+v+',0,0)')
      g.addColorStop(.67,'rgb('+Math.round(v*.87)+',0,0)')
      g.addColorStop(1,'#000')
      ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r)
    }
  }
  ctx.restore()
}

export const glassLight=`
    float face=clamp(abs(dot(viewRay,wnormal)),0.,1.);
    float grazing=pow(1.-face,4.);
    float dust=textureLod(atlas,vec3(uv*vec2(.57,.15),16.),1.7).r;
    float canopy=0.;
    if(ray.z<.62&&campusPoint.z<24.){
      for(int i=0;i<4;i++){
        float dist=8.+float(i)*(7.+1.51*float(i));
        vec3 q=campusPoint+dist*ray;
        float h=textureLod(atlas,vec3(.5+q.xy/512.,19.),.24).r*21.25;
        float veil=smoothstep(.52,2.,h)*smoothstep(-.89,1.13,h-q.z)*smoothstep(.1,1.7,q.z);
        canopy=max(canopy,veil);
      }
    }
    vec3 sheen=sky*vec3(.68,.816,.87);
    vec3 grove=mix(vec3(.039,.074,.04),vec3(.39,.5,.54),snowDepth*.66);
    sheen=mix(sheen,grove*(.45+.68*dust)*(1.-.9*night),canopy*.75);
    float scatter=.012+.071*smoothstep(.54,.92,dust);
    sheen+=scatter*vec3(.73,.81,.83)*(1.-night);
    if(style==1.){
      float tinted=step(diffuseColor.r,.046);
      float spec=.095+.72*grazing+.032*(1.-face);
      float base=opacity+.3*tinted;
      diffuseColor.a=clamp(base+(1.-base)*spec,.24,.938);
      outgoingLight*=mix(vec3(.91,.97,.99),vec3(.43,.69,.91),tinted);
      outgoingLight=mix(outgoingLight,sheen,clamp(spec/diffuseColor.a,.11,.95));
    }else outgoingLight=mix(outgoingLight,sheen,.163+.58*grazing);
`

// 玻璃不采样砖墙纹理，复用两个空闲材料分量传入距原窗框下沿的高度。
export function markSills(panes,positions,tags){
  for(let j=0;j<panes.length;j+=3){
    const a=panes[j],b=panes[j+1],c=panes[j+2]
    const za=positions[a*3+2],zb=positions[b*3+2],zc=positions[c*3+2]
    const lo=Math.min(za,zb,zc),h=Math.max(za,zb,zc)-lo
    if(h<.16)continue
    for(const i of [a,b,c]){
      tags[4*i+1]=positions[3*i+2]-lo
      tags[4*i+2]=1
    }
  }
}

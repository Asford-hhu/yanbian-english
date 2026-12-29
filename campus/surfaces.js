import {envelopeHelpers,facadeLight} from './envelope.js?rev=7b50745373'
import {moveLeaves} from './breeze.js?rev=1202cc92bd'
import {clayFace,tileFace,glassLight} from './facade.js?rev=334d54e9c8'
import {relief} from './patina.js?rev=393dc7792b'
import {finishHelpers,finishes} from './finishes.js?rev=baf26a5c25'
import {coverCode,rainWaves,weatherFinish,wetLight} from './weather.js?rev=d1581b366f'
import * as T from './three.module.js'
import {mirrorCode,waterLight} from './reflections.js?rev=4f7a50e6e6'

const tones={
  brick:'b45142',oldred:'a4463a',tile:'af4c3d',cherry:'b45246',cinnabar:'b1513e',coral:'ba5c4e',
  field:'295b2a',field2:'648a33',track:'914536',running:'d07a6a',tennis:'739a75',bluecourt:'354bbe',sideline:'d04a3f',
  roof:'384d61',slate:'3a5165',tileedge:'37495b',dome:'c0c6c9',trunk:'584536',bough:'62503f',
  window:'162d37',darkglass:'152c34',glass2:'1a3845',blueglass:'204357',shade:'192c36',frame:'24303d',
  leaf0:'628036',leaf1:'355024',leaf2:'4f6a26',leaf3:'829939',leaf4:'2a4720',leaf5:'6e8326',leaf6:'405f29',
  grass:'607437',hedge:'375727',green:'456027',shrub:'50632a',azalea:'8b2350',lily:'587a2f',
  courtpave:'8d6651',hall_chestnut_units:'79513f',paver:'935e48',granite:'b7afa0',asphalt:'73777b',
  limestone:'c4bdae',white:'e8e5dc',stone:'8a887f',vr_garden_olive_water:'506327',water:'294c49'
}
export function paletteOf(data){
  return Object.entries(data.palette).map(([key,[hex,t,scale,k,r,m,style]])=>{
    const c=new T.Color('#'+(tones[key]||hex))
    if(/^ridge[0-2]$/.test(key))style=43+Number(key.at(-1))
    if(key==='tileedge')style=26
    if(key==='frame'||key==='oldframe')style=27
    if(key==='white'||key==='ecru'||key==='stucco')style=28
    if(key==='coral'){t=1;scale=1.82;k=.28}
    return [...c.toArray(),t,scale,k,style,r,m]
  })
}

// Z 轴向上。使用实例变换后的米制坐标，避免树冠和窗格的明暗完全重复。
const varying=`
varying vec4 tag;
varying vec3 gridPos, campusPoint, finish;
`
const air=`
uniform sampler2D cloudMap;
uniform vec3 cloudTint,sunDir;
uniform float azimuth,skyMode;
vec3 skyAt(vec3 ray){
  float lon=atan(-ray.y,-ray.x)/6.2831853-azimuth;
  float lat=.059+asin(clamp(ray.z,0.,1.))*.5988;
  // 经度跨越 ±π 时，自动计算的纹理层级会跳到最小一层，画出一条竖缝。
  vec3 sky=textureLod(cloudMap,vec2(lon,lat),0.).rgb;
  float h=max(0.,ray.z);
  if(skyMode==1.){
    float distanceSun=length(ray-sunDir);
    float cloud=clamp(dot(sky,vec3(.29,.57,.14)),0.,1.);
    float haze=exp(-h*6.3);
    vec3 zenith=mix(vec3(.032,.102,.315),vec3(.50,.39,.59),smoothstep(.1,.81,cloud));
    vec3 glow=mix(vec3(.43,.28,.41),vec3(1.12,.32,.176),exp(-distanceSun*1.97));
    zenith=mix(zenith,vec3(.93,.27,.38),.77*exp(-14.*abs(h-.14))*smoothstep(.22,.83,cloud));
    sky=mix(zenith,glow,haze)+vec3(.77,.24,.08)*exp(-6.3*distanceSun);
  }else{
    sky=sky*cloudTint;
    sky=mix(sky,sky/(.63+sky*.72),.52);
    if(skyMode==0.){
      float veil=exp(-h*7.);
      sky=sky*vec3(.88,1.039,1.24)+vec3(.025,.076,.143);
      sky=mix(sky,vec3(.77,.83,.88),.31*veil);
    }
    if(skyMode>=3.){
      vec3 haze=skyMode==4.?vec3(.753,.831,.905):vec3(.332,.429,.497);
      sky=mix(sky,haze,.974*exp(-h*5.14));
    }
    if(skyMode==2.)sky*=mix(vec3(.88,.94,1.),vec3(.29,.36,.52),smoothstep(.0,.72,h));
  }
  return sky;
}
vec3 outside(vec3 ray){
  return skyAt(ray)*mix(.13,1.,smoothstep(-.36,.24,ray.z));
}
`
export function skyMaterial(uniforms){
  return new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 skyRay;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        skyRay=p.xyz-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:air+`
      varying vec3 skyRay;
      void main(){
        gl_FragColor=vec4(skyAt(normalize(skyRay)),1.);
        #include <colorspace_fragment>
      }`
  })
}

const shared=air+`
uniform sampler2D paverField,paverBand,paverHall,paverNeck,contact,lightField,reflectionTex;
uniform highp sampler2DArray atlas;
uniform float night,snow,rain,clockT,reflectionZ;
uniform mat4 reflectionVP;
${mirrorCode}
${coverCode}
${rainWaves}
float fleck(vec2 p){
  vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}

// 对齐物理砖宽、灰缝与点状骨料。超过像素分辨率后淡出，防止远景跳纹。
float wearField(vec2 p){
  vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(fleck(i),fleck(i+vec2(1.,0.)),f.x),mix(fleck(i+vec2(0.,1.)),fleck(i+1.),f.x),f.y);
}
float straightGrid(vec2 p,vec2 size,float gap){
  vec2 t=p/size,w=max(fwidth(t),vec2(.0001));
  vec2 edge=.5-abs(fract(t)-.5),g=.5*gap/size;
  vec2 line=(1.-smoothstep(max(vec2(0.),g-w*.51),g+w*.51,edge))*min(vec2(1.),1.88*g/w);
  line*=1.-smoothstep(vec2(.35),vec2(.96),w);
  return max(line.x,line.y);
}
float grit(vec2 p,float frequency){
  float fade=1.-smoothstep(.26,1.45,length(fwidth(p))*frequency);
  return (fleck(floor(p*frequency))-.5)*fade;
}
float courses(vec2 p,vec2 dims,float gap,out float patina){
  vec2 tile=p/dims;
  vec2 aa=max(fwidth(tile),vec2(.0001));
  tile.x+=.5*mod(floor(tile.y),2.);
  vec2 edge=.5-abs(fract(tile)-.5);
  vec2 halfGap=.5*gap/dims;
  vec2 mortar=1.-smoothstep(max(vec2(0.),halfGap-aa*.51),halfGap+aa*.51,edge);
  mortar*=min(vec2(1.),.88*gap/dims/aa)*(1.-smoothstep(vec2(.29),vec2(.98),aa));
  patina=(fleck(floor(tile))-.5)*(1.-smoothstep(.29,1.,max(aa.x,aa.y)));
  return max(mortar.x,mortar.y);
}
${finishHelpers}
#ifndef QY_FOLIAGE
${envelopeHelpers}
#endif
`

const surface=`
#include <color_fragment>
vec3 front=normalize(cross(dFdx(campusPoint),dFdy(campusPoint)));
vec3 n=abs(front);
vec3 viewRay=normalize(cameraPosition-campusPoint);
float style=round(tag.w), tex=round(tag.x);
float grain=1.,heightM=0.,moisture=0.,roomShade=1.;
vec2 uv=n.z>max(n.x,n.y)?campusPoint.xy:(n.y>n.x?campusPoint.xz:campusPoint.yz);
vec2 uvDx=dFdx(uv),uvDy=dFdy(uv);
if(style>=30. && style<=32.){
  vec2 squareUV=gridPos.xy/tag.y;
  grain=1.9*(style==30.?texture2D(paverField,squareUV).r:(style==31.?texture2D(paverBand,squareUV).r:texture2D(paverHall,squareUV).r));
  diffuseColor.rgb*=mix(1.,grain,.66);
}else if(tex>-.5){
  // 砖缝单独计算，裁掉照片里重复的砌筑纹。只取原色的小尺度颗粒。
  float density=tex==1.?5.3:1./tag.y;
  grain=textureGrad(atlas,vec3(uv*density,tex==1.?11.:tex),uvDx*density,uvDy*density).r*2.318;
  float amount=tex==1.?.245:tex==9.?.32:tag.z*.79;
  diffuseColor.rgb*=mix(1.,clamp(grain,.48,1.58),amount);
  if(tex==4. || tex==12.){
    float patchTone=texture(atlas,vec3(uv*.161,12.)).r;
    diffuseColor.rgb*=.71+.67*patchTone;
  }
}
#ifndef QY_FOLIAGE
   if(style==33.){float fade=1.-smoothstep(-85.285281041,-84.384461598,dot(gridPos.xy,vec2(0.998755528,-0.049873792)));vec3 finish=vec3(0.219526200,0.201556254,0.162029376)*texture2D(paverNeck,gridPos.xy/2.15).r*1.9;diffuseColor.rgb=mix(diffuseColor.rgb,finish,fade);}
// 11 号面已在网格解包时剔除，让显卡尽早跳过被遮挡的像素。
   if(style==15. && n.z>.9){
    vec2 p=campusPoint.xy;
    vec2 tile=gridPos.xy/.6;
    vec2 aa=max(fwidth(tile),vec2(.0002));
    vec2 seam=abs(fract(tile+.5)-.5);
    vec2 lines=1.-smoothstep(vec2(.003),vec2(.003)+aa,seam);
    lines*=min(vec2(1.),.009/aa);
    diffuseColor.rgb*=1.-.23*max(lines.x,lines.y);
    if(campusPoint.z<1.){
     float shade=texture2D(contact,(p+vec2(134.,14.))/128.).r;
     float edge=p.y<20.?abs(p.y-4.92)/12.85:0.;
     float bounce=pow(clamp(edge,0.,1.),3.)*(1.-night);
     diffuseColor.rgb*=shade;
     totalEmissiveRadiance+=diffuseColor.rgb*(.046+.52*bounce);
    }
   }
   if(style==37.){
    vec2 panel=gridPos.xz/vec2(1.08,.72)+vec2(.17,.29);
    vec2 fracp=fract(panel);
    float edge=min(min(fracp.x,1.-fracp.x),min(fracp.y,1.-fracp.y));
    float aa=clamp(max(fwidth(panel.x),fwidth(panel.y))*.42,.001,.045);
    float joined=smoothstep(max(0.,.005-aa),.018+aa,edge);
    float tint=.968+.064*fract(sin(dot(floor(panel),vec2(17.17,91.37)))*4375.319);
    diffuseColor.rgb*=mix(.55,tint,joined);
   }
   if(style==34.){
    float b=0.79+0.21*smoothstep(.004,.048,min(fract(gridPos.x*15.),1.-fract(gridPos.x*15.)));
    float c=0.79+0.21*smoothstep(.004,.048,min(fract(gridPos.y*15.),1.-fract(gridPos.y*15.)));
    float fiber=.92+.07*sin(gridPos.x*87.+gridPos.y*74.+gridPos.z*1.8)+.012*sin(gridPos.x*163.+gridPos.y*117.+gridPos.z*2.6);
    diffuseColor.rgb*=mix(c,b,step(n.y,n.x))*fiber;
   }
   if(style==36.){
    float b=fract(gridPos.y*7.2);
    float seam=.60+.40*smoothstep(.004,.044,min(b,1.-b));
    float plank=.94+.06*fract(sin(floor(gridPos.y*7.2)*43.37)*3459.19);
    diffuseColor.rgb*=seam*plank;
   }

float roughDelta=0.;
if(tex==1. && n.z<.36){
${clayFace}
}else if(tex==9. || style==32.){
  float stain;
  float joint=courses(uv,vec2(.214,.107),.006,stain);
  // 与 Blender 同一组带宽。直接对既有铺地着色，避免远景相差 1.8 毫米的两层表面闪烁。
  vec2 p=campusPoint.xy;
  if(tex==9. && n.z>.97 && p.y>=-24.5 && p.y<32. && abs(p.x)<25. && abs(campusPoint.z-.078)<.003){
    float d=length(vec2(p.x,max(0.,p.y-7.)));
    if((d>11.28&&d<12.34)||(d>15.38&&d<17.24)||(d>19.72&&d<21.28)||(d>23.12&&d<24.63))
      diffuseColor.rgb=vec3(.217,.203,.164)*(.81+.19*grain);
  }
  diffuseColor.rgb*=(1.+.24*stain)*(1.-.44*joint);
  heightM=.0018*grain-.0047*joint;
}else if(tex==5. && n.z>.50){
${tileFace}
}else if((tex==2.||tex==11.||tex==0.||tex==3.)&&style!=15.){
  heightM=(tex==0.?.0016:.0042)*grain;
}

if(tex==3.&&style==13.){
  float chip=grit(uv,141.)+.49*grit(uv,47.);
  float worn=wearField(uv*.56);
  diffuseColor.rgb*=.88+.21*worn+.65*chip;
  heightM+=.0028*chip;
}else if(style==46.){
  float stain;
  float joint=courses(uv,vec2(.235,.113),.009,stain);
  float damp=smoothstep(.4,.82,.73*wearField(uv*1.56)+.27*wearField(uv*5.4));
  float grainQ=grit(uv,93.);
  diffuseColor.rgb*=(.97+.92*stain+.25*grainQ)*(1.-joint*.62);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.034,.041,.022),damp*.61);
  heightM=.0038*grain-.007*joint+.002*grainQ;
  moisture=.12*damp;
}else if(style==47.){
  float stoneQ=grit(uv,118.)+.54*grit(uv,32.);
  float grime=wearField(uv*1.64);
  diffuseColor.rgb*=.81+.29*grime+.37*stoneQ;
  heightM=.0037*grain+.0022*stoneQ;
}else if(style==48.){
  vec2 origin=campusPoint.y< -84.?vec2(2.6,-85.91):campusPoint.y< -79.?vec2(-3.76,-82.1):campusPoint.y< -73.?vec2(4.73,-75.64):campusPoint.x<0.?vec2(-2.15,-69.41):vec2(3.72,-69.8);
  vec2 p=campusPoint.xy-origin;
  float r=length(p),bin=floor(r/.044);
  float count=max(3.,floor((bin+.5)*9.277+.5));
  vec2 t=vec2(atan(p.y,p.x)*count/6.283185+mod(bin,2.)*.5,r/.044);
  float aa=clamp(length(fwidth(p))/.031,.02,1.);
  float tone=fleck(floor(t));
  vec2 center=vec2(.417+.17*tone,.417+.17*fleck(floor(t)+1.));
  float stoneQ=1.-smoothstep(.371-aa*.17,.531+aa*.23,length((fract(t)-center)*vec2(1.,.95)));
  vec3 shade=mix(diffuseColor.rgb,vec3(.43,.39,.32),.13+.57*step(.82,tone));
  vec3 pebbles=mix(vec3(.043,.047,.038),shade*(.71+.55*tone),stoneQ);
  diffuseColor.rgb=mix(pebbles,diffuseColor.rgb*.79,aa);
  heightM=stoneQ*.006*(1.-aa);
}else if(style==49.||style==50.||style==52.||style==54.){
  vec2 dims=(style==54.)?vec2(.199,.098):(style==52.?vec2(.603):vec2(.80));
  float joint=straightGrid(uv,dims,style==52.?.0036:.0024);
  float level=fleck(floor(uv/dims));
  diffuseColor.rgb*=(.961+.072*level)*(1.-.44*joint);
  heightM=-.0026*joint+.00021*grain;
}else if(style==51.){
  float chip=grit(uv,186.)+.66*grit(uv,72.)+.23*grit(uv,38.);
  diffuseColor.rgb*=1.+chip*.94;
  heightM=.0007*chip;
}else if(style==53.){
  float vein=wearField(uv*vec2(8.,1.27));
  diffuseColor.rgb*=.61+.72*vein;
  heightM=.016*grain+.012*vein;
}else if(style==55.){
  vec2 woodUV=vec2(gridPos.x+gridPos.y,gridPos.z);
  float fibers=wearField(woodUV*vec2(46.7,2.8));
  diffuseColor.rgb*=.704+.571*fibers;
  heightM=.0019*fibers;
}else if(style>=56. && style<=64.){
  // 座椅、地毯与银帘的纹理用局部面坐标。颜色和粗糙度与静帧共用材质表。
  if(style==56. || style==59. || style==60. || style==63.){
    float nap=grit(uv,174.);
    diffuseColor.rgb*=.98+.2*nap;
    if(style==56.){
      float rim=pow(1.-min(1.,abs(dot(front,viewRay))),2.);
      diffuseColor.rgb*=.86+.27*max(0.,front.z)+.19*rim;
      diffuseColor.rgb+=vec3(.015,.002,.003)*rim;
    }
    if(style==59.)diffuseColor.rgb*=.89+.17*wearField(uv*5.1);
    if(style==60.)diffuseColor.rgb*=.80+.32*n.x;
    heightM=(style==59.?.0012:.00042)*nap;
  }else if(style==58. || style==61. || style==62.){
    vec2 axis=n.z>.7?uv.yx:uv;
    float wood=wearField(axis*vec2(38.,2.7));
    diffuseColor.rgb*=.82+.32*wood;
    if(style==62.){
      float seam=straightGrid(axis,vec2(.038,9.5),.0035);
      diffuseColor.rgb*=1.-.67*seam;
      heightM=-.0016*seam;
    }
  }else if(style==64.){
    diffuseColor.rgb*=.67+.28*smoothstep(2.,6.5,campusPoint.z);
  }
}
${finishes}
${relief}
// 限定在室内范围，反弹光保持柔和，靠近墙脚、前后排接缝处逐渐变暗。
if(campusPoint.x>=34. && campusPoint.x<64. && campusPoint.y< -134.8){
  vec3 p=campusPoint;
  if(p.x<50.94 && p.y>=-176.74 && p.y< -153.2 && p.z<8.19 && p.z>.08){
    float h=p.z-.17-.822*clamp((-p.y-158.61)/12.72,0.,1.);
    float base=smoothstep(.02,.71,h);
    float wallDist=min(min(p.x-34.11,50.55-p.x),min(p.y+176.67,-153.33-p.y));
    float corners=smoothstep(-.05,1.22,wallDist);
    float edgeAO=n.z>.62?corners:base*smoothstep(-.035,.84,7.79-p.z);
    roomShade=.61+.21*edgeAO;
    float bounce=.10+.155*base+.078*max(0.,front.z);
    if(style==56.||style==57.){
      float cushion=smoothstep(.23,1.05,gridPos.z);
      roomShade*=.60+.59*cushion;
      bounce*=.52+.46*cushion;
    }
    if(style==60.)roomShade*=.81+.24*base;
    if(style==61.||style==62.||style==63.){
      float along=n.x>.5?p.y+155.1:p.x-42.39;
      float lamps=.52+.48*cos(along*3.465);
      bounce+=smoothstep(5.24,7.34,p.z)*lamps*.42;
    }
    if(style==64.)bounce=.055;
    if(style==59.){
      float aisle=abs(abs(p.x-42.391)-3.95);
      float lane=1.-smoothstep(.16,.71,aisle);
      float row=smoothstep(.21,.50,abs(fract((-p.y-159.138)/1.06+.5)-.5));
      float openArea=max(lane,max(step(-158.21,p.y),step(p.y,-173.39)));
      roomShade*=mix(.39+.33*row,.97,openArea);
      bounce=.044+.139*openArea;
    }
    totalEmissiveRadiance+=diffuseColor.rgb*vec3(.97,.977,1.)*bounce;
  }else if(p.z>.106 && p.z<5.65 && p.x>=40. && p.x<59.35 && p.y< -143.12 && p.x+p.y> -140.59 && (p.y< -176.74 || p.x>=50.94)){
    float floorLevel=.17+.822*clamp((-p.y-158.525)/2.13,0.,1.);
    float wash=(.5+.5*cos(2.216*(p.y+167.26)))*smoothstep(2.1,5.26,p.z);
    float outer=min(min(p.x-51.12,58.94-p.x),-143.60-p.y);
    float floorAO=smoothstep(-.015,1.05,outer);
    float sill=smoothstep(-.09,.73,p.z-floorLevel);
    float ceiling=smoothstep(-.02,.88,5.29-p.z);
    float edgeAO=n.z>.72?floorAO:sill*ceiling;
    roomShade=mix(.48+.22*edgeAO,1.,1.-smoothstep(-181.3,-177.5,p.y));
    float light=(style==49.||style==50.)?.074:.135+.327*wash+.077*max(0.,front.z);
    light*=.71+.29*edgeAO;
    light+=.177*(1.-smoothstep(0.,4.9,distance(p.xy,vec2(53.03,-143.4))))*(1.-night);
    totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.893,.784)*light;
    if(n.z<.5)diffuseColor.rgb*=.72+.28*smoothstep(0.,.59,p.z-floorLevel);
  }else if(p.x>57.69 && p.x<63.68 && p.y> -143.16 && p.z<20.48){
    float edge=min(min(p.x-58.82,63.66-p.x),min(-134.93-p.y,p.y+143.10));
    roomShade=.56+.24*smoothstep(-.18,.654,edge);
    totalEmissiveRadiance+=diffuseColor.rgb*vec3(.97,.959,.915)*(.137+.088*max(0.,front.z));
  }else if(p.x>51.02&&p.x<60.49&&p.y> -160.56&&p.y< -143.15&&p.z>5.9&&p.z<20.43){
    float story=mod(p.z-5.915+.02,4.925);
    float margin=min(min(p.x-51.04,59.39-p.x),min(p.y+160.4,-143.57-p.y));
    float nearWall=smoothstep(-.06,.87,margin);
    roomShade=.58+.26*(n.z>.64?nearWall:smoothstep(.0,.88,story)*smoothstep(.0,.72,4.73-story));
    float lamps=.5+.5*cos((p.y+144.76)*2.277);
    totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.963,.86)*(.12+.29*lamps*smoothstep(1.54,4.7,story));
  }
}
#ifdef QY_OPEN_WATER
if(style==65.){
  float proximity=2.;
  for(int j=0;j<4;j++){
    vec2 d=campusPoint.xy-springHits[j].xy;
    proximity=min(proximity,abs(d.x)+.64*max(0.,abs(d.y)-.24-(campusPoint.z-.5)*.93));
  }
  float damp=1.-smoothstep(.105,.385,proximity+.064*wearField(campusPoint.xy*13.));
  diffuseColor.rgb*=1.-.34*damp;
  moisture=.43*damp;
}
#endif
#endif
if(style==7.){
  float varied=.91+.09*sin(2.9*campusPoint.z+campusPoint.x*3.)+.055*sin(4.*campusPoint.y+campusPoint.x*2.3);
  float hue=patina8(campusPoint.xy*.044)-.48;
  float lit=smoothstep(.08,5.5,campusPoint.z);
  diffuseColor.rgb*=varied*vec3(.87+.57*hue,.92+.23*hue,1.03-.35*hue)*(.85+.22*lit);
  float back=pow(max(0.,-dot(viewRay,sunDir)),3.)*lit;
  totalEmissiveRadiance+=diffuseColor.rgb*(1.-night)*(.088+.19*max(0.,-dot(front,sunDir))+.47*back*vec3(1.14,1.07,.71));
}
#ifndef QY_FOLIAGE
if(style==4.||style==5.||style==10.) totalEmissiveRadiance+=diffuseColor.rgb*(.18+night*(style==10.?1.58:2.35));
if(style==2. || style==6.){
  vec3 room=floor(campusPoint/vec3(4.43,4.27,4.12));
  float fixture=fleck(room.xy+room.z*13.);
  vec3 warmth=mix(vec3(.93,.64,.35),vec3(.68,.85,1.),step(.73,fixture));
  totalEmissiveRadiance+=night*warmth*(.018+.39*step(.48,fixture));
}
if(style==1.&&campusPoint.z>4.4&&campusPoint.z<21.){
  float roomCode=fleck(floor(campusPoint.xy/4.25)+floor(campusPoint.z/4.12)*7.91);
  float lit=step(.59,roomCode)*smoothstep(2.,6.,length(vViewPosition));
  vec3 tint=mix(vec3(.95,.651,.316),vec3(.61,.78,.98),step(.82,roomCode));
  totalEmissiveRadiance+=lit*tint*night*.75;
}
#endif
#ifdef QY_FOLIAGE
float puddle=0.,powder=0.;
if((wetness>0.||snowDepth>0.)&&(style==7.||tex==12.)){
  float reach=exposed(campusPoint);
  float tuft=textureLod(atlas,vec3(campusPoint.xy*.46,12.),1.4).r;
  float facingLeaf=smoothstep(.08,.94,front.z+.32*tuft);
  powder=reach*snowDepth*(.09+.67*facingLeaf)*(.7+.49*tuft);
  moisture=reach*wetness*(.26+.27*facingLeaf)*(1.-powder);
  diffuseColor.rgb=mix(diffuseColor.rgb*(1.-moisture*.42),vec3(.65,.76,.83),powder);
}
#else
${weatherFinish}
#endif
if(campusPoint.z<4.8){
  vec2 fieldUV=(campusPoint.xy+vec2(256.,256.))/512.;
  vec3 field=texture2D(lightField,fieldUV).rgb;
  float ground=1.-smoothstep(.24,4.8,campusPoint.z);
  if(campusPoint.z<.34 && n.z>.7) diffuseColor.rgb*=.47+.53*field.g;
  totalEmissiveRadiance+=night*ground*diffuseColor.rgb*vec3(1.,.67,.39)*field.r*1.94;
}
`

// 高度为真实米数，使用屏幕空间导数重建细小的砖缝与瓦垄法线。
const bump=`
#include <normal_fragment_maps>
vec3 dpX=dFdx(-vViewPosition),dpY=dFdy(-vViewPosition);
vec3 tangentX=cross(dpY,normal),tangentY=cross(normal,dpX);
float determinantQ=dot(dpX,tangentX);
vec3 offsetM=sign(determinantQ)*(dFdx(heightM)*tangentX+dFdy(heightM)*tangentY);
normal=normalize(normal-offsetM/max(.000001,abs(determinantQ)));
`
const finishLight=`
#include <aomap_fragment>
float ao=smoothstep(.0,1.,finish.r);
reflectedLight.indirectDiffuse*=(.11+.89*ao)*roomShade;
reflectedLight.indirectSpecular*=.21+.79*ao;
reflectedLight.directDiffuse*=(.86+.14*ao)*roomShade;
`
const glints=`
#ifndef QY_FOLIAGE
#ifdef QY_OPEN_WATER
${waterLight}else
#endif
if(style==2. || style==6. || style==1. || style==3. || moisture>.0){
  vec3 wnormal=inverseTransformDirection(normal,viewMatrix);
  vec3 ray=reflect(-viewRay,wnormal);
  float fresnel=pow(1.-min(1.,abs(dot(viewRay,wnormal))),3.5);
  vec3 sky=outside(ray);
  if(style==1. || style==2. || style==6.){
${glassLight}
  }else if(style==3.){
    outgoingLight+=sky*diffuseColor.rgb*(.32+.2*fresnel)*finish.b;
  }else outgoingLight=mix(outgoingLight,sky,(tex==1.?.134:.226)*moisture*(.17+fresnel));
}

${wetLight}
${facadeLight}
if((style==49.||style==50.) && n.z>.965 && abs(campusPoint.z-reflectionZ)<.016 && (abs(reflectionZ-.994)<.004||abs(reflectionZ-.17)<.004)){
  float f=pow(1.-abs(viewRay.z),3.);
  vec3 reflected=sceneMirror(campusPoint,vec2(0.),outgoingLight,.00208);
  outgoingLight=mix(outgoingLight,reflected,style==50.?.225+.48*f:.125+.46*f);
}
if(style>=43.&&style<=45.){
  float layer=style-43.;
  vec2 xy=campusPoint.xy;
  float forest=texture(atlas,vec3(xy*.079,12.)).r+.39*texture(atlas,vec3(xy*.014,4.)).r;
  vec3 slope=mix(vec3(.078,.122,.074),vec3(.281,.345,.395),layer*.5);
  if(skyMode==0.){
    float ridge=smoothstep(8.,68.,campusPoint.z);
    slope=mix(vec3(.061,.112,.048),vec3(.122,.246,.393),.17+.33*layer);
    slope*=.71+.46*patina8(xy*.007)+.33*patina8(xy*.073);
    slope=mix(slope,vec3(.50,.645,.796),.11+.08*layer+.15*(1.-ridge));
  }
  if(skyMode==1.)slope=mix(vec3(.014,.029,.034),vec3(.108,.097,.17),layer*.5);
  if(skyMode==2.)slope=mix(vec3(.007,.014,.018),vec3(.032,.055,.091),layer*.5);
  outgoingLight=mix(slope*(.85+.265*forest+.068*front.z),vec3(.49,.58,.64),.52*snowDepth*smoothstep(.17,.94,front.z));
}
#endif
#include <opaque_fragment>
`

export function surfaces(u){
  const main=new T.MeshStandardMaterial({flatShading:true,side:T.DoubleSide,vertexColors:true,roughness:.86})
  const glass=new T.MeshStandardMaterial({flatShading:true,side:T.DoubleSide,vertexColors:true,transparent:true,depthWrite:false,opacity:.29,forceSinglePass:true})
  const foliage=main.clone()
  foliage.defines={...main.defines,QY_FOLIAGE:1}
  const waterside=main.clone()
  waterside.defines={...main.defines,QY_OPEN_WATER:1}
  for(const mat of [main,glass,waterside,foliage]){
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,u)
      shader.vertexShader='attribute vec4 info; attribute vec3 surfaceData;\n'+varying+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        tag=info; gridPos=position; finish=surfaceData;
        vec4 worldP=vec4(position,1.);
        #ifdef USE_INSTANCING
          worldP=instanceMatrix*worldP;
        #endif
        campusPoint=(modelMatrix*worldP).xyz;`)
      if(mat===foliage)moveLeaves(shader,u,'tree')
      shader.fragmentShader=varying+shared+shader.fragmentShader
        .replace('#include <color_fragment>',surface)
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          roughnessFactor=clamp(finish.g+.048*(grain-1.),.065,1.);
          if(style==15.)roughnessFactor=.28;
          if(style==51.)roughnessFactor=.157;
          if(style==49.||style==50.)roughnessFactor=clamp(.114+.023*(grain-1.),.08,.185);
          if(tex==1.)roughnessFactor=.55+.085*(grain-1.);
          if(style==35.||style==9.)roughnessFactor=.13;
          #ifndef QY_FOLIAGE
          roughnessFactor=clamp(roughnessFactor+roughDelta,.06,1.);
          #endif
          roughnessFactor=mix(roughnessFactor,.18,moisture);
          roughnessFactor=mix(roughnessFactor,.079,puddle);
          roughnessFactor=mix(roughnessFactor,.93,powder);`)
        .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=finish.b;')
        .replace('#include <normal_fragment_maps>',mat===foliage?'#include <normal_fragment_maps>':bump)
        .replace('#include <aomap_fragment>',finishLight)
        .replace('#include <opaque_fragment>',glints)
        .replace('#include <fog_fragment>','if(style<43. || style>45. || skyMode>2.){\n#include <fog_fragment>\n}')
    }
  }
  return {main,glass,waterside,foliage}
}

// 由既有灯位与树根在地面投影接触阴影和夜间暖色光斑，避免遍历上千盏动态光。
export function groundLight(data){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=2048
  const g=canvas.getContext('2d')
  g.fillStyle='#00ff00'
  g.fillRect(0,0,2048,2048)
  g.setTransform(4,0,0,4,1024,1024)
  function spot(x,y,r,color){
    const grad=g.createRadialGradient(x,y,0,x,y,r)
    grad.addColorStop(0,color)
    grad.addColorStop(1,color.slice(0,7)+'00')
    g.fillStyle=grad
    g.fillRect(x-r,y-r,2*r,2*r)
  }
  for(const [x,y,z,w,d,h,a] of data.solid){
    if(z>.28||z+h<.55||Math.max(w,d)>55)continue
    g.save();g.translate(x,y);g.rotate(a)
    g.fillStyle='#003700bb';g.shadowBlur=5;g.shadowColor='#000b'
    g.fillRect(-w/2,-d/2,w,d)
    g.restore()
  }
  for(const [key,,,,instances] of data.meshes){
    if(key.startsWith('V05|植栽·') && key.endsWith('|near')){
      for(const m of instances){
        const r=(key.includes('沿阶草')?.41:key.includes('竹丛')?1.11:.84)*Math.hypot(m[0],m[1])
        spot(m[12],m[13],r,'#001400c4')
      }
    }
    if(!/^VEG\|tree.*near$|^QY_DETAIL\|树冠/.test(key))continue
    for(const m of instances)spot(m[12],m[13],2.28,'#002500db')
  }
  // 近地阴影烘到现有光照纹理，叶片投影仍由太阳深度贴图决定。
  for(let i=-2;i<=2;i++){
    spot(1.36+i*2.01,-212.67,.91,'#001600ed')
    spot(1.36+i*2.01,-212.67,.39,'#000c00fa')
  }
  for(const x of [-5.36,6.49])spot(x,-204.42,1.37,'#001900e8')
  for(let j=-7;j<=7;j++)spot(1.36+.42*j,-209.18,1.46,'#00190090')
  for(let j=0;j<14;j++){
    const y=-136-j*5.5
    spot(-3.7,y,1.59,'#001a009e');spot(3.7,y,1.59,'#001a009e')
  }
  for(let x=-164;x<-55;x+=7){
    spot(x,-114.4,2.1,'#001d00b2');spot(x,-127.4,2.02,'#001d00b2')
  }
  spot(1.36,-209.16,4.8,'#001400f1')
  for(let j=-2;j<=2;j++)spot(1.36+j*2.01,-212.67,.98,'#001800e7')
  for(const [key,,,,instances] of data.meshes){
    if(!key.startsWith('香樟'))continue
    for(const m of instances){
      if(m[13]>-100)continue
      spot(m[12],m[13],3.35,'#00230099')
      spot(m[12],m[13],1.09,'#001300f2')
    }
  }
  g.globalCompositeOperation='lighter'
  // 校道路灯和中轴草坪灯只影响夜间的地面光斑。
  for(const [x,y] of [[-41.08,-50.61],[-41.33,-33.46],[-32.41,-29.08],[-32.69,-57.12],[-41.23,-86.44],[-117.73,-116.5],[-137.4,-116.18],[-163.38,-116.41],[-145.23,-126.42],[-124.65,-126.42],[-31.04,-117.85],[19.58,-194.29],[-18.88,-185.17],[19.19,-157.2],[-18.89,-154.23]])spot(x,y,5.9,'#ff00008d')
  for(let i=0;i<6;i++)for(const x of [-4.28,4.28])spot(x,-138.11-i*12.61,2.9,'#ff000068')
  for(const [x,y,z,power,,reach] of data.light){
    if(z<5.3&&z>1.5)spot(x,y,Math.min(7,reach*.79),'#ff0000'+Math.min(159,Math.round(80*power)).toString(16).padStart(2,'0'))
  }
  for(const [x,y] of [[-102.73,-23.8],[-115.41,-34.24],[-124.6,-31.57],[-84.45,-19.22],[-63.2,-20.7],[-58.7,-20.7],[-54.1,-20.7],[-49.5,-20.7],[-44.8,-20.7]]){
    spot(x,y,4.36,'#ff000093')
  }
  const texture=new T.CanvasTexture(canvas)
  texture.flipY=false
  return texture
}
// 建筑表面只读取已有的顶视遮挡图。近处区分直落、飘入和被屋檐挡住的区域。
export const envelopeHelpers=`
uniform vec2 wind;
float facadeReach(vec3 p,vec2 side){
  float lip=surfaceZ(p.xy+side*.29)-p.z;
  float free=1.-smoothstep(.02,.24,lip);
  if(free>.99)return 1.;
  float inner=exposed(p+vec3(side*.84,.09));
  float outer=exposed(p+vec3(side*1.53,.14));
  float shadow=smoothstep(.07,2.3,lip);
  return max(free,max(.83*inner,.61*outer)*(.23+.77*shadow));
}

// 头部、尾迹和弯月面亮暗，全部在玻璃自身的米制坐标内。各道速度单独取样。
vec3 rainBeads(vec2 p,float footprint,float time){
  float lane=floor(p.x/.087);
  float seed=fleck(vec2(lane,7.81));
  float speed=.135+.31*seed;
  float y=p.y+speed*time+.024*sin(4.3*time+seed*19.);
  vec2 grid=vec2(p.x/.087,y/.435);
  float id=fleck(floor(grid));
  vec2 d=fract(grid)-vec2(.21+.58*id,.21+.091*seed);
  d.x+=.026*sin(31.*p.y+seed*27.)+.019*sin(79.*p.y+id*5.);
  d*=vec2(.087,.435);
  float r=.0026+.0038*id;
  vec2 q=d/vec2(r,1.63*r);
  float blur=clamp(footprint/r,.08,1.55);
  float drop=1.-smoothstep(.84-.42*blur,1.04+.53*blur,length(q));
  float trace=(1.-smoothstep(.0006,.00195+footprint,abs(d.x)))*smoothstep(-.001,.009,d.y)*
              (1.-smoothstep(.012,.097+.162*id,d.y))*min(1.,.0024/footprint);
  // 附着的小水珠随雨势聚拢，和下滑的长水滴用不同的空间频率。
  vec2 cells=p*vec2(36.4,29.5);
  vec2 cell=floor(cells);
  float a=fleck(cell),b=fleck(cell+3.9);
  vec2 v=(fract(cells)-.22-.56*vec2(a,b))*vec2(.02747,.0339);
  float radius=(.00067+.00237*b)*(.86+.14*sin(1.57*time+a*31.));
  float tiny=(1.-smoothstep(radius*.68,radius+footprint*.64,length(v)))*smoothstep(.27,.47,a)*
             min(1.,radius*1.78/footprint)*(1.-trace);
  float shine=drop*clamp(-q.y+.31*q.x,-1.,1.)+tiny*clamp((.37*v.x-v.y)/radius,-1.,1.);
  return vec3(max(tiny*.83,drop),trace,shine);
}
`

// 通用屋顶与受风窗台。瓦脊、坡瓦、平台、玻璃面板的积雪不能共用一个平涂系数。
export const rooftop=`
        if(tiled||roofTrim||highGlass||sill){
          float hollows=.5-.5*cos(17.952*(n.x>n.y?worldUV.y:worldUV.x));
          float lowSide=.57*banking+.27*flecks+.16*grainWet;
          float grainDrift=patina8(worldUV*vec2(.104,.161));
          float driftEdge=smoothstep(.36,.655,lowSide+.57*(grainDrift-.5));
          float grip=tiled?.41+.24*hollows+.41*driftEdge:roofTrim?.62+.36*driftEdge:
                     highGlass?.27+.64*driftEdge:.49+.44*driftEdge;
          float mass=snowDepth*skyAccess;
          powder=smoothstep(.13,.80,mass)*grip;
          powder*=1.-.42*smoothstep(.58,.89,1.-lowSide)*wetness;
          powder=clamp(powder,0.,.98);
          frost*=vec3(.90,.951,.994)*(.932+.085*driftEdge);
        }
`

export const roofRain=`
        if(tiled&&wetness>.02){
          // 法线的水平投影指向坡下。瓦垄沿坡延伸，薄水膜向檐口汇流。
          bool crossSlope=n.x>n.y;
          float across=crossSlope?worldUV.y:worldUV.x;
          float down=crossSlope?worldUV.x*sign(front.x):worldUV.y*sign(front.y);
          float speed=.58+.36*fleck(vec2(floor(across/.35),3.7));
          vec2 stream=vec2(across*2.37,(down-speed*clockT)*.38);
          float run=textureLod(atlas,vec3(stream,16.),1.75).r;
          float channel=.5-.5*cos(17.952*across+.37*(run-.5));
          float ribbon=pow(channel,5.)*smoothstep(.29,.77,run)*soak;
          heightM+=.00075*ribbon;
          moisture=clamp(moisture*.87+.22*channel*soak+.19*ribbon,0.,1.);
          glisten+=(.013+.035*pow(1.-abs(dot(viewRay,front)),2.))*ribbon;
        }
`

export const facadeFinish=`
  }else if(n.z<.31&&(brickWall||glassPane||trim)&&!waterSurface){
    vec2 side=normalize(front.xy);
    // 双层窗只给实体外法线朝向露天的一侧着水，室内透过背面也只看见一次。
    if(style==1.&&!gl_FrontFacing)side=-side;
    float reach=facadeReach(campusPoint,side);
    if(reach>.001){
      float windward=.71-.27*dot(side,normalize(wind));
      float impact=reach*windward;
      vec2 faceUV=uv;
      float dirt=patina8(faceUV*vec2(.437,.083));
      float streak=.58*patina8(faceUV*vec2(1.91,.147)+dirt*.18)+.42*dirt;
      float edge=surfaceZ(campusPoint.xy)-campusPoint.z;
      float cornice=1.-smoothstep(.01,.088+.102*streak,abs(edge));
      float wet=wetness*impact;
      float cold=snowDepth*impact;
      float footprint=max(.0002,.61*(length(uvDx)+length(uvDy)));
      float close=1.-smoothstep(.006,.023,footprint);
      if(glassPane){
        vec3 bead=vec3(0.);
        if(close>.0)bead=rainBeads(faceUV,footprint,wet>.001?clockT:0.)*close;
        float frost=smoothstep(.48,.77,.51*streak+.28*dirt+.21*patina8(faceUV*6.1));
        float drops=clamp((wet+.185*cold)*2.45,0.,1.);
        glassFilm=vec3(bead.xy*drops,bead.z*drops);
        float sillRim=0.;
        if(style==1.&&tag.z>.99){
          float rise=tag.y+.069*(streak-.5)+.038*(patina8(faceUV*3.6)-.5);
          sillRim=1.-smoothstep(.039,.184+.109*frost,rise);
          sillRim*=.76+.28*frost;
        }
        powder=clamp(cold*((.235+.41*cornice)*frost+2.4*sillRim),0.,.94);
        moisture=clamp(.32*wet+.58*glassFilm.x+.23*glassFilm.y,0.,1.);
        heightM+=.00162*glassFilm.x+.00025*glassFilm.y;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.61,.78,.89),powder);
      }else{
        float lines=smoothstep(.41,.705,streak+.14*(dirt-.5));
        float running=0.;
        if(wet>.001&&close>.0){
          vec2 flow=vec2(faceUV.x*2.26,(faceUV.y+.43*clockT)*.32);
          running=close*lines*smoothstep(.42,.77,textureLod(atlas,vec3(flow,16.),1.41).r);
        }
        float grout=brickWall?smoothstep(.0001,.002,-heightM):0.;
        moisture=clamp(wet*(.39+.68*lines+.25*running+.32*grout)+.073*cold,0.,1.);
        float runoff=wet*(.16+.38*lines+.245*grout+.14*running);
        diffuseColor.rgb*=1.-min(.54,runoff);
        heightM+=.00052*wet*running;
        glisten+=.019*wet*running;
        float frost=close*smoothstep(.52,.78,dirt*.59+.41*streak);
        powder=cold*(.155*grout+.034*lines+.12*frost+(trim?.75:.21)*cornice*(.43+.52*streak));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.776,.835),powder);
      }
    }
`

export const facadeLight=`
if(glisten>.0)outgoingLight+=glisten*vec3(.63,.78,.87);
if((style==1.||style==2.||style==6.)&&powder>.0&&n.z<.31){
  outgoingLight=mix(outgoingLight,vec3(.626,.749,.838),.87*powder);
  diffuseColor.a=mix(diffuseColor.a,.95,powder);
}
if(glassFilm.x+glassFilm.y>.0){
  float shine=glassFilm.z;
  outgoingLight*=1.-.28*glassFilm.x-.092*glassFilm.y;
  outgoingLight+=vec3(.81,.917,.96)*(.063*glassFilm.y+.184*glassFilm.x+.45*shine);
  diffuseColor.a=min(.97,diffuseColor.a+.34*glassFilm.x+.12*glassFilm.y);
}
`

// 相邻顶视采样有落差时，在较低一侧生成檐滴。雨滴轨迹固定在世界网格，移动视角不会带着水帘走。
export const eaveDrips=`
void main(){
  int id=gl_InstanceID;
  vec2 cell=floor(cameraPosition.xy*2.)+vec2(id%42-21,(id/42)%42-21);
  vec2 delta=id<1764?vec2(.5,0.):vec2(0.,.5);
  vec2 a=(cell+.5)*.5;
  vec2 b=a+delta;
  float za=surfaceZ(a),zb=surfaceZ(b);
  float top=max(za,zb);
  if(abs(za-zb)<1.36||top<2.42||top<cameraPosition.z-1.3||top>cameraPosition.z+8.6){
    rejectDrop();return;
  }
  vec2 outsideP=za>zb?b:a;
  vec2 insideP=za>zb?a:b;
  // 在半米范围里二分，避免水珠从檐口外侧悬空出现。
  for(int j=0;j<3;j++){
    vec2 mid=.5*(outsideP+insideP);
    if(surfaceZ(mid)>top-.47)insideP=mid;else outsideP=mid;
  }
  float rnd=fract(dot(cell,vec2(31.6869,7.4721))+.171*float(id/1764));
  float duration=.67+.49*rnd;
  float phase=fract(clockT/duration+17.3*rnd);
  float age=phase*duration;
  vec2 origin=outsideP+(outsideP-insideP)*.48;
  vec3 p=vec3(origin+wind*(.059*age*age),surfaceZ(insideP)-.027-4.9*age*age);
  float above=p.z-surfaceZ(p.xy);
  vec4 view=viewMatrix*vec4(p,1.);
  float range=length(view.xyz);
  if(above<.035||view.z>-.26||range>10.2){rejectDrop();return;}
  float px=pixelWorld(-view.z);
  vec2 vertical=(viewMatrix*vec4(.0,.0,1.,.0)).xy;
  vec2 dir=normalize(vertical+vec2(.00001));
  float span=min(.098*age+.015,above);
  // 横向基向量与竖向保持正面绕序，和普通雨滴一样使用背面剔除。
  view.xy+=position.x*vec2(dir.y,-dir.x)*max(.006,px*1.64)+position.y*vertical*span;
  alpha=(.54+.25*rnd)*(1.-smoothstep(6.,10.2,range))*(1.-smoothstep(.77,1.,phase));
  flake=.42+.58*rnd;
  uvDrop=position.xy*2.;
  gl_Position=projectionMatrix*view;
}
`

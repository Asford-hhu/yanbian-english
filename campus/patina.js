// 材质变化以世界空间为基准，米制细节由纹理 mip 层和像素足迹限频。
export const relief = `
if(tex==0.&&(style==0.||style==28.||style==29.)){
  float dust=patina8(uv*vec2(.38,.107));
  float flecks=grit(uv,167.);
  diffuseColor.rgb*=.884+.185*dust+.057*flecks;
  heightM+=.00053*flecks+.00047*dust;
  roughDelta=.043+.127*(dust-.5);
}
if(style==19.){
  vec2 p=vec2(site.x-1.36,campusPoint.z-.68);
  float stoneFine=patina8(uv*vec2(2.84,4.17));
  float fold=patina8(p*.49)-.5;
  vec2 bedding=vec2(p.x+.38*p.y,p.y-.14*p.x+.19*fold);
  float layer=patina8(bedding*vec2(.31,.81));
  float cut=p.x*.94-p.y*.38+.44+.24*(wearField(p*3.4)-.5)+.048*(wearField(p*14.)-.5);
  float width=.007+.009*layer;
  float fracture=(1.-smoothstep(.002,width+fwidth(cut)*.75,abs(cut)))*smoothstep(.2,.79,layer);
  float inclusion=1.-smoothstep(.006,.063+fwidth(cut),abs(cut+.21-.078*layer));
  float vein=smoothstep(.61,.83,layer+.15*(stoneFine-.5));
  vec3 ochre=vec3(.348,.235,.124);
  float ox=smoothstep(.36,.86,layer+fold*.35);
  float mineralMask=1.-smoothstep(.079,.18,diffuseColor.r-diffuseColor.g);
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.145,.179,.213),ochre,ox),.43*mineralMask);
  diffuseColor.rgb*=.92+.13*stoneFine+.16*vein-.68*fracture-.117*inclusion;
  diffuseColor.rgb*=1.-.38*(1.-smoothstep(.0,.65,campusPoint.z));
  heightM+=.007*fold+.003*layer-.005*fracture+.00071*stoneFine;
  roughDelta=.18*(stoneFine-.5)-.128*vein;
  diffuseColor.rgb*=mix(.86,1.,smoothstep(.28,1.3,campusPoint.z));
}
if(style==24.){
  float axis=n.x>.7?site.y:site.x;
  float split=straightGrid(vec2(axis,.5),vec2(.89,2.),.01);
  float age=patina8(vec2(axis*.57,campusPoint.z*4.2));
  float dust=patina8(uv*vec2(1.72,3.3));
  float stain=smoothstep(.19,.64,age+.38*dust-.26*smoothstep(.06,.161,campusPoint.z));
  float tint=fleck(vec2(floor(axis/.89),2.));
  diffuseColor.rgb*=1.07+.206*tint-.32*stain-.51*split;
  heightM+=.003*age-.011*split;
  roughDelta=.052+.091*age;
}
if(tex==3. && style==13.){
  float chips=textureGrad(atlas,vec3(uv*1.64,17.),uvDx*1.64,uvDy*1.64).r-.4;
  float blend=patina8(uv*.413)-.5;
  float aggregate=grit(uv,67.)+.45*grit(uv,177.);
  float gritM=textureGrad(atlas,vec3(uv*.84,3.),uvDx*.84,uvDy*.84).r-.417;
  diffuseColor.rgb*=.975+chips*.85+aggregate*.49+blend*.186+gritM*.39;
  heightM+=.0033*chips+.00152*aggregate+.00084*gritM;
  roughDelta=clamp(.066+.197*chips-.133*blend-.16*gritM,-.126,.17);
}
if(tex==6.){
  vec2 bark=uv*vec2(2.8,.53);
  float ridges=patina8(bark);
  float washed=smoothstep(.57,.8,ridges);
  float foot=1.-smoothstep(.14,.61,campusPoint.z);
  diffuseColor.rgb*=vec3(1.,1.017,.96)*(.79+.41*ridges-.30*foot);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.081,.087,.039),.42*foot*washed);
  heightM=.0078*grain+.005*ridges;
  roughDelta=.05-.15*washed;
}
`


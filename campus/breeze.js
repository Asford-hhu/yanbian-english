// 只在叶材质上运行。米制风场随时间连续平移，树冠、枝梢与草尖共享风向。
const wave=`
uniform float clockT,rain,snowDepth;
uniform vec2 wind;
float softWave(float x){
  float f=abs(fract(x)*2.-1.);
  return f*f*(6.-4.*f)-1.;
}
vec3 breeze(vec3 p,float weight){
  float along=dot(p.xy,wind);
  float gust=softWave(.064*along-.237*clockT+.034*p.z);
  float leaf=softWave(.49*p.x-.31*p.y+.27*p.z-.87*clockT);
  float amount=(.75+.74*rain)*(1.-.46*snowDepth)*weight;
  float bend=.028*gust+.009*leaf+.011*softWave(.12*p.y-.4*clockT);
  return vec3(wind*bend,leaf*.008)*amount;
}
`

export function moveLeaves(shader,u,kind){
  for(const name of ['clockT','rain','snowDepth','wind'])shader.uniforms[name]=u[name]
  const tree=kind==='tree',far=kind==='far'
  const p=tree?'campusPoint':far?'(instanceMatrix*vec4(position,1.)).xyz':'position'
  const weight=tree?'step(6.5,tag.w)*(.11+.89*smoothstep(.02,3.82,campusPoint.z))':
    far?'(.25+.67*uv.y)':'(.18+.82*fract(uv.y*4.))*(.13+.87*smoothstep(.0,2.6,position.z))'
  // 先应用实例矩阵，再在世界空间偏移，防止远景卡片随缩放过量摆动。
  shader.vertexShader=wave+shader.vertexShader.replace('#include <project_vertex>',`
    vec4 mvPosition=vec4(transformed,1.);
    #ifdef USE_INSTANCING
      mvPosition=instanceMatrix*mvPosition;
    #endif
    mvPosition=modelViewMatrix*mvPosition;
    mvPosition.xyz+=mat3(viewMatrix)*breeze(${p},${weight});
    gl_Position=projectionMatrix*mvPosition;
  `)
}

// 只在相机重新取景时判断。停步后没有近树、降水或流水的画面仍按需重绘。
export function nearbyFoliage(T,rows){
  const crowns=[]
  for(const [name,,,,poses] of rows){
    if(!name.startsWith('香樟')&&name!=='QY_DETAIL|树冠')continue
    const single=name==='QY_DETAIL|树冠'
    for(const m of poses)crowns.push(new T.Sphere(new T.Vector3(m[12],m[13],m[14]+(single?0:5*m[10])),3.52*m[10]))
  }
  return (frustum,eye)=>crowns.some(s=>s.center.distanceToSquared(eye)<44*44&&frustum.intersectsSphere(s))
}

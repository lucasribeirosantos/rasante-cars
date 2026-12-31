import * as THREE from 'three';
/* Iluminação dos carros. Em vez de uma foto fixa ao redor, cada pixel da lataria lança um raio
   e calcula onde ele bate no cenário real: painéis do estúdio, anéis do túnel, postes da estrada,
   tubos do showroom. O reflexo corre pela carroceria conforme o carro e a câmera se movem, e as
   bordas são suavizadas pelo tamanho do pixel, então não cintilam. */
export const luzU = {
  lzK: { value: new THREE.Vector4(1, 0, 0, 0) }, // estúdio, túnel, estrada, showroom
  lzE: { value: 1 }, // intensidade geral
  lzP: { value: new THREE.Color('#fff') }, lzQ: { value: new THREE.Color('#aaa') }, // parede alta, piso
  lzC: { value: new THREE.Color('#ff7a1a') }, // linha-guia do túnel
  lzS: { value: new THREE.Vector4(0, 6.4, 0, 0) }, // holofote do showroom: posição e força; só a pintura o enxerga
  lzV: { value: new THREE.Vector2(0, 1) }, // direção oposta à câmera: de lá vem a contraluz do holofote
  lzR: { value: new THREE.Vector4(0, 1, 0, 0) }, lzW: { value: new THREE.Vector2() }, // na pista: rumo, distância rodada, ligado; posição
  lzH: { value: new THREE.Matrix4() }, // mundo -> palco da hero
};
const glsl = /* glsl */`
uniform vec4 lzK; uniform float lzE; uniform vec3 lzP, lzQ, lzC; uniform mat4 lzH; uniform vec4 lzS, lzR; uniform vec2 lzV, lzW; varying float vOcl;
float lzF(float x, float w, float b){ return smoothstep(-w-b,-w+b,x)-smoothstep(w-b,w+b,x); }
vec3 lzCeu(float y){ y=max(y,0.); vec3 c=mix(vec3(1.,.42,.2),vec3(.42,.2,.38),smoothstep(0.,.12,y)); c=mix(c,vec3(.05,.1,.3),smoothstep(.06,.34,y)); return mix(c,vec3(.01,.025,.09),smoothstep(.25,.8,y)); }
vec3 lzAmbiente(vec3 p, vec3 r, float a){
  vec3 c=vec3(0.); float sobe=smoothstep(-a-.03,a+.03,r.y);
  if(lzK.x>.001){ vec3 q=(lzH*vec4(p,1.)).xyz, d=mat3(lzH)*r;
    float frente=smoothstep(-.5,.85,d.z);
    vec3 e=mix(lzP*.62,lzP*.16,frente)*mix(1.,.5,smoothstep(.1,.9,d.y)); 
    #ifdef PINTURA
    e*=mix(1.,.62,frente); e=mix(lzQ*mix(.13,.035,frente),e,sobe); // o flanco reflete um piso escuro: é o que dá volume
    #else
    e=mix(lzQ*mix(.42,.16,frente),e,sobe);
    #endif
     
    #ifndef PINTURA
    e+=vec3(.2)*smoothstep(.55,.95,d.z)*smoothstep(-.35,.1,d.y); // rebatedor frontal
    #endif
    if(d.y>.03){ float t=(6.4-q.y)/d.y; vec2 h=q.xz+d.xz*t; float b=min(a*t*1.5+.06,3.);
      float pn=lzF(h.x+.6,5.4,b)*lzF(h.y-.9,.85,b)*3.1 + lzF(h.x-1.5,6.5,b)*lzF(h.y+2.9,.3,b)*3.4 + lzF(h.x+1.,7.,b)*lzF(h.y-5.4,.4,b)*2.2;
      e+=pn*BRILHO*mix(vec3(1.),lzP,.2)*smoothstep(.03,.12,d.y); }
    if(d.z>.04){ float t=(8.5-q.z)/d.z; vec2 h=q.xy+d.xy*t; float b=min(a*t*1.4+.1,3.); // painel alto diante do carro: a faixa de luz que corre pelos ombros da lataria
      float g=lzF(h.x+1.5,7.5,b+1.2); e+=vec3(1.)*g*lzF(h.y-4.2,1.25,b+.15)*(1.+.35*smoothstep(-7.,5.,h.x))*2.7*BRILHO*smoothstep(.04,.2,d.z); e+=vec3(1.)*g*lzF(h.y-1.55,.2,b*.6)*BRILHO*1.15*smoothstep(.04,.2,d.z); }
    c+=e*lzK.x; }
  if(lzK.y>.001){ vec3 s=vec3(r.x<0.?-1.:1.,1.,1.);
    float tx=(6.05*s.x-p.x)/(abs(r.x)<1e-3?1e-3*s.x:r.x), ty=r.y>1e-3?(5.5-p.y)/r.y:1e3, dg=abs(r.x)+r.y, tg=dg>1e-3?max(0.,(9.6-s.x*p.x-p.y)/dg):1e3;
    float t=min(tx,min(ty,tg)), fl=1.; vec3 h=p+r*min(t,60.);
    if(h.y<0.){ h.y=-h.y; fl=.3; if(h.y>5.5) fl=.12; } // o piso do túnel também é espelho
    float pe=t==ty?abs(r.y):t==tg?dg*.707:abs(r.x); float b=min(a*min(t,60.)*1.5/max(pe,.06)+.02,2.), z=mod(h.z+2.,4.)-2., an=mix(lzF(z,.13,b),.075,smoothstep(.7,1.5,b))*6.5;
    float longe=exp(-abs(h.z-p.z)*.035);
    vec3 e=vec3(.02,.021,.025)+vec3(.1,.105,.12)*exp(-abs(z)*1.3)+an*vec3(.95,.98,1.05);
    e+=lzC*lzF(h.y-1.02,.1,b)*step(5.,abs(h.x))*2.2;
    c+=e*fl*longe*lzK.y; }
  if(lzK.z>.001){ vec3 e=mix(vec3(.012,.017,.034),lzCeu(r.y)*.85,sobe); vec3 p0=p, r0=r; float mp=lzR.w, cid=smoothstep(-10.,-50.,lzW.x)*mp;
    if(mp>.5){ vec2 q=p.xz-lzW, f=lzR.xy, l=vec2(f.y,-f.x); p=vec3(dot(q,l),p.y,dot(q,f)+lzR.z); r=vec3(dot(r.xz,l),r.y,dot(r.xz,f)); }
    float lx=r.x<0.?-1.:1., t=(8.3*lx-p.x)/(abs(r.x)<1e-3?1e-3*lx:r.x); vec3 h=p+r*t; float b=min(a*t*1.4+.03,2.), pas=mix(16.,30.,mp), z=mod(h.z-300.*(1.-mp),pas)-pas*.5;
    if(t>0.&&t<60.) e+=vec3(.85,.92,1.1)*mix(lzF(z,.35,b),.05,smoothstep(1.4,2.,b))*lzF(h.y-1.2,1.3,b)*5.*mix(step(300.,h.z)*step(h.z,408.),.85,mp);
    if(cid>.01&&t>0.){ float t2=(15.*lx-p.x)/(abs(r.x)<1e-3?1e-3*lx:r.x); vec3 k=p+r*t2; float b2=min(a*t2*1.4+.06,3.), alt=9.+7.*fract(sin(floor(k.z/30.)*12.9)*437.); float pr=lzF(k.y-alt*.5,alt*.5,b2+.3)*step(t2,90.); vec2 jq=vec2(k.z/3.,k.y/3.4), ji=floor(jq); float on=step(.6,fract(sin(dot(ji,vec2(12.9,78.2)))*437.5)); vec2 jf=abs(fract(jq)-.5); float jn=mix(on*step(jf.x,.32)*step(jf.y,.3),.16,smoothstep(.5,1.8,b2)); e=mix(e,vec3(.018,.02,.035)+vec3(1.,.62,.32)*jn*.9*step(4.,k.y)+vec3(.75,.55,.4)*lzF(k.y-2.,1.3,b2)*.55,pr*cid); }
    p=p0; r=r0; if(r.z>.02&&p.z<439.){ float tz=(440.-p.z)/r.z; vec3 g=p+r*tz; float bz=min(a*tz+.3,6.); e+=vec3(1.,.55,.27)*lzF(g.y-3.6,3.4,bz)*lzF(g.x,30.,bz+1.)*.75; }
    c+=e*lzK.z; }
  if(lzK.w>.001){ vec3 e=mix(vec3(.13,.11,.09),vec3(.05,.039,.03),sobe); vec2 dh=normalize(r.xz+1e-4);
    float t=26./max(length(r.xz),.08), y=p.y+r.y*t; float par=lzF(y-3.6,3.6,a*t+.25);
    float loja=smoothstep(-.35,.15,dh.y); e+=par*mix(lzCeu(r.y)*.45,vec3(.62,.32,.14)*(.35+exp(-abs(y-5.2)*.6))+vec3(1.,.62,.32)*lzF(y-5.35,.1,a*t+.05)*2.,loja);
    if(r.y>.03){ float tt=(6.9-p.y)/r.y; vec3 h=p+r*tt; float v=(h.z-441.)/31.; if(v>-.1&&v<1.1){ float esp=.8+1.8*v, b=min(a*tt*1.3/max(r.y,.12)+.1,2.5), k=(abs(h.x)-mix(1.5,13.,v))/esp; float g=(fract(k+.5)-.5)*esp; e+=mix(lzF(g,.1,b),.2/esp,smoothstep(esp*.14,esp*.36,b))*smoothstep(-.5-b,-.5+b*.5,k)*(1.-smoothstep(5.5-b*.5,5.5+b,k))*5.*smoothstep(.03,.2,r.y)*smoothstep(-.1,.05,v)*(1.-smoothstep(.95,1.1,v)); } }
    c+=e*lzK.w; }
  #ifdef PINTURA
  float foco=lzS.w*(1.-smoothstep(3.,3.9,length(p.xz-lzS.xz))); // só o carro sob o facho
  if(foco>.001&&r.y>.02){ float t=(lzS.y-p.y)/r.y; vec2 h=p.xz+r.xz*t-lzS.xz; float b=min(a*t*1.2+.05,2.), l=length(h); // disco do holofote e o halo da lente
    c+=vec3(1.,.97,.92)*foco*((1.-smoothstep(.8-b,.8+b,l))*26./(1.+b*2.)+exp(-l*.75)*2.4+(1.-smoothstep(.06,.1+b,abs(l-2.3)))*2.6)*smoothstep(.02,.15,r.y); }
  if(foco>.001){ vec2 q=p.xz-lzS.xz, lado=vec2(lzV.y,-lzV.x); float dv=dot(r.xz,lzV), dl=dot(r.xz,lado);
    if(dv>.05){ float t=(9.-dot(q,lzV))/dv, y=p.y+r.y*t, x=dot(q,lado)+dl*t, b=min(a*t*1.3+.08,2.5); c+=vec3(1.,.98,.95)*foco*lzF(y-3.6,1.1,b)*lzF(x,5.5,b+.8)*3.2; }
    float s=dl<0.?-1.:1.; dl=abs(dl);
    if(dl>.05){ float t=(7.-dot(q,lado)*s)/dl, y=p.y+r.y*t, x=dot(q,lzV)+dv*t, b=min(a*t*1.3+.08,2.5); c+=vec3(1.,.98,.95)*foco*(lzF(y-3.1,.75,b)*3.+lzF(y-1.25,.1,b*.6)*1.6)*lzF(x+1.,5.,b+1.); } }
  #endif
  return c*lzE; }
float lzOcl=1.;
vec3 getIBLIrradiance( const in vec3 normal ){ vec3 n=transformNormalByInverseViewMatrix(normal,viewMatrix); float u=n.y*.5+.5;
  
  #ifdef PINTURA
  vec3 hs=mix(lzQ*.05,lzP*.95+.16,u*u*u)+.2*pow(max((mat3(lzH)*n).z,0.),1.5)*smoothstep(-.35,.3,n.y)+.035;
  #else
  vec3 hs=mix(lzQ*.3,lzP*.74,u)+.12+.34*max((mat3(lzH)*n).z,0.);
  #endif
  vec3 c=hs*lzK.x + mix(vec3(.07),vec3(.3,.31,.34),u)*lzK.y + mix(vec3(.02,.025,.05),vec3(.2,.17,.26),u)*lzK.z + mix(vec3(.19,.16,.135),vec3(.4,.33,.265),u)*lzK.w;
  #ifdef PINTURA
  if(lzS.w>.001){ vec3 p=cameraPosition-transformDirectionByInverseViewMatrix(normalize(vViewPosition),viewMatrix)*length(vViewPosition), L=lzS.xyz-p; float d=length(L), k=max(dot(n,L/d),0.); c=c*mix(1.,.8,min(lzS.w,1.))+vec3(1.,.97,.92)*lzS.w*(1.-smoothstep(3.,3.9,length(p.xz-lzS.xz)))*(k*k*.95+k*.14+.03); }
  #endif
  return PI*c*lzE; }
vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ){
  vec3 r=normalize(mix(reflect(-viewDir,normal),normal,pow4(roughness))); r=transformDirectionByInverseViewMatrix(r,viewMatrix);
  vec3 p=cameraPosition-transformDirectionByInverseViewMatrix(normalize(vViewPosition),viewMatrix)*length(vViewPosition);
  float px=min(length(fwidth(r)),.6); return lzAmbiente(p,r,max(roughness*roughness*.9+.004,px*.75)); }
`;
export function iluminar(mat, ocl = true, pintura = false) { // pintura: 1 lataria, 2 letras da hero
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, luzU);
    s.vertexShader = `varying float vOcl;${ocl ? 'attribute float ao;' : ''}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvOcl=${ocl ? 'ao' : '1.'};`);
    s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', (pintura === true ? '#define PINTURA\n#define BRILHO 3.4\n' : `#define BRILHO ${pintura ? '.5' : '1.'}\n`) + glsl)
      // arestas muito finas viram rugosidade, para o brilho não piscar entre pixels
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n{ float ng=min(dot(fwidth(nonPerturbedNormal),fwidth(nonPerturbedNormal))*.6,.25); material.roughness=min(1.,sqrt(material.roughness*material.roughness+ng)); }')
      .replace('#include <opaque_fragment>', pintura === true ? 'outgoingLight=max(vec3(0.),mix(vec3(dot(outgoingLight,vec3(.2126,.7152,.0722))),outgoingLight,1.22));\n#include <opaque_fragment>' : '#include <opaque_fragment>')
      .replace('#include <aomap_fragment>', `float oc=mix(${pintura === true ? '0.' : '.14'},1.,smoothstep(.04,.95,vOcl)), oe=mix(${pintura === true ? '.06' : '.2'},1.,smoothstep(.12,.72,vOcl)); reflectedLight.indirectDiffuse*=oc; reflectedLight.indirectSpecular*=oe; reflectedLight.directDiffuse*=smoothstep(.1,.6,vOcl); reflectedLight.directSpecular*=smoothstep(.2,.65,vOcl);
      #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect*=oe; clearcoatSpecularDirect*=smoothstep(.2,.65,vOcl);
      #endif`);
  };
  mat.customProgramCacheKey = () => 'luz' + (ocl ? 1 : 0) + (pintura === true ? 'p' : pintura ? 'l' : ''); return mat;
}

/* Farol e lanterna projetados no piso e na parede: duas lâmpadas, cada uma com luz ampla perto do
   carro e foco concentrado adiante, corte acima da linha do farol e queda com a distância. */
export const farolU = { fqP: { value: new THREE.Vector3() }, fqD: { value: new THREE.Vector2(0, 1) }, fqI: { value: 0 }, fqT: { value: 0 }, fqM: { value: new THREE.Vector3(.7, 2.1, .62) } }; // posição, direção, farol, lanterna, (meia bitola, meio comprimento, altura)
export const farolGLSL = `uniform vec3 fqP,fqM;uniform vec2 fqD;uniform float fqI,fqT;
vec3 farolChao(vec3 w){ if(fqI+fqT<.004)return vec3(0.); vec2 d=w.xz-fqP.xz; float f=dot(d,fqD)-fqM.y, s=dot(d,vec2(fqD.y,-fqD.x)); vec3 c=vec3(0.);
  if(f>0.&&fqI>.004){ float q=0.; for(int i=0;i<2;i++){ float x=(s+(i==0?fqM.x:-fqM.x))/(f+.55); q+=exp(-x*x*3.6)*.5*smoothstep(.15,2.2,f)/(1.+f*f*.028)+exp(-x*x*26.)*1.15*smoothstep(1.6,8.,f)/(1.+f*f*.0045); }
    q*=1.-smoothstep(30.,62.,f); q*=1.-smoothstep(fqM.z*.8,fqM.z+.12+f*.012,w.y); c+=vec3(1.,.95,.86)*q*fqI; }
  float t=dot(d,fqD)+fqM.y; if(t<.4&&fqT>.004){ float a=min(t,0.); c+=vec3(1.,.035,.012)*fqT*.2*exp(-a*a*.32-s*s*.42)*smoothstep(.4,-.15,t)*(1.-smoothstep(.5,1.6,w.y)); }
  return c; }`;

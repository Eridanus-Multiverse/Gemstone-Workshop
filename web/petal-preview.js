// 雕花浏览用。沿 cabochon.js 的瓣面网格直接铺三角形，省掉每次开合都要重烤的三维距离场。
// 预览和卡片用同一套刻面，手势和静帧复用顶点缓冲。专用的 shot 模式保留原来的实体光路。
import * as THREE from 'three';
import { WEIGH } from './msaa.js';

export function petalPreview(gem, env, radius) {
  const geometry = new THREE.BufferGeometry();
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    defines: gem.zones ? { ZONES: gem.zones.type === 'core' ? 2 : 1 } : {},
    uniforms: {
      ...(gem.zones && {
        zS: { value:Array.from({ length:18 }, () => new THREE.Vector3()) },
        zB: { value:new Array(17).fill(99) }, nZ: { value:1 }, zW: { value:0 }
      }),
      env: { value:env.sharp }, sigA: { value:new THREE.Vector3() },
      eta: { value:1 / (Array.isArray(gem.ior) ? gem.ior[0] : gem.ior || 1.55) }
    },
    vertexShader: `varying vec3 wp, axis, local;
      void main() {
        local = position;
        axis = mat3(modelMatrix) * position;
        wp = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: `uniform vec3 sigA;
      uniform samplerCube env;
      uniform float eta;
      #ifdef ZONES
        uniform vec3 zS[18];
        uniform float zB[17], zW;
        uniform int nZ;
      #endif
      varying vec3 wp, axis, local;
      void main() {
        vec3 eye = normalize(cameraPosition - wp);
        vec3 N = normalize(cross(dFdx(wp), dFdy(wp)));
        float ci = abs(dot(eye,N));
        vec3 L = reflect(-eye,N);
        vec3 T = refract(-eye,N,eta);
        float fresnel = pow((1.0-eta)/(1.0+eta),2.0);
        fresnel += (1.0-fresnel)*pow(clamp(1.0-ci,0.0,1.0),5.0);
        vec3 face = textureLod(env,L,0.6).rgb;
        vec3 foil = textureLod(env,vec3(T.xy,abs(T.z)),2.8).rgb;
        vec3 sigma = sigA;
        #ifdef ZONES
          sigma = zS[0];
          float p = ZONES == 2 ? length(local.xy) : local.x;
          for (int i = 0; i < 17; ++i) {
            if (i >= nZ-1) break;
            sigma = mix(sigma,zS[i+1],clamp((p-zB[i])/max(zW,.0001)+.5,0.0,1.0));
          }
        #endif
        vec3 through = exp(-sigma * (0.39 + 0.22*(1.0-ci)));
        float diffuse = max(0.0,dot(N,normalize(vec3(-0.64,-0.22,0.75))));
        vec3 base = normalize(N + .56*normalize(axis + vec3(.0001)));
        vec3 inner = textureLod(env, reflect(T,base), .75).rgb;
        vec3 body = through * (0.032 + 0.085*diffuse + 0.14*foil + 0.47*min(inner,vec3(3.0)) + 0.14*min(face,vec3(2.0)));
        gl_FragColor = vec4(body*(1.0-fresnel) + fresnel*face, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        ${WEIGH}
      }`
  });
  material.userData.r = radius;
  const stone = new THREE.Mesh(geometry, material);
  stone.userData.posePetals = petals => {
    if (!geometry.attributes.position) {
      const triangles = petals.reduce((n,{cuts:[nx,ny]})=>n+4*nx*(ny+1),0);
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(triangles*9),3).setUsage(THREE.DynamicDrawUsage));
    }
    const pos = geometry.attributes.position;
    let at = 0;
    function triangle(a,b,c) {
      for (const v of [a,b,c]) v.toArray(pos.array,3*at++);
    }
    function quad(a,b,c,d,flip) {
      if (flip) { triangle(a,b,d); triangle(b,c,d); }
      else { triangle(a,b,c); triangle(a,c,d); }
    }
    for (const {R,B,L,W,T,cup,curl,bend=0,cuts:[nx,ny],wide=.62,tip=0} of petals) {
      const orient = R.clone().transpose();
      let prev;
      for (let i=0; i<=nx; ++i) {
        const u = Math.sin(Math.PI*.5*i/nx), t = Math.max(0,(u-wide)/(1-wide));
        const width = u < wide ? (u/wide)**.6 : (1-tip)*Math.sqrt(1-t*t)+tip*(1-t*t);
        const x = u*L, curve = Math.abs(bend) >= .001 && u>.3;
        const r = curve ? .7*L/bend : 1, a = (x-.3*L)/r;
        const row = [[],[]];
        for(let j=0;j<=ny;++j) {
          const s=2*j/ny-1, y=.5*W*width*s;
          const mid=.5*cup*W*(width*s)**2-curl*L*(Math.max(u-.55,0)/.45)**2;
          const h=.5*T*(.3+.7*Math.sqrt(1-s*s));
          for(let k=0;k<2;k++) {
            const z = mid + (k ? -h : h);
            const p = curve ? new THREE.Vector3(.3*L+(r+z)*Math.sin(a),y,(r+z)*Math.cos(a)-r) : new THREE.Vector3(x,y,z);
            row[k].push(p.applyMatrix3(orient).add(B));
            if(i && j) quad(prev[k][j-1],row[k][j-1],row[k][j],prev[k][j],(i+j)%2);
          }
        }
        if(i) for(const j of [0,ny]) quad(prev[0][j],row[0][j],row[1][j],prev[1][j],false);
        prev = row;
      }
    }
    pos.needsUpdate = true;
    geometry.computeBoundingSphere();
  };
  return stone;
}

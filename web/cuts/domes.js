import * as THREE from 'three';

// SHAPE、短半轴和冠高（以长半轴为 1）。磨顶另有一道刻面亭。
export const PROFILES = {
  'pear-cabochon': [4, .67, .54],
  'marquise-cabochon': [5, .51, .42],
  'cushion-cabochon': [6, .86, .63],
  'double-cabochon': [7, .77, .51],
  'buff-cabochon': [8, 1, .48],
};

// 真网格用来找入射点、计重及导出。普通三款沿长轴取一串半椭圆截面。
// 水滴左半是椭球，右半的直母线在 x=0 处与它相切。垫形两侧比椭圆饱满。
export function domeGeometry(shape, a, b, c) {
  const p = [], idx = [];
  function point(x, y, z) { p.push(a*x, b*y, c*z); return p.length/3-1; }
  const copy = i => { p.push(...p.slice(i*3,i*3+3)); return p.length/3-1; };
  const face = (i,j,k) => { if (i !== j && j !== k && i !== k) idx.push(i,j,k); };
  const steps = 80, seg = 64, full = shape === 7;
  if (shape === 8) {
    // 光滑圆顶在腰部收至 32 边。亭部每面各用三个独立顶点，保留硬棱。
    const n = 32, pole = point(0,0,1);
    let prev = Array(n).fill(pole);
    for (let i=1; i<=40; i++) {
      const u = Math.PI*i/80, s = Math.sin(u);
      const row = Array.from({length:n}, (_,j) => {
        const t = 2*Math.PI*j/n;
        return point(s*Math.cos(t), s*Math.sin(t), i===40 ? 0 : Math.cos(u));
      });
      for (let j=0; j<n; j++) {
        const k = (j+1)%n;
        face(prev[j],row[j],row[k]); face(prev[j],row[k],prev[k]);
      }
      prev = row;
    }
    for (let j=0; j<n; j++) face(copy(prev[(j+1)%n]),copy(prev[j]),point(0,0,-.90*a/c));
  } else {
    const n = full ? 2*seg : seg, pole = point(-1,0,0);
    let prev = Array(n+1).fill(pole);
    let low = full ? null : copy(pole), high = low;
    for (let i=1; i<=steps; i++) {
      const x = -Math.cos(Math.PI*i/steps);
      let z = Math.sqrt(1-x*x);
      if (shape === 4) z = x<0 ? Math.sqrt(Math.max(0,1-((3*x+1)/2)**2)) : Math.sqrt(.75)*(1-x);
      if (shape === 5) z = 1-x*x;
      const y = shape===6 ? z/Math.sqrt(1-.76*x*x) : z;
      const row = [];
      for (let j=0; j<=n; j++) {
        const t = Math.PI*j/seg;
        const seam = (i===steps && j>0) || (full && j===n);
        row.push(seam ? row[0] : point(x, y*Math.cos(t), j%seg ? z*Math.sin(t) : 0));
      }
      for (let j=0; j<n; j++) {
        face(prev[j],prev[j+1],row[j]); face(prev[j+1],row[j+1],row[j]);
      }
      if (!full) {
        // 平底沿 x 拼条带，侧壁与底边分开算法线。
        const nextLow = copy(row[n]), nextHigh = i===steps ? nextLow : copy(row[0]);
        face(low,nextHigh,nextLow); face(low,high,nextHigh);
        low=nextLow; high=nextHigh;
      }
      prev=row;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 双凸和磨顶直接求交。三种平底曲面沿射线二分唯一的出口，和上面的截面共用归一坐标。
export const DOME_GLSL = /* glsl */`
varying vec3 vDomeN;
#if SHAPE >= 7
float exitShape(vec3 o, vec3 d, out vec3 M) {
  float t = hitEllipsoid(o,d).y;
#if SHAPE == 8
  // 冠部是半椭球。射线从下面出时，求到 32 个亭面的最短正距离。
  if (t<0.0 || o.z+t*d.z<0.0) {
    t = 1e9;
    M = vec3(0.0,0.0,-1.0);
    const float angle = 3.14159265359 / 32.0;
    const vec2 rot = vec2(cos(2.0*angle),sin(2.0*angle));
    vec2 p = .90*vec2(1.0,tan(angle));
    for (int i=0;i<32;i++) {
      vec3 n = vec3(p,-1.0);
      float den = dot(d,n);
      if (den>1e-6) {
        float h = (.90*R.x-dot(o,n))/den;
        if (h<t) { t=h; M=n; }
      }
      p = mat2(rot,vec2(-rot.y,rot.x))*p;
    }
    M=normalize(M);
    return max(0.0,t);
  }
#endif
  M=domeN(o+t*d);
  return max(0.0,t);
}
#else
float profile(vec3 q) {
  if (abs(q.x)>1.0 || abs(q.y)>1.0) return 1.0;
  float x=q.x, y=q.y, z=q.z;
#if SHAPE == 4
  float r = x < 0.0 ? 1.0 - (1.5*x+.5)*(1.5*x+.5) : .75*(1.0-x)*(1.0-x);
  return y*y+z*z-r;
#elif SHAPE == 5
  float r = max(1.0-x*x,0.0);
  return y*y+z*z-r*r;
#else
  return dot(q,q)-.76*x*x*y*y-1.0;
#endif
}
vec3 profileNormal(vec3 q) {
#if SHAPE == 4
  q.x = q.x < 0.0 ? 1.5*(1.5*q.x+.5) : .75*(1.0-q.x);
#elif SHAPE == 5
  q.x *= 2.0*(1.0-q.x*q.x);
#else
  q.xy *= 1.0-.76*q.yx*q.yx;
#endif
  return normalize(q/R);
}
float exitShape(vec3 o, vec3 d, out vec3 M) {
  float l=0.0, h=2.6*R.x;
  float base=d.z < -1e-6 ? -o.z/d.z : 1e9;
  if (base<h && profile((o+d*base)/R)<=0.0) {
    M=vec3(0.0,0.0,-1.0);
    return max(0.0,base);
  }
  h=min(h,base);
  for (int i=0;i<17;i++) {
    float t=(l+h)*.5;
    vec3 q=(o+t*d)/R;
    if (profile(q)>0.0) h=t; else l=t;
  }
  M=profileNormal((o+h*d)/R);
  return h;
}
#endif
`;

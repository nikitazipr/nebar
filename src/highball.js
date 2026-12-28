import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const tau = Math.PI * 2;
const vertexShader = `
varying vec3 p,n,viewPos;
varying vec2 st;
void main(){
  p=position;
  st=uv;
  n=normalize(normalMatrix*normal);
  viewPos=(modelViewMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*vec4(viewPos,1.);
}`;
// All surface detail uses object coordinates. Only highlights follow the studio lights.
const common = `
varying vec3 p,n,viewPos;
varying vec2 st;
float hash(vec2 x){
  vec3 q=fract(vec3(x.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 uv){
  vec2 f=fract(uv),i=floor(uv);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float band(float x,float center,float width,float blur){
  return 1.-smoothstep(width,width+blur,abs(x-center));
}
float softbox(vec3 N){
  float x=N.x;
  return .28*band(x,-.78,.06,.04)+.52*band(x,-.88,.009,.014)
   +.15*band(x,.68,.026,.08)+.46*band(x,.88,.014,.017)
   +.3*band(x,.94,.009,.01)+.24*pow(1.-max(0.,N.z),3.);
}
float diffuse(vec3 N){
 return .56+.53*max(dot(N,vec3(-.48,.64,.6)),0.)+.28*max(dot(N,vec3(.9,.34,-.3)),0.);
}
`;

function material(body, options = {}) {
  return new T.ShaderMaterial({
    vertexShader,
    fragmentShader:
      common + "\nvoid main(){ vec3 N=normalize(n);\n" + body + "\n}",
    ...options,
  });
}

function mesh(parent, geometry, shader, x = 0, y = 0, z = 0, order = 0) {
  const object = new T.Mesh(geometry, shader);
  object.position.set(x, y, z);
  object.renderOrder = order;
  parent.add(object);
  return object;
}
function profile(points) {
  return new T.LatheGeometry(
    points.map(([x, y]) => new T.Vector2(x, y)),
    112,
  );
}
const layer = { transparent: true, depthWrite: false };

// Two smooth walls sandwich the ice. Explicit draw order keeps transparent
// layers stable at every angle, even as the cubes pass behind each other.
function glass(root, dark) {
  const amber = dark
    ? new T.Color(0.56, 0.19, 0.035)
    : new T.Color(0.84, 0.38, 0.052);
  const liquid = profile([
    [0, 0.22],
    [0.603, 0.22],
    [0.65, 0.27],
    [0.697, 2.63],
    [0.7, 2.67],
  ]);
  const uniforms = { amber: { value: amber } };
  const pour = (code, options) => {
    const shader = material(code, { ...options, uniforms });
    shader.fragmentShader = "uniform vec3 amber;\n" + shader.fragmentShader;
    return shader;
  };
  mesh(
    root,
    liquid,
    pour(
      `
    float h=p.y/2.67;
    float refraction=sin(18.*N.x+1.7*sin(p.y*5.));
    float light=.46+.56*h+.17*refraction+.32*band(N.x,.32,.08,.47);
    vec3 c=amber*light+vec3(.27,.105,.02)*band(p.y,.28,.012,.12);
    gl_FragColor=vec4(c,1.);
 `,
      { side: T.BackSide },
    ),
  );
  mesh(
    root,
    liquid,
    pour(
      `
   float wall=pow(max(0.,1.-N.z),1.65);
   float bottom=band(p.y,.29,.02,.075);
   vec3 c=mix(amber,vec3(.20,.045,.014),.46*wall+.17);
   c+=vec3(.36,.2,.04)*bottom;
   c+=vec3(.42,.21,.01)*band(N.x,.50,.03,.22)*(.55+.45*sin(p.y*6.));
   c*=1.-.49*band(N.x,-.54,.06,.31);
   gl_FragColor=vec4(c,.26+.57*wall+.09*(1.-p.y/2.67));
 `,
      layer,
    ),
    0,
    0,
    0,
    2,
  );
  mesh(
    root,
    new T.CircleGeometry(0.698, 112),
    pour(
      `
    gl_FragColor=vec4(amber+vec3(.24,.17,.08)*noise(p.xy*20.),.48);
 `,
      layer,
    ),
    0,
    2.65,
    0,
    3,
  ).rotation.x = -Math.PI / 2;
  const shell = profile([
    [0.59, 0.008],
    [0.651, 0.015],
    [0.683, 0.04],
    [0.695, 0.1],
    [0.75, 2.86],
    [0.748, 2.888],
    [0.73, 2.9],
    [0.718, 2.88],
  ]);
  mesh(
    root,
    shell,
    material(
      `
    float f=softbox(N)*(.84+.16*sin(4.*p.y));
    float edge=pow(1.-abs(N.z),2.);
    float a=.038+f+.34*edge;
    float foot=1.-smoothstep(.21,.25,p.y);
    float flare=band(p.y,.074,.005,.012)+band(p.y,.19,.004,.012);
    vec3 c=mix(vec3(.86,.89,.99),vec3(1.),f);
    c=mix(c,vec3(.13,.13,.17)+vec3(1.,.84,.62)*(.16+f+.61*flare+edge*.4),foot);
    gl_FragColor=vec4(c,max(a,.84*foot));
 `,
      layer,
    ),
    0,
    0,
    0,
    6,
  );
  mesh(
    root,
    shell,
    material(
      `
   gl_FragColor=vec4(.68,.74,.82,.1+softbox(-N)*.6);
 `,
      { ...layer, side: T.BackSide },
    ),
    0,
    0,
    0,
    1,
  );
  const glint = material(
    `
    float f=.31+.55*abs(N.y)+.22*sin(N.x*11.);
    gl_FragColor=vec4(vec3(.9,.92,1.)*f,.8);
 `,
    layer,
  );
  for (const [r, y, t] of [
    [0.733, 2.885, 0.018],
    [0.655, 0.04, 0.028],
    [0.659, 0.212, 0.013],
    [0.695, 2.654, 0.009],
  ]) {
    mesh(
      root,
      new T.TorusGeometry(r, t, 10, 112),
      glint,
      0,
      y,
      0,
      7,
    ).rotation.x = Math.PI / 2;
  }
}

function ice(root, dark) {
  const cube = new RoundedBoxGeometry(0.585, 0.6, 0.59, 4, 0.077);
  const frost = material(`
   vec2 uv=(p.xy+p.z*vec2(.35,.59))*4.;
   float ripple=noise(uv*4.)+.3*noise(uv*11.);
   vec3 normalIce=normalize(N+.1*vec3(ripple-.64,noise(uv*7.)-.5,0.));
   vec3 R=reflect(vec3(0,0,-1),normalIce);
   float edge=pow(1.-max(0.,N.z),2.);
   float gleam=band(R.x,.62,.054,.1)+band(R.x,-.72,.034,.065)+band(R.y,.8,.016,.07);
   float inner=band(max(max(abs(p.x),abs(p.y)),abs(p.z)-.008),.296,.001,.014);
   float fracture=band(noise(uv*1.86)+ripple*.14,.59,.001,.025);
   float facets=noise(uv*.74)+.28*noise(uv*2.7);
   float h=smoothstep(-1.08,1.4,viewPos.y);
   vec3 c=mix(${dark ? "vec3(.22,.068,.02)" : "vec3(.4,.14,.023)"},vec3(1.,.65,.21),facets*.53+.21*h);
   c*=.24+.61*diffuse(normalIce)+.18*ripple;
   c*=1.-.32*band(facets,.42,.012,.15);
   c+=vec3(.39,.21,.02)*band(facets,.77,.02,.13);
   c+=vec3(.28,.15,.045)*smoothstep(.84,.97,abs(R.y));
   c+=vec3(.68,.72,.8)*(.11*inner+.07*fracture+.48*edge+.42*gleam+.07*ripple);
   c=mix(c,vec3(.84,.85,.9),.43*smoothstep(.81,1.19,viewPos.y));
   gl_FragColor=vec4(c,1.);
 `);
  // A fixed stack of paired, hand-placed ice cubes.
  for (let layer = 0; layer < 4; layer++) {
    const angle = [0.26, 1.61, -0.78, 0.41][layer];
    for (const side of [-1, 1]) {
      const a = angle + (side < 0 ? Math.PI : 0);
      const obj = mesh(
        root,
        cube,
        frost,
        0.317 * Math.cos(a),
        0.59 + 0.643 * layer + 0.034 * side,
        0.317 * Math.sin(a),
      );
      obj.rotation.set(
        0.115 * side,
        -a + 0.09 * layer,
        0.135 * Math.sin(4 * a + layer),
        "YXZ",
      );
      if (layer === 3) {
        obj.rotation.z += 0.18;
        obj.position.y += side === 1 ? 0.044 : 0.107;
      }
    }
  }
}

function citrus(root) {
  const orange = new T.Group();
  root.add(orange);
  orange.rotation.set(-0.19, 0.67, -0.16, "YXZ");
  orange.position.set(0.51, 2.438, 0.64);
  const rind = material(`
   vec2 uv=vec2(atan(p.x,p.z),p.y);
   float dots=noise(uv*47.);
   gl_FragColor=vec4(vec3(1.,.47+.18*dots,.032)*diffuse(N)*(.79+.24*dots),1.);
 `);
  mesh(
    orange,
    new T.CylinderGeometry(0.543, 0.543, 0.12, 96, 1, true),
    rind,
  ).rotation.x = Math.PI / 2;
  const slice = material(`
   vec2 q=p.xy/.543;
   float r=length(q);
   float a=atan(q.y,q.x)*1.59155;
   float v=a+.022*sin(6.*a)+.009*sin(31.*r+3.*a);
   vec2 pulp=vec2(r*18.,v*10.);
   float grain=noise(pulp+noise(pulp)*.26);
   float d=abs(fract(v)-.5);
   float cells=noise(q*42.);
   float thread=.017+.012*cells;
   float white=smoothstep(.5-thread-.024,.5-thread,d);
   float core=1.-smoothstep(.038,.108,r+.029*grain);
   float pit=band(r+.021*cells,.861,.041,.04);
   vec3 c=mix(vec3(.89,.33,.013),vec3(1.,.77,.13),.28+.61*grain-.22*r+.14*sin(floor(v)*31.));
   c+=.09*cells+smoothstep(.76,.96,grain)*.13;
   c=mix(c,vec3(1.,.93,.63)*(.8+.19*cells),max(max(core,pit),white*.73));
   c=mix(c,vec3(1.,.52+.20*cells,.029),smoothstep(.907,.937,r));
   gl_FragColor=vec4(c*(.53+.55*diffuse(N)),1.);
 `);
  for (const sign of [-1, 1]) {
    mesh(
      orange,
      new T.CircleGeometry(0.543, 96),
      slice,
      0,
      0,
      sign * 0.06,
    ).rotation.y = sign > 0 ? 0 : Math.PI;
  }
}
function mint(root) {
  const green = material(
    `
   vec2 q=st*vec2(2.,1.)-vec2(1.,0.);
   float vein=band(q.x,0.,.014,.041)+.48*band(fract(7.*q.y-1.68*abs(q.x)+.41*q.x*q.x),.41,.016,.085);
   vec3 base=mix(vec3(.031,.17,.012),vec3(.35,.64,.095),.21+.5*q.y+.3*noise(q*18.));
   vec3 c=base+vec3(.18,.22,.05)*vein;
   gl_FragColor=vec4(c*(.56+.57*diffuse(gl_FrontFacing?N:-N)),1.);
 `,
    { side: T.DoubleSide },
  );
  for (const [a, height, span, width] of [
    [0.7, 0.4, 0.45, 0.175],
    [1.93, 0.27, 0.49, 0.192],
    [3.2, 0.32, 0.43, 0.202],
    [4.6, 0.39, 0.39, 0.172],
    [5.46, 0.57, 0.25, 0.143],
  ]) {
    const leaf = new T.PlaneGeometry(1, 1, 10, 36);
    const { uv, position } = leaf.attributes;
    for (let i = 0; i < position.count; i++) {
      const t = uv.getY(i),
        x = 2 * uv.getX(i) - 1;
      const edge =
        Math.pow(Math.sin(t * Math.PI), 0.69) *
        (1 + 0.054 * Math.cos(36 * Math.PI * t));
      position.setXYZ(
        i,
        x * width * edge,
        height * t +
          0.068 * Math.sin(t * Math.PI) +
          edge * (x * x * 0.05 + x * 0.035),
        span * Math.pow(t, 1.3),
      );
    }
    leaf.computeVertexNormals();
    mesh(root, leaf, green, -0.19, 2.78, 0.13).rotation.y = a;
  }
}

function bubbles(root) {
  const drops = new T.InstancedMesh(
    new T.SphereGeometry(1, 7, 5),
    new T.MeshBasicMaterial({
      color: 0xffe4a2,
      transparent: true,
      opacity: 0.61,
      depthWrite: false,
    }),
    260,
  );
  const point = new T.Object3D();
  for (let i = 0; i < drops.count; i++) {
    const y = 0.29 + 2.34 * ((i * 0.79754) % 1);
    const a = i * 2.39996 + 0.28 * Math.sin(i * 13);
    const radius = 0.65 + y * 0.017;
    point.position.set(Math.sin(a) * radius, y, Math.cos(a) * radius);
    point.scale.setScalar(0.0038 + 0.012 * Math.pow(Math.sin(i * 32.41), 8));
    point.updateMatrix();
    drops.setMatrixAt(i, point.matrix);
  }
  drops.renderOrder = 4;
  root.add(drops);
}

export function createHighball(canvas, tone) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  const scene = new T.Scene(),
    root = new T.Group();
  scene.add(root);
  root.position.y = -1.65;
  glass(root, tone === "cola");
  ice(root, tone === "cola");
  bubbles(root);
  citrus(root);
  mint(root);
  const camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 25);
  camera.position.set(0, 2.42, 10);
  camera.lookAt(0, 0, 0);
  let width = 0,
    height = 0;
  return {
    draw(turn) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      if (width !== w || height !== h) {
        width = w;
        height = h;
        const half = Math.max(1.91, (1.26 * h) / w);
        camera.top = half;
        camera.bottom = -half;
        camera.right = (half * w) / h;
        camera.left = -camera.right;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(w, h, false);
      }
      root.rotation.y = (turn - Math.floor(turn)) * tau;
      renderer.render(scene, camera);
    },
    dispose() {
      const resources = new Set();
      root.traverse((o) => {
        if (o.isMesh) {
          resources.add(o.geometry);
          resources.add(o.material);
        }
        if (o.isInstancedMesh) o.dispose();
      });
      resources.forEach((a) => a.dispose());
      renderer.dispose();
    },
  };
}

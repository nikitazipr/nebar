import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { colors } from "./style.js";
import { gecko } from "./gecko.js";

const tau = 2 * Math.PI;
const profiles = {
  tall: [
    [0.53, 0],
    [0.6, 0.045],
    [0.616, 0.16],
    [0.706, 2.28],
  ],
  rocks: [
    [0.72, 0],
    [0.79, 0.08],
    [0.8, 0.16],
    [0.88, 1.65],
  ],
  cup: [
    [0.46, 0],
    [0.54, 0.09],
    [0.53, 0.16],
    [0.62, 0.28],
    [0.75, 0.5],
    [0.8, 1.57],
    [0.79, 1.86],
  ],
  coupe: [
    [0.59, 0],
    [0.58, 0.064],
    [0.13, 0.122],
    [0.055, 0.21],
    [0.047, 1.1],
    [0.12, 1.22],
    [0.48, 1.34],
    [0.89, 1.59],
    [1, 1.79],
    [1.02, 1.95],
  ],
  wine: [
    [0.61, 0],
    [0.59, 0.056],
    [0.13, 0.1],
    [0.051, 0.21],
    [0.046, 0.84],
    [0.12, 0.92],
    [0.45, 1.04],
    [0.71, 1.26],
    [0.812, 1.57],
    [0.795, 1.99],
    [0.71, 2.34],
  ],
};
function mesh(parent, geo, mat, x = 0, y = 0, z = 0, order = 0) {
  const obj = new T.Mesh(geo, mat);
  obj.position.set(x, y, z);
  obj.renderOrder = order;
  parent.add(obj);
  return obj;
}
const mat = (color, roughness = 0.4, rest = {}) =>
  new T.MeshStandardMaterial({ color, roughness, ...rest });
function lathe(points) {
  return new T.LatheGeometry(
    points.map(([r, y]) => new T.Vector2(r, y)),
    80,
  );
}
function citrus(root, x, y, z, tone) {
  const g = new T.Group();
  root.add(g);
  g.position.set(x, y, z);
  g.rotation.set(0.07, -0.55, -0.27);
  const orange = ["red", "gold", "berry"].includes(tone),
    green = ["green", "lime"].includes(tone);
  const rind = mat(green ? "#60a115" : orange ? "#fd6c03" : "#ffc400");
  const flesh = mat(orange ? "#ff8c08" : green ? "#cfef56" : "#ffda14", 0.24);
  const pith = mat("#fff4b0"),
    juice = mat(orange ? "#ffae37" : "#fff490");
  mesh(g, new T.CylinderGeometry(0.465, 0.465, 0.092, 64), rind).rotation.x =
    Math.PI / 2;
  mesh(g, new T.CylinderGeometry(0.433, 0.433, 0.096, 64), pith).rotation.x =
    Math.PI / 2;
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10;
    const wedge = new T.RingGeometry(
      0.039,
      0.397,
      12,
      1,
      a + 0.022,
      tau / 10 - 0.047,
    );
    mesh(g, wedge, flesh, 0, 0, 0.05);
    for (let j = 0; j < 4; j++) {
      const b = a + 0.09 + 0.14 * j,
        rad = 0.14 + 0.044 * ((j + 3 * i) % 5);
      mesh(
        g,
        new T.SphereGeometry(0.009, 6, 4),
        juice,
        rad * Math.cos(b),
        rad * Math.sin(b),
        0.05,
      ).scale.set(6, 1, 0.55);
      g.children.at(-1).rotation.z = b;
    }
  }
}
function drink(root, { glass, tone, tea }, mascot) {
  const profile = profiles[glass],
    [radius, rim] = profile.at(-1);
  const foot = ["wine", "coupe"].includes(glass) ? 5 : 2;
  const inside = profile.slice(foot).map(([r, y]) => [r - 0.035, y]);
  const clear = new T.MeshPhysicalMaterial({
    color: "#fff7fa",
    roughness: 0.076,
    transparent: true,
    opacity: 0.07,
    metalness: 0.08,
    envMapIntensity: 1.2,
    depthWrite: false,
    side: T.DoubleSide,
    specularIntensity: 0.35,
  });
  const edge = mat("#fffaff", 0.12, {
    metalness: 0.42,
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
  });
  mesh(
    root,
    lathe([[0, 0], ...profile, ...inside.slice().reverse(), [0, inside[0][1]]]),
    clear,
    0,
    0,
    0,
    6,
  );
  const ring = (r, y, t) => {
    mesh(root, new T.TorusGeometry(r, t, 10, 80), edge, 0, y, 0, 7).rotation.x =
      Math.PI / 2;
  };
  ring(radius - 0.016, rim, 0.022);
  ring(profile[0][0], 0.036, 0.035);
  if (foot === 2) ring(profile[2][0] - 0.018, 0.15, 0.021);
  if (glass === "cup")
    mesh(
      root,
      new T.TorusGeometry(0.393, 0.075, 12, 50, Math.PI * 1.2),
      clear,
      0.78,
      1,
      0,
      5,
    ).rotation.z = -Math.PI * 0.6;
  const fill = rim - (glass === "coupe" ? 0.14 : 0.25);
  const [r0, h0] = inside.at(-2),
    rad = r0 + ((radius - 0.035 - r0) * (fill - h0)) / (rim - h0);
  const [top, bottom] = colors[tone];
  const sides = lathe([[0, inside[0][1]], ...inside.slice(0, -1), [rad, fill]]);
  const verts = sides.attributes.position,
    original = verts.array.slice(),
    tint = [];
  for (let i = 0; i < verts.count; i++) {
    const t = (verts.getY(i) - inside[0][1]) / (fill - inside[0][1]);
    const c = new T.Color(bottom).lerp(
      new T.Color(top),
      t * t * 0.79 + Math.sin(verts.getX(i) * 5) * 0.049,
    );
    tint.push(...c.toArray());
  }
  sides.setAttribute("color", new T.Float32BufferAttribute(tint, 3));
  mesh(
    root,
    sides,
    mat("white", 0.43, {
      vertexColors: true,
      envMapIntensity: 0.15,
      transparent: true,
      opacity: 0.965,
      depthWrite: false,
    }),
    0,
    0,
    0,
    3,
  );
  const lid = new T.CircleGeometry(rad, 80);
  lid.rotateX(-Math.PI / 2);
  mesh(
    root,
    lid,
    mat(top, 0.17, {
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      side: T.DoubleSide,
    }),
    0,
    fill,
    0,
    2,
  );
  const ice = [];
  if (glass !== "cup" && glass !== "coupe") {
    const frost = new T.MeshPhysicalMaterial({
      roughness: 0.11,
      clearcoat: 1,
      transparent: true,
      opacity: 0.36,
      color: "#fffbf2",
      envMapIntensity: 0.7,
      depthWrite: false,
    });
    const cube = new RoundedBoxGeometry(0.47, 0.445, 0.474, 3, 0.075);
    for (let i = 0; i < 5; i++) {
      const a = (i * tau) / 5;
      const block = mesh(
        root,
        cube,
        frost,
        rad * 0.56 * Math.sin(a),
        fill - 0.072 + 0.093 * Math.sin(i * 7),
        rad * 0.56 * Math.cos(a),
        4,
      );
      block.rotation.set(0.27 * i, 0.88 * i, 0.37 * i);
      ice.push([block, block.position.y]);
    }
  }
  const bead = new T.SphereGeometry(1, 9, 6);
  const drop = mat("#fff6bd", 0.06, {
    transparent: true,
    opacity: 0.58,
    metalness: 0.27,
    depthWrite: false,
  });
  const bubbles = new T.InstancedMesh(bead, drop, 145);
  if (!tea) root.add(bubbles);
  bubbles.renderOrder = 5;
  const obj = new T.Object3D();
  for (let i = 0; i < 145; i++) {
    const y = inside[0][1] + (fill - inside[0][1]) * ((i * 0.754877) % 1);
    const idx = inside.findIndex((p) => p[1] >= y),
      [ra, ya] = inside[Math.max(0, idx - 1)],
      [rb, yb] = inside[idx];
    const angle = Math.sin(i * 17) * 1.47,
      r = ra + ((rb - ra) * (y - ya)) / (yb - ya || 1) + 0.005;
    obj.position.set(Math.sin(angle) * r, y, Math.cos(angle) * r);
    obj.scale.setScalar(0.005 + 0.019 * Math.pow(Math.cos(i * 9), 6));
    obj.updateMatrix();
    bubbles.setMatrixAt(i, obj.matrix);
  }
  // Softbox reflections across the curved wall.
  for (const [a, w] of [
    [-0.98, 0.13],
    [-0.75, 0.033],
    [1.18, 0.092],
    [0.89, 0.019],
  ]) {
    const strip = new T.LatheGeometry(
      profile.slice(foot).map(([r, y]) => new T.Vector2(r + 0.003, y)),
      5,
      a,
      w,
    );
    mesh(
      root,
      strip,
      new T.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: w > 0.05 ? 0.32 : 0.6,
        depthWrite: false,
        side: T.DoubleSide,
      }),
      0,
      0,
      0,
      8,
    );
  }
  if (!tea) citrus(root, -radius + 0.026, rim - 0.116, 0.27, tone);
  const watch = mascot ? gecko(root, rim) : null;
  return {
    height: rim,
    move(slope, yaw, tilt, blink) {
      watch?.(yaw, tilt, blink);
      for (let i = 0; i < verts.count; i++) {
        if (Math.abs(original[i * 3 + 1] - fill) < 0.001)
          verts.setY(i, fill + slope * verts.getX(i));
      }
      verts.needsUpdate = true;
      const cap = lid.attributes.position;
      for (let i = 0; i < cap.count; i++) cap.setY(i, slope * cap.getX(i));
      cap.needsUpdate = true;
      lid.computeVertexNormals();
      for (const [b, y] of ice) {
        b.position.y = y + b.position.x * slope;
        b.rotation.z = (b.rotation.x * 0.37) / 0.27 + slope * 0.76;
      }
    },
  };
}

export function mount(canvas, variant, mascot = true, onFrame) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  const scene = new T.Scene(),
    pivot = new T.Group(),
    root = new T.Group();
  scene.add(pivot);
  pivot.add(root);
  const pmrem = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.36;
  room.dispose();
  pmrem.dispose();
  const sun = new T.DirectionalLight("#fff2d6", 1.38);
  sun.position.set(-3, 5, 4);
  const rim = new T.DirectionalLight("#ffd5e6", 1.28);
  rim.position.set(3, 2, -4);
  scene.add(sun, rim, new T.HemisphereLight("#fff4ff", "#ffccc6", 0.55));
  const model = drink(root, variant, mascot);
  root.position.set(
    mascot ? -0.23 : 0,
    -(model.height + (mascot ? 0.63 : 0.24)) / 2,
    0,
  );
  const camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 30);
  camera.position.set(0, 2.5, 10);
  camera.lookAt(0, 0, 0);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let yaw = 0,
    tilt = 0,
    velocity = 0,
    wave = 0,
    aim = 0,
    turn = 0,
    last = 0,
    frame,
    down,
    blinkAt = -1e4;
  function render(time) {
    const dt = Math.min(0.033, (time - last) / 1000 || 0.016);
    last = time;
    const prev = tilt;
    tilt = T.MathUtils.damp(tilt, aim, 13, dt);
    yaw = T.MathUtils.damp(yaw, turn, 10, dt);
    // Damped free-surface mode. A tilt impulse excites a wave around world level.
    velocity += (-98 * wave - 5.6 * velocity) * dt - 4 * (tilt - prev);
    wave += velocity * dt;
    pivot.rotation.z = tilt;
    pivot.rotation.y = yaw;
    model.move(
      T.MathUtils.clamp(-tilt + wave, -0.18, 0.18),
      yaw,
      tilt,
      Math.max(0, 1 - Math.abs(time - blinkAt - 115) / 85),
    );
    renderer.render(scene, camera);
    if (onFrame && !renderer.getContext().isContextLost()) {
      onFrame();
      onFrame = null;
    }
    frame = null;
    if (
      Math.abs(yaw - turn) +
        Math.abs(tilt - aim) +
        Math.abs(velocity) +
        Math.abs(wave) >
        0.001 ||
      time - blinkAt < 240
    )
      kick();
  }
  function kick() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function resizeScene() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const size = Math.max(
      (model.height + (mascot ? 1.1 : 0.74)) / 2,
      ((mascot ? 1.87 : 1.42) * h) / w,
    );
    camera.top = size;
    camera.bottom = -size;
    camera.right = (size * w) / h;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    kick();
  }
  const resize = new ResizeObserver(resizeScene);
  resizeScene();
  resize.observe(canvas);
  canvas.onpointerdown = (e) => {
    if (reduced.matches) return;
    canvas.setPointerCapture(e.pointerId);
    down = e.clientX;
    blinkAt = performance.now();
    velocity += 0.93;
    kick();
  };
  canvas.onpointermove = (e) => {
    if (reduced.matches) return;
    const x =
      down == null
        ? (e.offsetX / canvas.clientWidth - 0.5) * 0.48
        : T.MathUtils.clamp((e.clientX - down) / 95, -1.12, 1.12);
    turn = x;
    aim = -x * 0.12;
    kick();
  };
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onpointerleave =
      () => {
        down = null;
        turn = aim = 0;
        kick();
      };
  return () => {
    resize.disconnect();
    cancelAnimationFrame(frame);
    canvas.onpointerdown =
      canvas.onpointerup =
      canvas.onpointermove =
      canvas.onpointercancel =
      canvas.onpointerleave =
        null;
    const assets = new Set();
    scene.traverse((o) => {
      if (o.geometry) {
        assets.add(o.geometry);
        assets.add(o.material);
        if (o.material.bumpMap) assets.add(o.material.bumpMap);
        if (o.isInstancedMesh) o.dispose();
      }
    });
    assets.forEach((a) => a.dispose());
    env.dispose();
    renderer.dispose();
  };
}

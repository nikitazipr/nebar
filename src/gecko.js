import * as T from "three";

const cubic = (a, b, c, d, t) =>
  b +
  0.5 *
    t *
    (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
const V = (...xyz) => new T.Vector3(...xyz);
function surface() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  let seed = 87;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = "#444";
  g.fillRect(0, 0, 512, 256);
  for (let y = 0; y <= 32; y++)
    for (let x = 0; x <= 64; x++) {
      const u = x * 8 + 4 * (y % 2),
        v = y * 8,
        r = 3.6 + rand();
      const f = g.createRadialGradient(u - 1, v - 1, 0.3, u, v, r);
      f.addColorStop(0, "#fff");
      f.addColorStop(0.74, "#aaa");
      f.addColorStop(1, "#333");
      g.fillStyle = f;
      g.fillRect(u - r, v - r, 2 * r, 2 * r);
    }
  const texture = new T.CanvasTexture(c);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}

// Sweep connected anatomical sections along a centreline. Each point carries
// its own lateral radius and depth. A transported frame keeps the tail smooth.
function loft(parent, material, sections, detail = 32, tint = false) {
  const path = new T.CatmullRomCurve3(sections.map((a) => V(...a.slice(0, 3))));
  const steps = (sections.length - 1) * 6;
  const pos = [],
    uv = [],
    index = [],
    colors = [];
  let side = V(0, 0, 1);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      p = path.getPoint(t),
      tangent = path.getTangent(t);
    const up = side.clone().cross(tangent).normalize();
    side = tangent.clone().cross(up).normalize();
    const a = Math.min(Math.floor(i / 6), sections.length - 2),
      f = i / 6 - a;
    function radius(k) {
      const v = (j) =>
        sections[T.MathUtils.clamp(j, 0, sections.length - 1)][k] ??
        sections[T.MathUtils.clamp(j, 0, sections.length - 1)][3];
      return Math.max(0.001, cubic(v(a - 1), v(a), v(a + 1), v(a + 2), f));
    }
    const h = radius(3),
      d = radius(4);
    for (let j = 0; j <= detail; j++) {
      const angle = (2 * Math.PI * j) / detail,
        co = Math.cos(angle),
        si = Math.sin(angle);
      const point = p
        .clone()
        .addScaledVector(up, co * h)
        .addScaledVector(side, si * d);
      pos.push(...point.toArray());
      uv.push(t, j / detail);
      if (tint) {
        const col = new T.Color("#7acc29").lerp(
          new T.Color("#009661"),
          t * 0.92,
        );
        if (co < -0.28)
          col.lerp(new T.Color("#fff6ba"), Math.min(1, (-co - 0.28) * 4));
        if (co > 0 && Math.sin(t * 72 + si * 3) > 0.48 && t > 0.14)
          col.lerp(new T.Color("#1b8361"), 0.54);
        if (
          co > -0.2 &&
          Math.sin(t * 145 + co * 11) * Math.cos(angle * 13 + t * 12) > 0.54
        )
          col.set("#fff17d");
        colors.push(...col.toArray());
      }
      const b = i * (detail + 1) + j;
      if (i && j)
        index.push(b - detail - 2, b - detail - 1, b, b - detail - 2, b, b - 1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  if (tint) geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new T.Mesh(geo, material);
  parent.add(mesh);
  return mesh;
}

export function gecko(root, rim) {
  const g = new T.Group();
  root.add(g);
  g.position.set(0.12, rim + 0.11, 0);
  const skin = surface();
  const mat = (color, extras = {}) =>
    new T.MeshStandardMaterial({ color, roughness: 0.58, ...extras });
  const body = mat("white", {
    bumpMap: skin,
    bumpScale: 0.039,
    vertexColors: true,
    side: T.DoubleSide,
  });
  const green = mat("#8ad132", {
    bumpMap: skin,
    bumpScale: 0.025,
    side: T.DoubleSide,
  });
  const jade = mat("#72bf37", {
    bumpMap: skin,
    bumpScale: 0.025,
    side: T.DoubleSide,
  });
  const cream = mat("#fff5c6"),
    dot = mat("#ffe173"),
    dark = mat("#372133", { side: T.DoubleSide });
  const black = new T.MeshPhysicalMaterial({
    color: "#120b14",
    roughness: 0.13,
    clearcoat: 1,
  });
  const sphere = new T.SphereGeometry(1, 36, 22);
  function oval(parent, m, x, y, z, w, h, d) {
    const mesh = new T.Mesh(sphere, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  loft(
    g,
    body,
    [
      [-0.07, 0.18, 0.1, 0.12, 0.17],
      [0.16, 0.19, 0.07, 0.23, 0.25],
      [0.41, 0.15, 0.02, 0.295, 0.3],
      [0.67, 0.046, 0.015, 0.28, 0.27],
      [0.87, -0.17, 0, 0.22, 0.24],
      [0.99, -0.42, -0.03, 0.17, 0.19],
      [1.04, -0.69, -0.04, 0.145],
      [1.15, -0.98, -0.04, 0.123],
      [1.4, -1.07, 0, 0.1],
      [1.61, -0.94, 0.025, 0.078],
      [1.62, -0.74, 0.05, 0.057],
      [1.49, -0.66, 0.07, 0.044],
      [1.4, -0.74, 0.1, 0.025],
      [1.45, -0.81, 0.12, 0.002],
    ],
    56,
    true,
  );
  const head = new T.Group();
  head.position.set(0.04, 0.16, 0.17);
  head.rotation.y = 0.64;
  g.add(head);
  loft(
    head,
    green,
    [
      [-0.77, -0.042, 0, 0.01, 0.015],
      [-0.73, -0.02, 0, 0.11, 0.17],
      [-0.6, 0.019, 0, 0.202, 0.3],
      [-0.36, 0.057, 0, 0.31, 0.4],
      [-0.17, 0.05, 0, 0.31, 0.39],
      [0.04, 0.022, 0, 0.234, 0.264],
      [0.175, 0, 0, 0.08, 0.12],
    ],
    48,
  );
  oval(head, cream, -0.413, -0.103, 0.005, 0.35, 0.127, 0.325);
  const eyes = [];
  for (const sign of [-1, 1]) {
    const e = new T.Group();
    e.position.set(-0.408, 0.151, 0.293 * sign);
    e.rotation.y = -0.54 * sign;
    head.add(e);
    oval(e, jade, 0, 0, 0, 0.215, 0.224, 0.152);
    oval(e, dot, 0, 0.008, sign * 0.049, 0.193, 0.2, 0.143);
    oval(e, black, -0.008, 0.011, sign * 0.098, 0.17, 0.182, 0.118);
    oval(
      e,
      new T.MeshBasicMaterial({ color: 0xffffff }),
      -0.074,
      0.084,
      sign * 0.202,
      0.046,
      0.051,
      0.025,
    );
    oval(e, cream, 0.018, 0.046, sign * 0.215, 0.016, 0.018, 0.009);
    eyes.push(e);
    oval(head, dark, -0.684, 0.07, 0.193 * sign, 0.023, 0.025, 0.02);
    loft(
      head,
      dark,
      [
        [-0.765, -0.057, 0, 0.009],
        [-0.714, -0.076, 0.175 * sign, 0.01],
        [-0.608, -0.081, 0.289 * sign, 0.011],
        [-0.42, -0.074, 0.362 * sign, 0.011],
        [-0.276, -0.037, 0.39 * sign, 0.006],
      ],
      10,
    );
    for (let k = 0; k < 5; k++)
      oval(
        head,
        dot,
        -0.21 + 0.047 * k,
        -0.009 + 0.044 * (k % 2),
        (0.384 - 0.016 * k) * sign,
        0.021,
        0.018,
        0.012,
      );
  }
  // Elbows, palms and five tapered, adhesive toes per foot.
  function foot(points, side, rear = false) {
    loft(g, jade, points, 18);
    const [x, y, z] = points.at(-1);
    oval(g, green, x, y, z, 0.094, 0.064, 0.061);
    for (let i = -2; i <= 2; i++) {
      const dx = i * 0.071 + (rear ? -0.06 : 0),
        dy = -0.17 + 0.027 * Math.abs(i);
      const end = [x + dx, y + dy, z + side * 0.04];
      loft(
        g,
        green,
        [
          [x, y, z, 0.032],
          [x + dx * 0.57, y + dy * 0.38, z + 0.04 * side, 0.024],
          [...end, 0.021],
        ],
        10,
      );
      oval(g, green, ...end, 0.036, 0.044, 0.033).rotation.z = dx * 3;
    }
  }
  for (const s of [-1, 1]) {
    foot(
      [
        [0.199, 0.19, 0.14 * s, 0.087],
        [0.334, 0.135, 0.36 * s, 0.098],
        [0.285, 0.015, 0.55 * s, 0.078],
        [0.058, -0.095, 0.714 * s, 0.061],
      ],
      s,
    );
    foot(
      [
        [0.8, -0.125, 0.115 * s, 0.111],
        [0.681, -0.32, 0.31 * s, 0.12],
        [0.878, -0.382, 0.375 * s, 0.075],
        [0.928, -0.596, 0.325 * s, 0.054],
      ],
      s,
      true,
    );
  }
  return (yaw, tilt, blink) => {
    head.rotation.y = 0.64 + yaw * 0.32;
    head.rotation.z = -0.05 + tilt * 0.13;
    for (const e of eyes) e.scale.y = 1 - blink * 0.94;
  };
}

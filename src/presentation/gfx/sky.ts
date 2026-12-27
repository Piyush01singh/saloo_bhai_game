import * as THREE from "three";
import { canvas2d, canvasTexture, getNoiseTexture, seededRandom } from "./common";
import { FOG_COLOR } from "./fog";

export const MOON_DIR = new THREE.Vector3(-0.42, 0.56, 0.62).normalize();

function skyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uNoise: { value: getNoiseTexture() },
      uMoonDir: { value: MOON_DIR },
      uHorizon: { value: FOG_COLOR },
      uCloudCover: { value: 0.62 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCloudCover;
      uniform sampler2D uNoise;
      uniform vec3 uMoonDir;
      uniform vec3 uHorizon;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        float up = clamp(d.y, 0.0, 1.0);
        vec3 zenith = vec3(0.0035, 0.006, 0.017);
        vec3 col = mix(uHorizon, zenith, pow(up, 0.42));

        // Sodium haze thrown up by the city, stronger toward the bazaar side.
        float city = pow(1.0 - up, 6.0);
        float side = 0.55 + 0.45 * dot(normalize(d.xz + 1e-4), vec2(0.62, -0.78));
        col += vec3(0.085, 0.040, 0.016) * city * side;
        col += vec3(0.020, 0.008, 0.028) * city * (1.0 - side);

        float moonDot = max(dot(d, uMoonDir), 0.0);
        vec2 cp = d.xz / (d.y + 0.22);
        float drift = uTime * 0.0035;
        float n = texture2D(uNoise, cp * 0.115 + vec2(drift, drift * 0.4)).r * 0.62
                + texture2D(uNoise, cp * 0.34 - vec2(drift * 1.7, 0.0)).g * 0.27
                + texture2D(uNoise, cp * 1.05).b * 0.11;
        float cloud = smoothstep(1.02 - uCloudCover, 1.02 - uCloudCover + 0.30, n) * smoothstep(0.015, 0.16, d.y);
        float thick = smoothstep(0.45, 0.85, n);

        // Stars only in the gaps.
        float star = step(0.9965, texture2D(uNoise, cp * 2.7).a);
        col += vec3(0.35, 0.4, 0.5) * star * (1.0 - cloud) * smoothstep(0.2, 0.55, up);

        float disk = smoothstep(0.99955, 0.99972, dot(d, uMoonDir));
        float crater = 0.78 + 0.22 * texture2D(uNoise, d.xz * 14.0).g;
        col += vec3(0.95, 1.0, 1.1) * disk * crater * 2.4 * (1.0 - cloud * 0.85);
        col += vec3(0.11, 0.15, 0.23) * pow(moonDot, 80.0) + vec3(0.025, 0.036, 0.062) * pow(moonDot, 8.0);

        vec3 cloudCol = mix(vec3(0.050, 0.041, 0.045), vec3(0.014, 0.018, 0.032), smoothstep(0.0, 0.5, up));
        cloudCol += vec3(0.11, 0.13, 0.18) * pow(moonDot, 12.0) * (1.0 - thick * 0.8);
        cloudCol *= 0.78 + 0.44 * (1.0 - thick);
        col = mix(col, cloudCol, cloud * 0.9);

        col = mix(uHorizon, col, smoothstep(-0.01, 0.085, d.y));
        gl_FragColor = vec4(col, 1.0);
      }`
  });
}

export function createSkyDome(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skyMaterial());
  mesh.frustumCulled = false;
  // After other opaques so the depth test skips covered pixels.
  mesh.renderOrder = 50;
  return mesh;
}

/**
 * Image-based light for every PBR material: the same night sky plus a ring of shopfront and
 * street-lamp panels, so clear coat, glass and puddles pick up believable coloured highlights.
 */
export function buildSkyEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const dome = createSkyDome();
  dome.scale.setScalar(1);
  scene.add(dome);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(40, 24),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.012, 0.015) })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2;
  scene.add(ground);

  const rand = seededRandom(404);
  const colors = [
    [2.6, 1.35, 0.45], [2.6, 1.35, 0.45], [2.4, 1.6, 0.8], [0.9, 1.7, 2.1], [2.3, 0.3, 0.55], [0.3, 1.9, 1.4]
  ];
  const panel = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rand() * 0.1;
    const c = colors[Math.floor(rand() * colors.length)];
    const k = 0.35 + rand() * 0.9;
    const m = new THREE.Mesh(panel, new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] * k, c[1] * k, c[2] * k) }));
    const r = 14 + rand() * 6;
    m.position.set(Math.cos(a) * r, -0.4 + rand() * 3.2, Math.sin(a) * r);
    m.scale.set(0.35 + rand() * 1.5, 0.18 + rand() * 0.55, 1);
    m.lookAt(0, m.position.y, 0);
    scene.add(m);
  }
  // Overcast fill from above keeps upward-facing surfaces from going black.
  const fill = new THREE.Mesh(
    new THREE.CircleGeometry(9, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.11, 0.14, 0.22), side: THREE.DoubleSide })
  );
  fill.rotation.x = Math.PI / 2;
  fill.position.y = 16;
  scene.add(fill);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.02, 0.1, 200);
  pmrem.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  return target.texture;
}

/** Distant Mumbai-like skyline on a ring that travels with the camera, so it never gets closer. */
export function createSkyline(): THREE.Mesh {
  const W = 2048;
  const H = 256;
  const [c, ctx] = canvas2d(W, H);
  const rand = seededRandom(5521);
  const layer = (base: string, minH: number, maxH: number, windowAlpha: number) => {
    let x = 0;
    while (x < W) {
      const w = 14 + rand() * 46;
      const tall = rand() < 0.07;
      const h = minH + rand() * (maxH - minH) * (tall ? 1.9 : 1);
      ctx.fillStyle = base;
      ctx.fillRect(x, H - h, w + 1, h);
      if (rand() < 0.3) ctx.fillRect(x + w * 0.3, H - h - 6, w * 0.25, 6);
      if (tall) {
        ctx.fillRect(x + w * 0.48, H - h - 22, 2, 22);
        ctx.fillStyle = "#ff3b30";
        ctx.fillRect(x + w * 0.48 - 1, H - h - 24, 4, 4);
      }
      for (let wy = H - h + 5; wy < H - 6; wy += 6) {
        for (let wx = x + 3; wx < x + w - 4; wx += 6) {
          if (rand() > 0.13) continue;
          const warm = rand() < 0.75;
          ctx.fillStyle = warm ? `rgba(255,190,110,${windowAlpha * rand()})` : `rgba(170,210,255,${windowAlpha * rand()})`;
          ctx.fillRect(wx, wy, 2.4, 2.6);
        }
      }
      x += w;
    }
  };
  layer("#1a2030", 46, 108, 0.5);
  layer("#121723", 26, 70, 0.85);
  const haze = ctx.createLinearGradient(0, H - 70, 0, H);
  haze.addColorStop(0, "rgba(28,34,51,0)");
  haze.addColorStop(1, "rgba(28,34,51,1)");
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = haze;
  ctx.fillRect(0, H - 70, W, 70);

  const tex = canvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  const radius = 260;
  const height = 62;
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, 64, 1, true).translate(0, height / 2 - 3, 0),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.BackSide, fog: false })
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

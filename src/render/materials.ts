import * as THREE from 'three';

/** Uniforms shared by every surface material (time, dynamic player light). */
export const shared = {
  uTime: { value: 0 },
  uPlayerPos: { value: new THREE.Vector3() },
  uPlayerCol: { value: new THREE.Color(0x22e6ff) },
  uLightPos: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
  uLightCol: { value: [new THREE.Color(0), new THREE.Color(0), new THREE.Color(0)] },
};

const surfaceVert = /* glsl */ `
varying vec3 vLocal;
varying vec3 vHalf;
varying vec3 vN;
varying vec3 vWorld;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec3 sc = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  vLocal = position * sc;
  vHalf = sc * 0.5;
  vN = normal;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const surfaceFrag = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uEdge;
uniform vec3 uGrid;
uniform vec3 uWarnCol;
uniform float uTime;
uniform float uAlpha;
uniform float uWarn;
uniform float uEdgeW;
uniform float uGlow;
uniform float uGridAmt;
uniform float uStripes;
uniform vec3 uPlayerPos;
uniform vec3 uPlayerCol;
uniform vec3 uLightPos[3];
uniform vec3 uLightCol[3];
varying vec3 vLocal;
varying vec3 vHalf;
varying vec3 vN;
varying vec3 vWorld;
#include <common>
#include <fog_pars_fragment>

float gridLine(vec2 p) {
  vec2 f = fract(p);
  vec2 d2 = min(f, 1.0 - f);
  float d = min(d2.x, d2.y);
  float w = max(fwidth(p.x), fwidth(p.y)) * 1.2;
  return 1.0 - smoothstep(0.0, w + 0.01, d);
}

void main() {
  vec3 n = abs(vN);
  vec2 p; vec2 h; vec2 gp;
  if (n.y > 0.5) { p = vLocal.xz; h = vHalf.xz; gp = vWorld.xz; }
  else if (n.x > 0.5) { p = vLocal.zy; h = vHalf.zy; gp = vWorld.zy; }
  else { p = vLocal.xy; h = vHalf.xy; gp = vWorld.xy; }
  vec2 d = h - abs(p);
  float e = min(d.x, d.y);
  float edge = 1.0 - smoothstep(0.0, uEdgeW, e);
  float halo = exp(-e * 2.5) * 0.25;

  float light = n.y > 0.5 ? (vN.y > 0.0 ? 1.0 : 0.55) : (0.55 + 0.25 * n.x);
  vec3 col = uBase * light;

  float grid = gridLine(gp / 2.0);
  float topFace = n.y > 0.5 ? 1.0 : 0.35;
  float scan = 0.5 + 0.5 * sin((vWorld.x + vWorld.z) * 0.35 - uTime * 2.2);
  col += uGrid * grid * uGridAmt * topFace * (0.55 + 0.45 * scan);

  if (uStripes > 0.0) {
    float s = step(0.5, fract((p.x + p.y) * 0.9 - uTime * 0.6));
    col += uEdge * s * 0.07 * uStripes;
  }

  vec3 ec = mix(uEdge, uWarnCol, clamp(uWarn, 0.0, 1.0));
  float pulse = 0.85 + 0.15 * sin(uTime * 3.0 + vWorld.z * 0.2);
  col += ec * (edge * uGlow * pulse + halo);

  // dynamic lights: player light + a few hazard lights
  vec3 Nw = normalize(vN);
  vec3 L = uPlayerPos - vWorld;
  float dl = length(L);
  col += uPlayerCol * max(dot(Nw, L / max(dl, 0.001)), 0.0) * 0.6 / (1.0 + dl * dl * 0.12);
  for (int i = 0; i < 3; i++) {
    vec3 Li = uLightPos[i] - vWorld;
    float di = length(Li);
    col += uLightCol[i] * (0.3 + 0.7 * max(dot(Nw, Li / max(di, 0.001)), 0.0)) / (1.0 + di * di * 0.08);
  }

  col = clamp(col, 0.0, 12.0);
  if (any(isnan(col))) col = vec3(0.0);
  gl_FragColor = vec4(col, uAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export interface SurfaceOpts {
  base: number;
  edge: number;
  grid?: number;
  glow?: number;
  gridAmt?: number;
  edgeW?: number;
  transparent?: boolean;
  stripes?: number;
  warn?: number;
}

export function surfaceMaterial(o: SurfaceOpts): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    vertexShader: surfaceVert,
    fragmentShader: surfaceFrag,
    fog: true,
    transparent: !!o.transparent,
    depthWrite: !o.transparent,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uBase: { value: new THREE.Color(o.base) },
      uEdge: { value: new THREE.Color(o.edge) },
      uGrid: { value: new THREE.Color(o.grid ?? o.edge) },
      uWarnCol: { value: new THREE.Color(o.warn ?? 0xff3355) },
      uAlpha: { value: 1 },
      uWarn: { value: 0 },
      uEdgeW: { value: o.edgeW ?? 0.07 },
      uGlow: { value: o.glow ?? 2.4 },
      uGridAmt: { value: o.gridAmt ?? 0.5 },
      uStripes: { value: o.stripes ?? 0 },
      uTime: shared.uTime,
      uPlayerPos: shared.uPlayerPos,
      uPlayerCol: shared.uPlayerCol,
      uLightPos: shared.uLightPos,
      uLightCol: shared.uLightCol,
    },
  });
  return m;
}

/** Additive glowing material with HDR intensity so bloom picks it up. */
export function glowMaterial(color: number, intensity = 3, opacity = 1): THREE.MeshBasicMaterial {
  const c = new THREE.Color(color).multiplyScalar(intensity);
  return new THREE.MeshBasicMaterial({
    color: c,
    transparent: opacity < 1,
    opacity,
    blending: opacity < 1 ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: opacity >= 1,
    fog: true,
  });
}

/** Scrolling energy field (gravity zones, finish curtain). */
export function fieldMaterial(color: number, dir = 1, strength = 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uTime: shared.uTime,
      uDir: { value: dir },
      uStrength: { value: strength },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime; uniform float uDir; uniform float uStrength;
      varying vec2 vUv; varying vec3 vW;
      void main(){
        float bands = fract(vW.y * 0.6 - uTime * 1.2 * uDir);
        float b = smoothstep(0.0, 0.15, bands) * (1.0 - smoothstep(0.15, 0.5, bands));
        float streak = pow(0.5 + 0.5 * sin(vW.x * 3.1 + vW.z * 2.3 + uTime * 0.7), 8.0);
        float edge = pow(max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0, 6.0);
        float a = (0.06 + b * 0.22 + streak * 0.15 + edge * 0.5) * uStrength;
        gl_FragColor = vec4(uColor * 1.6 * a, a);
      }
    `,
  });
}

/** Canvas-rendered holographic text texture. */
export function textTexture(text: string, sub: string | undefined, color: string, w = 1024, h = 320): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, w, h);
  g.strokeStyle = color;
  g.globalAlpha = 0.9;
  g.lineWidth = 6;
  g.strokeRect(10, 10, w - 20, h - 20);
  g.globalAlpha = 0.12;
  g.fillStyle = color;
  g.fillRect(10, 10, w - 20, h - 20);
  g.globalAlpha = 1;
  // corner brackets
  g.lineWidth = 14;
  const L = 60;
  for (const [x, y, sx, sy] of [
    [10, 10, 1, 1],
    [w - 10, 10, -1, 1],
    [10, h - 10, 1, -1],
    [w - 10, h - 10, -1, -1],
  ]) {
    g.beginPath();
    g.moveTo(x, y + sy * L);
    g.lineTo(x, y);
    g.lineTo(x + sx * L, y);
    g.stroke();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.shadowColor = color;
  g.shadowBlur = 30;
  g.font = `800 ${sub ? 120 : 150}px Orbitron, "Segoe UI", sans-serif`;
  g.fillText(text, w / 2, sub ? h * 0.42 : h / 2, w - 80);
  if (sub) {
    g.shadowBlur = 12;
    g.fillStyle = color;
    g.font = `600 46px Rajdhani, "Segoe UI", sans-serif`;
    g.fillText(sub, w / 2, h * 0.78, w - 80);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function hex(c: number) {
  return '#' + c.toString(16).padStart(6, '0');
}

import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/**
 * Final display-space grade: vignette, speed-driven chromatic aberration and
 * radial streaks, subtle scanlines + film grain, and a hit flash.
 */
export function createGradePass(): ShaderPass {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uSpeed: { value: 0 },
      uFlash: { value: 0 },
      uFlashCol: { value: new THREE.Color(0xff2a4a) },
      uTint: { value: new THREE.Color(0x22e6ff) },
      uRes: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uTime, uSpeed, uFlash;
      uniform vec3 uFlashCol, uTint;
      uniform vec2 uRes;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 c = vUv - 0.5;
        float r = length(c);
        vec2 dir = r > 0.0001 ? c / r : vec2(0.0);
        // chromatic aberration grows toward the edges and with speed
        float ca = (0.0012 + uSpeed * 0.006) * r * r * 4.0;
        vec3 col;
        col.r = texture2D(tDiffuse, vUv + dir * ca).r;
        col.g = texture2D(tDiffuse, vUv).g;
        col.b = texture2D(tDiffuse, vUv - dir * ca).b;
        // radial speed streaks (cheap 4-tap blur toward the edges)
        if (uSpeed > 0.01) {
          vec3 acc = vec3(0.0);
          for (int i = 1; i <= 4; i++) acc += texture2D(tDiffuse, vUv - c * float(i) * 0.018 * uSpeed).rgb;
          float edge = smoothstep(0.18, 0.55, r);
          col = mix(col, acc * 0.25, edge * uSpeed * 0.7);
          // speed lines
          float ang = atan(c.y, c.x);
          float lines = step(0.985, hash(vec2(floor(ang * 90.0), floor(uTime * 14.0))));
          col += uTint * lines * smoothstep(0.3, 0.7, r) * uSpeed * 0.35;
        }
        // scanlines + grain
        col *= 0.965 + 0.035 * sin(vUv.y * uRes.y * 1.5);
        col += (hash(vUv * uRes + fract(uTime) * 100.0) - 0.5) * 0.035;
        // vignette tinted toward the level colour
        float v = smoothstep(0.85, 0.3, r);
        col = mix(col * 0.35 + uTint * 0.02, col, v);
        // hit flash
        col = mix(col, uFlashCol, uFlash * (0.25 + r * 0.9));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

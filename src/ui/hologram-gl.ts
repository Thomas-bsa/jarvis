import type { Rgb } from "@/core/look";
import type { Shape } from "@/core/types";
import { STRIDE, bodyOf } from "./bodies";

// Delta's body: a few thousand points of light. At rest it holds its shape; it loosens to
// listen, spins to think, and its surface becomes sound when it speaks. A face keeps its
// features: it opens its eyes, turns towards you, and moves its lips.

export interface Pose {
  /** 0 to 1 each: how much of every state there is right now. */
  awake: number;
  listen: number;
  think: number;
  speak: number;
  /** Loudness of the microphone and of the voice. */
  mic: number;
  voice: number;
  bands: Float32Array;
  /** Where a face looks, -1 to 1 each way. */
  gaze: [number, number];
  /** Eyelids: 0 open, 1 closed. */
  lids: number;
}

const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_solid;
layout(location = 1) in vec3 a_ball;
layout(location = 2) in vec4 a_seed;
layout(location = 3) in vec3 a_facing;
layout(location = 4) in vec3 a_part; // follows the jaw; comes down with the lids; hides behind them
uniform float u_time, u_awake, u_listen, u_think, u_speak, u_mic, u_voice, u_scale, u_birth, u_calm, u_face, u_lids;
uniform float u_bands[24];
uniform vec2 u_view, u_gaze;
out float v_light;
out float v_warm;

mat3 turnY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 turnX(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 turnZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }

// Cheap smooth wandering, different for every point.
vec3 drift(vec3 p, float t) {
  return vec3(
    sin(p.y * 2.7 + t * 0.9) + sin(p.z * 3.9 - t * 0.6),
    sin(p.z * 2.3 + t * 0.8) + sin(p.x * 4.1 + t * 0.5),
    sin(p.x * 2.9 - t * 0.7) + sin(p.y * 3.7 + t * 0.4)
  ) * 0.5;
}

void main() {
  float t = u_time;
  bool face = u_face > 0.5;
  // While a face thinks, the back of the head, which nobody sees, leaves to turn around it.
  bool ringed = !face || a_facing.z < -0.05;

  vec3 solid = a_solid * (1. + (face ? 0. : 0.018) * sin(t * 0.9) * u_calm);
  solid += drift(a_solid * 1.4, t) * (face ? 0.004 : 0.012) * u_calm;
  if (face) solid -= vec3(0., a_part.x * u_voice * 0.12 + a_part.y * u_lids, a_part.x * u_voice * 0.03);

  // Listening: the solid softens, and the surface shivers with your voice.
  vec3 soft = mix(solid, a_ball * 0.92, 0.34);
  float ripple = sin(dot(a_ball, vec3(7., 9., 6.)) - t * 9.) * 0.5 + 0.5;
  soft += a_ball * u_mic * (0.10 + 0.34 * ripple * a_seed.y);
  soft += drift(soft * 1.6, t * 1.3) * 0.035 * u_calm;
  if (face) soft = solid + a_facing * u_mic * (0.01 + 0.09 * ripple * a_seed.y);

  // Thinking: three rings, like a gyroscope.
  float ring = floor(a_seed.x * 3.);
  float around = a_seed.y * 6.2832 + t * (0.55 + 0.35 * ring) * (ring == 1. ? -1. : 1.) * u_calm;
  float radius = (face ? 1.12 : 0.98) - ring * (face ? 0.06 : 0.17) + (a_seed.z - 0.5) * 0.05;
  vec3 orbit = vec3(cos(around), (a_seed.w - 0.5) * 0.05, sin(around)) * radius;
  orbit = turnX(0.5 + ring * 1.05 + t * 0.21 * u_calm) * turnZ(ring * 1.2 + t * 0.13 * u_calm) * orbit;
  if (!ringed) orbit = solid;
  else if (!face && a_seed.z > 0.86) orbit = solid * 0.36;

  // Speaking: each belt of the ball follows one part of the spectrum.
  float belt = abs(a_ball.y) * 15. + a_seed.w * 8.;
  float power = u_bands[int(clamp(belt, 0., 23.))];
  float wave = 0.5 + 0.5 * sin(atan(a_ball.z, a_ball.x) * 3. + a_ball.y * 5. - t * 3.2);
  vec3 sound = mix(solid, a_ball * 0.86, 0.62);
  sound += a_ball * power * (0.16 + 0.42 * wave * a_seed.y);
  sound *= 1. + u_voice * 0.07;
  if (face) sound = solid + a_facing * power * 0.05 * wave * a_seed.y;

  vec3 p = solid;
  p = mix(p, soft, u_listen);
  p = mix(p, sound, u_speak);
  p = mix(p, orbit, u_think);
  // Birth: the points come together from the dark.
  float late = smoothstep(a_seed.w * 0.45, a_seed.w * 0.45 + 0.55, u_birth);
  p = mix(a_ball * (1.5 + a_seed.x * 1.6) + drift(a_ball * 3., t) * 0.3, p, late);

  // A solid turns on itself; a face turns towards you.
  float spin = t * (0.16 + 0.1 * u_awake) * u_calm + 0.35;
  float nod = -0.13 + 0.05 * sin(t * 0.31) * u_calm;
  if (face) {
    float asleep = 1. - u_awake;
    spin = (0.2 * sin(t * 0.37) + 0.07 * sin(t * 0.83)) * u_calm + 0.45 * u_gaze.x + 0.14 * asleep;
    nod = (0.04 * sin(t * 0.51) + 0.05 * u_voice * sin(t * 5.3)) * u_calm - 0.22 * u_gaze.y + 0.11 * asleep;
  }
  mat3 turn = turnX(nod) * turnY(spin);
  p = turn * p;

  float depth = 3.4 - p.z;
  vec2 screen = p.xy * 2.55 / depth;
  gl_Position = vec4(screen / u_view, 0., 1.);
  float near = clamp((p.z + 1.1) / 2.2, 0., 1.);
  gl_PointSize = u_scale * (0.75 + 1.25 * a_seed.z * a_seed.z + 1.1 * power * u_speak * (face ? 0.35 : 1.)) * (0.65 + 0.75 * near);

  float spark = 0.72 + 0.28 * sin(t * (1. + a_seed.x * 2.) + a_seed.y * 40.) * u_calm;
  v_light = (0.18 + 0.82 * near * near) * spark * (0.66 + 0.34 * u_awake) * late;
  v_light *= 1. + 0.7 * u_mic * u_listen + 0.9 * power * u_speak;
  if (face) {
    // Skin: lit from above, bright on its outline, and nothing shows through it.
    float towards = (turn * a_facing).z;
    float lamp = 0.13 + 1.25 * pow(max(0., dot(a_facing, normalize(vec3(-0.62, 0.5, 0.6)))), 1.7) + 0.6 * pow(1. - clamp(towards, 0., 1.), 3.);
    float skin = lamp * smoothstep(-0.1, 0.22, towards) * (1. - a_part.z * u_lids);
    v_light *= mix(skin, 1., ringed ? u_think : 0.);
  }
  v_warm = clamp(u_speak * (0.86 + 0.3 * a_seed.x) + u_think * step(0.62, a_seed.x) * 0.55, 0., 1.);
}`;

const FRAGMENT = `#version 300 es
precision mediump float;
in float v_light;
in float v_warm;
uniform vec3 u_mine, u_hers;
out vec4 colour;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.;
  float a = max(0., 1. - d);
  a = a * a * v_light;
  vec3 c = mix(u_mine, u_hers, v_warm);
  c = mix(c, vec3(1.), 0.35 * a);
  colour = vec4(c * a, a * 0.55);
}`;

const NAMES = ["time", "awake", "listen", "think", "speak", "mic", "voice", "scale", "birth", "calm", "view", "gaze", "lids", "face", "mine", "hers"] as const;

export class Body {
  private gl: WebGL2RenderingContext;
  private at: Record<(typeof NAMES)[number] | "bands", WebGLUniformLocation | null>;
  private count = 0;
  private width = 0;
  private height = 0;

  static make(canvas: HTMLCanvasElement): Body | null {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) return null;
    try {
      return new Body(gl);
    } catch (e) {
      console.warn("hologram", e);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link");
    gl.useProgram(program);
    this.at = { bands: gl.getUniformLocation(program, "u_bands") } as Body["at"];
    for (const n of NAMES) this.at[n] = gl.getUniformLocation(program, `u_${n}`);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    let offset = 0;
    [3, 3, 4, 3, 3].forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
      offset += size;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.clearColor(0, 0, 0, 0);
  }

  become(shape: Shape, points: number) {
    const { gl } = this;
    const face = shape === "visage";
    // Features take more points than a solid.
    this.count = Math.round(points * (face ? 1.7 : 1));
    gl.bufferData(gl.ARRAY_BUFFER, bodyOf(shape, this.count), gl.STATIC_DRAW);
    gl.uniform1f(this.at.face, face ? 1 : 0);
  }

  /** The owner's colour, and the one of Delta's voice. */
  light(mine: Rgb, hers: Rgb) {
    this.gl.uniform3fv(this.at.mine, mine);
    this.gl.uniform3fv(this.at.hers, hers);
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.gl.viewport(0, 0, width, height);
  }

  /** `time` in seconds, `birth` from 0 (scattered) to 1 (whole), `calm` 0 for still. */
  draw(time: number, birth: number, calm: number, pose: Pose) {
    const { gl, at } = this;
    if (!this.width || gl.isContextLost()) return;
    gl.clear(gl.COLOR_BUFFER_BIT);
    const side = Math.min(this.width, this.height);
    gl.uniform2f(at.view, this.width / side, this.height / side);
    gl.uniform1f(at.scale, Math.max(1.6, side / 125));
    gl.uniform1f(at.time, time);
    gl.uniform1f(at.birth, birth);
    gl.uniform1f(at.calm, calm);
    gl.uniform2fv(at.gaze, pose.gaze);
    for (const n of ["awake", "listen", "think", "speak", "mic", "voice", "lids"] as const) gl.uniform1f(at[n], pose[n]);
    gl.uniform1fv(at.bands, pose.bands);
    gl.drawArrays(gl.POINTS, 0, this.count);
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

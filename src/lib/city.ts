import {
  WebGLRenderer,
  Scene,
  BufferGeometry,
  BufferAttribute,
  Mesh,
  Points,
  ShaderMaterial,
  DoubleSide,
  AdditiveBlending,
  PerspectiveCamera,
  Vector3,
} from 'three'
import type { Point } from './transit'

export type Surface = [number[], number[]]
export type City = {
  blocks: [number, ...Surface][]
  roads: [number, number[]][]
  water: Surface[]
  green: Surface[]
}

export type View = { x: number; z: number; d: number; yaw: number; tilt: number; cx: number; cy: number }
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(x, b))

// The same perspective transform drives the geometry, route lights and hit targets.
export class Lens {
  camera = new PerspectiveCamera(40, 1, 6, 48000)
  w = 1
  h = 1
  eye = new Vector3()
  frame(v: View) {
    const { x, z, d, yaw, tilt, cx, cy } = v
    const radius = d * Math.sin(tilt)
    const cam = this.camera
    cam.position.set(x + Math.sin(yaw) * radius, d * Math.cos(tilt), z + Math.cos(yaw) * radius)
    cam.up.set(-Math.sin(yaw), 0, -Math.cos(yaw))
    cam.lookAt(x, 0, z)
    cam.setViewOffset(this.w, this.h, (0.5 - cx) * this.w, (0.5 - cy) * this.h, this.w, this.h)
    cam.updateMatrixWorld()
    this.eye.copy(cam.position)
    this.matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
  }
  matrix = this.camera.projectionMatrix.clone()
  screen(x: number, z: number, y = 3): Point {
    const m = this.matrix.elements
    const scale = m[3] * x + m[7] * y + m[11] * z + m[15]
    if (scale < 6) return [-50000, -50000]
    return [
      this.w * 0.5 * (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / scale),
      this.h * 0.5 * (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / scale),
    ]
  }
  ground(x: number, y: number): Point {
    const p = new Vector3((x / this.w) * 2 - 1, 1 - (y / this.h) * 2, 0.5)
      .unproject(this.camera)
      .sub(this.eye)
    const t = -this.eye.y / Math.min(-0.001, p.y)
    return [this.eye.x + p.x * t, this.eye.z + p.z * t]
  }
}

const vertex = `
  attribute vec4 tone;
  varying vec4 paint;
  varying vec3 world;
  uniform float lighting;
  uniform float pixel;
  void main() {
    world = position;
    vec4 mv = modelViewMatrix * vec4(position,1.);
    float d = -mv.z;
    float fog = smoothstep(0.65, 2.4, d / max(length(cameraPosition.y) * 1.65, 1300.));
    vec3 col = tone.rgb;
    #ifdef SPARK
      gl_PointSize = clamp(tone.a*255.*pixel / max(520.,d),2.,42.);
      paint=vec4(col, (1.-.88*fog)*(1.-.87*lighting)*mix(1.,.26,smoothstep(3200.,11500.,d)));
    #else
      float light = clamp(col.b*2.2,0.,1.);
      vec3 day = mix(vec3(.44,.49,.59),vec3(1.,.965,.88),light);
      if (tone.a>.9) day = vec3(.38,.65,.76);
      paint=vec4(mix(mix(col,day,lighting),mix(vec3(.041,.074,.15),vec3(.85,.89,.92),lighting),fog),tone.a);
    #endif
    gl_Position=projectionMatrix*mv;
  }`
const fragment = `
  varying vec4 paint;
  varying vec3 world;
  uniform float tick;
  uniform float lighting;
  float noise(vec2 p) {
    vec3 v = fract(vec3(p.xyx)*.1031);
    v += dot(v,v.yzx + 33.33);
    return fract((v.x+v.y)*v.z);
  }
  void main() {
    #ifdef SPARK
      float r=length(gl_PointCoord-.5)*2.;
      float a=pow(max(0.,1.-r),2.15) + .55*exp(-r*r*18.);
      gl_FragColor=vec4(paint.rgb,paint.a*a);
    #else
      vec3 c=paint.rgb;
      if(paint.a>.9) {
        float shimmer=noise(floor(world.xz*vec2(.12,.65)+vec2(.0,tick*.42)));
        float wave=sin(world.z*.1+sin(world.x*.025+tick*.24)+tick*.27);
        c+=vec3(.035,.12,.19)*(.32+wave*.16)*shimmer;
        c+=vec3(.09,.17,.22)*pow(shimmer,17.);
      } else {
        c+=(noise(floor(world.xz*.7))-.5)*.021;
      }
      gl_FragColor=vec4(c,1.);
    #endif
  }`

type MeshData = { pos: Float32Array; tone: Uint8Array; size: number }
export type CityMesh = { surfaces: MeshData; sparks: MeshData }

function geometry(data: MeshData) {
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(data.pos.subarray(0, data.size * 3), 3))
  geo.setAttribute('tone', new BufferAttribute(data.tone.subarray(0, data.size * 4), 4, true))
  return geo
}

export function prepareCity(url: string) {
  return new Promise<CityMesh>((resolve, reject) => {
    const worker = new Worker(new URL('./mesh.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<CityMesh | null>) => {
      worker.terminate()
      if (data) resolve(data)
      else reject(Error('City geometry unavailable'))
    }
    worker.onerror = () => {
      worker.terminate()
      reject(Error('City loading failed'))
    }
    worker.postMessage(url)
  })
}

export function buildCity(canvas: HTMLCanvasElement, data: CityMesh, lens: Lens) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const scene = new Scene()
  const { surfaces, sparks } = data
  const uniforms = { tick: { value: 0 }, lighting: { value: 0 }, pixel: { value: 1 } }
  const shader = { vertexShader: vertex, fragmentShader: fragment, uniforms }
  const streets = new Mesh(geometry(surfaces), new ShaderMaterial({ ...shader, side: DoubleSide }))
  const lights = new Points(
    geometry(sparks),
    new ShaderMaterial({
      ...shader,
      defines: { SPARK: 1 },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  )
  scene.add(streets, lights)
  renderer.setClearColor(0x0c1527)
  return (time: number, lighting: number, ratio: number) => {
    const { w, h, camera } = lens
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio)
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false)
    uniforms.tick.value = time
    uniforms.lighting.value = lighting
    uniforms.pixel.value = height * 1.375
    renderer.render(scene, camera)
  }
}

// A top-down street atlas for devices without GPU rendering.
export function atlas(data: City) {
  const el = document.createElement('canvas')
  el.width = el.height = 3072
  const ctx = el.getContext('2d')!
  ctx.translate(1536, 1536)
  ctx.scale(0.24, 0.24)
  ctx.fillStyle = '#0c1525'
  ctx.fillRect(-6400, -6400, 12800, 12800)
  function path(p: number[]) {
    ctx.beginPath()
    for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1])
  }
  ctx.fillStyle = '#0c375b'
  for (const [p] of data.water) {
    path(p)
    ctx.fill()
  }
  ctx.strokeStyle = '#456188'
  for (const [kind, p] of data.roads) {
    ctx.lineWidth = kind * 4
    path(p)
    ctx.stroke()
  }
  ctx.fillStyle = '#253957'
  for (const [, p] of data.blocks) {
    path(p)
    ctx.fill()
  }
  return el
}

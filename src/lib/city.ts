import {
  WebGLRenderer, Scene, BufferGeometry, BufferAttribute, Mesh, Points, ShaderMaterial,
  DoubleSide, AdditiveBlending, PerspectiveCamera, Vector3
} from 'three'
import type { Point } from './transit'

type Surface = [number[],number[]]
export type City = {
  blocks: [number, ...Surface][]
  roads: [number, number[]][]
  water: Surface[]
  green: Surface[]
}

export type View = {x:number, z:number, d:number, yaw:number, tilt:number, cx:number, cy:number}
export const clamp = (x:number, a:number, b:number) => Math.max(a,Math.min(x,b))

// The same perspective transform drives the geometry, route lights and hit targets.
export class Lens {
  camera = new PerspectiveCamera(40,1,6,48000)
  w = 1
  h = 1
  eye = new Vector3()
  frame(v:View) {
    const {x,z,d,yaw,tilt,cx,cy}=v
    const radius=d*Math.sin(tilt)
    const cam=this.camera
    cam.position.set(x+Math.sin(yaw)*radius,d*Math.cos(tilt),z+Math.cos(yaw)*radius)
    cam.up.set(-Math.sin(yaw),0,-Math.cos(yaw))
    cam.lookAt(x,0,z)
    cam.setViewOffset(this.w,this.h,(.5-cx)*this.w,(.5-cy)*this.h,this.w,this.h)
    cam.updateMatrixWorld()
    this.eye.copy(cam.position)
    this.matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
  }
  matrix=this.camera.projectionMatrix.clone()
  screen(x:number,z:number,y=3):Point {
    const m=this.matrix.elements
    const scale=m[3]*x+m[7]*y+m[11]*z+m[15]
    if(scale<6) return [-50000,-50000]
    return [this.w*.5*(1+(m[0]*x+m[4]*y+m[8]*z+m[12])/scale),
      this.h*.5*(1-(m[1]*x+m[5]*y+m[9]*z+m[13])/scale)]
  }
  ground(x:number,y:number):Point {
    const p=new Vector3(x/this.w*2-1,1-y/this.h*2,.5).unproject(this.camera).sub(this.eye)
    const t=-this.eye.y/Math.min(-.001,p.y)
    return [this.eye.x+p.x*t,this.eye.z+p.z*t]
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

class Batch {
  pos:Float32Array
  tone:Uint8Array
  size=0
  constructor(count:number){
    this.pos=new Float32Array(count*3)
    this.tone=new Uint8Array(count*4)
  }
  add(x:number,y:number,z:number,r:number,g:number,b:number,a=0) {
    const i=this.size++
    this.pos[3*i]=x; this.pos[3*i+1]=y; this.pos[3*i+2]=z
    this.tone[4*i]=r; this.tone[4*i+1]=g; this.tone[4*i+2]=b; this.tone[4*i+3]=a
  }
  geometry(){
    const geo=new BufferGeometry()
    geo.setAttribute('position',new BufferAttribute(this.pos.subarray(0,this.size*3),3))
    geo.setAttribute('tone',new BufferAttribute(this.tone.subarray(0,this.size*4),4,true))
    return geo
  }
}

function model(data:City) {
  let seed=56676
  function rand() { seed=Math.imul(seed,1664525)+1013904223|0; return (seed>>>0)/4294967296 }
  const surfaces=new Batch(6+data.blocks.reduce((a,[,p,i])=>a+3*p.length+i.length,0)+
    data.roads.reduce((a,[,p])=>a+3*(p.length-2),0)+[...data.water,...data.green].reduce((a,[,i])=>a+i.length,0))
  const sparks=new Batch(400000)
  function area([p,idx]:Surface,y:number,r:number,g:number,b:number,a=0){
    for(const i of idx) surfaces.add(p[2*i],y,p[2*i+1],r,g,b,a)
  }
  area([[-26000,-26000,26000,-26000,26000,26000,-26000,26000],[0,1,2,2,3,0]],-2,10,19,37)
  for(const s of data.green) area(s,-1.3,9,31,43)
  for(const s of data.water) area(s,-.7,7,49,94,255)
  for(const [kind,p] of data.roads) {
    const bridge=kind===3, main=kind===2
    const w=bridge?7:main?6:3.3, y=bridge?1.6:0
    const r=bridge?76:main?49:29,g=bridge?102:main?68:47,b=bridge?138:main?99:75
    for(let i=2;i<p.length;i+=2){
      const x=p[i-2], z=p[i-1], u=p[i], v=p[i+1], dx=u-x, dz=v-z
      const len=Math.hypot(dx,dz)
      if(!len)continue
      const nx=dz*w/len,nz=-dx*w/len
      surfaces.add(x+nx,y,z+nz,r,g,b); surfaces.add(x-nx,y,z-nz,r,g,b); surfaces.add(u+nx,y,v+nz,r,g,b)
      surfaces.add(x-nx,y,z-nz,r,g,b); surfaces.add(u+nx,y,v+nz,r,g,b); surfaces.add(u-nx,y,v-nz,r,g,b)
      for(let d=(bridge?9:rand()*34);d<len;d+=bridge?19:main?29:46) {
        const s=rand()>.5?1:-1, lx=x+dx*d/len+nx*s, lz=z+dz*d/len+nz*s
        const warm=bridge || rand() < .58
        sparks.add(lx,7,lz,warm?247:92,warm?161:165,warm?82:247,bridge?14:10)
        sparks.add(lx,7,lz,warm?74:26,warm?43:53,warm?20:95,bridge?47:32)
        if(bridge)for(let k=1;k<7;k++)sparks.add(lx+rand()*5,-.4,lz+nz*s*k*.55,116-k*14,71-k*8,40,9)
      }
    }
  }
  for(const [height,p,idx] of data.blocks){
    const h=height*1.22, value=rand(), cool=rand()
    area([p,idx],h,23+value*28,39+value*35,65+value*51+cool*12)
    const close=Math.hypot(p[0],p[1])<2200
    const lit=.105+.47*rand()**2
    for(let i=0;i<p.length;i+=2){
      const j=(i+2)%p.length, x=p[i],z=p[i+1],u=p[j],v=p[j+1]
      const dx=u-x,dz=v-z,len=Math.hypot(dx,dz)
      if(!len){for(let k=0;k<6;k++)surfaces.add(x,0,z,0,0,0);continue}
      const shade=(.5+.5*(.8*dx+.6*dz)/len)*(.6+rand()*.4)
      const r=7+shade*21,g=13+shade*27,b=26+shade*43
      surfaces.add(x,0,z,5,9,20); surfaces.add(x,h,z,r,g,b); surfaces.add(u,h,v,r,g,b)
      surfaces.add(u,h,v,r,g,b); surfaces.add(x,0,z,5,9,20); surfaces.add(u,0,v,5,9,20)
      if(!close || len<4 || h<5)continue
      for(let d=2.5;d<len;d+=5.2){
        for(let y=4;y<h-2;y+=4.5){
          if(rand()>lit)continue
          const glow=.38+.62*rand(), warm=rand()>.19
          sparks.add(x+d*dx/len,y,z+d*dz/len,(warm?250:94)*glow,(warm?174:168)*glow,(warm?90:249)*glow,7)
        }
      }
    }
  }
  return {surfaces,sparks}
}

export function buildCity(canvas:HTMLCanvasElement,data:City,lens:Lens) {
  const renderer=new WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new Scene()
  const {surfaces,sparks}=model(data)
  const uniforms={tick:{value:0},lighting:{value:0},pixel:{value:1}}
  const shader={vertexShader:vertex,fragmentShader:fragment,uniforms}
  const streets=new Mesh(surfaces.geometry(),new ShaderMaterial({...shader,side:DoubleSide}))
  const lights=new Points(sparks.geometry(),new ShaderMaterial({...shader,defines:{SPARK:1},transparent:true,depthWrite:false,blending:AdditiveBlending}))
  scene.add(streets,lights)
  renderer.setClearColor(0x0c1527)
  return (time:number,lighting:number,ratio:number)=>{
    const {w,h,camera}=lens
    const width=Math.round(w*ratio),height=Math.round(h*ratio)
    if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false)
    uniforms.tick.value=time
    uniforms.lighting.value=lighting
    uniforms.pixel.value=height*1.375
    renderer.render(scene,camera)
  }
}

// A top-down street atlas for devices without GPU rendering.
export function atlas(data:City) {
  const el=document.createElement('canvas')
  el.width=el.height=3072
  const ctx=el.getContext('2d')!
  ctx.translate(1536,1536)
  ctx.scale(.24,.24)
  ctx.fillStyle='#0c1525'
  ctx.fillRect(-6400,-6400,12800,12800)
  function path(p:number[]){
    ctx.beginPath()
    for(let i=0;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1])
  }
  ctx.fillStyle='#0c375b'
  for(const [p] of data.water){path(p);ctx.fill()}
  ctx.strokeStyle='#456188'
  for(const [kind,p] of data.roads){ctx.lineWidth=kind*4;path(p);ctx.stroke()}
  ctx.fillStyle='#253957'
  for(const [,p] of data.blocks){path(p);ctx.fill()}
  return el
}

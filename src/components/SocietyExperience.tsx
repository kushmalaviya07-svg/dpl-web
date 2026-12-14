import React,{useEffect,useRef} from 'react';
import * as THREE from 'three';

/**
 * DEVJINAGAR SOCIETY -1
 * Stylised, photo-informed procedural 3D neighbourhood / street-cricket world.
 * The uploaded gate and inner-lane photos are used as architectural references;
 * this is an approximate digital environment, not a survey-accurate reconstruction.
 */
export function SocietyExperience(){
 const host=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{
  const root=host.current;if(!root)return;
  let renderer:THREE.WebGLRenderer;
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});}
  catch{root.classList.add('society-webgl-fallback');return;}
  const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x071017,.00145);
  const camera=new THREE.PerspectiveCamera(43,1,.1,1800);
  camera.position.set(0,13,246);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));
  renderer.setSize(root.clientWidth,root.clientHeight);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.24;
  renderer.domElement.className='society-three-canvas';root.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xb9e8ff,0x1b211e,1.55));
  const sun=new THREE.DirectionalLight(0xffd5a0,2.35);sun.position.set(-120,210,90);scene.add(sun);
  const cyan=new THREE.PointLight(0x50e8ee,950,420,2);cyan.position.set(0,48,-65);scene.add(cyan);
  const amber=new THREE.PointLight(0xffb85f,620,280,2);amber.position.set(0,30,88);scene.add(amber);
  const world=new THREE.Group();scene.add(world);
  const mat=(c:number,m=0,r=.75,e=0,ei=0)=>new THREE.MeshStandardMaterial({color:c,metalness:m,roughness:r,emissive:e,emissiveIntensity:ei});
  const asphalt=mat(0x252d31,.08,.94,0x11191d,.12),concrete=mat(0xb9a38a,.08,.88),cream=mat(0xd7c3a2,.05,.86),peach=mat(0xb87561,.08,.82),shadow=mat(0x29343a,.42,.65),metal=mat(0x1b252b,.82,.34),gold=mat(0xdcae65,.72,.3,0x6c4115,.42),glass= new THREE.MeshPhysicalMaterial({color:0x315a65,metalness:.42,roughness:.18,transparent:true,opacity:.78});
  const basic=(c:number,opacity=1)=>new THREE.MeshBasicMaterial({color:c,transparent:opacity<1,opacity,side:THREE.DoubleSide});
  const box=(parent:THREE.Object3D,w:number,h:number,d:number,x:number,y:number,z:number,material:THREE.Material)=>{
   const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);o.position.set(x,y,z);parent.add(o);return o;
  };
  const cylinder=(parent:THREE.Object3D,rt:number,rb:number,h:number,x:number,y:number,z:number,material:THREE.Material,seg=12)=>{
   const o=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),material);o.position.set(x,y,z);parent.add(o);return o;
  };

  // Long residential lane and kerbs, inspired by the inner-lane reference photo.
  box(world,150,1.4,520,0,-1.3,-110,asphalt);
  box(world,7,2.2,520,-78,-.2,-110,concrete);box(world,7,2.2,520,78,-.2,-110,concrete);
  for(let z=120;z>-360;z-=28){
   const dash=box(world,.42,.12,9,0,-.48,z,basic(0xd5c6a6,.38));
  }
  // Pavement and drain edges.
  box(world,18,1.1,520,-91,-.6,-110,cream);box(world,18,1.1,520,91,-.6,-110,cream);
  for(const side of [-1,1]){
   for(let i=0;i<11;i++){
    const z=115-i*46;
    const width=34+(i%3)*5,depth=34+(i%2)*7,height=44+(i%4)*12;
    const x=side*(105+((i%2)*5));
    const building=new THREE.Group();building.position.set(x,0,z);world.add(building);
    const facade=[cream,peach,concrete][i%3];
    box(building,width,height,depth,0,height/2-1,0,facade);
    // Floor slabs and parapets.
    for(let f=1;f<Math.floor(height/13);f++){
     box(building,width+1,1.3,depth+1,0,f*13,0,shadow);
     box(building,width+2,1.1,2,0,f*13+2,depth/2+1,cream);
    }
    // Roof lip / terrace room.
    box(building,width+3,2,depth+3,0,height+0.2,0,peach);
    box(building,width*.68,8,depth*.45,0,height+5,-depth*.12,facade);
    // Repeating windows, balcony slabs and railings on street-facing facade.
    const cols=Math.max(2,Math.floor(width/9)),floors=Math.max(2,Math.floor(height/12));
    for(let f=0;f<floors;f++)for(let c=0;c<cols;c++){
     const wx=-width/2+5+c*(width-10)/(cols-1||1),wy=7+f*12;
     box(building,3.6,5.2,.55,wx,wy,depth/2+.35,glass);
     box(building,4.8,.65,2.4,wx,wy-3.3,depth/2+1.1,cream);
     for(let k=0;k<4;k++)cylinder(building,.12,.12,1.4,wx-2+k*1.3,wy-2.3,depth/2+2.1,metal,6);
    }
    // Rooftop water tanks, satellite dishes and utility details.
    cylinder(building,3.2,3.2,5,-width*.22,height+5,-depth*.2,shadow,16);
    const dish=new THREE.Mesh(new THREE.SphereGeometry(3,12,8,0,Math.PI*2,0,Math.PI/2),metal);dish.position.set(width*.25,height+6,-depth*.1);dish.rotation.x=Math.PI;building.add(dish);
    // Ground-floor shutters / entrances.
    box(building,8,10,.6,0,5,depth/2+.45,shadow);
   }
  }

  // Main entrance gate: pillars, top beam, open decorative wrought-iron leaves.
  const gate=new THREE.Group();gate.position.set(0,0,104);world.add(gate);
  for(const x of [-55,55]){
   box(gate,12,40,14,x,20,0,peach);
   box(gate,15,3,17,x,40,0,gold);
   box(gate,8,3,10,x,43,0,cream);
   const cap=new THREE.Mesh(new THREE.ConeGeometry(7,7,4),gold);cap.position.set(x,48,0);cap.rotation.y=Math.PI/4;gate.add(cap);
   // decorative inset panels
   box(gate,7,22,1,x,20,7.6,cream);
  }
  // Wide masonry entrance fascia like the real Society gateway.
  box(gate,120,17,16,0,45,0,peach);
  box(gate,116,2,17,0,54,0,gold);
  box(gate,116,2,17,0,36,0,cream);
  // Projecting sloped metal canopy immediately behind the sign fascia.
  const canopy=box(gate,132,1.8,29,0,35,-17,mat(0x7c5145,.38,.52));
  canopy.rotation.x=-.055;
  box(gate,132,1.2,2,0,34,-31,gold);
  for(const x of [-59,-30,0,30,59]) box(gate,1.1,1.5,28,x,34,-17,metal);
  box(gate,108,1.5,14,0,55,0,gold);
  // Signboard texture with exact English society name.
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=180;
  const ctx=canvas.getContext('2d')!;
  const grad=ctx.createLinearGradient(0,0,1024,180);grad.addColorStop(0,'#17252b');grad.addColorStop(.5,'#293d40');grad.addColorStop(1,'#111d25');
  ctx.fillStyle=grad;ctx.fillRect(0,0,1024,180);ctx.strokeStyle='#e4b96f';ctx.lineWidth=7;ctx.strokeRect(9,9,1006,162);
  ctx.fillStyle='#f5d49b';ctx.font='bold 72px Arial, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('DEVJINAGAR SOCIETY -1',512,92);
  ctx.font='bold 20px Arial, sans-serif';ctx.fillStyle='#9ee8e3';ctx.fillText('THE HOME GROUND OF DPL',512,143);
  const signTex=new THREE.CanvasTexture(canvas);signTex.colorSpace=THREE.SRGBColorSpace;
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(108,14),new THREE.MeshBasicMaterial({map:signTex}));sign.position.set(0,45,8.25);gate.add(sign);
  // Side cornices and weathered plaster trim frame the real-world gateway silhouette.
  for(const x of [-61,61]){
   box(gate,4,22,18,x,45,0,cream);
   box(gate,5,2,19,x,57,0,gold);
  }
  // Two open gate leaves angled toward the viewer, matching the reference entrance.
  for(const side of [-1,1]){
   const leaf=new THREE.Group();leaf.position.set(side*53,0,7);leaf.rotation.y=side*.48;gate.add(leaf);
   box(leaf,47,27,2,side*-22,14,0,metal);
   for(let i=0;i<17;i++){
    const x=side*-44+i*2.7;
    cylinder(leaf,.38,.5,25,x,14,1.3,gold,8);
    const spear=new THREE.Mesh(new THREE.ConeGeometry(.8,3,6),gold);spear.position.set(x,28,1.3);leaf.add(spear);
   }
   box(leaf,47,2,3,side*-22,4,0,gold);box(leaf,47,2,3,side*-22,24,0,gold);
   for(let i=0;i<5;i++){const d=new THREE.Mesh(new THREE.SphereGeometry(1.6,8,8),gold);d.position.set(side*-22,8+i*4,1.5);leaf.add(d)}
  }
  // Street cricket ground / playing strip inside the society.
  const pitch=box(world,18,.4,92,0,-.2,-58,mat(0xbca77e,.02,.98,0x302516,.08));
  for(const z of [-97,-19]){
   box(world,26,.18,.6,0,.12,z,basic(0xf5e8ce,.85));
   for(const x of [-2,0,2])cylinder(world,.38,.42,8,x,4,z, gold,8);
  }
  // Boundary arc, tactical field marks and a holographic DPL centre medallion.
  const arc=new THREE.Mesh(new THREE.TorusGeometry(53,.45,6,120,Math.PI),new THREE.MeshBasicMaterial({color:0x9cece6,transparent:true,opacity:.65}));
  arc.rotation.x=Math.PI/2;arc.position.set(0,.15,-58);world.add(arc);
  const holo=new THREE.Group();holo.position.set(0,18,-60);world.add(holo);
  for(let i=0;i<4;i++){
   const ring=new THREE.Mesh(new THREE.TorusGeometry(24+i*9,.48,6,120),new THREE.MeshBasicMaterial({color:i%2?0x59e5e8:0xe6b76e,transparent:true,opacity:.45-i*.07}));
   ring.rotation.x=Math.PI/2;holo.add(ring);
  }
  // Street lamps with warm practical lights.
  const practicals:THREE.PointLight[]=[];
  for(let i=0;i<9;i++){
   const side=i%2?1:-1,z=90-i*53,x=side*82;
   cylinder(world,.65,1.1,23,x,11,z,metal,8);
   const arm=box(world,1,1,15,x-side*6,22,z,metal);arm.rotation.z=side*.08;
   const lamp=box(world,5,1.2,4,x-side*12,21.5,z,gold);
   const light=new THREE.PointLight(0xffd79b,75,68,2);light.position.set(x-side*12,20,z);world.add(light);practicals.push(light);
  }
  // Futuristic navigation pylons at selected society corners.
  const markers:THREE.Group[]=[];
  for(let i=0;i<4;i++){
   const z=-20-i*76,side=i%2?1:-1,x=side*61;
   const m=new THREE.Group();m.position.set(x,0,z);world.add(m);markers.push(m);
   const stem=box(m,2,15,2,0,7.5,0,metal);
   const orb=new THREE.Mesh(new THREE.OctahedronGeometry(4,1),new THREE.MeshStandardMaterial({color:0x74ece8,emissive:0x2bc8c8,emissiveIntensity:2,metalness:.45,roughness:.2}));orb.position.y=18;m.add(orb);
   const halo=new THREE.Mesh(new THREE.TorusGeometry(6,.25,6,40),new THREE.MeshBasicMaterial({color:0x83f5ed,transparent:true,opacity:.8}));halo.position.y=18;halo.rotation.x=Math.PI/2;m.add(halo);
  }

  // Floating dust / subtle firefly particles.
  const n=1150,positions=new Float32Array(n*3);let seed=7391;
  const rand=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646};
  for(let i=0;i<n;i++){positions[i*3]=(rand()-.5)*360;positions[i*3+1]=rand()*115;positions[i*3+2]=-350+rand()*490;}
  const pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.BufferAttribute(positions,3));
  const pm=new THREE.PointsMaterial({color:0xb4f5ed,size:1.25,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false});
  const dust=new THREE.Points(pg,pm);world.add(dust);

  // Subtle rooftop silhouettes extend the street into the distance.
  const resize=()=>{const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h)};
  const ro=new ResizeObserver(resize);ro.observe(root);
  let raf=0,scroll=0,mx=0,my=0;
  const pointer=(e:PointerEvent)=>{const r=root.getBoundingClientRect();mx=(e.clientX-r.left)/r.width-.5;my=(e.clientY-r.top)/r.height-.5};
  const onScroll=()=>{const r=root.getBoundingClientRect();scroll=THREE.MathUtils.clamp(-r.top/Math.max(r.height,1),0,1)};
  root.addEventListener('pointermove',pointer,{passive:true});window.addEventListener('scroll',onScroll,{passive:true});
  const clock=new THREE.Clock();
  const animate=()=>{
   raf=requestAnimationFrame(animate);const t=clock.getElapsedTime();const p=THREE.MathUtils.smoothstep(scroll,0,.85);
   // Fly from a reveal of the gate into the actual residential lane and street-cricket zone.
   camera.position.set(mx*5,THREE.MathUtils.lerp(13,9,p)+Math.sin(t*.22)*.35,THREE.MathUtils.lerp(246,24,p));
   camera.lookAt(mx*3,THREE.MathUtils.lerp(25,8,p)-my*1.5,THREE.MathUtils.lerp(104,-92,p));
   world.position.y=Math.sin(t*.35)*.22;
   holo.rotation.y=t*.16;holo.rotation.z=Math.sin(t*.3)*.04;
   markers.forEach((m,i)=>{m.rotation.y=t*.5+i;const orb=m.children[1] as THREE.Mesh;orb.position.y=18+Math.sin(t*1.6+i)*1.8});
   dust.rotation.y=t*.004;pm.opacity=.38+Math.sin(t*1.1)*.1;
   cyan.intensity=850+Math.sin(t*1.4)*100;amber.intensity=560+Math.cos(t*.9)*70;
   practicals.forEach((l,i)=>l.intensity=65+Math.sin(t*1.2+i)*8);
   renderer.render(scene,camera);
  };animate();
  return()=>{cancelAnimationFrame(raf);ro.disconnect();root.removeEventListener('pointermove',pointer);window.removeEventListener('scroll',onScroll);scene.traverse(o=>{const m=o as THREE.Mesh;if(m.geometry)m.geometry.dispose();if(m.material){const a=Array.isArray(m.material)?m.material:[m.material];a.forEach(x=>x.dispose())}});signTex.dispose();renderer.dispose();renderer.domElement.remove()};
 },[]);
 return <div ref={host} className="society-three-stage" aria-label="DEVJINAGAR SOCIETY -1 three-dimensional cricket neighbourhood"><div className="society-scene-label">DEVJINAGAR SOCIETY -1 / DIGITAL TWIN CONCEPT</div></div>;
}

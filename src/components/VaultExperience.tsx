import React,{useEffect,useRef} from 'react';
import * as THREE from 'three';

export function VaultExperience(){
 const host=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{
  const root=host.current;if(!root)return;
  let renderer:THREE.WebGLRenderer;
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});}
  catch{root.classList.add('vault-webgl-fallback');return;}
  const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x05090e,.0021);
  const camera=new THREE.PerspectiveCamera(42,1,.1,1600);camera.position.set(0,8,310);
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));renderer.setSize(root.clientWidth,root.clientHeight);
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.35;
  renderer.domElement.className='vault-three-canvas';root.appendChild(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0x9bdce9,0x17120b,1.4));
  const key=new THREE.DirectionalLight(0xffd39a,2.4);key.position.set(-100,160,120);scene.add(key);
  const coreLight=new THREE.PointLight(0x46e5e5,1600,650,2);coreLight.position.set(0,0,-10);scene.add(coreLight);
  const goldLight=new THREE.PointLight(0xf3ae55,900,440,2);goldLight.position.set(120,40,60);scene.add(goldLight);
  const world=new THREE.Group();scene.add(world);
  const mat=(c:number,m=0,r=.45,e=0,ei=0)=>new THREE.MeshStandardMaterial({color:c,metalness:m,roughness:r,emissive:e,emissiveIntensity:ei});
  const titanium=mat(0x303a43,.9,.27,0x0b1a22,.4),dark=mat(0x111820,.82,.34),brass=mat(0xc28a43,.82,.24,0x6e390c,.5),edge=mat(0x5ee4df,.65,.22,0x1bc9c4,1.4);
  for(let i=0;i<8;i++){
   const radius=185+i*20;
   const ring=new THREE.Mesh(new THREE.TorusGeometry(radius,3.2,10,160),i%2?dark:titanium);
   ring.position.z=-150-i*15;world.add(ring);
  }
  const door=new THREE.Group();door.position.set(0,0,-72);world.add(door);
  for(let i=0;i<5;i++){
   const ring=new THREE.Mesh(new THREE.TorusGeometry(105-i*13,i===0?8:3.5,12,180),i%2?brass:titanium);
   door.add(ring);
  }
  const plate=new THREE.Mesh(new THREE.CircleGeometry(67,96),dark);plate.position.z=-1;door.add(plate);
  const innerPlate=new THREE.Mesh(new THREE.CircleGeometry(48,96),mat(0x1a2830,.75,.28,0x092e34,.7));innerPlate.position.z=1;door.add(innerPlate);
  for(let i=0;i<24;i++){
   const a=i/24*Math.PI*2;
   const bolt=new THREE.Mesh(new THREE.CylinderGeometry(4,4,5,12),brass);
   bolt.rotation.x=Math.PI/2;bolt.position.set(Math.cos(a)*91,Math.sin(a)*91,5);door.add(bolt);
   const spoke=new THREE.Mesh(new THREE.BoxGeometry(5,34,4),titanium);spoke.position.set(Math.cos(a)*65,Math.sin(a)*65,3);spoke.rotation.z=a;door.add(spoke);
  }
  const lockArms=new THREE.Group();door.add(lockArms);
  for(let i=0;i<8;i++){
   const a=i/8*Math.PI*2;
   const arm=new THREE.Mesh(new THREE.BoxGeometry(8,62,8),brass);arm.position.set(Math.cos(a)*77,Math.sin(a)*77,9);arm.rotation.z=a;lockArms.add(arm);
  }
  const gears:THREE.Group[]=[];
  for(let i=0;i<12;i++){
   const a=i/12*Math.PI*2,g=new THREE.Group();g.position.set(Math.cos(a)*145,Math.sin(a)*145,-68);door.add(g);gears.push(g);
   const gear=new THREE.Mesh(new THREE.TorusGeometry(13,3.6,8,12),brass);g.add(gear);
   for(let t=0;t<12;t++){const q=t/12*Math.PI*2;const tooth=new THREE.Mesh(new THREE.BoxGeometry(5,7,7),titanium);tooth.position.set(Math.cos(q)*16,Math.sin(q)*16,0);tooth.rotation.z=q;g.add(tooth)}
   const hub=new THREE.Mesh(new THREE.CylinderGeometry(4,4,5,12),edge);hub.rotation.x=Math.PI/2;g.add(hub);
  }

  // Replace the red cricket ball with a prominent 3D DPL crest medallion.
  const crest=new THREE.Group();crest.position.set(0,0,28);world.add(crest);
  const crestBack=new THREE.Mesh(new THREE.CylinderGeometry(42,45,9,96),brass);
  crestBack.rotation.x=Math.PI/2;crest.add(crestBack);
  const crestFace=new THREE.Mesh(new THREE.CircleGeometry(41,96),mat(0x101a22,.82,.22,0x142b31,.55));
  crestFace.position.z=5;crest.add(crestFace);
  const crestRing=new THREE.Mesh(new THREE.TorusGeometry(43,2.1,12,128),edge);crestRing.position.z=6;crest.add(crestRing);
  const goldRing=new THREE.Mesh(new THREE.TorusGeometry(38,.9,10,128),brass);goldRing.position.z=6.2;crest.add(goldRing);
  const logoTex=new THREE.TextureLoader().load('/assets/images/broadcast/dpl.png');
  logoTex.colorSpace=THREE.SRGBColorSpace;
  const logo=new THREE.Mesh(new THREE.PlaneGeometry(66,66),new THREE.MeshBasicMaterial({map:logoTex,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
  logo.position.z=7;crest.add(logo);

  const count=1800,pos=new Float32Array(count*3);let seed=10831;
  const rnd=()=>{seed=seed*16807%2147483647;return(seed-1)/2147483646};
  for(let i=0;i<count;i++){const a=rnd()*Math.PI*2,r=120+rnd()*260;pos[i*3]=Math.cos(a)*r;pos[i*3+1]=(rnd()-.5)*270;pos[i*3+2]=-220+rnd()*420}
  const pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const particles=new THREE.Points(pg,new THREE.PointsMaterial({color:0x8df6ef,size:1.45,transparent:true,opacity:.62,blending:THREE.AdditiveBlending,depthWrite:false}));world.add(particles);
  for(let i=0;i<4;i++){
   const r=new THREE.Mesh(new THREE.TorusGeometry(235+i*28,2,8,180),i%2?edge:brass);r.rotation.x=Math.PI/2;r.position.y=-112-i*10;r.position.z=-100;world.add(r);
  }
  const resize=()=>{const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h)};
  const ro=new ResizeObserver(resize);ro.observe(root);
  let raf=0,mx=0,my=0;
  const pointer=(e:PointerEvent)=>{const r=root.getBoundingClientRect();mx=(e.clientX-r.left)/r.width-.5;my=(e.clientY-r.top)/r.height-.5};
  root.addEventListener('pointermove',pointer,{passive:true});
  const clock=new THREE.Clock();
  const animate=()=>{raf=requestAnimationFrame(animate);const t=clock.getElapsedTime();
   camera.position.x=mx*12+Math.sin(t*.12)*3;camera.position.y=8+my*-9+Math.sin(t*.25)*2;camera.position.z=310+Math.sin(t*.16)*7;
   camera.lookAt(0,0,-30);door.rotation.z=Math.sin(t*.18)*.025;lockArms.rotation.z=t*.055;
   gears.forEach((g,i)=>g.rotation.z=t*(i%2?.35:-.35));
   crest.position.y=Math.sin(t*.7)*5;crest.rotation.y=Math.sin(t*.3)*.09;crest.rotation.z=Math.sin(t*.2)*.025;
   particles.rotation.y=t*.018;
   coreLight.intensity=1450+Math.sin(t*1.6)*220;goldLight.intensity=800+Math.cos(t*1.1)*120;
   renderer.render(scene,camera);
  };animate();
  return()=>{cancelAnimationFrame(raf);ro.disconnect();root.removeEventListener('pointermove',pointer);scene.traverse(o=>{const m=o as THREE.Mesh;if(m.geometry)m.geometry.dispose();if(m.material){const a=Array.isArray(m.material)?m.material:[m.material];a.forEach(x=>x.dispose())}});logoTex.dispose();renderer.dispose();renderer.domElement.remove()};
 },[]);
 return <div ref={host} className="vault-three-stage" aria-label="DPL three dimensional cricket vault"><div className="vault-stage-label">DPL / THE CRICKET VAULT / SEASON 02</div></div>;
}

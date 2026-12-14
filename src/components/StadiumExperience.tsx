import React, {useEffect, useRef} from 'react';
import * as THREE from 'three';

/**
 * Procedural Three.js stadium environment.
 * Geometry is generated at runtime; no external model or audio is required.
 */
export function StadiumExperience(){
  const host = useRef<HTMLDivElement|null>(null);
  useEffect(()=>{
    const root=host.current;
    if(!root) return;
    let renderer:THREE.WebGLRenderer;
    try{
      renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
    }catch{
      root.classList.add('hy-webgl-fallback');
      return;
    }
    const scene=new THREE.Scene();
    scene.fog=new THREE.FogExp2(0x061017,0.0015);
    const camera=new THREE.PerspectiveCamera(43,1,.1,2200);
    camera.position.set(0,170,390);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.8));
    renderer.setSize(root.clientWidth,root.clientHeight);
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.25;
    renderer.domElement.className='hy-three-canvas';
    renderer.domElement.setAttribute('aria-label','Animated three-dimensional cricket stadium');
    root.appendChild(renderer.domElement);

    const ambient=new THREE.HemisphereLight(0xbbefff,0x15221b,1.65);scene.add(ambient);
    const key=new THREE.DirectionalLight(0xffd8a2,2.3);key.position.set(-180,260,120);scene.add(key);
    const cyan=new THREE.PointLight(0x49e7ef,1250,650,2);cyan.position.set(0,100,-230);scene.add(cyan);
    const gold=new THREE.PointLight(0xffb95f,900,550,2);gold.position.set(210,90,160);scene.add(gold);

    const world=new THREE.Group();scene.add(world);
    const mat=(color:number,metalness=0,roughness=.7,emissive=0,emissiveIntensity=0)=>new THREE.MeshStandardMaterial({color,metalness,roughness,emissive,emissiveIntensity});
    const dark=mat(0x101d25,.72,.34,0x06121a,.3);
    const steel=mat(0x304b55,.8,.3,0x0a343b,.22);
    const goldMat=mat(0xd99a4b,.78,.25,0x6b3b12,.3);
    const turf=mat(0x356d48,.12,.9,0x0c2717,.18);
    const pitchMat=mat(0xb9a17a,.08,.95);
    const lineMat=new THREE.MeshBasicMaterial({color:0xd8f6df,transparent:true,opacity:.72});
    const stadiumRadius=245;

    // Elliptical turf bowl and outer structural foundation.
    const field=new THREE.Mesh(new THREE.CircleGeometry(176,128),turf);
    field.rotation.x=-Math.PI/2;field.scale.set(1.35,1,1);field.position.y=4;world.add(field);
    const foundation=new THREE.Mesh(new THREE.CylinderGeometry(246,260,22,128,1,true),dark);
    foundation.position.y=18;world.add(foundation);

    // Boundary rope as a luminous elliptical ring.
    const boundary=new THREE.Mesh(new THREE.TorusGeometry(194,1.15,8,180),new THREE.MeshStandardMaterial({color:0xc6f1d3,emissive:0x346b50,emissiveIntensity:.7}));
    boundary.rotation.x=Math.PI/2;boundary.scale.set(1.35,1,1);boundary.position.y=5.4;world.add(boundary);

    // Pitch, crease lines and wickets.
    const pitch=new THREE.Mesh(new THREE.BoxGeometry(22,1.2,82),pitchMat);pitch.position.set(0,5.2,0);world.add(pitch);
    for(const z of [-29,29]){
      const crease=new THREE.Mesh(new THREE.BoxGeometry(28,.25,1),lineMat);crease.position.set(0,6,z);world.add(crease);
      for(const x of [-2.4,0,2.4]){
        const stump=new THREE.Mesh(new THREE.CylinderGeometry(.42,.5,9,8),goldMat);stump.position.set(x,10.2,z+(z<0?-2:2));world.add(stump);
      }
    }
    // Turf mowing stripes.
    for(let i=0;i<14;i++){
      const stripe=new THREE.Mesh(new THREE.PlaneGeometry(12,330),new THREE.MeshBasicMaterial({color:i%2?0x4d8654:0x285d40,transparent:true,opacity:.14,side:THREE.DoubleSide}));
      stripe.rotation.x=-Math.PI/2;stripe.position.set(-118+i*18,4.15,0);world.add(stripe);
    }

    // Stadium seating tiers built from curved ring segments.
    const seatColors=[0x24434c,0x2b5960,0x775235,0x3d4b54];
    for(let tier=0;tier<4;tier++){
      const radius=stadiumRadius+tier*13;
      const group=new THREE.Group();
      for(let row=0;row<13;row++){
        const r=radius+row*2.8;
        const geo=new THREE.TorusGeometry(r,1.45,5,180,Math.PI*1.98);
        const mesh=new THREE.Mesh(geo,mat(seatColors[(row+tier)%seatColors.length],.28,.58,seatColors[(row+tier)%seatColors.length],.12));
        mesh.rotation.x=Math.PI/2;mesh.position.y=22+tier*23+row*1.15;group.add(mesh);
      }
      const fascia=new THREE.Mesh(new THREE.TorusGeometry(radius+38,3,8,180),steel);
      fascia.rotation.x=Math.PI/2;fascia.position.y=26+tier*23;group.add(fascia);
      world.add(group);
    }

    // Roof canopy: repeated radial ribs and a luminous perimeter ring.
    const roofY=143;
    const roofRing=new THREE.Mesh(new THREE.TorusGeometry(310,5,10,180),dark);roofRing.rotation.x=Math.PI/2;roofRing.position.y=roofY;world.add(roofRing);
    const innerRing=new THREE.Mesh(new THREE.TorusGeometry(215,2,8,180),goldMat);innerRing.rotation.x=Math.PI/2;innerRing.position.y=roofY-4;world.add(innerRing);
    for(let i=0;i<64;i++){
      const a=i/64*Math.PI*2;
      const points=[new THREE.Vector3(Math.cos(a)*205,roofY-6,Math.sin(a)*205),new THREE.Vector3(Math.cos(a)*310,roofY,Math.sin(a)*310)];
      const rib=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),12,1.1,5,false),steel);world.add(rib);
    }
    // Floodlight pylons and luminous panels.
    const floodLights:THREE.SpotLight[]=[];
    for(let i=0;i<8;i++){
      const a=i/8*Math.PI*2;
      const x=Math.cos(a)*270,z=Math.sin(a)*270;
      const mast=new THREE.Mesh(new THREE.CylinderGeometry(1.8,3.2,90,8),dark);mast.position.set(x,90,z);world.add(mast);
      const head=new THREE.Mesh(new THREE.BoxGeometry(28,5,10),goldMat);head.position.set(x,137,z);head.lookAt(0,40,0);world.add(head);
      for(let j=0;j<4;j++){
        const bulb=new THREE.Mesh(new THREE.BoxGeometry(4,1,2),new THREE.MeshBasicMaterial({color:0xfff2d1}));bulb.position.set(x-10+j*6,137.5,z);world.add(bulb);
      }
      const spot=new THREE.SpotLight(i%2?0x9beeff:0xffd79c,85,450,Math.PI/5,.55,1.2);
      spot.position.set(x,136,z);spot.target.position.set(0,4,0);scene.add(spot,spot.target);floodLights.push(spot);
    }

    // Giant curved holographic display rings above the field.
    const holoGroup=new THREE.Group();holoGroup.position.set(0,112,0);world.add(holoGroup);
    for(let i=0;i<5;i++){
      const ring=new THREE.Mesh(new THREE.TorusGeometry(76+i*17,.65,6,160),new THREE.MeshBasicMaterial({color:i%2?0x5ce6ed:0xf3b66e,transparent:true,opacity:.4-i*.045}));
      ring.rotation.x=Math.PI/2;ring.rotation.y=i*.13;holoGroup.add(ring);
    }
    const logoTexture=new THREE.TextureLoader().load('/assets/images/broadcast/dpl.png');
    logoTexture.colorSpace=THREE.SRGBColorSpace;
    const logo=new THREE.Mesh(new THREE.PlaneGeometry(72,72),new THREE.MeshBasicMaterial({map:logoTexture,transparent:true,depthWrite:false}));
    logo.position.set(0,114,0);world.add(logo);

    // Particle atmosphere with deterministic random distribution.
    const count=1500,positions=new Float32Array(count*3),sizes=new Float32Array(count);
    let seed=9137;const rand=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646};
    for(let i=0;i<count;i++){
      const radius=100+rand()*510,a=rand()*Math.PI*2;
      positions[i*3]=Math.cos(a)*radius;positions[i*3+1]=25+rand()*240;positions[i*3+2]=Math.sin(a)*radius;
      sizes[i]=.4+rand()*1.6;
    }
    const particleGeo=new THREE.BufferGeometry();particleGeo.setAttribute('position',new THREE.BufferAttribute(positions,3));
    const particleMat=new THREE.PointsMaterial({color:0xa8f8f2,size:1.5,transparent:true,opacity:.68,blending:THREE.AdditiveBlending,depthWrite:false});
    const particles=new THREE.Points(particleGeo,particleMat);world.add(particles);

    // Distant skyline silhouettes add a sense of place and scale.
    const skyline=new THREE.Group();world.add(skyline);
    for(let i=0;i<38;i++){
      const a=i/38*Math.PI*2,r=370+rand()*45,h=18+rand()*70,w=9+rand()*18;
      const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,w),mat(0x10232b,.35,.8,0x09252b,.35));
      b.position.set(Math.cos(a)*r,h/2-5,Math.sin(a)*r);b.lookAt(0,h/2,0);skyline.add(b);
    }

    const resize=()=>{
      if(!root) return;
      const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);
      camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);
    };
    const observer=new ResizeObserver(resize);observer.observe(root);
    let frame=0,raf=0,mouseX=0,mouseY=0,scrollProgress=0;
    const onPointer=(e:PointerEvent)=>{const rect=root.getBoundingClientRect();mouseX=((e.clientX-rect.left)/rect.width-.5)*2;mouseY=((e.clientY-rect.top)/rect.height-.5)*2};
    const onScroll=()=>{const rect=root.getBoundingClientRect();scrollProgress=THREE.MathUtils.clamp(-rect.top/Math.max(rect.height,1),0,1)};
    root.addEventListener('pointermove',onPointer,{passive:true});window.addEventListener('scroll',onScroll,{passive:true});
    const clock=new THREE.Clock();
    const animate=()=>{
      raf=requestAnimationFrame(animate);const t=clock.getElapsedTime();frame++;
      // Camera slowly descends from an aerial stadium reveal toward the pitch.
      const p=THREE.MathUtils.smoothstep(scrollProgress,0,.85);
      const orbit=t*.035;
      const targetY=THREE.MathUtils.lerp(178,108,p);
      camera.position.x=Math.sin(orbit)*24+mouseX*9;
      camera.position.y=targetY+Math.sin(t*.22)*5-mouseY*6;
      camera.position.z=THREE.MathUtils.lerp(430,315,p)+Math.cos(orbit)*12;
      camera.lookAt(mouseX*7,28+Math.sin(t*.3)*3,0);
      world.rotation.y=Math.sin(t*.08)*.025;
      holoGroup.rotation.y=t*.12;holoGroup.rotation.z=Math.sin(t*.24)*.05;
      logo.lookAt(camera.position);
      particles.rotation.y=t*.008;
      particleMat.opacity=.48+Math.sin(t*1.3)*.12;
      cyan.intensity=1150+Math.sin(t*1.6)*160;
      gold.intensity=780+Math.cos(t*1.1)*120;
      floodLights.forEach((l,i)=>{l.intensity=76+Math.sin(t*1.5+i)*10});
      renderer.render(scene,camera);
    };
    animate();
    return ()=>{
      cancelAnimationFrame(raf);observer.disconnect();root.removeEventListener('pointermove',onPointer);window.removeEventListener('scroll',onScroll);
      scene.traverse(o=>{const m=o as THREE.Mesh;if(m.geometry)m.geometry.dispose();if(m.material){const materials=Array.isArray(m.material)?m.material:[m.material];materials.forEach(x=>x.dispose())}});
      logoTexture.dispose();renderer.dispose();renderer.domElement.remove();
    };
  },[]);
  return <div ref={host} className="hy-three-stage" aria-label="Three-dimensional cricket stadium scene"><div className="hy-three-fallback-label">DPL STADIUM / SEASON 02</div></div>;
}

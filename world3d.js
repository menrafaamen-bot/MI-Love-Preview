import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// MI character preview uses Microsoft Rocketbox avatars distributed by Avatar Studio.
// Character source: https://github.com/memoriesrohit/avatar-studio
// Rocketbox assets are MIT-licensed; see ASSET_CREDITS.md for attribution.

let scene, camera, renderer, host, resizeObserver, loadingLabel;
let primaryAvatar = null;
let proceduralVilla = null;
let importedVilla = null;
let proceduralIslandObjects = [];
let avatars = [];
let mixers = [];
let initialized = false;
let clock;
let oceanSurface = null;
let oceanBasePositions = null;
let shorelineFoam = null;
let worldRoot = null;
let skySun = null, skyMoon = null, hemiLight = null, sunLight = null, fillLight = null;
let nightMode = false;
let moveVector = {x:0,z:0};
let moveHeld = false;
let runHeld = false;
let jumpVelocity = 0;
let jumpOffset = 0;
let isJumping = false;
let isSeated = false;
let seaBoat = null;
let isBoating = false;
let miFireflies = [];
let cameraYaw = 0;
let smoothedMove = {x:0,z:0};
const collisionCircles = [];
const loader = new GLTFLoader();
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const WORLD_SCALE = 2.0;

function makeFallback(color = "#a85d83") {
  const group = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: "#d9a98e", roughness: 0.8 });
  const clothes = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: "#28212b" });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.29, 0.62, 5, 12), clothes);
  torso.position.y = 1.05;
  group.add(torso);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 20), skin);
  face.position.y = 1.78;
  group.add(face);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.282, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58), dark);
  hair.position.y = 1.91;
  group.add(hair);
  for (const x of [-0.13, 0.13]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.48, 12), dark);
    leg.position.set(x, 0.34, 0);
    group.add(leg);
  }
  return group;
}

function makeMaterialCopies(root) {
  root.traverse((node) => {
    if (!node.isMesh || !node.material) return;
    if (Array.isArray(node.material)) node.material = node.material.map((m) => m.clone());
    else node.material = node.material.clone();
  });
}

function fitModel(root) {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const height = Math.max(size.y, 0.01);
  const scale = 1.78 / height;
  root.scale.setScalar(scale);
  root.position.x -= center.x * scale;
  root.position.z -= center.z * scale;
  root.position.y -= bounds.min.y * scale;
}

function setAvatarColors(root, clothes, hair) {
  root.traverse((node) => {
    if (!node.isMesh || !node.material) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of materials) {
      const name = (mat.name || "").toLowerCase();
      if (!mat.color) continue;
      if (/(hair|brow)/.test(name)) mat.color.set(hair);
      else if (/(skin|face|head|eye|lash|teeth)/.test(name)) continue;
      else mat.color.set(clothes);
    }
  });
}

function playClip(entry, wanted, oneShot = false) {
  if (!entry?.mixer || !entry?.clips?.length) return false;
  const clip = entry.clips.find((c) => c.name.toLowerCase().includes(wanted.toLowerCase()));
  if (!clip) return false;
  const action = entry.mixer.clipAction(clip);
  action.reset();
  action.setLoop(oneShot ? THREE.LoopOnce : THREE.LoopRepeat, oneShot ? 1 : Infinity);
  action.clampWhenFinished = oneShot;
  action.fadeIn(0.18).play();
  if (entry.currentAction && entry.currentAction !== action) {
    entry.currentAction.crossFadeTo(action, 0.18, false);
  }
  entry.currentAction = action;
  if (oneShot) {
    const onFinished = (event) => {
      if (event.action !== action) return;
      entry.mixer.removeEventListener("finished", onFinished);
      const idle = entry.clips.find((c) => /idle|standing/i.test(c.name));
      if (idle) {
        const next = entry.mixer.clipAction(idle);
        next.reset().fadeIn(0.2).play();
        action.fadeOut(0.15);
        entry.currentAction = next;
      }
    };
    entry.mixer.addEventListener("finished", onFinished);
  }
  return true;
}

function addTree(x, z, shade, scale = 1, variant = 0) {
  collisionCircles.push({x:x*WORLD_SCALE,z:z*WORLD_SCALE,r:0.72*scale*WORLD_SCALE});
  const bark = new THREE.MeshStandardMaterial({ color: "#76513b", roughness: 1 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.17, 1.45, 9), bark);
  trunk.position.set(x, 0.68 * scale, z);
  trunk.scale.setScalar(scale);
  trunk.rotation.z = (variant % 2 ? 1 : -1) * 0.055;
  worldRoot.add(trunk);

  const foliage = new THREE.MeshStandardMaterial({ color: shade, roughness: 0.94 });
  const light = new THREE.MeshStandardMaterial({ color: variant % 2 ? "#6f9b69" : "#78a36f", roughness: 1 });
  const crown = new THREE.Group();
  const main = new THREE.Mesh(new THREE.IcosahedronGeometry(0.78, 2), foliage);
  main.scale.set(1, 1.12, 0.92);
  main.position.y = 1.82;
  crown.add(main);
  for (const [ox, oy, oz, s] of [[-0.43,1.62,0.12,0.58],[0.38,1.72,-0.08,0.62],[0.05,2.22,0.2,0.53]]) {
    const clump = new THREE.Mesh(new THREE.IcosahedronGeometry(0.58, 1), light);
    clump.position.set(ox, oy, oz);
    clump.scale.set(s, s * 0.92, s);
    crown.add(clump);
  }
  crown.position.set(x, 0, z);
  crown.scale.setScalar(scale);
  worldRoot.add(crown);
}

function addBush(x, z, scale = 1) {
  collisionCircles.push({x:x*WORLD_SCALE,z:z*WORLD_SCALE,r:0.48*scale*WORLD_SCALE});
  const material = new THREE.MeshStandardMaterial({ color: "#477a52", roughness: 1 });
  const group = new THREE.Group();
  for (const [px, py, pz, s] of [[0,0.28,0,0.48],[-0.3,0.2,0.08,0.34],[0.28,0.2,-0.06,0.36]]) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), material);
    leaf.position.set(px, py, pz);
    group.add(leaf);
  }
  group.position.set(x, 0.03, z);
  group.scale.setScalar(scale);
  worldRoot.add(group);
}

function addFlower(x, z, color) {
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.22, 5), new THREE.MeshStandardMaterial({ color: "#47764a" }));
  stem.position.set(x, 0.12, z);
  worldRoot.add(stem);
  const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 7), new THREE.MeshStandardMaterial({ color, roughness: 0.65 }));
  bloom.position.set(x, 0.25, z);
  worldRoot.add(bloom);
}

function terrainHeightAt(x,z){
  const r=Math.sqrt((x/7.8)**2+(z/6.9)**2);
  const smoothstep=(a,b,value)=>{const t=THREE.MathUtils.clamp((value-a)/(b-a),0,1);return t*t*(3-2*t)};
  const edge=1-smoothstep(0.72,1.06,r);
  const hills=0.65*Math.exp(-((x-3.1)**2/13+(z+2.8)**2/10))+0.48*Math.exp(-((x+3.7)**2/11+(z-2.7)**2/9));
  const waves=0.10*Math.sin(x*0.8+z*0.24)+0.08*Math.cos(z*0.74-x*0.31)+0.045*Math.sin(x*1.7)*Math.cos(z*1.3);
  return -0.35+edge*(0.27+hills+waves);
}

function buildIsland() {
  // MI Mediterranean Cove — a complete self-contained scene, no external asset fetches.
  scene.background = new THREE.Color("#a9d0dc");
  scene.fog = new THREE.FogExp2("#a9d0dc", 0.0085);
  hemiLight = new THREE.HemisphereLight(0xe8f5f7, 0x74634f, 1.55); worldRoot.add(hemiLight);
  sunLight = new THREE.DirectionalLight(0xffe6c7, 2.35);
  sunLight.position.set(-10, 18, 9); worldRoot.add(sunLight);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024,1024);
  sunLight.shadow.camera.left=-14;sunLight.shadow.camera.right=14;
  sunLight.shadow.camera.top=14;sunLight.shadow.camera.bottom=-14;
  fillLight = new THREE.DirectionalLight(0xb8dce8, 0.65);
  fillLight.position.set(9, 8, -12); worldRoot.add(fillLight);

  const oceanGeometry = new THREE.PlaneGeometry(220,220,32,32);
  oceanSurface = new THREE.Mesh(
    oceanGeometry,
    new THREE.MeshPhysicalMaterial({color:"#287e91",roughness:0.19,metalness:0.08,clearcoat:0.8,clearcoatRoughness:0.15})
  );
  oceanSurface.rotation.x=-Math.PI/2;oceanSurface.position.y=-0.62;worldRoot.add(oceanSurface);
  oceanBasePositions = new Float32Array(oceanGeometry.attributes.position.array);

  const randSeed=(n)=>{let x=(n*1664525+1013904223)>>>0;return ()=>{x=(x*1664525+1013904223)>>>0;return x/4294967296}};
  const rand=randSeed(92);
  const smooth=(a,b,x)=>{const t=THREE.MathUtils.clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
  const heightAt=terrainHeightAt;
  const sandMat=new THREE.MeshStandardMaterial({color:"#d8c19a",roughness:0.96});
  const grassMat=new THREE.MeshStandardMaterial({color:"#667d53",roughness:1});
  const cliffMat=new THREE.MeshStandardMaterial({color:"#88745d",roughness:1});
  const rockMat=new THREE.MeshStandardMaterial({color:"#817b6c",roughness:1});
  const darkRockMat=new THREE.MeshStandardMaterial({color:"#5f665f",roughness:1});

  // Island terrain with smooth, sloping shoreline and a separate warm beach band.
  const N=164, span=15.8, verts=[],cols=[],idx=[];
  const cGrass=new THREE.Color("#617b55"),cDry=new THREE.Color("#8d9064"),cSand=new THREE.Color("#d7c19b");
  for(let iz=0;iz<=N;iz++){
    const z=(iz/N-0.5)*span;
    for(let ix=0;ix<=N;ix++){
      const x=(ix/N-0.5)*span,r=Math.sqrt((x/7.8)**2+(z/6.9)**2);
      const y=heightAt(x,z);
      verts.push(x,y,z);
      const col=new THREE.Color();
      if(r>0.82) col.copy(cSand).lerp(new THREE.Color("#bda47c"),smooth(0.9,1.05,r)*0.25);
      else col.copy(cGrass).lerp(cDry,0.22+0.12*Math.sin(x*0.6+z*0.3));
      cols.push(col.r,col.g,col.b);
      if(ix<N&&iz<N){const a=iz*(N+1)+ix,b=a+N+1;idx.push(a,b,a+1,b,b+1,a+1)}
    }
  }
  const terrainGeo=new THREE.BufferGeometry();
  terrainGeo.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));
  terrainGeo.setAttribute("color",new THREE.Float32BufferAttribute(cols,3));
  terrainGeo.setIndex(idx);terrainGeo.computeVertexNormals();
  const terrain=new THREE.Mesh(terrainGeo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.98}));
  terrain.receiveShadow=true;worldRoot.add(terrain);

  // Layered coastal rock shelves break up the waterline.
  for(let i=0;i<42;i++){
    const a=i/42*Math.PI*2,r=7.1+(rand()-0.5)*0.85;
    const x=Math.cos(a)*r,z=Math.sin(a)*r*0.88;
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(0.55+rand()*0.62,1),i%3===0?darkRockMat:rockMat);
    rock.position.set(x,-0.08+rand()*0.16,z);
    rock.scale.set(1.25+rand()*0.55,0.55+rand()*0.35,0.9+rand()*0.4);
    rock.rotation.set(rand()*0.3,rand()*Math.PI,rand()*0.25);
    worldRoot.add(rock);
  }

  // Fine beach sand texture, generated locally on canvas.
  const canvas=document.createElement("canvas");canvas.width=canvas.height=512;
  const ctx=canvas.getContext("2d");ctx.fillStyle="#d7c19b";ctx.fillRect(0,0,512,512);
  for(let i=0;i<8500;i++){
    const x=rand()*512,y=rand()*512,r=0.3+rand()*1.4;
    ctx.globalAlpha=0.035+rand()*0.09;ctx.fillStyle=rand()>0.48?"#fff0d0":"#806b50";
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;
  const sandTex=new THREE.CanvasTexture(canvas);sandTex.wrapS=sandTex.wrapT=THREE.RepeatWrapping;
  sandTex.repeat.set(3,3);sandTex.colorSpace=THREE.SRGBColorSpace;
  sandMat.map=sandTex;sandMat.needsUpdate=true;

  // Fine-scale landscape detail: natural grass tufts, beach pebbles and shoreline foam.
  const grassBladeGeo=new THREE.ConeGeometry(0.055,0.42,5);
  grassBladeGeo.translate(0,0.21,0);
  const grassBladeMat=new THREE.MeshStandardMaterial({color:"#71895b",roughness:1});
  const grassInstances=new THREE.InstancedMesh(grassBladeGeo,grassBladeMat,520);
  const dummy=new THREE.Object3D();let grassCount=0;
  for(let i=0;i<520;i++){
    const x=(rand()-0.5)*12.4,z=(rand()-0.5)*10.8;
    const r=Math.sqrt((x/7.8)**2+(z/6.9)**2);
    const villaClear = x>-6.9 && x<2.15 && z>-5.15 && z<1.55;
    const pathClear = Math.abs(z-(1.72+0.36*(x+2.35)))<0.72 && x>-2.8 && x<3.7;
    if(r>0.78||villaClear||pathClear||Math.abs(x)<1.0&&z>0.3&&z<3.6)continue;
    dummy.position.set(x,heightAt(x,z)+0.015,z);
    dummy.rotation.set((rand()-0.5)*0.28,rand()*Math.PI*2,(rand()-0.5)*0.5);
    const sc=0.55+rand()*0.8;dummy.scale.set(sc,sc,sc);dummy.updateMatrix();
    grassInstances.setMatrixAt(grassCount++,dummy.matrix);
  }
  grassInstances.count=grassCount;worldRoot.add(grassInstances);
  const pebbleMats=["#c9b99b","#a99d89","#d8c9ad"].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:1}));
  for(let i=0;i<90;i++){
    const a=rand()*Math.PI*2,r=6.3+rand()*1.0,x=Math.cos(a)*r,z=Math.sin(a)*r*0.88;
    const pebble=new THREE.Mesh(new THREE.DodecahedronGeometry(0.11+rand()*0.13,0),pebbleMats[i%3]);
    pebble.position.set(x,-0.12+rand()*0.12,z);pebble.scale.y=0.55;pebble.rotation.y=rand()*Math.PI;worldRoot.add(pebble);
  }
  const foamMat=new THREE.MeshBasicMaterial({color:"#d9f0e8",transparent:true,opacity:0.32,side:THREE.DoubleSide});
  shorelineFoam=new THREE.Mesh(new THREE.TorusGeometry(7.15,0.12,5,128),foamMat);
  shorelineFoam.rotation.x=Math.PI/2;shorelineFoam.scale.set(1,0.88,1);shorelineFoam.position.y=-0.39;worldRoot.add(shorelineFoam);

  // Signature limestone sea arch and sculpted headland: a landmark that gives MI island its own identity.
  const cliffLight=new THREE.MeshStandardMaterial({color:"#9a8b72",roughness:0.96});
  const cliffShade=new THREE.MeshStandardMaterial({color:"#655f55",roughness:1});
  const cliffSun=new THREE.MeshStandardMaterial({color:"#c4ad8a",roughness:0.98});
  function cliffRock(x,y,z,sx,sy,sz,mat=cliffLight,rot=0){
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(1,2),mat);
    rock.position.set(x,y,z);rock.scale.set(sx,sy,sz);rock.rotation.y=rot;
    rock.castShadow=true;rock.receiveShadow=true;worldRoot.add(rock);return rock;
  }
  // A stepped rocky ridge rises behind the villa, with varied strata and broken edges.
  for(let i=0;i<13;i++){
    const x=-5.9+i*0.92;
    const z=-5.35+(i%3)*0.18;
    const base=heightAt(x,z);
    const h=1.25+(i%4)*0.34;
    cliffRock(x,base+h*0.42,z,0.62+(i%3)*0.13,h,0.72,
      i%4===0?cliffShade:(i%3===0?cliffSun:cliffLight),(i%5)*0.31);
    if(i%2===0) cliffRock(x+0.18,base+h+0.12,z+0.08,0.38,0.48,0.46,cliffSun,i*0.2);
  }
  // Natural sea arch at the eastern edge, framed against open water.
  cliffRock(6.75,0.78,-1.72,0.66,1.48,0.78,cliffShade,0.25);
  cliffRock(7.72,0.92,-1.72,0.62,1.72,0.76,cliffLight,-0.2);
  const archCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(6.55,1.75,-1.72),
    new THREE.Vector3(6.75,2.55,-1.72),
    new THREE.Vector3(7.18,2.88,-1.72),
    new THREE.Vector3(7.62,2.55,-1.72),
    new THREE.Vector3(7.88,1.95,-1.72)
  ]);
  const seaArch=new THREE.Mesh(new THREE.TubeGeometry(archCurve,36,0.34,10,false),cliffSun);
  seaArch.castShadow=true;seaArch.receiveShadow=true;worldRoot.add(seaArch);
  // Broken boulders and a pale rock shelf continue the coastline around the arch.
  for(let i=0;i<9;i++){
    const a=-0.52+i*0.105;
    const x=7.45+Math.cos(a)*0.92,z=-1.72+Math.sin(a)*WORLD_SCALE;
    cliffRock(x,-0.04+(i%3)*0.12,z,0.38+(i%2)*0.18,0.42+(i%3)*0.16,0.48,
      i%3===0?cliffShade:cliffLight,i*0.41);
  }
  // A small timber lookout tucked beside the headland.
  const lookout=new THREE.Group();
  lookout.position.set(4.95,heightAt(4.95,-3.55)+0.32,-3.55);
  const lookoutWood=new THREE.MeshStandardMaterial({color:"#74543b",roughness:0.88});
  const lookoutStone=new THREE.MeshStandardMaterial({color:"#d5c4a4",roughness:1});
  const lookoutFloor=new THREE.Mesh(new THREE.CylinderGeometry(1.18,1.28,0.16,8),lookoutWood);
  lookout.add(lookoutFloor);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    const post=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.055,1.65,8),lookoutWood);
    post.position.set(Math.cos(a)*0.92,0.86,Math.sin(a)*0.92);lookout.add(post);
  }
  const lookoutRoof=new THREE.Mesh(new THREE.ConeGeometry(1.48,0.72,8),lookoutStone);
  lookoutRoof.position.y=1.92;lookout.add(lookoutRoof);
  worldRoot.add(lookout);

  // MI villa fallback: a larger Mediterranean courtyard residence with a real pool.
  // The licensed detailed GLB is loaded below; this self-contained build remains visible if it fails.
  const villa=new THREE.Group();
  proceduralVilla = villa;
  const plaster=new THREE.MeshStandardMaterial({color:"#eee7d8",roughness:0.88});
  const white=new THREE.MeshStandardMaterial({color:"#fff8e9",roughness:0.78});
  const stone=new THREE.MeshStandardMaterial({color:"#aa987e",roughness:1});
  const wood=new THREE.MeshStandardMaterial({color:"#654633",roughness:0.82});
  const terracotta=new THREE.MeshStandardMaterial({color:"#a94f38",roughness:0.93});
  const glass=new THREE.MeshPhysicalMaterial({color:"#80b8c5",roughness:0.14,metalness:0.12,transparent:true,opacity:0.76,clearcoat:0.8});
  const water=new THREE.MeshPhysicalMaterial({color:"#2d9eae",roughness:0.12,metalness:0.08,transparent:true,opacity:0.86,clearcoat:1});
  const warm=new THREE.MeshStandardMaterial({color:"#e6b978",emissive:"#5b3518",emissiveIntensity:0.32});
  const box=(w,h,d,mat,x,y,z,parent=villa)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
  const roof=(w,d,x,z,y=1.85)=> {
    const panel=box(w,0.18,d,terracotta,x,y,z);
    panel.rotation.x=0.04;
    return panel;
  };
  // Main two-storey residence.
  box(4.25,2.55,3.45,plaster,0,1.38,0);
  box(4.38,0.28,3.58,stone,0,0.18,0);
  box(4.55,0.18,3.85,terracotta,0,2.78,0);
  box(0.95,0.15,3.9,terracotta,0,2.95,0);
  box(0.92,1.95,0.13,wood,0,1.08,1.78);
  box(0.68,1.48,0.04,warm,0,1.18,1.86);
  for(const y of [1.38,2.25]){
    for(const x of [-1.35,1.35]){
      box(0.92,0.86,0.07,white,x,y,1.78);
      box(0.72,0.68,0.035,glass,x,y,1.83);
      for(const side of [-1,1]) box(0.12,0.9,0.09,wood,x+side*0.52,y,1.83);
      box(1.06,0.1,0.13,white,x,y+0.5,1.83);
    }
  }
  // Two single-storey wings frame a private open courtyard.
  for(const side of [-1,1]){
    const x=side*3.05;
    box(2.25,1.72,4.75,plaster,x,0.96,1.05);
    box(2.34,0.22,4.86,stone,x,0.15,1.05);
    roof(2.55,4.98,x,1.05,1.92);
    // French doors and side windows face into the courtyard.
    const faceX=x-side*1.14;
    for(const z of [0.15,1.95]){
      box(0.1,1.28,0.92,white,faceX,0.95,z);
      box(0.055,1.05,0.68,glass,faceX+side*0.035,0.95,z);
      box(0.09,1.34,0.11,wood,faceX+side*0.07,0.95,z-0.47);
      box(0.09,1.34,0.11,wood,faceX+side*0.07,0.95,z+0.47);
    }
  }
  // Courtyard paving and a compact pool tucked to the left, keeping the front door clear.
  box(4.0,0.12,3.75,stone,0,0.29,2.55);
  box(1.82,0.30,1.48,white,-1.08,0.44,2.78);
  box(1.54,0.12,1.20,water,-1.08,0.61,2.78);
  for(const x of [-1.99,-0.17]) box(0.12,0.20,1.48,white,x,0.59,2.78);
  for(const z of [2.04,3.52]) box(1.82,0.20,0.12,white,-1.08,0.59,z);
  // Pool collision follows the rotated villa courtyard.
  const poolLocalX=-1.08,poolLocalZ=2.78;
  const poolWorldX=-2.35+poolLocalX*Math.cos(-0.18)-poolLocalZ*Math.sin(-0.18);
  const poolWorldZ=-2.3+poolLocalX*Math.sin(-0.18)+poolLocalZ*Math.cos(-0.18);
  collisionCircles.push({x:poolWorldX*WORLD_SCALE,z:poolWorldZ*WORLD_SCALE,r:0.92*WORLD_SCALE});
  // Broad front steps and a shaded timber pergola on the courtyard edge.
  for(let i=0;i<4;i++) box(3.25,0.12,0.34,stone,0,0.12+i*0.09,4.12+i*0.29);
  for(const x of [-1.8,1.8]){
    const post=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.075,2.35,12),wood);
    post.position.set(x,1.35,4.1);villa.add(post);
  }
  box(3.9,0.14,1.55,wood,0,2.55,4.1);
  for(let i=0;i<10;i++) box(0.07,0.1,1.72,wood,-1.72+i*0.382,2.67,4.1);
  // Warm wall lanterns and low terracotta planters.
  const lampMat=new THREE.MeshStandardMaterial({color:"#ffd89a",emissive:"#a95d23",emissiveIntensity:0.7});
  for(const x of [-1.78,1.78]){
    const lamp=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.26,0.12),lampMat);
    lamp.position.set(x,2.0,1.83);villa.add(lamp);
    const pot=new THREE.Mesh(new THREE.CylinderGeometry(0.22,0.16,0.34,12),terracotta);
    pot.position.set(x,0.55,4.35);villa.add(pot);
    const shrub=new THREE.Mesh(new THREE.SphereGeometry(0.34,12,10),new THREE.MeshStandardMaterial({color:"#54764b",roughness:1}));
    shrub.position.set(x,0.91,4.35);shrub.scale.y=0.82;villa.add(shrub);
  }
  villa.position.set(-2.35,heightAt(-2.35,-2.3)+0.05,-2.3);
  villa.rotation.y=-0.18;
  worldRoot.add(villa);
  // Oriented collision volume for the villa and courtyard structures.
  collisionCircles.push({type:"villa",x:villa.position.x*WORLD_SCALE,z:villa.position.z*WORLD_SCALE,rotation:villa.rotation.y,minX:-4.55,maxX:4.55,minZ:-2.35,maxZ:6.65});

  // Mediterranean cypress and olive trees with layered leaf clusters.
  const bark=new THREE.MeshStandardMaterial({color:"#66503a",roughness:1});
  const leafColors=["#344f3b","#496a48","#68845a","#87956a"];
  const leaves=leafColors.map(c=>new THREE.MeshStandardMaterial({color:c,roughness:0.94}));
  function olive(x,z,scale=1,seed=0){
    const g=new THREE.Group();g.position.set(x,heightAt(x,z),z);g.scale.setScalar(scale);
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.19,2.35,12),bark);trunk.position.y=1.14;g.add(trunk);
    for(let j=0;j<26;j++){
      const a=j*2.399+seed,r=0.25+(j%5)*0.16;
      const crown=new THREE.Mesh(new THREE.SphereGeometry(0.38+(j%3)*0.06,14,11),leaves[(j+seed)%leaves.length]);
      crown.position.set(Math.cos(a)*r,1.85+(j%6)*0.18,Math.sin(a)*r);
      crown.scale.set(1.2,0.78,0.9);g.add(crown);
    }
    worldRoot.add(g);
  }
  function cypress(x,z,scale=1){
    const g=new THREE.Group();g.position.set(x,heightAt(x,z),z);g.scale.setScalar(scale);
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.18,2.2,10),bark);trunk.position.y=1.1;g.add(trunk);
    for(let i=0;i<5;i++){
      const crown=new THREE.Mesh(new THREE.ConeGeometry(0.92-i*0.12,1.65,12),leaves[(i+1)%leaves.length]);
      crown.position.y=2.05+i*0.31;g.add(crown);
    }
    worldRoot.add(g);
  }
  olive(5.3,2.4,1.1,1);olive(-5.2,2.6,0.9,3);olive(4.8,-4.3,0.85,2);
  cypress(-5.0,-3.7,1.12);cypress(5.5,-2.5,0.94);cypress(2.5,5.0,0.8);

  // Layered agave, rosemary and flowering shrubs.
  const plantMats=["#486b4e","#66865c","#829466"].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:1,side:THREE.DoubleSide}));
  function agave(x,z,s=1){
    const g=new THREE.Group();g.position.set(x,heightAt(x,z)+0.03,z);g.scale.setScalar(s);
    for(let i=0;i<13;i++){
      const a=i*Math.PI*2/13,len=0.7+(i%4)*0.12;
      const pts=[new THREE.Vector3(0,0.08,0),new THREE.Vector3(Math.cos(a)*len*0.55,0.22,Math.sin(a)*len*0.55),new THREE.Vector3(Math.cos(a)*len,0.03,Math.sin(a)*len)];
      const curve=new THREE.CatmullRomCurve3(pts);
      const geom=new THREE.TubeGeometry(curve,10,0.055,5,false);
      g.add(new THREE.Mesh(geom,plantMats[i%3]));
    }
    worldRoot.add(g);
  }
  for(const p of [[-4.4,-1.1,1],[4.2,0.2,0.85],[-1.5,5.1,0.8],[3.8,-5.1,0.75],[0.2,-5.4,0.9]])agave(...p);
  const flowerMat=["#e6c7a1","#d9a8b0","#e8d6a4"].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:0.8}));
  for(let i=0;i<24;i++){
    const a=rand()*Math.PI*2,r=3.8+rand()*1.7,x=Math.cos(a)*r,z=Math.sin(a)*r;
    if((x>-6.9&&x<2.15&&z>-5.15&&z<1.55)|| (x>-2.8&&x<3.7&&Math.abs(z-(1.72+0.36*(x+2.35)))<0.85))continue;
    const stem=new THREE.Mesh(new THREE.CylinderGeometry(0.012,0.02,0.28,5),plantMats[1]);
    stem.position.set(x,heightAt(x,z)+0.14,z);worldRoot.add(stem);
    const bloom=new THREE.Mesh(new THREE.SphereGeometry(0.075,10,8),flowerMat[i%3]);
    bloom.position.set(x,heightAt(x,z)+0.31,z);worldRoot.add(bloom);
  }

  // Clear, readable estate layout: a single promenade leaves the villa entrance
  // and leads out to the sea-view terrace without crossing the building.
  const pathPoints=[[-2.35,1.72],[-1.45,2.08],[-0.45,2.55],[0.65,3.02],[1.72,3.48],[2.65,3.88],[3.45,4.1]];
  const pathVerts=[],pathIdx=[];
  for(let i=0;i<pathPoints.length;i++){
    const [x,z]=pathPoints[i],prev=pathPoints[Math.max(0,i-1)],next=pathPoints[Math.min(pathPoints.length-1,i+1)];
    const dx=next[0]-prev[0],dz=next[1]-prev[1],len=Math.hypot(dx,dz)||1,nx=-dz/len,nz=dx/len;
    for(const side of [-1,1]){const px=x+nx*0.52*side,pz=z+nz*0.52*side;pathVerts.push(px,heightAt(px,pz)+0.045,pz)}
    if(i<pathPoints.length-1){const a=i*2;pathIdx.push(a,a+1,a+2,a+1,a+3,a+2)}
  }
  const pg=new THREE.BufferGeometry();pg.setAttribute("position",new THREE.Float32BufferAttribute(pathVerts,3));pg.setIndex(pathIdx);pg.computeVertexNormals();
  worldRoot.add(new THREE.Mesh(pg,new THREE.MeshStandardMaterial({color:"#c6b08b",roughness:1,side:THREE.DoubleSide})));

  const deck=new THREE.Group();deck.position.set(3.45,heightAt(3.45,4.1)+0.15,4.1);
  const deckWood=new THREE.MeshStandardMaterial({color:"#79583e",roughness:0.86});
  const floor=new THREE.Mesh(new THREE.BoxGeometry(3.3,0.16,2.3),deckWood);deck.add(floor);
  for(let i=0;i<12;i++){const seam=new THREE.Mesh(new THREE.BoxGeometry(0.018,0.012,2.18),new THREE.MeshStandardMaterial({color:"#493a2d"}));seam.position.set(-1.48+i*0.27,0.09,0);deck.add(seam)}
  for(const x of [-1.45,1.45])for(const z of [-0.95,0.95]){
    const post=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.055,1.0,8),deckWood);post.position.set(x,0.55,z);deck.add(post);
  }
  const railMat=new THREE.MeshStandardMaterial({color:"#e7d8bc",roughness:0.8});
  for(const z of [-0.95,0.95]){const rail=new THREE.Mesh(new THREE.BoxGeometry(3,0.07,0.07),railMat);rail.position.set(0,0.92,z);deck.add(rail)}
  // Private sea-view lounge: timber sunbeds, linen cushions and a low side table.
  const loungeWood=new THREE.MeshStandardMaterial({color:"#806044",roughness:0.82});
  const linen=new THREE.MeshStandardMaterial({color:"#eee4d1",roughness:0.95});
  const pillow=new THREE.MeshStandardMaterial({color:"#b9c9c0",roughness:0.95});
  for(const side of [-1,1]){
    const bed=new THREE.Group();
    const bx=side*0.92,bz=-0.12;
    const base=new THREE.Mesh(new THREE.BoxGeometry(0.78,0.12,1.72),loungeWood);
    base.position.set(bx,0.28,bz);bed.add(base);
    const mattress=new THREE.Mesh(new THREE.BoxGeometry(0.7,0.09,1.62),linen);
    mattress.position.set(bx,0.37,bz);bed.add(mattress);
    const back=new THREE.Mesh(new THREE.BoxGeometry(0.7,0.1,0.76),linen);
    back.position.set(bx,0.56,bz-0.42);back.rotation.x=-0.34;bed.add(back);
    for(const dx of [-0.29,0.29])for(const dz of [-0.68,0.68]){
      const leg=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.045,0.3,8),loungeWood);
      leg.position.set(bx+dx,0.13,bz+dz);bed.add(leg);
    }
    bed.position.y=0.02;deck.add(bed);
  }
  const sideTable=new THREE.Mesh(new THREE.CylinderGeometry(0.28,0.31,0.12,20),loungeWood);
  sideTable.position.set(0,0.34,0.82);deck.add(sideTable);
  const tableStem=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.07,0.34,10),loungeWood);
  tableStem.position.set(0,0.16,0.82);deck.add(tableStem);
  const ceramic=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.07,0.2,12),new THREE.MeshStandardMaterial({color:"#d7e0d8",roughness:0.45}));
  ceramic.position.set(0,0.5,0.82);deck.add(ceramic);
  worldRoot.add(deck);

  // Coastal palms add a recognisable Mediterranean-island silhouette without crowding the villa.
  const palmBark=new THREE.MeshStandardMaterial({color:"#806044",roughness:0.95});
  const palmLeafMats=["#3e6748","#527a50","#78915d"].map(color=>new THREE.MeshStandardMaterial({color,roughness:0.9,side:THREE.DoubleSide}));
  function palm(x,z,scale=1,seed=0){
    const g=new THREE.Group();g.position.set(x,heightAt(x,z),z);g.scale.setScalar(scale);
    const bend=new THREE.CatmullRomCurve3([
      new THREE.Vector3(0,0,0),new THREE.Vector3(0.08,0.72,0),
      new THREE.Vector3(-0.06,1.48,0.02),new THREE.Vector3(0.16,2.25,0.04)
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(bend,18,0.105,8,false),palmBark));
    const crown=new THREE.Vector3(0.16,2.25,0.04);
    for(let i=0;i<9;i++){
      const a=(i/9)*Math.PI*2+seed;
      const reach=1.25+(i%3)*0.13;
      const end=new THREE.Vector3(crown.x+Math.cos(a)*reach,crown.y-0.5-(i%2)*0.12,crown.z+Math.sin(a)*reach);
      const mid=new THREE.Vector3(crown.x+Math.cos(a)*reach*0.48,crown.y+0.28,crown.z+Math.sin(a)*reach*0.48);
      const curve=new THREE.CatmullRomCurve3([crown.clone(),mid,end]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve,14,0.035,5,false),palmLeafMats[i%3]));
      for(let k=1;k<=7;k++){
        const t=k/8;
        const p=curve.getPoint(t);
        const width=0.12*Math.sin(Math.PI*t);
        const leaf=new THREE.Mesh(new THREE.ConeGeometry(width,0.38,5),palmLeafMats[(i+k)%3]);
        leaf.position.copy(p);
        leaf.rotation.set(Math.sin(a)*0.65,0,-Math.cos(a)*0.65);
        leaf.scale.set(0.8,1,0.55);
        g.add(leaf);
      }
    }
    for(let i=0;i<3;i++){
      const coconut=new THREE.Mesh(new THREE.SphereGeometry(0.11,10,8),new THREE.MeshStandardMaterial({color:"#786044",roughness:1}));
      const a=seed+i*2.1;coconut.position.set(crown.x+Math.cos(a)*0.22,crown.y-0.18,crown.z+Math.sin(a)*0.22);g.add(coconut);
    }
    worldRoot.add(g);
  }
  palm(-5.85,-0.45,0.92,0.2);
  palm(5.75,3.7,0.86,1.1);
  palm(5.85,-1.15,0.82,2.2);
  palm(-4.85,4.65,0.78,0.7);

  // A small natural stone stair descends from the garden path towards the beach.
  for(let i=0;i<5;i++){
    const x=4.05+i*0.28,z=3.05+i*0.42;
    const step=new THREE.Mesh(new THREE.BoxGeometry(0.92,0.11,0.48),new THREE.MeshStandardMaterial({color:i%2?"#c8b89c":"#d8c9ae",roughness:1}));
    step.position.set(x,heightAt(x,z)+0.07-i*0.035,z);
    step.rotation.y=-0.35;step.castShadow=true;step.receiveShadow=true;worldRoot.add(step);
  }

  // MI beach umbrella and towel detail — placed on the open southern sand.
  const umbrellaPoleMat=new THREE.MeshStandardMaterial({color:"#806044",roughness:0.9});
  const umbrellaCanopyMat=new THREE.MeshStandardMaterial({color:"#eee2c9",roughness:0.88,side:THREE.DoubleSide});
  const umbrellaTrimMat=new THREE.MeshStandardMaterial({color:"#9b654b",roughness:0.9,side:THREE.DoubleSide});
  {
    const x=-2.35,z=5.35,y=heightAt(-2.35,5.35)+0.035;
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.055,2.05,10),umbrellaPoleMat);
    pole.position.set(x,y+1.02,z);pole.castShadow=true;worldRoot.add(pole);
    const canopy=new THREE.Mesh(new THREE.SphereGeometry(1.12,28,14,0,Math.PI*2,0,Math.PI/2),umbrellaCanopyMat);
    canopy.position.set(x,y+2.0,z);canopy.scale.y=0.48;canopy.castShadow=true;worldRoot.add(canopy);
    const trim=new THREE.Mesh(new THREE.TorusGeometry(1.105,0.035,6,32),umbrellaTrimMat);
    trim.rotation.x=Math.PI/2;trim.position.set(x,y+2.0,z);trim.scale.set(1,0.48,1);worldRoot.add(trim);
    const towelMat=new THREE.MeshStandardMaterial({color:"#a9c4bd",roughness:0.98});
    const towel=new THREE.Mesh(new THREE.BoxGeometry(1.05,0.035,1.75),towelMat);
    towel.position.set(-4.05,heightAt(-4.05,4.35)+0.045,4.35);towel.rotation.y=-0.24;worldRoot.add(towel);
    const towelStripeMat=new THREE.MeshStandardMaterial({color:"#f1e6d2",roughness:0.98});
    for(let i=0;i<3;i++){
      const stripe=new THREE.Mesh(new THREE.BoxGeometry(1.06,0.012,0.075),towelStripeMat);
      stripe.position.set(-4.05,heightAt(-4.05,4.35)+0.069,3.78+i*0.52);
      stripe.rotation.y=-0.24;worldRoot.add(stripe);
    }
  }
  // Small rounded shells and pebbles scattered along the accessible beach edge.
  const shellMats=["#eee0c7","#d5c3a7","#c8b29a"].map(color=>new THREE.MeshStandardMaterial({color,roughness:0.82}));
  for(let i=0;i<18;i++){
    const a=2.05+(i/18)*1.15;
    const x=Math.cos(a)*(6.55+(i%3)*0.18);
    const z=Math.sin(a)*(5.95+(i%4)*0.13);
    const shell=new THREE.Mesh(new THREE.SphereGeometry(0.095+(i%3)*0.018,10,7),shellMats[i%3]);
    shell.position.set(x,heightAt(x,z)+0.055,z);
    shell.scale.set(1.25,0.52,0.78);shell.rotation.y=i*0.73;worldRoot.add(shell);
  }

  // Warm path lanterns, sun glow and distant soft clouds.
  const lanternMetal=new THREE.MeshStandardMaterial({color:"#4a5149",metalness:0.55,roughness:0.45});
  for(const [x,z] of [[-2.2,1.75],[-0.35,2.6],[1.55,3.45],[3.55,4.0]]){
    const y=heightAt(x,z);
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.05,1.0,10),lanternMetal);pole.position.set(x,y+0.5,z);worldRoot.add(pole);
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(0.16,16,12),new THREE.MeshBasicMaterial({color:"#ffdb9a"}));lamp.position.set(x,y+1.08,z);worldRoot.add(lamp);
    const glow=new THREE.PointLight(0xffc982,0.28,3);glow.position.copy(lamp.position);worldRoot.add(glow);
  }
  skySun=new THREE.Mesh(new THREE.SphereGeometry(1.0,24,18),new THREE.MeshBasicMaterial({color:"#ffe3b4"}));
  skySun.position.set(-15,13,-28);worldRoot.add(skySun);
  skyMoon=new THREE.Mesh(new THREE.SphereGeometry(0.78,24,18),new THREE.MeshBasicMaterial({color:"#e5edf5"}));
  skyMoon.position.set(14,15,-25);skyMoon.visible=false;worldRoot.add(skyMoon);
  const cloudMat=new THREE.MeshStandardMaterial({color:"#f1f5f3",roughness:1});
  for(const [x,y,z] of [[-13,10,-17],[7,12,-23],[17,9,-12]]){
    const cloud=new THREE.Group();
    for(let j=0;j<5;j++){const puff=new THREE.Mesh(new THREE.SphereGeometry(0.85+(j%2)*0.2,14,10),cloudMat);puff.position.set(j*0.8,Math.sin(j*1.7)*0.18,Math.cos(j)*0.2);puff.scale.y=0.48;cloud.add(puff)}
    cloud.position.set(x,y,z);cloud.scale.setScalar(0.8);worldRoot.add(cloud);
  }
}





function addWaterfallTrail(){
  const stoneMats=["#a79d88","#8f897a","#b8ad96"].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:0.98}));
  const mossMat=new THREE.MeshStandardMaterial({color:"#536d4a",roughness:1});
  const points=[
    [-1.7,0.15],[-2.25,-0.35],[-2.65,-0.85],[-3.05,-1.3],
    [-3.55,-1.75],[-3.9,-2.25],[-4.25,-2.75],[-4.55,-3.15]
  ];
  points.forEach(([x,z],i)=>{
    const y=terrainHeightAt(x,z)+0.035;
    const stone=new THREE.Mesh(new THREE.CylinderGeometry(0.38+(i%3)*0.04,0.43,0.11,7),stoneMats[i%3]);
    stone.position.set(x,y,z);stone.rotation.y=i*0.71;stone.scale.set(1.05,1,0.82);
    stone.receiveShadow=true;worldRoot.add(stone);
    if(i%2===0){
      const moss=new THREE.Mesh(new THREE.SphereGeometry(0.19,7,5),mossMat);
      moss.position.set(x+0.24,y+0.04,z-0.12);moss.scale.set(1.4,0.35,0.8);worldRoot.add(moss);
    }
  });
  const glowMat=new THREE.MeshBasicMaterial({color:"#c9f5b0"});
  const fireflyLights=[];
  for(let i=0;i<18;i++){
    const x=-4.8+Math.sin(i*2.4)*1.8;
    const z=-2.7+Math.cos(i*1.7)*1.7;
    const y=terrainHeightAt(x,z)+0.65+(i%4)*0.22;
    const dot=new THREE.Mesh(new THREE.SphereGeometry(0.035+(i%3)*0.009,7,5),glowMat);
    dot.position.set(x,y,z);worldRoot.add(dot);
    const light=new THREE.PointLight(0xb8f58c,0.18,1.7);
    light.position.copy(dot.position);worldRoot.add(light);
    fireflyLights.push({dot,light,phase:i*0.8,base:y});
  }
  // Gentle floating fireflies make the secluded lagoon feel alive at dusk.
  miFireflies=fireflyLights;
}


function addHiddenWaterfall(){
  const g=new THREE.Group();
  const rock=new THREE.MeshStandardMaterial({color:"#77766b",roughness:0.96});
  const dark=new THREE.MeshStandardMaterial({color:"#555f5b",roughness:1});
  const waterMat=new THREE.MeshPhysicalMaterial({color:"#75c9d0",roughness:0.12,metalness:0.08,transparent:true,opacity:0.78,clearcoat:1});
  const poolMat=new THREE.MeshPhysicalMaterial({color:"#3d9fae",roughness:0.16,transparent:true,opacity:0.82,clearcoat:1});
  const x=-4.75,z=-3.65,y=terrainHeightAt(x,z);
  g.position.set(x,y,z);
  for(const [px,py,pz,sx,sy,sz] of [
    [-0.9,0.45,-0.1,1.0,1.6,0.9],[0.85,0.5,-0.15,1.05,1.75,0.9],
    [-0.7,1.45,-0.1,0.9,0.75,0.85],[0.72,1.55,-0.12,0.9,0.8,0.85],
    [0,0.12,0.55,1.75,0.48,1.15]
  ]){
    const m=new THREE.Mesh(new THREE.DodecahedronGeometry(1,1),rock);
    m.position.set(px,py,pz);m.scale.set(sx,sy,sz);m.castShadow=true;m.receiveShadow=true;g.add(m);
  }
  const fall=new THREE.Mesh(new THREE.PlaneGeometry(0.92,2.15),waterMat);
  fall.position.set(0,1.08,0.48);g.add(fall);
  const pool=new THREE.Mesh(new THREE.CylinderGeometry(1.35,1.15,0.18,32),poolMat);
  pool.position.set(0,0.18,1.0);g.add(pool);
  const rim=new THREE.Mesh(new THREE.TorusGeometry(1.25,0.09,8,40),rock);
  rim.rotation.x=Math.PI/2;rim.position.set(0,0.3,1.0);g.add(rim);
  const stream=new THREE.Mesh(new THREE.BoxGeometry(0.55,0.12,1.1),waterMat);
  stream.position.set(0,0.32,1.75);stream.rotation.x=-0.16;g.add(stream);
  const glow=new THREE.PointLight(0x8bdde5,0.65,5);glow.position.set(0,1.0,1.4);g.add(glow);
  g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  worldRoot.add(g);
}


function addBeachBonfire(){
  const fireGroup=new THREE.Group();
  const stoneMat=new THREE.MeshStandardMaterial({color:"#77736a",roughness:1});
  const coalMat=new THREE.MeshStandardMaterial({color:"#302923",roughness:1});
  const logMat=new THREE.MeshStandardMaterial({color:"#68432d",roughness:0.95});
  const flameOuter=new THREE.MeshStandardMaterial({color:"#ff8b36",emissive:"#ff5a16",emissiveIntensity:1.7,transparent:true,opacity:0.88});
  const flameInner=new THREE.MeshStandardMaterial({color:"#ffe6a0",emissive:"#ffb33e",emissiveIntensity:2.2,transparent:true,opacity:0.92});
  const x=0.55,z=6.05,y=terrainHeightAt(x,z)+0.06;
  fireGroup.position.set(x,y,z);
  for(let i=0;i<12;i++){
    const a=i/12*Math.PI*2;
    const stone=new THREE.Mesh(new THREE.DodecahedronGeometry(0.22+(i%3)*0.025,0),stoneMat);
    stone.position.set(Math.cos(a)*0.88,0.08,Math.sin(a)*0.72);
    stone.scale.set(1,0.72,0.9);stone.rotation.y=a;stone.castShadow=true;fireGroup.add(stone);
  }
  for(const [rz,ry] of [[0.2,0.1],[-0.2,-0.1],[0.55,0.7]]){
    const log=new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.13,1.45,9),logMat);
    log.rotation.z=Math.PI/2+rz;log.rotation.y=ry;log.position.set(0,0.2,0);log.castShadow=true;fireGroup.add(log);
  }
  const outer=new THREE.Mesh(new THREE.ConeGeometry(0.43,1.35,9),flameOuter);
  outer.position.set(0,0.92,0);outer.scale.set(0.82,1.1,0.82);fireGroup.add(outer);
  const inner=new THREE.Mesh(new THREE.ConeGeometry(0.23,0.86,9),flameInner);
  inner.position.set(0.02,0.72,0.01);fireGroup.add(inner);
  const coal=new THREE.Mesh(new THREE.SphereGeometry(0.48,14,9),coalMat);
  coal.position.y=0.22;coal.scale.y=0.28;fireGroup.add(coal);
  const glow=new THREE.PointLight(0xff8738,1.7,8,2);
  glow.position.set(0,1.0,0);fireGroup.add(glow);
  worldRoot.add(fireGroup);
  collisionCircles.push({x:x*WORLD_SCALE,z:z*WORLD_SCALE,r:1.05});

  // Two relaxed beach loungers face the fire without blocking the jetty.
  const makeLounge=(lx,lz,rot)=>{
    const g=new THREE.Group();
    const timber=new THREE.MeshStandardMaterial({color:"#76513d",roughness:0.88});
    const cushion=new THREE.MeshStandardMaterial({color:"#e6d8c5",roughness:0.95});
    const base=terrainHeightAt(lx,lz)+0.07;
    const seat=new THREE.Mesh(new THREE.BoxGeometry(0.9,0.14,1.35),cushion);
    seat.position.set(0,0.28,0.08);g.add(seat);
    const back=new THREE.Mesh(new THREE.BoxGeometry(0.9,0.13,0.72),cushion);
    back.position.set(0,0.58,-0.48);back.rotation.x=-0.25;g.add(back);
    const frame=new THREE.Mesh(new THREE.BoxGeometry(1.02,0.1,1.48),timber);
    frame.position.y=0.16;g.add(frame);
    for(const px of [-0.38,0.38])for(const pz of [-0.48,0.52]){
      const leg=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.045,0.3,7),timber);
      leg.position.set(px,0.0,pz);g.add(leg);
    }
    g.position.set(lx,base,lz);g.rotation.y=rot;g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    worldRoot.add(g);
    collisionCircles.push({x:lx*WORLD_SCALE,z:lz*WORLD_SCALE,r:0.82});
  };
  makeLounge(-1.35,6.05,-0.62);
  makeLounge(2.35,6.0,0.62);

  // Low warm path lights mark the cozy cove after sunset.
  const pathLightMat=new THREE.MeshStandardMaterial({color:"#d8b889",emissive:"#ffb75e",emissiveIntensity:0.45});
  for(const [lx,lz] of [[-2.15,5.65],[3.05,5.5]]){
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(0.13,12,8),pathLightMat);
    lamp.position.set(lx,terrainHeightAt(lx,lz)+0.36,lz);worldRoot.add(lamp);
    const light=new THREE.PointLight(0xffb66d,0.38,3);light.position.copy(lamp.position);worldRoot.add(light);
  }
}


function addSeaBoat(){
  const boat=new THREE.Group();
  const hullMat=new THREE.MeshStandardMaterial({color:"#6b4936",roughness:0.72});
  const trimMat=new THREE.MeshStandardMaterial({color:"#e8d9bd",roughness:0.82});
  const sailMat=new THREE.MeshStandardMaterial({color:"#f3ead8",roughness:0.9,side:THREE.DoubleSide});
  const darkMat=new THREE.MeshStandardMaterial({color:"#47362c",roughness:0.9});
  const hull=new THREE.Mesh(new THREE.CapsuleGeometry(0.72,2.25,6,12),hullMat);
  hull.rotation.z=Math.PI/2;hull.scale.set(0.78,0.42,1);hull.position.y=0.02;boat.add(hull);
  const deck=new THREE.Mesh(new THREE.BoxGeometry(1.22,0.12,2.35),trimMat);
  deck.position.y=0.28;boat.add(deck);
  const gunwale=new THREE.Mesh(new THREE.BoxGeometry(1.34,0.16,2.48),hullMat);
  gunwale.position.y=0.34;boat.add(gunwale);
  const mast=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.06,2.55,10),darkMat);
  mast.position.set(0,1.58,-0.12);boat.add(mast);
  const sailShape=new THREE.Shape();sailShape.moveTo(0,0.35);sailShape.lineTo(0.95,1.95);sailShape.lineTo(0.08,1.78);sailShape.closePath();
  const sail=new THREE.Mesh(new THREE.ShapeGeometry(sailShape),sailMat);
  sail.position.set(0.05,0.35,-0.1);boat.add(sail);
  for(const x of [-0.34,0.34]){
    const seat=new THREE.Mesh(new THREE.BoxGeometry(0.12,0.12,1.45),darkMat);
    seat.position.set(x,0.45,0.02);boat.add(seat);
  }
  const bow=new THREE.Mesh(new THREE.SphereGeometry(0.13,12,8),trimMat);
  bow.position.set(0,0.36,1.18);boat.add(bow);
  boat.position.set(3.0,-0.32,6.05);
  worldRoot.add(boat);
  seaBoat=boat;

  // A short timber jetty connects the sandy cove to the boat.
  const dock=new THREE.Group();
  const dockWood=new THREE.MeshStandardMaterial({color:"#806044",roughness:0.9});
  dock.position.set(2.45,terrainHeightAt(2.45,4.75)+0.08,4.75);
  for(let i=0;i<7;i++){
    const plank=new THREE.Mesh(new THREE.BoxGeometry(1.45,0.12,0.42),dockWood);
    plank.position.set(0,0,i*0.43);dock.add(plank);
  }
  for(const x of [-0.58,0.58])for(const z of [0.15,1.05,2.25]){
    const post=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.07,0.85,8),darkMat);
    post.position.set(x,-0.32,z);dock.add(post);
  }
  worldRoot.add(dock);
}


let interiorGroup = null;
let insideVilla = false;
function buildVillaInterior(){
  if(interiorGroup)return interiorGroup;
  const g=new THREE.Group();
  const wall=new THREE.MeshStandardMaterial({color:"#eee6d8",roughness:0.9});
  const floor=new THREE.MeshStandardMaterial({color:"#b89a78",roughness:0.9});
  const wood=new THREE.MeshStandardMaterial({color:"#684936",roughness:0.82});
  const cream=new THREE.MeshStandardMaterial({color:"#e6d9c5",roughness:0.96});
  const sofa=new THREE.MeshStandardMaterial({color:"#9b7868",roughness:0.95});
  const glass=new THREE.MeshPhysicalMaterial({color:"#6ea9b7",roughness:0.18,transparent:true,opacity:0.55});
  const lamp=new THREE.PointLight(0xffd6a0,2.0,10);lamp.position.set(0,2.65,0);g.add(lamp);
  const addBox=(w,h,d,mat,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;};
  addBox(10,0.22,9,floor,0,-0.12,0);
  addBox(10,3.1,0.22,wall,0,1.45,-4.5);
  addBox(0.22,3.1,9,wall,-5,1.45,0);
  addBox(0.22,3.1,9,wall,5,1.45,0);
  // Front wall is split around a wide open doorway.
  addBox(3.7,3.1,0.22,wall,-3.15,1.45,4.5);
  addBox(3.7,3.1,0.22,wall,3.15,1.45,4.5);
  addBox(3.0,0.55,0.22,wall,0,2.78,4.5);
  // Three clearly defined zones with soft rugs and an open central walkway.
  const rugLiving=new THREE.MeshStandardMaterial({color:"#b49a7c",roughness:1});
  const rugDining=new THREE.MeshStandardMaterial({color:"#d0b99a",roughness:1});
  const rugBedroom=new THREE.MeshStandardMaterial({color:"#a88d79",roughness:1});
  addBox(3.65,0.035,3.35,rugLiving,-2.45,0.015,-0.75);
  addBox(3.25,0.035,2.75,rugDining,2.55,0.015,1.35);
  addBox(3.15,0.035,3.15,rugBedroom,2.45,0.018,-2.05);
  // A low open divider separates the quiet bedroom nook without closing the room.
  addBox(0.12,1.55,2.9,wood,0.25,0.78,-2.15);
  addBox(0.2,0.12,3.0,cream,0.25,1.58,-2.15);
  // Living room sofa and low coffee table.
  addBox(3.1,0.55,0.95,sofa,-2.5,0.35,-1.2);
  addBox(3.1,1.0,0.22,sofa,-2.5,0.78,-1.58);
  addBox(0.18,0.65,0.95,wood,-4.0,0.56,-1.2);
  addBox(0.18,0.65,0.95,wood,-1.0,0.56,-1.2);
  addBox(1.8,0.16,1.0,wood,-2.5,0.42,0.4);
  for(const x of [-3.25,-1.75])for(const z of [0.05,0.75])addBox(0.08,0.38,0.08,wood,x,0.19,z);
  // Media console and large window.
  addBox(2.2,0.55,0.42,wood,2.5,0.3,-3.65);
  addBox(2.8,1.45,0.08,glass,2.5,1.8,-4.34);
  // Dining table and chairs.
  addBox(1.9,0.12,1.25,wood,2.55,0.9,1.15);
  for(const x of [1.85,3.25])for(const z of [0.35,1.95]){
    addBox(0.48,0.12,0.48,sofa,x,0.55,z);
    addBox(0.48,0.65,0.12,wood,x,0.86,z+0.2);
  }
  // Bedroom nook with bed, headboard and bedside tables.
  addBox(2.3,0.28,2.4,cream,2.45,0.25,-1.45);
  addBox(2.3,0.55,0.18,wood,2.45,0.62,-2.58);
  addBox(0.85,0.18,0.55,cream,1.75,0.48,-2.05);
  addBox(0.85,0.18,0.55,cream,3.15,0.48,-2.05);
  // Warm ceiling panels and soft practical lights.
  addBox(9.5,0.12,8.5,cream,0,3.02,0);
  for(const p of [[-2.5,2.75,-1],[2.6,2.75,1.2]]){
    const l=new THREE.PointLight(0xffd5a0,1.35,7);l.position.set(p[0],p[1],p[2]);g.add(l);
    const shade=new THREE.Mesh(new THREE.SphereGeometry(0.18,16,12),new THREE.MeshStandardMaterial({color:"#fff0d0",emissive:"#ffbd72",emissiveIntensity:0.65}));
    shade.position.set(p[0],p[1]-0.15,p[2]);g.add(shade);
  }
  g.visible=false;scene.add(g);interiorGroup=g;return g;
}
function enterVilla(){
  if(insideVilla||!primaryAvatar?.root)return;
  insideVilla=true;worldRoot.visible=false;buildVillaInterior().visible=true;
  avatars.forEach((a,i)=>{if(a.root){a.root.position.set(i===0?-1.1:1.1,0,2.9);a.root.rotation.y=Math.PI;}});
  cameraYaw=Math.PI;smoothedMove={x:0,z:0};moveHeld=false;moveVector={x:0,z:0};
  scene.background.set("#d7c7ae");if(scene.fog)scene.fog.density=0;
}
function exitVilla(){
  if(!insideVilla)return;
  insideVilla=false;if(interiorGroup)interiorGroup.visible=false;worldRoot.visible=true;
  avatars.forEach((a,i)=>{if(a.root){a.root.position.set(i===0?-0.9:0.9,0,7.7);a.root.rotation.y=Math.PI;}});
  smoothedMove={x:0,z:0};moveHeld=false;moveVector={x:0,z:0};
  scene.background.set(nightMode?"#101c35":"#a9d0dc");if(scene.fog)scene.fog.density=0.0085;
}
function addInteractiveBeachSeats(){
  const wood=new THREE.MeshStandardMaterial({color:"#76513f",roughness:0.86});
  const fabric=new THREE.MeshStandardMaterial({color:"#d8e3d8",roughness:0.96});
  const metal=new THREE.MeshStandardMaterial({color:"#4d5d59",metalness:0.35,roughness:0.6});
  const seats=[];
  const makeSeat=(x,z,rotation=0)=>{
    const g=new THREE.Group();
    const base=terrainHeightAt(x,z)+0.06;
    const legGeo=new THREE.CylinderGeometry(0.035,0.045,0.42,8);
    for(const px of [-0.34,0.34]) for(const pz of [-0.48,0.48]){
      const leg=new THREE.Mesh(legGeo,metal);leg.position.set(px,-0.02,pz);g.add(leg);
    }
    const cushion=new THREE.Mesh(new THREE.BoxGeometry(0.78,0.12,1.08),fabric);
    cushion.position.set(0,0.25,0.02);g.add(cushion);
    const back=new THREE.Mesh(new THREE.BoxGeometry(0.78,0.12,0.72),fabric);
    back.position.set(0,0.62,-0.42);back.rotation.x=-0.28;g.add(back);
    const frame=new THREE.Mesh(new THREE.BoxGeometry(0.9,0.08,1.2),wood);
    frame.position.set(0,0.16,0.02);g.add(frame);
    g.position.set(x,base,z);g.rotation.y=rotation;g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    worldRoot.add(g);
    seats.push({x:x*WORLD_SCALE,z:z*WORLD_SCALE,y:base*1.22,rotation});
    collisionCircles.push({x:x*WORLD_SCALE,z:z*WORLD_SCALE,r:0.92});
  };
  makeSeat(-4.05,4.35,-0.24);
  makeSeat(-0.65,5.1,0.18);
  return seats;
}

async function loadRealVilla(){
  const url="https://www.innerscene.com/api/library/mediterranean-white-villa-with-courtyard-and-pool-412b9433/download";
  try{
    if(loadingLabel) loadingLabel.textContent="نحمّل الفيلا المتوسطية بتفاصيلها…";
    const gltf=await loader.loadAsync(url);
    const root=gltf.scene;
    root.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(root);
    const size=bounds.getSize(new THREE.Vector3());
    const center=bounds.getCenter(new THREE.Vector3());
    const scale=10.2/Math.max(size.x,size.z);
    root.scale.setScalar(scale);
    root.position.set(-2.35-center.x*scale, -bounds.min.y*scale, -2.3-center.z*scale);
    root.traverse(node=>{
      if(!node.isMesh)return;
      node.castShadow=true;node.receiveShadow=true;
      if(node.material){
        const mats=Array.isArray(node.material)?node.material:[node.material];
        for(const mat of mats){mat.envMapIntensity=1.15;if(mat.roughness!==undefined)mat.roughness=Math.max(0.32,mat.roughness);}
      }
    });
    scene.add(root);
    importedVilla=root;
    if(proceduralVilla) proceduralVilla.visible=false;
    return true;
  }catch(error){
    console.warn("MI detailed villa asset unavailable; retaining local villa.",error);
    if(loadingLabel) loadingLabel.textContent="تعذر تحميل الفيلا الخارجية؛ نعرض النسخة المحلية.";
    return false;
  }
}

async function loadPartner(url, label, x, color) {
  try {
    let gltf;
    try {
      gltf = await loader.loadAsync(url);
    } catch (firstError) {
      // Retry through jsDelivr in case raw.githubusercontent.com is blocked or interrupted.
      const mirrorUrl = url.replace(
        "https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/",
        "https://cdn.jsdelivr.net/gh/memoriesrohit/avatar-studio@main/"
      );
      gltf = await loader.loadAsync(mirrorUrl);
    }
    const root = gltf.scene;
    makeMaterialCopies(root);
    fitModel(root);
    // Keep both partners in the open foreground, clear of the villa and pergola.
    root.position.set(x*1.18,(terrainHeightAt(x*1.18,3.8)+0.08)*1.22,3.8*WORLD_SCALE);
    root.rotation.y = x < 0 ? -0.12 : 0.12;
    root.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    scene.add(root);
    const mixer = new THREE.AnimationMixer(root);
    const entry = { root, mixer, clips: gltf.animations || [], currentAction: null, label };
    mixers.push(mixer);
    avatars.push(entry);
    const idle = entry.clips.find((c) => /idle|standing/i.test(c.name));
    if (idle) playClip(entry, idle.name);
    else if (entry.clips[0]) playClip(entry, entry.clips[0].name);
    return entry;
  } catch (error) {
    console.warn("MI character asset failed to load:", label, error);
    if (loadingLabel) {
      const reason = error?.message || error?.name || String(error);
      loadingLabel.textContent = "تعذر تحميل " + label + " — " + reason + " — تم عرض نموذج مؤقت.";
      loadingLabel.style.background = "rgba(120,35,55,.94)";
      loadingLabel.style.position = "absolute";
      loadingLabel.style.top = "8px";
      loadingLabel.style.left = "8px";
      loadingLabel.style.right = "8px";
      loadingLabel.style.whiteSpace = "normal";
      loadingLabel.style.lineHeight = "1.5";
    }
    const fallback = makeFallback(color);
    fallback.position.set(x*1.18,(terrainHeightAt(x*1.18,3.8)+0.08)*1.22,3.8*WORLD_SCALE);
    scene.add(fallback);
    const entry = { root: fallback, mixer: null, clips: [], currentAction: null, label, fallback: true };
    avatars.push(entry);
    return entry;
  }
}

function addIslandControls(interactiveSeats=[]){
  if(!host||host.querySelector('.mi-explore-pad'))return;
  const pad=document.createElement('div');pad.className='mi-explore-pad';
  Object.assign(pad.style,{position:'absolute',left:'18px',bottom:'22px',width:'132px',height:'132px',borderRadius:'50%',background:'#183b4bcc',border:'2px solid #e8f4e5aa',zIndex:'6',touchAction:'none'});
  const knob=document.createElement('div');Object.assign(knob.style,{position:'absolute',left:'39px',top:'39px',width:'50px',height:'50px',borderRadius:'50%',background:'#f3ead8dd',border:'2px solid white'});pad.append(knob);
  const tip=document.createElement('div');tip.textContent='اسحب للتحرك في الجزيرة';Object.assign(tip.style,{position:'absolute',left:'50%',bottom:'140px',transform:'translateX(-50%)',whiteSpace:'nowrap',background:'#142b2acc',color:'white',padding:'6px 10px',borderRadius:'16px',fontSize:'11px'});
  const back=document.createElement('button');back.textContent='✕ خروج';Object.assign(back.style,{position:'absolute',left:'14px',top:'14px',padding:'10px 14px',borderRadius:'22px',background:'#183b4bdc',border:'1px solid #f5e8c8',color:'#fff',fontSize:'13px',fontWeight:'700',zIndex:'10'});back.addEventListener('click',()=>{if(document.fullscreenElement&&document.exitFullscreen)document.exitFullscreen().catch(()=>{});host.classList.remove('mi-immersive');host.style.position='relative';host.style.inset='auto';host.style.width='100%';host.style.height='320px';host.style.minHeight='320px';host.style.maxHeight='none';host.style.zIndex='auto';host.style.borderRadius='16px';host.style.touchAction='auto';host.style.overflow='hidden';host.style.margin='';host.style.padding='';document.documentElement.style.overflow='';document.body.style.overflow='';document.body.style.margin='';resizeMIWorld();});host.appendChild(back);
  const timeButton=document.createElement('button');timeButton.textContent='🌙 ليل';Object.assign(timeButton.style,{position:'absolute',right:'16px',top:'16px',padding:'10px 14px',borderRadius:'22px',background:'#183b4bdc',border:'1px solid #f5e8c8',color:'#fff',fontSize:'13px',fontWeight:'600',zIndex:'7'});
  timeButton.addEventListener('click',()=>{nightMode=!nightMode;scene.background.set(nightMode?'#101c35':'#a9d0dc');if(scene.fog)scene.fog.color.set(nightMode?'#182744':'#a9d0dc');hemiLight.intensity=nightMode?0.48:1.55;sunLight.intensity=nightMode?0.18:2.35;sunLight.color.set(nightMode?'#7894c5':'#ffe6c7');fillLight.intensity=nightMode?0.32:0.65;fillLight.color.set(nightMode?'#526d9a':'#b8dce8');skySun.visible=!nightMode;skyMoon.visible=nightMode;timeButton.textContent=nightMode?'☀️ نهار':'🌙 ليل';});
  host.appendChild(timeButton);
  const enter=document.createElement('button');enter.textContent='ادخل البيت';Object.assign(enter.style,{position:'absolute',left:'50%',top:'68%',transform:'translateX(-50%)',padding:'12px 22px',borderRadius:'24px',background:'#76533ddd',border:'1px solid #f5e8c8',color:'#fff',fontSize:'15px',fontWeight:'700',zIndex:'8',display:'none'});host.appendChild(enter);
  const leave=document.createElement('button');leave.textContent='اخرج إلى الجزيرة';Object.assign(leave.style,{position:'absolute',left:'50%',top:'16px',transform:'translateX(-50%)',padding:'11px 18px',borderRadius:'22px',background:'#76533ddd',border:'1px solid #f5e8c8',color:'#fff',fontSize:'14px',fontWeight:'700',zIndex:'8',display:'none'});host.appendChild(leave);
  enter.addEventListener('click',enterVilla);leave.addEventListener('click',exitVilla);
  const checkDoor=()=>{if(!primaryAvatar?.root||insideVilla)return;const p=primaryAvatar.root.position;const dx=p.x-(-2.35*WORLD_SCALE),dz=p.z-((-2.3+1.86)*WORLD_SCALE);enter.style.display=Math.hypot(dx,dz)<2.6?'block':'none';};
  window.setInterval(()=>{checkDoor();leave.style.display=insideVilla?'block':'none';},250);
  const interact=document.createElement('button');
  interact.textContent='اجلس';
  Object.assign(interact.style,{position:'absolute',left:'50%',bottom:'22px',transform:'translateX(-50%)',padding:'11px 20px',borderRadius:'22px',background:'#8a654ddd',border:'1px solid #f5e8c8',color:'#fff',fontSize:'14px',fontWeight:'700',zIndex:'7',display:'none'});
  interact.addEventListener('click',()=>{
    if(!primaryAvatar?.root)return;
    if(isSeated){
      isSeated=false;
      playClip(primaryAvatar,'Idle');
      interact.textContent='اجلس';
      return;
    }
    if(!nearbySeat)return;
    const sitClip=primaryAvatar.clips?.find(c=>/sit|sitting|sit down/i.test(c.name));
    if(!sitClip){
      interact.textContent='حركة الجلوس غير متاحة';
      window.setTimeout(()=>{if(!isSeated)interact.textContent='اجلس';},1800);
      return;
    }
    const seat=nearbySeat;
    primaryAvatar.root.position.x=seat.x;
    primaryAvatar.root.position.z=seat.z;
    primaryAvatar.root.rotation.y=seat.rotation+Math.PI;
    isSeated=true;
    playClip(primaryAvatar,sitClip.name);
    interact.textContent='قف';
  });
  host.appendChild(interact);
  let nearbySeat=null;
  const checkSeat=()=>{
    if(!primaryAvatar?.root)return;
    const p=primaryAvatar.root.position;
    nearbySeat=interactiveSeats.find(seat=>Math.hypot(p.x-seat.x,p.z-seat.z)<2.05)||null;
    interact.style.display=nearbySeat?'block':'none';
  };
  const seatCheckTimer=window.setInterval(checkSeat,250);


  const boatAction=document.createElement('button');
  boatAction.textContent='اركب القارب';
  Object.assign(boatAction.style,{position:'absolute',left:'50%',bottom:'92px',transform:'translateX(-50%)',padding:'12px 20px',borderRadius:'24px',background:'#176b78e8',border:'1px solid #e9f3e9',color:'#fff',fontSize:'14px',fontWeight:'700',zIndex:'8',display:'none'});
  boatAction.addEventListener('click',()=>{
    if(!seaBoat||!primaryAvatar?.root)return;
    if(isBoating){
      const dockX=2.45*WORLD_SCALE,dockZ=5.45*WORLD_SCALE;
      if(Math.hypot(seaBoat.position.x*WORLD_SCALE-dockX,seaBoat.position.z*WORLD_SCALE-dockZ)>3.0){
        boatAction.textContent='ارجع إلى الرصيف أولاً';
        window.setTimeout(()=>{if(isBoating)boatAction.textContent='أبحر';},1500);
        return;
      }
      isBoating=false;
      avatars.forEach((a,i)=>{if(a.root){a.root.position.set((2.25+i*0.65)*WORLD_SCALE,terrainHeightAt(2.25+i*0.65,4.9)*1.22+0.08,4.9*WORLD_SCALE);}});
      boatAction.textContent='اركب القارب';
      return;
    }
    isBoating=true;
    moveHeld=false;moveVector={x:0,z:0};smoothedMove={x:0,z:0};
    avatars.forEach((a,i)=>{if(a.root){a.root.position.set((seaBoat.position.x+(i===0?-0.24:0.24))*WORLD_SCALE,(seaBoat.position.y+0.52)*1.22,(seaBoat.position.z-0.05)*WORLD_SCALE);a.root.rotation.y=0;}});
    boatAction.textContent='أبحر';
  });
  const boatCheck=()=>{
    if(!seaBoat||!primaryAvatar?.root||insideVilla)return;
    if(isBoating){boatAction.style.display='block';boatAction.textContent='انزل إلى الشاطئ';return;}
    const p=primaryAvatar.root.position;
    const d=Math.hypot(p.x-seaBoat.position.x*WORLD_SCALE,p.z-seaBoat.position.z*WORLD_SCALE);
    boatAction.style.display=d<3.65?'block':'none';
    boatAction.textContent='اركب القارب';
  };
  window.setInterval(boatCheck,250);
  host.appendChild(boatAction);

  const run=document.createElement('button');run.textContent='ركض';Object.assign(run.style,{position:'absolute',right:'22px',bottom:'28px',width:'62px',height:'62px',borderRadius:'50%',background:'#183b4bcc',border:'2px solid white',color:'white',zIndex:'6',touchAction:'none'});
  const jump=document.createElement('button');jump.textContent='قفز';Object.assign(jump.style,{position:'absolute',right:'94px',bottom:'30px',width:'58px',height:'58px',borderRadius:'50%',background:'#9b684dcc',border:'2px solid white',color:'white',zIndex:'6',touchAction:'none'});
  host.append(tip,pad,run,jump);
  const beginJump=()=>{if(!isJumping){isJumping=true;jumpVelocity=5.2;}};
  jump.addEventListener('pointerdown',e=>{e.preventDefault();beginJump();});
  let activePointer=null;
  const set=e=>{const r=pad.getBoundingClientRect();let x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;const d=Math.hypot(x,y),m=49;if(d>m){x=x/d*m;y=y/d*m;}const strength=Math.min(d/m,1);moveVector={x:(x/m)*strength,z:(-y/m)*strength};moveHeld=strength>0.06;knob.style.transform='translate('+x+'px,'+y+'px)';};
  const reset=()=>{activePointer=null;moveVector={x:0,z:0};moveHeld=false;knob.style.transform='translate(0,0)';};
  pad.addEventListener('pointerdown',e=>{e.preventDefault();activePointer=e.pointerId;try{pad.setPointerCapture(e.pointerId);}catch(_){}set(e);});
  pad.addEventListener('pointermove',e=>{if(e.pointerId===activePointer){e.preventDefault();set(e);}});
  const finishPointer=e=>{if(e.pointerId===activePointer)reset();};
  pad.addEventListener('pointerup',finishPointer);
  pad.addEventListener('pointercancel',finishPointer);
  pad.addEventListener('lostpointercapture',()=>{if(activePointer!==null)reset();});
  run.addEventListener('pointerdown',()=>{runHeld=true;});run.addEventListener('pointerup',()=>{runHeld=false;});run.addEventListener('pointercancel',()=>{runHeld=false;});
  // Drag on the open right side of the screen to orbit the camera.
  let cameraPointer=null,lastCameraX=0;
  host.addEventListener('pointerdown',e=>{if(e.target.closest('button,.mi-explore-pad'))return;const r=host.getBoundingClientRect();if(e.clientX<r.left+r.width*0.52||e.clientY<r.top+70||e.clientY>r.bottom-118)return;cameraPointer=e.pointerId;lastCameraX=e.clientX;try{host.setPointerCapture(e.pointerId);}catch(_){}});
  host.addEventListener('pointermove',e=>{if(e.pointerId!==cameraPointer)return;const dx=e.clientX-lastCameraX;lastCameraX=e.clientX;cameraYaw-=dx*0.0085;});
  const endCameraDrag=e=>{if(e.pointerId===cameraPointer)cameraPointer=null;};
  host.addEventListener('pointerup',endCameraDrag);host.addEventListener('pointercancel',endCameraDrag);
  window.addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(k==='shift'){runHeld=true;return;}if(k===' '){e.preventDefault();beginJump();return;}if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){moveHeld=true;moveVector={x:k==='a'||k==='arrowleft'?-1:k==='d'||k==='arrowright'?1:0,z:k==='w'||k==='arrowup'?1:k==='s'||k==='arrowdown'?-1:0};}});
  window.addEventListener('keyup',e=>{if(e.key==='Shift'){runHeld=false;return;}if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(e.key.toLowerCase()))reset();});
}

export async function initMIWorld(element) {
  if (initialized) return true;
  host = element;
  if (!host) return false;
  try {
    // Enter an actual edge-to-edge game surface before measuring the renderer.
    host.style.position = "fixed";
    host.style.inset = "0";
    host.style.width = "100vw";
    host.style.height = "100vh";
    host.style.height = "100dvh";
    host.style.minHeight = "0";
    host.style.maxHeight = "none";
    host.style.zIndex = "2147483000";
    host.style.borderRadius = "0";
    host.style.overflow = "hidden";
    host.style.touchAction = "none";
    host.style.margin = "0";
    host.style.padding = "0";
    host.style.background = "#a9d0dc";
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.margin = "0";
    host.classList.add("mi-immersive");
    scene = new THREE.Scene();
    const initialWidth = Math.max(window.innerWidth, host.clientWidth, 1);
    const initialHeight = Math.max(window.innerHeight, host.clientHeight, 1);
    camera = new THREE.PerspectiveCamera(58, initialWidth / initialHeight, 0.1, 150);
    camera.position.set(0,7.5,-9);
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(initialWidth, initialHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    host.replaceChildren(renderer.domElement);

    loadingLabel = document.createElement("div");
    loadingLabel.textContent = "نحضّر شخصيات عالم MI…";
    Object.assign(loadingLabel.style, {
      position: "absolute", top: "12px", left: "12px", right: "12px",
      padding: "10px 14px", borderRadius: "12px", background: "rgba(20,25,35,.78)",
      color: "#fff", fontSize: "13px", textAlign: "center", zIndex: "2", pointerEvents: "none"
    });
    Object.assign(renderer.domElement.style,{display:"block",width:"100%",height:"100%",touchAction:"none"});
    host.appendChild(loadingLabel);

    worldRoot = new THREE.Group();
    worldRoot.scale.set(WORLD_SCALE,1.22,WORLD_SCALE);
    buildIsland();
    addSeaBoat();
    addBeachBonfire();
    addHiddenWaterfall();
    addWaterfallTrail();
    const interactiveSeats=addInteractiveBeachSeats();
    scene.add(worldRoot);
    clock = new THREE.Clock();
    initialized = true;

    const render = () => {
      if (!initialized) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      if(miFireflies.length){
        const t=clock.elapsedTime;
        miFireflies.forEach((f)=>{
          const bob=Math.sin(t*1.45+f.phase)*0.18;
          f.dot.position.y=f.base+bob;
          f.light.position.y=f.base+bob;
          const pulse=0.55+0.45*Math.sin(t*2.1+f.phase);
          f.dot.scale.setScalar(0.72+pulse*0.45);
          f.light.intensity=0.08+pulse*0.22;
        });
      }
      mixers.forEach((mixer) => mixer.update(delta));
      const inputX = moveHeld && !isSeated ? moveVector.x : 0;
      const inputZ = moveHeld && !isSeated ? moveVector.z : 0;
      const inputLength = Math.hypot(inputX,inputZ);
      const targetX = inputLength > 1 ? inputX/inputLength : inputX;
      const targetZ = inputLength > 1 ? inputZ/inputLength : inputZ;
      const response = 1 - Math.exp(-delta*13);
      smoothedMove.x += (targetX-smoothedMove.x)*response;
      smoothedMove.z += (targetZ-smoothedMove.z)*response;
      if(isBoating&&seaBoat&&primaryAvatar?.root){
        const mag=Math.hypot(smoothedMove.x,smoothedMove.z)||1;
        const speed=runHeld?4.0:2.8;
        if(Math.hypot(smoothedMove.x,smoothedMove.z)>0.035){
          seaBoat.position.x+=smoothedMove.x/mag*speed*delta/WORLD_SCALE;
          seaBoat.position.z+=smoothedMove.z/mag*speed*delta/WORLD_SCALE;
          seaBoat.rotation.y=Math.atan2(smoothedMove.x,smoothedMove.z);cameraYaw=seaBoat.rotation.y;
        }
        avatars.forEach((a,i)=>{if(a.root){a.root.position.set((seaBoat.position.x+(i===0?-0.24:0.24))*WORLD_SCALE,(seaBoat.position.y+0.52)*1.22,(seaBoat.position.z-0.05)*WORLD_SCALE);a.root.rotation.y=seaBoat.rotation.y;}});
      }
      if(primaryAvatar?.root && !isSeated && !isBoating && Math.hypot(smoothedMove.x,smoothedMove.z)>0.035){
        const root=primaryAvatar.root,mag=Math.hypot(smoothedMove.x,smoothedMove.z)||1;
        const speed=runHeld?4.8:2.75;
        // Screen-right must match the joystick's right direction on the phone.
        const dx=(-smoothedMove.x*Math.cos(cameraYaw)+smoothedMove.z*Math.sin(cameraYaw))/mag*speed*delta;
        const dz=(smoothedMove.z*Math.cos(cameraYaw)+smoothedMove.x*Math.sin(cameraYaw))/mag*speed*delta;
        const nx=root.position.x+dx,nz=root.position.z+dz;
        const islandOK=insideVilla?(Math.abs(nx)<4.45&&Math.abs(nz)<3.95):( (nx/WORLD_SCALE/7.25)**2+(nz/WORLD_SCALE/6.25)**2<0.79 );
        let blocked=false;
        if(!insideVilla){
          // Sweep the avatar along the whole movement segment so fast steps cannot tunnel through props.
          const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/0.18));
          for(let step=1;step<=steps&&!blocked;step++){
            const tx=root.position.x+dx*step/steps,tz=root.position.z+dz*step/steps;
            for(const c of collisionCircles){
              if(c.type==="villa"){
                const rx=tx/WORLD_SCALE-c.x/WORLD_SCALE,rz=tz/WORLD_SCALE-c.z/WORLD_SCALE;
                const lx=rx*Math.cos(c.rotation)-rz*Math.sin(c.rotation);
                const lz=rx*Math.sin(c.rotation)+rz*Math.cos(c.rotation);
                // Solid house body and side wings; only the central front doorway stays open.
                const mainRoom=lx>-2.18&&lx<2.18&&lz>-1.78&&lz<1.48;
                const leftWing=lx>-4.22&&lx<-1.92&&lz>-1.36&&lz<3.48;
                const rightWing=lx>1.92&&lx<4.22&&lz>-1.36&&lz<3.48;
                const doorway=Math.abs(lx)<0.62&&lz>=1.42&&lz<2.42;
                if((mainRoom||leftWing||rightWing)&&!doorway){blocked=true;break;}
              }else if(Math.hypot(tx-c.x,tz-c.z)<c.r+0.42){blocked=true;break;}
            }
          }
        }
        // If a spawn point is already inside the broad villa safety bounds,
        // allow the avatar to walk out instead of trapping it at the starting spot.
        if(islandOK&&!blocked){
          const sx=nx-root.position.x,sz=nz-root.position.z;
          avatars.forEach(a=>{if(a.root){a.root.position.x+=sx;a.root.position.z+=sz;}});
          const facing=Math.atan2(dx,dz);
          const turn=1-Math.exp(-delta*12);
          root.rotation.y += Math.atan2(Math.sin(facing-root.rotation.y),Math.cos(facing-root.rotation.y))*turn;
          if(primaryAvatar.currentAction && !primaryAvatar.currentAction.getClip().name.toLowerCase().includes("walk"))playClip(primaryAvatar,"Walk");
        }else{
          // Slide along an obstacle instead of allowing the avatar to tunnel through it.
          smoothedMove.x *= 0.35; smoothedMove.z *= 0.35;
        }
      }else if(primaryAvatar?.root && !isSeated && primaryAvatar.currentAction && !primaryAvatar.currentAction.getClip().name.toLowerCase().includes("idle"))playClip(primaryAvatar,"Idle");
      if(primaryAvatar?.root){
        if(isJumping){jumpOffset+=jumpVelocity*delta;jumpVelocity-=13.5*delta;if(jumpOffset<=0){jumpOffset=0;jumpVelocity=0;isJumping=false;}}
        avatars.forEach(a=>{if(!a.root)return;const gx=a.root.position.x/WORLD_SCALE,gz=a.root.position.z/WORLD_SCALE;const ground=isBoating&&seaBoat?(seaBoat.position.y+0.52)*1.22:(insideVilla?0:terrainHeightAt(gx,gz)*1.22+0.08);a.root.position.y=ground+jumpOffset;});
      }
      if (shorelineFoam) {
        const tide = 1 + Math.sin(clock.elapsedTime * 0.48) * 0.012;
        shorelineFoam.scale.set(tide, 0.88 * tide, tide);
        shorelineFoam.material.opacity = 0.29 + Math.sin(clock.elapsedTime * 0.62) * 0.035;
      }
      if (oceanSurface && oceanBasePositions) {
        const positions = oceanSurface.geometry.attributes.position;
        const time = clock.elapsedTime;
        for (let i = 0; i < positions.count; i++) {
          const x = oceanBasePositions[i * 3];
          const z = oceanBasePositions[i * 3 + 1];
          const wave = 0.028 * Math.sin(x * 0.12 + time * 0.75) * Math.cos(z * 0.1 - time * 0.58)
            + 0.012 * Math.sin((x + z) * 0.2 + time * 0.42);
          positions.setZ(i, wave);
        }
        positions.needsUpdate = true;
        oceanSurface.geometry.computeVertexNormals();
      }
      if(primaryAvatar?.root){const p=primaryAvatar.root.position;const distance=insideVilla?5.0:7.8;const b=new THREE.Vector3(p.x-Math.sin(cameraYaw)*distance,p.y+(insideVilla?2.9:4.25),p.z-Math.cos(cameraYaw)*distance);const follow=1-Math.exp(-delta*7.0);camera.position.lerp(b,follow);camera.lookAt(p.x,p.y+1.15,p.z);}else camera.lookAt(0,1.25,0.9);
      renderer.render(scene, camera);
      requestAnimationFrame(render);
    };
    render();

    const resizeMIWorld = () => {
      if (!initialized || !host || !camera || !renderer) return;
      const rect = host.getBoundingClientRect();
      const immersive = host.classList.contains("mi-immersive");
      // Prefer the visible mobile viewport: Android browser chrome and safe
      // areas can make innerWidth/innerHeight larger than the actual game area.
      const viewport = window.visualViewport;
      const width = Math.max(Math.round(immersive ? (viewport?.width || host.clientWidth || rect.width) : rect.width), 1);
      const height = Math.max(Math.round(immersive ? (viewport?.height || host.clientHeight || rect.height) : rect.height), 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
    };
    // ResizeObserver handles layout changes; window resize is a fallback for
    // embedded mobile browsers that do not report element-size changes reliably.
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(resizeMIWorld);
      resizeObserver.observe(host);
    }
    window.addEventListener("resize", resizeMIWorld, { passive: true });
    window.visualViewport?.addEventListener("resize", resizeMIWorld, { passive: true });
    requestAnimationFrame(resizeMIWorld);
    resizeMIWorld();

    // Load the detailed villa first, then the two characters one at a time.
    // Use the upgraded local courtyard villa so the new design is visible in the preview.
    // The remote GLB previously replaced this fallback and made the update look unchanged.
    loadingLabel.textContent = "نحمّل الشخصية الأولى…";
    addIslandControls(interactiveSeats);
    primaryAvatar = await loadPartner(
      "https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/models/daniel_formal.glb",
      "Mano - الشخصية الأولى", -0.9, "#486b91"
    );
    loadingLabel.textContent = "نحمّل الشخصية الثانية…";
    await loadPartner(
      "https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/models/sophia_formal.glb",
      "Eman - الشخصية الثانية", 0.9, "#a85d83"
    );
    if (avatars.some((avatar) => avatar.fallback)) {
      loadingLabel.textContent = "لم يتم تحميل الشخصيات الأصلية. أرسل صورة هذه الرسالة حتى نصلح السبب.";
      loadingLabel.style.background = "rgba(120,35,55,.94)";
      loadingLabel.style.whiteSpace = "normal";
      loadingLabel.style.lineHeight = "1.5";
    } else {
      loadingLabel.remove();
    }
    return true;
  } catch (error) {
    console.error("MI world initialization failed", error);
    const reason = error?.message || error?.name || String(error);
    if (host) {
      host.replaceChildren();
      const panel = document.createElement("div");
      panel.textContent = "تعذر تشغيل العالم ثلاثي الأبعاد: " + reason;
      Object.assign(panel.style, {
        padding: "18px", color: "#fff", background: "#762b43",
        borderRadius: "14px", fontSize: "14px", lineHeight: "1.6",
        direction: "rtl", textAlign: "right", overflowWrap: "anywhere"
      });
      host.appendChild(panel);
    }
    initialized = false;
    return false;
  }
}

export function moveMIAvatar(dx,dz){moveVector={x:dx,z:dz};moveHeld=Math.abs(dx)+Math.abs(dz)>.05;}

export function customizeMIAvatar(clothes, hair) {
  if (!primaryAvatar?.root) return;
  setAvatarColors(primaryAvatar.root, clothes, hair);
}

export function actMIAvatar(action) {
  if (!primaryAvatar?.root) return;
  const names = { wave: "Wave", cheer: "Cheer", clap: "Clap", think: "Think", laugh: "Laugh", talk: "Talk" };
  const wanted = names[action];
  if (wanted && !playClip(primaryAvatar, wanted, true)) {
    // No fabricated animation: the imported character keeps its current idle pose if a clip is absent.
    console.info("MI animation not present in this character:", wanted);
  }
}

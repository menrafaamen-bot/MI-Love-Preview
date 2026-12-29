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
const loader = new GLTFLoader();
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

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
  const bark = new THREE.MeshStandardMaterial({ color: "#76513b", roughness: 1 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.17, 1.45, 9), bark);
  trunk.position.set(x, 0.68 * scale, z);
  trunk.scale.setScalar(scale);
  trunk.rotation.z = (variant % 2 ? 1 : -1) * 0.055;
  scene.add(trunk);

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
  scene.add(crown);
}

function addBush(x, z, scale = 1) {
  const material = new THREE.MeshStandardMaterial({ color: "#477a52", roughness: 1 });
  const group = new THREE.Group();
  for (const [px, py, pz, s] of [[0,0.28,0,0.48],[-0.3,0.2,0.08,0.34],[0.28,0.2,-0.06,0.36]]) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), material);
    leaf.position.set(px, py, pz);
    group.add(leaf);
  }
  group.position.set(x, 0.03, z);
  group.scale.setScalar(scale);
  scene.add(group);
}

function addFlower(x, z, color) {
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.22, 5), new THREE.MeshStandardMaterial({ color: "#47764a" }));
  stem.position.set(x, 0.12, z);
  scene.add(stem);
  const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 7), new THREE.MeshStandardMaterial({ color, roughness: 0.65 }));
  bloom.position.set(x, 0.25, z);
  scene.add(bloom);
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
  scene.add(new THREE.HemisphereLight(0xe8f5f7, 0x74634f, 1.55));
  const sun = new THREE.DirectionalLight(0xffe6c7, 2.35);
  sun.position.set(-10, 18, 9); scene.add(sun);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.camera.left=-14;sun.shadow.camera.right=14;
  sun.shadow.camera.top=14;sun.shadow.camera.bottom=-14;
  const fill = new THREE.DirectionalLight(0xb8dce8, 0.65);
  fill.position.set(9, 8, -12); scene.add(fill);

  const oceanGeometry = new THREE.PlaneGeometry(220,220,32,32);
  oceanSurface = new THREE.Mesh(
    oceanGeometry,
    new THREE.MeshPhysicalMaterial({color:"#287e91",roughness:0.19,metalness:0.08,clearcoat:0.8,clearcoatRoughness:0.15})
  );
  oceanSurface.rotation.x=-Math.PI/2;oceanSurface.position.y=-0.62;scene.add(oceanSurface);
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
  terrain.receiveShadow=true;scene.add(terrain);

  // Layered coastal rock shelves break up the waterline.
  for(let i=0;i<42;i++){
    const a=i/42*Math.PI*2,r=7.1+(rand()-0.5)*0.85;
    const x=Math.cos(a)*r,z=Math.sin(a)*r*0.88;
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(0.55+rand()*0.62,1),i%3===0?darkRockMat:rockMat);
    rock.position.set(x,-0.08+rand()*0.16,z);
    rock.scale.set(1.25+rand()*0.55,0.55+rand()*0.35,0.9+rand()*0.4);
    rock.rotation.set(rand()*0.3,rand()*Math.PI,rand()*0.25);
    scene.add(rock);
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
    if(r>0.78||Math.hypot(x+2.35,z+2.3)<3.0||Math.abs(x)<1.0&&z>0.3&&z<3.6)continue;
    dummy.position.set(x,heightAt(x,z)+0.015,z);
    dummy.rotation.set((rand()-0.5)*0.28,rand()*Math.PI*2,(rand()-0.5)*0.5);
    const sc=0.55+rand()*0.8;dummy.scale.set(sc,sc,sc);dummy.updateMatrix();
    grassInstances.setMatrixAt(grassCount++,dummy.matrix);
  }
  grassInstances.count=grassCount;scene.add(grassInstances);
  const pebbleMats=["#c9b99b","#a99d89","#d8c9ad"].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:1}));
  for(let i=0;i<90;i++){
    const a=rand()*Math.PI*2,r=6.3+rand()*1.0,x=Math.cos(a)*r,z=Math.sin(a)*r*0.88;
    const pebble=new THREE.Mesh(new THREE.DodecahedronGeometry(0.11+rand()*0.13,0),pebbleMats[i%3]);
    pebble.position.set(x,-0.12+rand()*0.12,z);pebble.scale.y=0.55;pebble.rotation.y=rand()*Math.PI;scene.add(pebble);
  }
  const foamMat=new THREE.MeshBasicMaterial({color:"#d9f0e8",transparent:true,opacity:0.32,side:THREE.DoubleSide});
  shorelineFoam=new THREE.Mesh(new THREE.TorusGeometry(7.15,0.12,5,128),foamMat);
  shorelineFoam.rotation.x=Math.PI/2;shorelineFoam.scale.set(1,0.88,1);shorelineFoam.position.y=-0.39;scene.add(shorelineFoam);

  // Main villa: layered Mediterranean plaster, stone base, timber pergola and arched openings.
  const villa=new THREE.Group();
  proceduralVilla = villa;
  const plaster=new THREE.MeshStandardMaterial({color:"#eee7d8",roughness:0.88});
  const white=new THREE.MeshStandardMaterial({color:"#fff8e9",roughness:0.78});
  const stone=new THREE.MeshStandardMaterial({color:"#aa987e",roughness:1});
  const wood=new THREE.MeshStandardMaterial({color:"#654633",roughness:0.82});
  const terracotta=new THREE.MeshStandardMaterial({color:"#a94f38",roughness:0.93});
  const glass=new THREE.MeshPhysicalMaterial({color:"#80b8c5",roughness:0.14,metalness:0.12,transparent:true,opacity:0.76,clearcoat:0.8});
  const warm=new THREE.MeshStandardMaterial({color:"#e6b978",emissive:"#5b3518",emissiveIntensity:0.32});
  const box=(w,h,d,mat,x,y,z,parent=villa)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m};
  box(4.1,2.45,3.35,plaster,0,1.35,0);
  box(4.2,0.35,3.45,stone,0,0.17,0);
  // Sloped roof panels and terracotta ridge.
  const roofPanel=(z,angle)=>{const m=box(4.55,0.16,2.0,terracotta,0,2.77,z);m.rotation.x=angle;return m};
  roofPanel(-0.72,-0.43);roofPanel(0.72,0.43);
  const ridge=new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.11,4.65,12),terracotta);
  ridge.rotation.z=Math.PI/2;ridge.position.set(0,3.19,0);villa.add(ridge);
  // Door and windows with deep frames, shutters and reflected blue glass.
  box(0.9,1.9,0.12,wood,0,1.1,1.72);
  box(0.65,1.45,0.035,warm,0,1.22,1.80);
  for(const x of [-1.38,1.38]){
    box(0.94,1.18,0.07,white,x,1.5,1.72);
    box(0.76,0.98,0.035,glass,x,1.5,1.77);
    for(const side of [-1,1]){
      box(0.11,1.2,0.08,wood,x+side*0.52,1.5,1.76);
      for(let k=0;k<5;k++)box(0.1,0.035,0.1,white,x+side*0.52,1.08+k*0.19,1.82);
    }
    box(1.08,0.12,0.14,white,x,2.13,1.78);
  }
  // Arched porch: columns, curved arch voussoirs and stone steps.
  box(4.35,0.16,1.15,stone,0,0.34,2.15);
  for(const x of [-1.85,1.85]){
    const col=new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.14,2.2,16),white);
    col.position.set(x,1.45,2.58);col.castShadow=true;villa.add(col);
    const cap=new THREE.Mesh(new THREE.CylinderGeometry(0.19,0.19,0.12,16),white);
    cap.position.set(x,2.58,2.58);villa.add(cap);
  }
  const arch=new THREE.Mesh(new THREE.TorusGeometry(1.85,0.13,10,40,Math.PI),white);
  arch.rotation.z=Math.PI;arch.position.set(0,2.52,2.58);villa.add(arch);
  box(4.5,0.13,0.16,wood,0,2.53,2.58);
  for(let i=0;i<4;i++)box(1.4,0.12,0.38,stone,0,0.09+i*0.1,2.85+i*0.34);
  // Pergola with slats and climbing vine.
  for(const x of [-2.1,2.1]){
    const p=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.07,2.5,10),wood);
    p.position.set(x,1.4,3.65);villa.add(p);
  }
  box(4.5,0.12,1.45,wood,0,2.58,3.55);
  for(let i=0;i<11;i++)box(0.07,0.09,1.6,wood,-2.05+i*0.41,2.69,3.55);
  const chimney=box(0.48,0.92,0.48,plaster,1.35,3.18,-0.75);
  box(0.6,0.1,0.6,stone,1.35,3.68,-0.75);
  villa.position.set(-2.35,heightAt(-2.35,-2.3)+0.05,-2.3);villa.rotation.y=-0.18;scene.add(villa);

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
    scene.add(g);
  }
  function cypress(x,z,scale=1){
    const g=new THREE.Group();g.position.set(x,heightAt(x,z),z);g.scale.setScalar(scale);
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.18,2.2,10),bark);trunk.position.y=1.1;g.add(trunk);
    for(let i=0;i<5;i++){
      const crown=new THREE.Mesh(new THREE.ConeGeometry(0.92-i*0.12,1.65,12),leaves[(i+1)%leaves.length]);
      crown.position.y=2.05+i*0.31;g.add(crown);
    }
    scene.add(g);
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
    scene.add(g);
  }
  for(const p of [[-4.4,-1.1,1],[4.2,0.2,0.85],[-1.5,5.1,0.8],[3.8,-5.1,0.75],[0.2,-5.4,0.9]])agave(...p);
  const flowerMat=["#e6c7a1","#d9a8b0","#e8d6a4"].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:0.8}));
  for(let i=0;i<24;i++){
    const a=rand()*Math.PI*2,r=3.8+rand()*1.7,x=Math.cos(a)*r,z=Math.sin(a)*r;
    if(Math.hypot(x+2.35,z+2.3)<3.1)continue;
    const stem=new THREE.Mesh(new THREE.CylinderGeometry(0.012,0.02,0.28,5),plantMats[1]);
    stem.position.set(x,heightAt(x,z)+0.14,z);scene.add(stem);
    const bloom=new THREE.Mesh(new THREE.SphereGeometry(0.075,10,8),flowerMat[i%3]);
    bloom.position.set(x,heightAt(x,z)+0.31,z);scene.add(bloom);
  }

  // Curved pale-stone walkway from the villa to a timber sea-view terrace.
  const pathPoints=[[-1.5,-0.6],[-0.8,0.15],[0.1,0.8],[1.15,1.35],[2.35,2.1],[3.5,2.8]];
  const pathVerts=[],pathIdx=[];
  for(let i=0;i<pathPoints.length;i++){
    const [x,z]=pathPoints[i],prev=pathPoints[Math.max(0,i-1)],next=pathPoints[Math.min(pathPoints.length-1,i+1)];
    const dx=next[0]-prev[0],dz=next[1]-prev[1],len=Math.hypot(dx,dz)||1,nx=-dz/len,nz=dx/len;
    for(const side of [-1,1]){const px=x+nx*0.52*side,pz=z+nz*0.52*side;pathVerts.push(px,heightAt(px,pz)+0.045,pz)}
    if(i<pathPoints.length-1){const a=i*2;pathIdx.push(a,a+1,a+2,a+1,a+3,a+2)}
  }
  const pg=new THREE.BufferGeometry();pg.setAttribute("position",new THREE.Float32BufferAttribute(pathVerts,3));pg.setIndex(pathIdx);pg.computeVertexNormals();
  scene.add(new THREE.Mesh(pg,new THREE.MeshStandardMaterial({color:"#c6b08b",roughness:1,side:THREE.DoubleSide})));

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
  scene.add(deck);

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
    scene.add(g);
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
    step.rotation.y=-0.35;step.castShadow=true;step.receiveShadow=true;scene.add(step);
  }

  // MI beach umbrella and towel detail — placed on the open southern sand.
  const umbrellaPoleMat=new THREE.MeshStandardMaterial({color:"#806044",roughness:0.9});
  const umbrellaCanopyMat=new THREE.MeshStandardMaterial({color:"#eee2c9",roughness:0.88,side:THREE.DoubleSide});
  const umbrellaTrimMat=new THREE.MeshStandardMaterial({color:"#9b654b",roughness:0.9,side:THREE.DoubleSide});
  {
    const x=-2.35,z=5.35,y=heightAt(-2.35,5.35)+0.035;
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.055,2.05,10),umbrellaPoleMat);
    pole.position.set(x,y+1.02,z);pole.castShadow=true;scene.add(pole);
    const canopy=new THREE.Mesh(new THREE.SphereGeometry(1.12,28,14,0,Math.PI*2,0,Math.PI/2),umbrellaCanopyMat);
    canopy.position.set(x,y+2.0,z);canopy.scale.y=0.48;canopy.castShadow=true;scene.add(canopy);
    const trim=new THREE.Mesh(new THREE.TorusGeometry(1.105,0.035,6,32),umbrellaTrimMat);
    trim.rotation.x=Math.PI/2;trim.position.set(x,y+2.0,z);trim.scale.set(1,0.48,1);scene.add(trim);
    const towelMat=new THREE.MeshStandardMaterial({color:"#a9c4bd",roughness:0.98});
    const towel=new THREE.Mesh(new THREE.BoxGeometry(1.05,0.035,1.75),towelMat);
    towel.position.set(-4.05,heightAt(-4.05,4.35)+0.045,4.35);towel.rotation.y=-0.24;scene.add(towel);
    const towelStripeMat=new THREE.MeshStandardMaterial({color:"#f1e6d2",roughness:0.98});
    for(let i=0;i<3;i++){
      const stripe=new THREE.Mesh(new THREE.BoxGeometry(1.06,0.012,0.075),towelStripeMat);
      stripe.position.set(-4.05,heightAt(-4.05,4.35)+0.069,3.78+i*0.52);
      stripe.rotation.y=-0.24;scene.add(stripe);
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
    shell.scale.set(1.25,0.52,0.78);shell.rotation.y=i*0.73;scene.add(shell);
  }

  // Warm path lanterns, sun glow and distant soft clouds.
  const lanternMetal=new THREE.MeshStandardMaterial({color:"#4a5149",metalness:0.55,roughness:0.45});
  for(const [x,z] of [[-3.8,0.4],[0.8,3.6],[4.7,1.4]]){
    const y=heightAt(x,z);
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.05,1.0,10),lanternMetal);pole.position.set(x,y+0.5,z);scene.add(pole);
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(0.16,16,12),new THREE.MeshBasicMaterial({color:"#ffdb9a"}));lamp.position.set(x,y+1.08,z);scene.add(lamp);
    const glow=new THREE.PointLight(0xffc982,0.28,3);glow.position.copy(lamp.position);scene.add(glow);
  }
  const sunDisc=new THREE.Mesh(new THREE.SphereGeometry(1.0,24,18),new THREE.MeshBasicMaterial({color:"#ffe3b4"}));
  sunDisc.position.set(-15,13,-28);scene.add(sunDisc);
  const cloudMat=new THREE.MeshStandardMaterial({color:"#f1f5f3",roughness:1});
  for(const [x,y,z] of [[-13,10,-17],[7,12,-23],[17,9,-12]]){
    const cloud=new THREE.Group();
    for(let j=0;j<5;j++){const puff=new THREE.Mesh(new THREE.SphereGeometry(0.85+(j%2)*0.2,14,10),cloudMat);puff.position.set(j*0.8,Math.sin(j*1.7)*0.18,Math.cos(j)*0.2);puff.scale.y=0.48;cloud.add(puff)}
    cloud.position.set(x,y,z);cloud.scale.setScalar(0.8);scene.add(cloud);
  }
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
    root.position.set(x * 1.18, terrainHeightAt(x * 1.18, 5.05) + 0.08, 5.05);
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
    fallback.position.set(x * 1.18, terrainHeightAt(x * 1.18, 5.05) + 0.08, 5.05);
    scene.add(fallback);
    const entry = { root: fallback, mixer: null, clips: [], currentAction: null, label, fallback: true };
    avatars.push(entry);
    return entry;
  }
}

export async function initMIWorld(element) {
  if (initialized) return true;
  host = element;
  if (!host) return false;
  try {
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, host.clientWidth / Math.max(host.clientHeight, 1), 0.1, 100);
    camera.position.set(7.4, 7.2, 12.8);
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(host.clientWidth, host.clientHeight);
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
    host.style.position = "relative";
    host.appendChild(loadingLabel);

    buildIsland();
    clock = new THREE.Clock();
    initialized = true;

    const render = () => {
      if (!initialized) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      mixers.forEach((mixer) => mixer.update(delta));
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
      camera.lookAt(0, 1.25, 0.9);
      renderer.render(scene, camera);
      requestAnimationFrame(render);
    };
    render();

    const resizeMIWorld = () => {
      if (!initialized || !host || !camera || !renderer) return;
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    // ResizeObserver handles layout changes; window resize is a fallback for
    // embedded mobile browsers that do not report element-size changes reliably.
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(resizeMIWorld);
      resizeObserver.observe(host);
    }
    window.addEventListener("resize", resizeMIWorld, { passive: true });
    resizeMIWorld();

    // Load the detailed villa first, then the two characters one at a time.
    await loadRealVilla();
    loadingLabel.textContent = "نحمّل الشخصية الأولى…";
    primaryAvatar = await loadPartner(
      "https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/models/aisha_formal.glb",
      "MI partner one", -0.9, "#a85d83"
    );
    loadingLabel.textContent = "نحمّل الشخصية الثانية…";
    await loadPartner(
      "https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/models/daniel_formal.glb",
      "MI partner two", 0.9, "#486b91"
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

export function moveMIAvatar(dx, dz) {
  if (!primaryAvatar?.root) return;
  const root = primaryAvatar.root;
  root.position.x = clamp(root.position.x + dx * 0.35, -4.5, 4.5);
  root.position.z = clamp(root.position.z + dz * 0.35, -4.5, 4.5);
  if (Math.abs(dx) + Math.abs(dz) > 0) {
    root.rotation.y = Math.atan2(dx, dz);
    playClip(primaryAvatar, "Walk");
  } else {
    playClip(primaryAvatar, "Idle");
  }
}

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

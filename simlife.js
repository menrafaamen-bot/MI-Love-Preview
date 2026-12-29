import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

let host, scene, camera, renderer, raf, observer, ready=false;
let sim, selected="mano", target=null, moving=false, waypoints=[], yaw=0, zoom=10;
let needs={hunger:82,energy:76,hygiene:88,fun:72,social:80};
let last=0, clock=new THREE.Clock(), objects=[], obstacles=[], mixers=[], partner=null;
const ray=new THREE.Raycaster(), pointer=new THREE.Vector2();
const mat=(color,roughness=.8,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const box=(parent,name,w,h,d,material,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.name=name;m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
function makeRoom(){
 scene=new THREE.Scene();scene.background=new THREE.Color("#c8d4d0");scene.fog=new THREE.Fog("#c8d4d0",18,34);
 scene.add(new THREE.HemisphereLight(0xf1f5ff,0x77665a,2.0));
 const sun=new THREE.DirectionalLight(0xffe2bd,3.1);sun.position.set(-5,10,6);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-10;sun.shadow.camera.right=10;sun.shadow.camera.top=10;sun.shadow.camera.bottom=-10;scene.add(sun);
 const fill=new THREE.DirectionalLight(0xc5e0ff,1.0);fill.position.set(5,5,-6);scene.add(fill);
 const floor=box(scene,"floor",12,.22,10,mat("#b99d7e"),0,-.12,0);floor.receiveShadow=true;
 const wall=mat("#e8e0d2"),wall2=mat("#d8d1c6");
 box(scene,"back wall",12,4,.22,wall,0,1.9,-5);
 box(scene,"left wall",.22,4,10,wall2,-6,1.9,0);
 box(scene,"right wall",.22,4,10,wall,6,1.9,0);
 // skirting and oak floor planks
 for(let z=-4.65;z<4.8;z+=.72) box(scene,"floor plank",11.7,.012,.012,mat("#92785e"),0,.006,z);
 // rug
 box(scene,"rug",4.8,.045,3.1,mat("#b9a58e"),-.3,.015,.1);
 box(scene,"rug inset",4.35,.012,2.68,mat("#d8c8b2"),-.3,.043,.1);
 // large window with mullions
 box(scene,"window frame",3.4,2.25,.12,mat("#f6f0e4"),-2.7,2.25,-4.82);
 box(scene,"window glass",3.15,2.0,.04,new THREE.MeshPhysicalMaterial({color:"#9ec9d1",roughness:.12,metalness:.1,transparent:true,opacity:.48}),-2.7,2.25,-4.73);
 box(scene,"window mullion",.055,2.0,.05,mat("#f7f2e8"),-2.7,2.25,-4.69);
 box(scene,"window crossbar",3.15,.055,.05,mat("#f7f2e8"),-2.7,2.25,-4.69);
 // curtains
 for(const x of [-4.55,-.85]){const c=box(scene,"curtain",.42,2.6,.16,mat("#9b8177"),x,2.1,-4.58);c.rotation.z=x< -2?-.04:.04;}
 // sofa with seat cushions
 const sofa= new THREE.Group();sofa.name="sofa";sofa.position.set(0,0,-2.65);scene.add(sofa);
 box(sofa,"sofa base",3.35,.48,1.05,mat("#777d78"),0,.38,0);
 box(sofa,"sofa back",3.35,1.05,.32,mat("#68736f"),0,.88,-.38);
 for(const x of [-1.48,1.48])box(sofa,"sofa arm",.38,.72,1.05,mat("#596762"),x,.62,0);
 for(const x of [-.95,0,.95]){box(sofa,"seat cushion",.92,.16,.82,mat("#929b91"),x,.69,.08);const p=box(sofa,"throw pillow",.48,.48,.18,mat(x===0?"#c39b77":"#b4a18d"),x,.98,-.2);p.rotation.z=(x-.3)*.12;}
 // coffee table and decor
 const table=new THREE.Group();table.name="coffee table";table.position.set(0,0,-.25);scene.add(table);
 box(table,"table top",2.05,.14,1.05,mat("#73523d"),0,.62,0);
 for(const x of [-.83,.83])for(const z of [-.37,.37])box(table,"table leg",.09,.58,.09,mat("#594333"),x,.29,z);
 box(table,"book",.48,.055,.34,mat("#d9d0c0"),-.42,.72,.08);
 const vase=new THREE.Mesh(new THREE.CylinderGeometry(.12,.17,.36,18),mat("#d2b79a"));vase.position.set(.48,.86,-.12);table.add(vase);
 // TV console
 box(scene,"tv console",2.5,.55,.52,mat("#80624b"),-3.7,.3,.3);
 box(scene,"television",2.0,1.2,.12,mat("#171d23",.2,.3),-3.7,1.42,.02);
 box(scene,"tv screen",1.86,1.05,.025,mat("#26343b",.18,.2),-3.7,1.43,.095);
 // bookshelf
 box(scene,"bookcase",1.5,2.65,.42,mat("#76583f"),4.95,1.32,-3.75);
 for(const y of [.52,1.15,1.78,2.4])box(scene,"shelf",1.45,.07,.48,mat("#9b7958"),4.95,y,-3.72);
 for(let row=0;row<3;row++)for(let j=0;j<4;j++){const b=box(scene,"book",.19,.42,.28,mat(["#a66d5b","#d1b58b","#71847b","#6d7189"][((row*4+j)%4)]),4.42+j*.34,.78+row*.63,-3.7);b.rotation.z=(j%2?-.04:.04);}
 // plant by window
 const pot=new THREE.Mesh(new THREE.CylinderGeometry(.25,.19,.42,16),mat("#a87558"));pot.position.set(-5,.21,-3.1);scene.add(pot);
 const stemMat=mat("#54765c");for(let i=0;i<7;i++){const leaf=new THREE.Mesh(new THREE.SphereGeometry(.19,12,10),stemMat);leaf.scale.set(.65,1.9,.55);leaf.position.set(-5+Math.sin(i*2.4)*.28,.62+(i%3)*.16,-3.1+Math.cos(i*2.4)*.25);leaf.rotation.z=Math.sin(i)*.6;scene.add(leaf);}
 // floor lamp
 const pole=new THREE.Mesh(new THREE.CylinderGeometry(.035,.045,1.8,12),mat("#6b6258"));pole.position.set(4.5,.9,1.4);scene.add(pole);
 const shade=new THREE.Mesh(new THREE.CylinderGeometry(.25,.4,.42,20,1,true),mat("#e2d2b9"));shade.position.set(4.5,1.95,1.4);scene.add(shade);
 // dining corner
 box(scene,"dining table",1.8,.12,1.25,mat("#89674b"),3.8,.8,3.25);
 for(const x of [3.1,4.5])for(const z of [2.8,3.7]){box(scene,"chair seat",.62,.16,.62,mat("#8b6c52"),x,.48,z);box(scene,"chair back",.62,.75,.12,mat("#9a795d"),x,.88,z+.25);}
 // interactive objects register
 objects=[{name:"الأريكة",mesh:sofa,action:"اجلس",kind:"sit"},{name:"التلفاز",mesh:scene.children.find(o=>o.name==="television"),action:"شاهد التلفاز",kind:"tv"},{name:"طاولة القهوة",mesh:table,action:"تفاعل",kind:"coffee"},{name:"مكتبة الكتب",mesh:scene.children.find(o=>o.name==="bookcase"),action:"اقرأ كتاباً",kind:"read"},{name:"نبات الزينة",mesh:pot,action:"اسقِ النبتة",kind:"plant"},{name:"طاولة الطعام",mesh:scene.children.find(o=>o.name==="dining table"),action:"تناول الطعام",kind:"eat"}];
 obstacles=[{x:0,z:-2.65,r:1.35},{x:-3.7,z:.3,r:.9},{x:4.95,z:-3.75,r:.75},{x:3.8,z:3.25,r:.9}];
 makeAvatar();
}
function makeAvatar(){
 const root=new THREE.Group();root.name="Mano-loading";scene.add(root);
 const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.25,.55,5,12),mat("#42677a"));torso.position.y=1;root.add(torso);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.22,24,18),mat("#c99473"));head.position.y=1.63;root.add(head);
 root.position.set(-.85,0,2.2);sim=root;
}
async function loadLifeCharacter(url,name,x){
 const loader=new GLTFLoader();
 const urls=[url,url.replace("https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/","https://cdn.jsdelivr.net/gh/memoriesrohit/avatar-studio@main/")];
 let gltf,lastError;
 for(const src of urls){try{gltf=await loader.loadAsync(src);break;}catch(e){lastError=e;}}
 if(!gltf)throw lastError||new Error("Character model unavailable");
 const root=gltf.scene;root.name=name;root.updateMatrixWorld(true);
 const bounds=new THREE.Box3().setFromObject(root),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
 const scale=1.72/Math.max(size.y,.01);root.scale.setScalar(scale);
 root.position.set(x-center.x*scale,-bounds.min.y*scale,2.2-center.z*scale);
 root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
 scene.add(root);
 if(gltf.animations?.length){const mixer=new THREE.AnimationMixer(root);mixers.push(mixer);const idle=gltf.animations.find(a=>/idle|standing/i.test(a.name))||gltf.animations[0];mixer.clipAction(idle).play();}
 return root;
}
async function upgradeLifeCharacters(){
 try{
  const old=sim;
  sim=await loadLifeCharacter("https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/models/daniel_formal.glb","Mano",-0.85);
  scene.remove(old);
  try{partner=await loadLifeCharacter("https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/models/sophia_formal.glb","Eman",0.85);}
  catch(e){console.warn("Second MI character model unavailable",e);}
  document.dispatchEvent(new CustomEvent("mi-sim-assets",{detail:{characters:partner?2:1}}));
 }catch(e){console.warn("MI realistic avatar loading failed",e);document.dispatchEvent(new CustomEvent("mi-sim-assets",{detail:{characters:0,error:String(e?.message||e)}}));}
}
function updateCamera(){const dir=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));camera.position.set(dir.x*zoom,zoom*.95,dir.z*zoom);camera.zoom=10/zoom;camera.lookAt(0,.45,0);camera.updateProjectionMatrix();}
function walkTo(p){
 const step=.35,minX=-5.25,minZ=-4.25,nx=31,nz=25;
 const toCell=v=>Math.max(0,Math.min(nx-1,Math.round((v-minX)/step)));
 const toRow=v=>Math.max(0,Math.min(nz-1,Math.round((v-minZ)/step)));
 const point=(x,z)=>new THREE.Vector3(minX+x*step,0,minZ+z*step);
 const blocked=(x,z)=>{const q=point(x,z);return q.x< -5.05||q.x>5.05||q.z< -4.05||q.z>4.05||obstacles.some(o=>Math.hypot(q.x-o.x,q.z-o.z)<o.r+.16);};
 const start={x:toCell(sim.position.x),z:toRow(sim.position.z)},goal={x:toCell(p.x),z:toRow(p.z)};
 if(blocked(goal.x,goal.z)){let best=null,bd=Infinity;for(let z=0;z<nz;z++)for(let x=0;x<nx;x++)if(!blocked(x,z)){const d=(x-goal.x)**2+(z-goal.z)**2;if(d<bd){bd=d;best={x,z};}}if(best){goal.x=best.x;goal.z=best.z;}}
 const key=(x,z)=>x+","+z,open=[{...start,g:0,f:Math.hypot(goal.x-start.x,goal.z-start.z)}],came=new Map(),cost=new Map([[key(start.x,start.z),0]]),closed=new Set();
 while(open.length){open.sort((a,b)=>a.f-b.f);const cur=open.shift(),ck=key(cur.x,cur.z);if(closed.has(ck))continue;closed.add(ck);if(cur.x===goal.x&&cur.z===goal.z){const route=[];let k=ck;while(came.has(k)){const [x,z]=k.split(",").map(Number);route.push(point(x,z));k=came.get(k);}route.reverse();waypoints=route;target=route.length?route[route.length-1]:point(goal.x,goal.z);moving=waypoints.length>0;return;}
 for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const x=cur.x+dx,z=cur.z+dz,k=key(x,z);if(x<0||x>=nx||z<0||z>=nz||blocked(x,z)||closed.has(k))continue;const ng=cur.g+(dx&&dz?1.414:1);if(ng>=(cost.get(k)??Infinity))continue;cost.set(k,ng);came.set(k,ck);open.push({x,z,g:ng,f:ng+Math.hypot(goal.x-x,goal.z-z)});}
 }
 waypoints=[];target=null;moving=false;
}
function interact(kind){if(!sim)return;moving=false;target=null;const effects={sit:{energy:3,fun:1},tv:{fun:16,energy:2},read:{fun:9,social:1},plant:{fun:3},eat:{hunger:22,social:1},coffee:{fun:2}};const e=effects[kind]||{};for(const k in e)needs[k]=Math.min(100,needs[k]+e[k]);document.dispatchEvent(new CustomEvent("mi-sim-action",{detail:{kind,needs:{...needs}}}));}
function onTap(ev){const rect=renderer.domElement.getBoundingClientRect();pointer.x=((ev.clientX-rect.left)/rect.width)*2-1;pointer.y=-((ev.clientY-rect.top)/rect.height)*2+1;ray.setFromCamera(pointer,camera);const hits=ray.intersectObjects(scene.children,true);if(!hits.length)return;let obj=hits[0].object;while(obj&&obj.parent!==scene)obj=obj.parent;const found=objects.find(o=>o.mesh===obj||o.mesh?.children?.includes(hits[0].object));if(found){document.dispatchEvent(new CustomEvent("mi-sim-object",{detail:found}));interact(found.kind);return;}if(hits[0].point.y<.2)walkTo(hits[0].point);}
export function initMISim(element){
 if(ready)return true;if(!element)return false;host=element;
 try{scene=new THREE.Scene();makeRoom();const w=Math.max(320,host.clientWidth),h=Math.max(280,host.clientHeight);const viewWidth=Math.max(13,12*h/w);camera=new THREE.OrthographicCamera(-viewWidth/2,viewWidth/2,(viewWidth*h/w)/2,-(viewWidth*h/w)/2,.1,100);updateCamera();renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:"high-performance"});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.7));renderer.setSize(w,h);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;host.innerHTML="";host.appendChild(renderer.domElement);renderer.domElement.style.cssText="width:100%;height:100%;display:block;touch-action:none";
 renderer.domElement.addEventListener("pointerdown",onTap);
 let dragging=false,lastX=0;renderer.domElement.addEventListener("pointerdown",e=>{if(e.pointerType==="mouse"&&e.button===2){dragging=true;lastX=e.clientX;}});renderer.domElement.addEventListener("pointermove",e=>{if(dragging){yaw+=(e.clientX-lastX)*.008;lastX=e.clientX;updateCamera();}});renderer.domElement.addEventListener("pointerup",()=>dragging=false);renderer.domElement.addEventListener("contextmenu",e=>e.preventDefault());
 renderer.domElement.addEventListener("wheel",e=>{zoom=THREE.MathUtils.clamp(zoom+e.deltaY*.008,7,15);updateCamera();},{passive:true});
 let pinch=0;renderer.domElement.addEventListener("touchstart",e=>{if(e.touches.length===2)pinch=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);},{passive:true});renderer.domElement.addEventListener("touchmove",e=>{if(e.touches.length===2){const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);zoom=THREE.MathUtils.clamp(zoom+(pinch-d)*.025,7,15);pinch=d;updateCamera();}},{passive:true});
 observer=new ResizeObserver(()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;const viewWidth=Math.max(13,12*h/w);camera.left=-viewWidth/2;camera.right=viewWidth/2;camera.top=(viewWidth*h/w)/2;camera.bottom=-(viewWidth*h/w)/2;camera.updateProjectionMatrix();renderer.setSize(w,h,false);});observer.observe(host);
 upgradeLifeCharacters();
 const render=()=>{raf=requestAnimationFrame(render);const dt=Math.min(clock.getDelta(),.05);for(const mixer of mixers)mixer.update(dt);if(moving&&waypoints.length){const d=waypoints[0].clone().sub(sim.position);d.y=0;if(d.length()<.1){waypoints.shift();if(!waypoints.length){moving=false;target=null;}}else{d.normalize();sim.position.addScaledVector(d,dt*2.1);sim.rotation.y=Math.atan2(d.x,d.z);}}renderer.render(scene,camera);};render();ready=true;return true;
 }catch(e){console.error("MI sim init",e);return false;}
}
export function moveMISim(dx,dz){if(!sim)return;walkTo(sim.position.clone().add(new THREE.Vector3(dx,0,dz).multiplyScalar(1.8)));}
export function doMISimAction(kind){interact(kind);}
export function selectMISim(id){selected=id;document.dispatchEvent(new CustomEvent("mi-sim-select",{detail:{id}}));}
export function disposeMISim(){if(raf)cancelAnimationFrame(raf);observer?.disconnect();renderer?.dispose();ready=false;}

export function rotateMISim(delta){yaw+=delta*.32;updateCamera();}

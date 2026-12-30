import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { retargetClip } from "three/addons/utils/SkeletonUtils.js";

let host, scene, camera, renderer, raf, observer, ready=false, ktx2Loader=null;
let sim, selected="mano", target=null, moving=false, waypoints=[], pendingAction=null, yaw=0, zoom=10, cameraPitch=.397;
let needs={hunger:82,energy:76,hygiene:88,fun:72,social:80};
let last=0, clock=new THREE.Clock(), objects=[], obstacles=[], rectObstacles=[], mixers=[], partner=null, activeAvatar=null, selectedObject=null;
const ray=new THREE.Raycaster(), pointer=new THREE.Vector2();
const rocketboxSourceCache=new Map();
const vinishSourceCache=new Map();
const vinishAnimationUrl="https://characters.vinish.dev/vd-humanoid/a5-sitting-lying.glb";
const rocketboxBase="https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Animations/";
const rocketboxRigNames={"Hips":"Bip01 Pelvis","Spine":"Bip01 Spine","Spine1":"Bip01 Spine1","Spine2":"Bip01 Spine2","Neck":"Bip01 Neck","Head":"Bip01 Head","LeftShoulder":"Bip01 L Clavicle","LeftArm":"Bip01 L UpperArm","LeftForeArm":"Bip01 L Forearm","LeftHand":"Bip01 L Hand","LeftUpLeg":"Bip01 L Thigh","LeftLeg":"Bip01 L Calf","LeftFoot":"Bip01 L Foot","LeftToeBase":"Bip01 L Toe0","RightShoulder":"Bip01 R Clavicle","RightArm":"Bip01 R UpperArm","RightForeArm":"Bip01 R Forearm","RightHand":"Bip01 R Hand","RightUpLeg":"Bip01 R Thigh","RightLeg":"Bip01 R Calf","RightFoot":"Bip01 R Foot","RightToeBase":"Bip01 R Toe0"};
const mat=(color,roughness=.8,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const box=(parent,name,w,h,d,material,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.name=name;m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
async function loadRealFurniture(url,name,x,z,targetWidth,rotationY=0){
 if(!renderer)throw new Error("WebGL renderer must be ready before loading KTX2 furniture.");
 if(!ktx2Loader){
  ktx2Loader=new KTX2Loader();
  ktx2Loader.setTranscoderPath("https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/basis/");
  ktx2Loader.detectSupport(renderer);
 }
 const loader=new GLTFLoader();
 loader.setKTX2Loader(ktx2Loader);
 loader.setMeshoptDecoder(MeshoptDecoder);
 const gltf=await loader.loadAsync(url);
 const root=gltf.scene;root.name=name;root.updateMatrixWorld(true);
 const bounds=new THREE.Box3().setFromObject(root),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
 const scale=targetWidth/Math.max(size.x,size.z);
 root.scale.setScalar(scale);
 root.rotation.y=rotationY;
 root.position.set(x-center.x*scale, -bounds.min.y*scale, z-center.z*scale);
 root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true; if(o.material){o.material.envMapIntensity=1;}}});
 scene.add(root);
 // Build collision rectangles from individual furniture meshes in imported GLB assets.
 root.updateMatrixWorld(true);
 root.traverse(o=>{
  if(!o.isMesh)return;
  const b=new THREE.Box3().setFromObject(o),s=b.getSize(new THREE.Vector3());
  if(s.y<.28||s.x<.18||s.z<.18||s.x>4.2||s.z>4.2)return;
  if(b.max.y<.28||b.min.y>2.8)return;
  rectObstacles.push({minX:b.min.x-.22,maxX:b.max.x+.22,minZ:b.min.z-.22,maxZ:b.max.z+.22});
 });
 return root;
}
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
 box(sofa,"sofa base",3.35,.40,.78,mat("#777d78"),0,.34,-.13);
 box(sofa,"sofa back",3.35,1.05,.32,mat("#68736f"),0,.88,-.38);
 for(const x of [-1.48,1.48])box(sofa,"sofa arm",.38,.72,1.05,mat("#596762"),x,.62,0);
 for(const x of [-.95,0,.95]){box(sofa,"seat cushion",.92,.16,.82,mat("#929b91"),x,.69,.08);const p=box(sofa,"throw pillow",.48,.48,.18,mat(x===0?"#c39b77":"#b4a18d"),x,.98,-.2);p.rotation.z=(x-.3)*.12;}
 // coffee table and decor
 const table=new THREE.Group();table.name="coffee table";table.position.set(0,0,-.25);scene.add(table);
 // Explicit collision footprint for the locally-built coffee table (not a GLB asset).
 // Include the tabletop and legs so the avatar cannot walk through or under it.
 // Real imported furniture supplies its own collision bounds.
 box(table,"table top",2.05,.14,1.05,mat("#73523d"),0,.62,0);
 for(const x of [-.83,.83])for(const z of [-.37,.37])box(table,"table leg",.09,.58,.09,mat("#594333"),x,.29,z);
 box(table,"book",.48,.055,.34,mat("#d9d0c0"),-.42,.72,.08);
 const vase=new THREE.Mesh(new THREE.CylinderGeometry(.12,.17,.36,18),mat("#d2b79a"));vase.position.set(.48,.86,-.12);table.add(vase);
 // TV console
 box(scene,"tv console",2.5,.55,.52,mat("#80624b"),-3.7,.3,.3);
 box(scene,"television",2.0,1.2,.12,mat("#171d23",.2,.3),-3.7,1.42,.02);
 objects.push({name:"التلفاز",mesh:scene.children.find(o=>o.name==="television"),actions:[{label:"شاهد التلفاز",kind:"tv"}]});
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
 objects=[{name:"الأريكة",mesh:sofa,actions:[{label:"اجلس واسترخِ",kind:"sit"},{label:"شاهد التلفاز",kind:"tv"},{label:"تحدث مع إيمان",kind:"social"}]},{name:"التلفاز",mesh:scene.children.find(o=>o.name==="television"),actions:[{label:"شاهد التلفاز",kind:"tv"}]},{name:"طاولة القهوة",mesh:table,actions:[{label:"اشرب القهوة",kind:"coffee"},{label:"رتّب الطاولة",kind:"read"}]},{name:"مكتبة الكتب",mesh:scene.children.find(o=>o.name==="bookcase"),actions:[{label:"اقرأ كتاباً",kind:"read"}]},{name:"نبات الزينة",mesh:pot,actions:[{label:"اسقِ النبتة",kind:"water"}]},{name:"طاولة الطعام",mesh:scene.children.find(o=>o.name==="dining table"),actions:[{label:"تناول الطعام",kind:"eat"},{label:"اجلس للطعام",kind:"sit"}]}];
 obstacles=[];
 
 makeAvatar();
}
function makeHouseRooms(){
 // A connected home wing: kitchen, bedroom and bathroom, with clear door openings.
 const floorMat=mat("#b99d7e"),wallMat=mat("#e8e0d2"),trim=mat("#f4eee3");
 const roomFloor=(name,z,len,color)=>box(scene,name,11.7,.2,len,mat(color),0,-.12,z);
 roomFloor("kitchen floor",7.25,4.5,"#c9b99e");
 roomFloor("bedroom floor",11.9,4.7,"#a98c75");
 roomFloor("bathroom floor",16.55,4.5,"#aebcba");
 // outer side walls and far wall; low partitions leave generous doorways.
 box(scene,"home right wall",.22,3.5,12.6,wallMat,6,1.65,11.25);
 box(scene,"home left wall",.22,3.5,12.6,wallMat,-6,1.65,11.25);
 box(scene,"home end wall",12,3.5,.22,wallMat,0,1.65,17.55);
 for(const z of [9.55,13.95]){
  box(scene,"partition left",4.25,3.2,.18,wallMat,-3.82,1.5,z);
  box(scene,"partition right",4.25,3.2,.18,wallMat,3.82,1.5,z);
  box(scene,"door lintel",3.5,.24,.2,trim,0,3.0,z);
 }
 // kitchen cabinetry, stone worktop, sink, hob, fridge and island.
 box(scene,"kitchen lower cabinets",4.7,.86,.72,mat("#6d756e"),-3.35,.44,6.05);
 box(scene,"kitchen stone counter",4.85,.12,.82,mat("#d5d0c5",.32),-3.35,.92,6.05);
 box(scene,"kitchen upper cabinets",4.55,1.0,.38,mat("#8d7964"),-3.35,2.25,5.82);
 box(scene,"backsplash",4.7,.62,.045,mat("#e2d9ca"),-3.35,1.55,5.63);
 box(scene,"sink",.95,.08,.55,mat("#aeb9b9",.25,.35),-4.35,1.0,6.05);
 box(scene,"fridge",1.0,2.2,.9,mat("#d8dedb",.25,.25),1.25,1.1,6.15);
 box(scene,"fridge handle",.045,.72,.06,mat("#777f80",.3,.5),.78,1.18,5.68);
 box(scene,"kitchen island",2.6,.95,1.15,mat("#7d6651"),2.65,.48,8.1);
 box(scene,"island top",2.75,.12,1.25,mat("#ddd6c9",.25),2.65,1.0,8.1);
 for(const x of [1.9,3.35]){box(scene,"bar stool seat",.55,.13,.55,mat("#8d6b50"),x,.55,9.0);box(scene,"bar stool stem",.09,.52,.09,mat("#5e5146"),x,.27,9.0);}
 // bedroom: upholstered bed, layered bedding, nightstands and wardrobe.
 box(scene,"bed frame",3.0,.42,3.65,mat("#765a49"),-2.6,.28,11.8);
 box(scene,"mattress",2.85,.32,3.45,mat("#eee8df"),-2.6,.62,11.8);
 box(scene,"duvet",2.82,.2,2.25,mat("#a8b7b0"),-2.6,.84,12.35);
 for(const x of [-3.35,-1.85])box(scene,"bed pillow",.68,.18,.62,mat("#f5f0e7"),x,.87,10.55);
 box(scene,"headboard",3.1,1.25,.18,mat("#8b6c58"),-2.6,.9,9.95);
 for(const x of [-4.55,-.65]){box(scene,"bedside table",.78,.7,.72,mat("#80634d"),x,.35,10.15);box(scene,"bedside lamp base",.24,.08,.24,mat("#9a8066"),x,.75,10.15);box(scene,"bedside lamp shade",.38,.35,.38,mat("#e7d8bd"),x,.96,10.15);}
 box(scene,"wardrobe",2.6,2.5,.72,mat("#76583f"),3.75,1.25,12.25);
 for(const x of [3.15,4.35])box(scene,"wardrobe door seam",.025,2.25,.02,mat("#c5a987"),x,1.25,11.87);
 // bathroom with tiled floor, shower enclosure, vanity and fixtures.
 for(let x=-5.5;x<5.6;x+=.65)for(let z=14.45;z<17.3;z+=.65)box(scene,"bath tile grout",.012,.008,.62,mat("#d6dfdc"),x,.0,z);
 box(scene,"shower tray",2.2,.16,2.25,mat("#e6e9e6"),-3.7,.12,15.85);
 for(const x of [-4.85,-2.55])box(scene,"shower glass",.045,2.35,2.2,new THREE.MeshPhysicalMaterial({color:"#b9d3d3",transparent:true,opacity:.22,roughness:.08}),x,1.25,15.85);
 box(scene,"shower top rail",2.35,.06,.06,mat("#89999a",.25,.55),-3.7,2.45,15.85);
 box(scene,"bath vanity",2.0,.82,.72,mat("#8a715e"),1.55,.41,15.1);
 box(scene,"bath basin",1.45,.18,.58,mat("#f2f1ec",.2),1.55,.91,15.1);
 const mirror=new THREE.Mesh(new THREE.BoxGeometry(1.55,1.35,.06),new THREE.MeshStandardMaterial({color:"#9fb8bc",metalness:.45,roughness:.15}));mirror.position.set(1.55,1.95,14.72);scene.add(mirror);
 const toilet=new THREE.Mesh(new THREE.CapsuleGeometry(.34,.32,4,12),mat("#f0eee8"));toilet.scale.set(1,.75,1.2);toilet.position.set(4.25,.4,16.3);scene.add(toilet);
 // tasteful ceiling spots and framed wall art.
 for(const z of [6.5,11.3,15.6]){const light=new THREE.PointLight(0xffdfb5,1.25,5);light.position.set(0,2.8,z);scene.add(light);const disc=new THREE.Mesh(new THREE.CylinderGeometry(.18,.18,.06,20),mat("#f5e9d2",.35));disc.position.set(0,3.25,z);scene.add(disc);}
 objects.push({name:"المطبخ",mesh:scene.children.find(o=>o.name==="kitchen island"),actions:[{label:"حضّر الطعام",kind:"cook"},{label:"تناول وجبة",kind:"eat"}]},{name:"الثلاجة",mesh:scene.children.find(o=>o.name==="fridge"),actions:[{label:"افتح الثلاجة",kind:"open"},{label:"خذ شيئاً للأكل",kind:"eat"}]},{name:"السرير",mesh:scene.children.find(o=>o.name==="bed frame"),actions:[{label:"نم واسترح",kind:"sleep"},{label:"اجلس على السرير",kind:"sit"}]},{name:"خزانة الملابس",mesh:scene.children.find(o=>o.name==="wardrobe"),actions:[{label:"غيّر ملابسك",kind:"change"}]},{name:"الحمّام",mesh:scene.children.find(o=>o.name==="bath vanity"),actions:[{label:"اغسل يديك",kind:"wash"}]},{name:"المرحاض",mesh:null,actions:[{label:"استخدم المرحاض",kind:"toilet"}]},{name:"حوض الاستحمام",mesh:null,actions:[{label:"استحم",kind:"shower"}]});
 // Keep temporary primitive furniture hidden so the old and new sets never overlap.
 const pendingFallbackNames=new Set([
  "floor","floor plank","back wall","left wall","right wall","window frame","window glass","window mullion","window crossbar","curtain","rug","rug inset",
  "sofa","sofa base","sofa back","sofa arm","seat cushion","throw pillow","coffee table","table top","table leg","book","vase","tv console","television","tv screen","bookcase","shelf","floor lamp","dining table","chair seat","chair back",
  "bedroom floor","bed frame","mattress","duvet","bed pillow","headboard","bedside table","bedside lamp base","bedside lamp shade","wardrobe","wardrobe door seam",
  "kitchen floor","kitchen lower cabinets","kitchen stone counter","kitchen upper cabinets","backsplash","sink","fridge","fridge handle","kitchen island","island top","bar stool seat","bar stool stem",
  "bathroom floor","bath tile grout","bath vanity","bath basin","mirror","toilet","shower tray","shower glass","shower top rail"
 ]);
 scene.traverse(o=>{if(pendingFallbackNames.has(o.name))o.visible=false;});
 // Replace primitive room blockouts with complete realistic CC0 GLB assets.
 const replaceWithGLB=async(url,name,x,z,targetWidth,removeNames,rotationY=0)=>{
  try{
   if(!renderer)await new Promise(resolve=>requestAnimationFrame(resolve));
   if(!renderer)throw new Error("Renderer did not initialize before asset loading.");
   const model=await loadRealFurniture(url,name,x,z,targetWidth,rotationY);
   const nodes=[];
   model.traverse(o=>{if(o.isMesh)nodes.push(o);});
   const pick=(pattern)=>{
    const matches=nodes.filter(o=>pattern.test((o.name+" "+(o.parent?.name||"")).toLowerCase()));
    if(!matches.length)return null;
    matches.sort((a,b)=>{
     const ba=new THREE.Box3().setFromObject(a),bb=new THREE.Box3().setFromObject(b);
     const sa=ba.getSize(new THREE.Vector3()),sb=bb.getSize(new THREE.Vector3());
     return sb.x*sb.y*sb.z-sa.x*sa.y*sa.z;
    });
    return matches[0];
   };
   const assign=(objectName,pattern)=>{
    const item=objects.find(o=>o.name===objectName),mesh=pick(pattern);
    if(item&&mesh){
     item.mesh=mesh;
     if(objectName==="الأريكة"){
      const seatParts=nodes.filter(o=>/(seat|cushion|sofa.?pad|sitting)/i.test(o.name+" "+(o.parent?.name||"")));
      seatParts.sort((a,b)=>{
       const ba=new THREE.Box3().setFromObject(a),bb=new THREE.Box3().setFromObject(b);
       const sa=ba.getSize(new THREE.Vector3()),sb=bb.getSize(new THREE.Vector3());
       return sb.x*sb.z-sa.x*sa.z;
      });
      item.seatMesh=seatParts[0]||null;
     }
     return true;
    }
    return false;
   };
   let mapped=[];
   if(name==="غرفة المعيشة الواقعية"){
    mapped=[assign("الأريكة",/sofa|couch|sectional/),assign("طاولة القهوة",/coffee.?table/),assign("مكتبة الكتب",/book.?case|bookshelf|shelf/)];
   }else if(name==="غرفة النوم"){
    mapped=[assign("السرير",/bed|mattress/)];
   }else if(name==="المطبخ الواقعي"){
    mapped=[assign("المطبخ",/kitchen|counter|island|cabinet/),assign("الثلاجة",/fridge|refrigerator/)];
   }else if(name==="مغسلة الحمّام"){
    mapped=[assign("الحمّام",/vanity|sink|basin/)];
   }else if(name==="المرحاض"){
    mapped=[assign("المرحاض",/toilet|wc/)];
   }else if(name==="حوض الاستحمام"){
    mapped=[assign("حوض الاستحمام",/bath|tub/)];
   }else{
    const item=objects.find(o=>o.name===name);
    if(item){item.mesh=model;mapped=[true];}
   }
   // Remove primitive stand-ins only when the imported room exposes a matching object.
   if(mapped.some(Boolean)){
    const fallbackNames=name==="غرفة المعيشة الواقعية"?["floor","floor plank","back wall","left wall","right wall","window frame","window glass","window mullion","window crossbar","curtain","rug","rug inset","sofa","sofa base","sofa back","sofa arm","seat cushion","throw pillow","coffee table","table top","table leg","book","vase","tv console","television","tv screen","bookcase","shelf","floor lamp","dining table","chair seat","chair back"]:name==="غرفة النوم"?["bedroom floor","bed frame","mattress","duvet","bed pillow","headboard"]:name==="المطبخ الواقعي"?["kitchen lower cabinets","kitchen stone counter","kitchen upper cabinets","backsplash","sink","fridge","fridge handle","kitchen island","island top","bar stool seat","bar stool stem"]:name==="مغسلة الحمّام"?["bath vanity","bath basin"]:name==="المرحاض"?["toilet"]:name==="حوض الاستحمام"?["shower tray","shower glass","shower top rail"]:removeNames;
    const importedNodeIds=new Set();model.traverse(o=>importedNodeIds.add(o.id));
    for(const oldName of fallbackNames){const matches=[];scene.traverse(o=>{if(!importedNodeIds.has(o.id)&&o.name===oldName)matches.push(o);});for(const old of matches)old.parent?.remove(old);}
   }
   document.dispatchEvent(new CustomEvent("mi-sim-assets",{detail:{furniture:[name],mapped:mapped.filter(Boolean).length}}));
  }catch(err){
   // No primitive/placeholder furniture is kept when its real asset fails.
   const obsolete={
    "غرفة المعيشة الواقعية":["floor","floor plank","back wall","left wall","right wall","window frame","window glass","window mullion","window crossbar","curtain","rug","rug inset","sofa","sofa base","sofa back","sofa arm","seat cushion","throw pillow","coffee table","table top","table leg","book","vase","tv console","television","tv screen","bookcase","shelf","floor lamp","dining table","chair seat","chair back"],
    "غرفة النوم":["bedroom floor","bed frame","mattress","duvet","bed pillow","headboard","bedside table","bedside lamp base","bedside lamp shade","wardrobe","wardrobe door seam"],
    "المطبخ الواقعي":["kitchen floor","kitchen lower cabinets","kitchen stone counter","kitchen upper cabinets","backsplash","sink","fridge","fridge handle","kitchen island","island top","bar stool seat","bar stool stem"],
    "مغسلة الحمّام":["bathroom floor","bath tile grout","bath vanity","bath basin","mirror"],
    "المرحاض":["toilet"],
    "حوض الاستحمام":["shower tray","shower glass","shower top rail"]
   }[name]||removeNames||[];
   const obsoleteSet=new Set(obsolete),removed=new Set(),roots=[];
   scene.traverse(o=>{if(obsoleteSet.has(o.name)&&o.parent)roots.push(o);});
   for(const root of roots){
    root.traverse(o=>removed.add(o));
    root.parent?.remove(root);
   }
   for(const item of objects){if(item.mesh&&removed.has(item.mesh))item.mesh=null;}
   console.warn("MI real asset unavailable; obsolete placeholders removed:",name,err);
  }
 };
 replaceWithGLB("https://tevy.dev/models/apartment-room/v2/lod0.glb","غرفة المعيشة الواقعية",0,0,8.0,[]);
 replaceWithGLB("https://tevy.dev/models/double-bed/v1/lod0.glb","غرفة النوم",0,11.8,2.1,[]);
 replaceWithGLB("https://tevy.dev/models/break-room/v2/lod0.glb","المطبخ الواقعي",3.6,7.25,3.0,[]);
 replaceWithGLB("https://tevy.dev/models/bathroom-vanity/v1/lod0.glb","مغسلة الحمّام",1.55,15.1,.81,[]);
 replaceWithGLB("https://tevy.dev/models/toilet/v1/lod0.glb","المرحاض",4.25,16.3,.66,[]);
 replaceWithGLB("https://tevy.dev/models/bathtub/v1/lod0.glb","حوض الاستحمام",-3.7,15.85,1.7,[]);
 obstacles.push({x:-4.55,z:10.15,r:.58},{x:-.65,z:10.15,r:.58},{x:2.6,z:9.0,r:.55});
}
function makeAvatar(){
 const root=new THREE.Group();root.name="Mano-loading";scene.add(root);
 const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.25,.55,5,12),mat("#42677a"));torso.position.y=1;root.add(torso);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.22,24,18),mat("#c99473"));head.position.y=1.63;root.add(head);
 root.position.set(-.85,0,2.2);sim=root;activeAvatar=root;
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
 if(gltf.animations?.length){const mixer=new THREE.AnimationMixer(root);root.userData.miMixer=mixer;root.userData.miClips=gltf.animations;mixers.push(mixer);const idle=gltf.animations.find(a=>/idle|standing/i.test(a.name))||gltf.animations[0];mixer.clipAction(idle).play();}
 return root;
}
async function upgradeLifeCharacters(){
 try{
  const old=sim;
  sim=await loadLifeCharacter("https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/models/daniel_formal.glb","Mano",-0.85);
  activeAvatar=sim;selected="mano";
  scene.remove(old);
  try{partner=await loadLifeCharacter("https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/models/sophia_formal.glb","Eman",0.85);}
  catch(e){console.warn("Second MI character model unavailable",e);}
  document.dispatchEvent(new CustomEvent("mi-sim-assets",{detail:{characters:partner?2:1}}));
 }catch(e){console.warn("MI realistic avatar loading failed",e);document.dispatchEvent(new CustomEvent("mi-sim-assets",{detail:{characters:0,error:String(e?.message||e)}}));}
}
function updateCamera(){const actor=activeAvatar||sim;const focus=new THREE.Vector3(actor?.position.x??0,1.18,(actor?.position.z??0)+.45);const horizontal=Math.cos(cameraPitch)*zoom;const dir=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));camera.position.set(focus.x+dir.x*horizontal,focus.y+Math.sin(cameraPitch)*zoom,focus.z+dir.z*horizontal);camera.lookAt(focus);camera.updateProjectionMatrix();}
function walkTo(p){
 const actor=activeAvatar||sim;if(!actor||!p)return;
 const destination=new THREE.Vector3(THREE.MathUtils.clamp(p.x,-4.9,4.9),0,THREE.MathUtils.clamp(p.z,-3.9,16.8));
 if(actor.userData.miSeated&&!actor.userData.miStandingUp){
  actor.userData.miStandingUp=true;moving=false;target=null;
  resetProceduralSit(actor);
  playRocketboxClip(actor,"standUp").then(()=>{actor.userData.miSeated=false;actor.userData.miStandingUp=false;actor.userData.miPose="standing";target=destination;moving=actor.position.distanceTo(target)>.12;if(moving)playLifeClip(actor,"Walk",.2);}).catch(e=>{actor.userData.miSeated=false;actor.userData.miStandingUp=false;actor.userData.miPose="standing";console.warn("MI stand-up animation unavailable; restored standing pose",e);target=destination;moving=actor.position.distanceTo(target)>.12;if(moving)playLifeClip(actor,"Walk",.2);});
  return;
 }
 target=destination;waypoints=[];moving=actor.position.distanceTo(target)>.12;if(moving)playLifeClip(actor,"Walk",.22);
}
function playLifeClip(actor,name,fade=.28){
 if(!actor)return false;
 const mixer=actor.userData.miMixer,clips=actor.userData.miClips||[];
 if(!mixer||!clips.length)return false;
 const clip=clips.find(c=>c.name===name)||clips.find(c=>c.name.toLowerCase()===String(name).toLowerCase());
 if(!clip)return false;
 const next=mixer.clipAction(clip),prev=actor.userData.miCurrentAction;
 if(prev===next&&next.isRunning())return true;
 next.reset().setEffectiveWeight(1).setLoop(THREE.LoopRepeat,Infinity).play();
 if(prev&&prev!==next)next.crossFadeFrom(prev,fade,false);
 else if(prev!==next&&prev)prev.stop();
 actor.userData.miCurrentAction=next;
 actor.userData.miCurrentClip=clip.name;
 return true;
}
function rocketboxSex(actor){return actor===partner||actor?.name==="Eman"?"f":"m";}
function rocketboxPath(actor,move){
 const sex=rocketboxSex(actor),folder=move==="sitIdle"||move==="drink"||move==="phone"||move==="talk"||move==="wave"||move==="read"||move==="crouch"||move==="crouchWork"||move==="work"||move==="laugh"||move==="cheer"?"all_animations_max_motextr_static":"all_animations_max_motextr_xyz";
 const files={
  sitDown:sex+"_sit_down_chair_01.max.fbx",
  standUp:sex+"_sit_stand_up_chair_01.max.fbx",
  sitIdle:sex+"_sit_chair_idle_neutral_01.max.fbx",
  drink:sex+"_drink_drinking.max.fbx",
  phone:sex+"_cell_phone_textmessage.max.fbx",
  talk:sex+"_gestic_talk_neutral_01.max.fbx",
  wave:sex+"_wave_01.max.fbx",
  read:sex+"_documentfile_idle.max.fbx",
  crouch:sex+"_crouch_idle.max.fbx",
  crouchWork:sex+"_crouch_gestic.max.fbx",
  work:sex+"_work_table.max.fbx",
  laugh:sex+"_gestic_laugh_low.max.fbx",
  cheer:sex+"_cheer_01.max.fbx"
 };
 return rocketboxBase+folder+"/"+(files[move]||files.sitIdle);
}
async function getRocketboxSource(url){
 if(!rocketboxSourceCache.has(url)){
  const promise=new FBXLoader().loadAsync(url).catch(err=>{rocketboxSourceCache.delete(url);throw err;});
  rocketboxSourceCache.set(url,promise);
 }
 return rocketboxSourceCache.get(url);
}
async function getRocketboxClip(actor,move){
 actor.userData.miRocketboxClips=actor.userData.miRocketboxClips||{};
 if(actor.userData.miRocketboxClips[move])return actor.userData.miRocketboxClips[move];
 const source=await getRocketboxSource(rocketboxPath(actor,move));
 let targetMesh=null,sourceBones=[];
 source.traverse(o=>{if(o.isBone)sourceBones.push(o);});
 actor.traverse(o=>{if(!targetMesh&&o.isSkinnedMesh)targetMesh=o;});
 if(!targetMesh||!source.animations?.length)throw new Error("Rocketbox animation rig unavailable: "+move);
 if(!sourceBones.length)throw new Error("Rocketbox source bones missing: "+move);
 const names={};
 for(const [targetName,sourceName] of Object.entries(rocketboxRigNames))names["mixamorig:"+targetName]=sourceName;
 // Animation-only FBX files expose a bone hierarchy but no SkinnedMesh.
 // retargetClip requires a Skeleton for its source, not the FBX Group root.
 // Bind the generated .bones[...] tracks to the avatar SkinnedMesh.
 const sourceSkeleton=new THREE.Skeleton(sourceBones);
 const clip=retargetClip(targetMesh,sourceSkeleton,source.animations[0],{names,hip:"Bip01 Pelvis",fps:30,useFirstFramePosition:false});
 clip.name="RB_"+move;
 actor.userData.miRocketboxTargetMesh=targetMesh;
 actor.userData.miRocketboxClips[move]=clip;
 return clip;
}
async function getVinishSource(){
 if(!vinishSourceCache.has(vinishAnimationUrl)){
  const promise=new GLTFLoader().loadAsync(vinishAnimationUrl).catch(err=>{vinishSourceCache.delete(vinishAnimationUrl);throw err;});
  vinishSourceCache.set(vinishAnimationUrl,promise);
 }
 return vinishSourceCache.get(vinishAnimationUrl);
}
async function getVinishClip(actor,name){
 actor.userData.miVinishClips=actor.userData.miVinishClips||{};
 if(actor.userData.miVinishClips[name])return actor.userData.miVinishClips[name];
 const source=await getVinishSource();
 const sourceBones=[];source.scene.traverse(o=>{if(o.isBone)sourceBones.push(o);});
 let targetMesh=null;actor.traverse(o=>{if(!targetMesh&&o.isSkinnedMesh)targetMesh=o;});
 if(!targetMesh||!sourceBones.length)throw new Error("MI sleep retarget rigs unavailable");
 const sourceClip=source.animations.find(a=>a.name.toLowerCase().includes(name.toLowerCase()));
 if(!sourceClip)throw new Error("MI sleep clip missing: "+name+"; found "+source.animations.map(a=>a.name).join(", "));
 const names={};
 for(const targetName of Object.keys(rocketboxRigNames))names["mixamorig:"+targetName]=targetName;
 const sourceSkeleton=new THREE.Skeleton(sourceBones);
 const clip=retargetClip(targetMesh,sourceSkeleton,sourceClip,{names,hip:"Hips",fps:30,useFirstFramePosition:false});
 clip.name="MI_"+name.replace(/\\s+/g,"_");
 actor.userData.miVinishTargetMesh=targetMesh;
 actor.userData.miVinishClips[name]=clip;
 return clip;
}
async function playVinishClip(actor,name,{loop=false}={}){
 const mixer=actor?.userData.miMixer;if(!mixer)return false;
 const clip=await getVinishClip(actor,name);
 const action=mixer.clipAction(clip,actor.userData.miVinishTargetMesh||actor),previous=actor.userData.miCurrentAction;
 action.reset().setEffectiveWeight(1).setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,loop?Infinity:1);
 action.clampWhenFinished=!loop;action.play();
 if(previous&&previous!==action)action.crossFadeFrom(previous,.28,false);
 actor.userData.miCurrentAction=action;actor.userData.miCurrentClip=clip.name;
 if(loop)return true;
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{mixer.removeEventListener("finished",done);reject(new Error("MI animation timed out: "+name));},Math.max(12000,(clip.duration+3)*1000));
  const done=e=>{if(e.action!==action)return;clearTimeout(timer);mixer.removeEventListener("finished",done);resolve(true);};
  mixer.addEventListener("finished",done);
 });
 return true;
}
async function playRocketboxClip(actor,move,{loop=false,next=null}={}){
 const mixer=actor?.userData.miMixer;if(!mixer)return false;
 const clip=await getRocketboxClip(actor,move);
 const action=mixer.clipAction(clip,actor.userData.miRocketboxTargetMesh||actor),previous=actor.userData.miCurrentAction;
 action.reset().setEffectiveWeight(1).setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,loop?Infinity:1);
 action.clampWhenFinished=!loop;action.play();
 if(previous&&previous!==action)action.crossFadeFrom(previous,.24,false);
 actor.userData.miCurrentAction=action;actor.userData.miCurrentClip=clip.name;
 if(loop)return true;
 await new Promise((resolve,reject)=>{
  const timeoutMs=Math.max(12000,(clip.duration+2)*1000);
  const timer=setTimeout(()=>{mixer.removeEventListener("finished",done);reject(new Error("Animation timed out: "+move+" (duration="+clip.duration.toFixed(2)+"s, actionTime="+action.time.toFixed(2)+"s, running="+action.isRunning()+", mixerTime="+mixer.time.toFixed(2)+", tracks="+clip.tracks.length+")"));},timeoutMs);
  const done=e=>{if(e.action!==action)return;clearTimeout(timer);mixer.removeEventListener("finished",done);resolve(true);};
  mixer.addEventListener("finished",done);
 });
 if(next)await playRocketboxClip(actor,next,{loop:true});
 return true;
}
function applyProceduralSit(actor){
 const mixer=actor.userData.miMixer;
 if(mixer)mixer.stopAllAction();
 actor.userData.miCurrentAction=null;
 const pose={};
 const wanted={hips:[0,0,0],leftupleg:[-1.25,0,0],rightupleg:[-1.25,0,0],leftleg:[1.25,0,0],rightleg:[1.25,0,0],leftfoot:[-.18,0,0],rightfoot:[-.18,0,0],spine:[-.06,0,0],spine1:[-.03,0,0],leftarm:[0,0,1.05],rightarm:[0,0,-1.05],leftforearm:[-.25,0,-.25],rightforearm:[-.25,0,.25]};
 const aliases={hips:["hips","pelvis","bip01pelvis"],leftupleg:["leftupleg","leftupperleg","leftthigh","lthigh","bip01lthigh"],rightupleg:["rightupleg","rightupperleg","rightthigh","rthigh","bip01rthigh"],leftleg:["leftleg","leftcalf","leftlowerleg","lcalf","bip01lcalf"],rightleg:["rightleg","rightcalf","rightlowerleg","rcalf","bip01rcalf"],leftfoot:["leftfoot","lfoot","bip01lfoot"],rightfoot:["rightfoot","rfoot","bip01rfoot"],spine:["spine","bip01spine"],spine1:["spine1","chest","bip01spine1"],leftarm:["leftarm","leftupperarm","lupperarm","bip01lupperarm"],rightarm:["rightarm","rightupperarm","rupperarm","bip01rupperarm"],leftforearm:["leftforearm","leftlowerarm","lforearm","bip01lforearm"],rightforearm:["rightforearm","rightlowerarm","rforearm","bip01rforearm"]};
 actor.traverse(o=>{
  if(!o.isBone)return;
  const key=o.name.toLowerCase().replace(/[^a-z0-9]/g,"").replace(/^mixamorig:?/,"").replace(/^bip01:?/,"");
  const target=Object.keys(aliases).find(k=>aliases[k].includes(key));
  if(!target||pose[target])return;
  const angles=wanted[target];
  pose[target]={bone:o,quaternion:o.quaternion.clone(),position:o.position.clone()};
  o.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(angles[0],angles[1],angles[2],"XYZ")));
  if(target==="hips")o.position.y-=.18;
 });
 actor.userData.miProceduralSitPose=pose;
 const boneNames=[];actor.traverse(o=>{if(o.isBone)boneNames.push(o.name);});
 const diagnostic={matched:Object.keys(pose),bones:boneNames,root:{x:actor.position.x,y:actor.position.y,z:actor.position.z},worldBounds:(()=>{actor.updateMatrixWorld(true);const b=new THREE.Box3().setFromObject(actor);return {min:b.min.toArray(),max:b.max.toArray(),size:b.getSize(new THREE.Vector3()).toArray()};})()};window.__miSitDiagnostic=diagnostic;console.info("MI avatar bone diagnostic:",JSON.stringify(diagnostic));
 const required=["hips","leftupleg","rightupleg","leftleg","rightleg"];
 const valid=required.every(key=>!!pose[key]);
 if(!valid){
  for(const item of Object.values(pose)){item.bone.quaternion.copy(item.quaternion);item.bone.position.copy(item.position);}
  actor.userData.miProceduralSitPose=null;
  actor.userData.miSeated=false;
  return false;
 }
 actor.userData.miSeated=true;
 actor.userData.miPose="seated";
 console.info("MI procedural seated bones:",Object.keys(pose));
 return true;
}
function resetProceduralSit(actor){
 const pose=actor?.userData?.miProceduralSitPose;
 if(!pose)return;
 for(const item of Object.values(pose)){
  item.bone.quaternion.copy(item.quaternion);
  item.bone.position.copy(item.position);
 }
 delete actor.userData.miProceduralSitPose;
 actor.userData.miSeated=false;
 actor.userData.miPose="standing";
}async function setAvatarPose(actor,kind){
 if(!actor)return;
 if(kind==="sit"){
  const token=(actor.userData.miSitToken||0)+1;actor.userData.miSitToken=token;
  resetProceduralSit(actor);
  // Use the authored chair sit-down + seated-idle animation first.
  // Procedural joint rotations are only a fallback because this avatar's local
  // bone axes do not guarantee a human seated pose.
  try{
   await playRocketboxClip(actor,"sitDown",{next:"sitIdle"});
   if(actor.userData.miSitToken!==token)return;
   actor.userData.miSeated=true;actor.userData.miPose="seated";
   actor.updateMatrixWorld(true);
   const b=new THREE.Box3().setFromObject(actor);
   window.__miSitAnimationDiagnostic={clip:actor.userData.miCurrentClip||null,root:actor.position.toArray(),bounds:{min:b.min.toArray(),max:b.max.toArray(),size:b.getSize(new THREE.Vector3()).toArray()},pose:"seated-animation"};
   return;
  }catch(err){
   if(actor.userData.miSitToken!==token)return;
   console.error("MI authored sit animation failed; procedural fallback:",err);
   if(applyProceduralSit(actor)){actor.userData.miPose="seated";return;}
   actor.userData.miSeated=false;actor.userData.miPose="standing";
   playLifeClip(actor,"Idle",.2);
  }
  return;
 }
 if(kind==="sleep"){
  const token=(actor.userData.miSleepToken||0)+1;actor.userData.miSleepToken=token;
  // Local procedural sleep pose; no remote animation dependency.
  if(actor.userData.miSleeping){
   const saved=actor.userData.miSleepRestore;
   if(saved){actor.position.copy(saved.position);actor.rotation.copy(saved.rotation);}
   actor.userData.miSleepRestore=null;
   actor.userData.miSleeping=false;actor.userData.miPose="standing";
   actor.userData.miMixer?.stopAllAction();playLifeClip(actor,"Idle",.25);return;
  }
  actor.userData.miMixer?.stopAllAction();
  if(!actor.userData.miSleepRestore)actor.userData.miSleepRestore={position:actor.position.clone(),rotation:actor.rotation.clone()};
  actor.rotation.set(-Math.PI/2,0,0);
  actor.userData.miSleeping=true;actor.userData.miPose="sleeping";actor.userData.miSeated=false;
  return;
 }
 if(actor.userData.miSeated){actor.userData.miSitToken=(actor.userData.miSitToken||0)+1;actor.userData.miSeated=false;resetProceduralSit(actor);}
 const actions={
  coffee:{move:"drink",pose:"drinking"},
  eat:{move:"drink",pose:"eating"},
  phone:{move:"phone",pose:"using-phone"},
  social:{move:"talk",pose:"talking"},
  wave:{move:"wave",pose:"waving"},
  read:{move:"read",pose:"reading"},
  plant:{move:"crouchWork",pose:"gardening"},
  water:{move:"crouchWork",pose:"watering"},
  cook:{move:"work",pose:"cooking"},
  wash:{move:"crouchWork",pose:"washing"},
  shower:{move:"crouchWork",pose:"showering"},
  toilet:{move:"crouch",pose:"using-toilet"},
  laugh:{move:"laugh",pose:"laughing"},
  cheer:{move:"cheer",pose:"cheering"}
 };
 const action=actions[kind];
 if(action){
  try{await playRocketboxClip(actor,action.move,{loop:true});actor.userData.miPose=action.pose;return;}
  catch(err){console.warn("MI action animation unavailable:",kind,err);}
 }
 // Do not label an idle animation as sleep/cooking/washing: keep the character
 // in a truthful standing pose until a matching animation is available.
 const fallback={tv:"Think",change:"Idle",open:"Idle",cook:"Idle",sleep:"Idle",wash:"Idle",toilet:"Idle",shower:"Idle"};
 const clip=fallback[kind]||"Idle",played=playLifeClip(actor,clip,.38);
 actor.userData.miPose=played?(clip==="Idle"?"standing":clip.toLowerCase()):"standing";
 if(["cook","sleep","wash","toilet","shower","open"].includes(kind))console.warn("MI needs a dedicated animation asset for action:",kind);
}
function interact(kind){
 if(!sim)return;
 pendingAction=null;moving=false;target=null;
 const effects={sit:{energy:3,fun:1},tv:{fun:16,energy:2},read:{fun:9,social:1},plant:{hygiene:5},water:{hygiene:2,fun:2},eat:{hunger:22,social:1},cook:{hunger:8,fun:3},open:{fun:1},sleep:{energy:24},change:{hygiene:4,fun:2},wash:{hygiene:14},toilet:{hygiene:3},shower:{hygiene:24,energy:2},coffee:{fun:2},social:{social:14,fun:5}};
 const e=effects[kind]||{};for(const k in e)needs[k]=Math.min(100,needs[k]+e[k]);
 const actor=activeAvatar||sim;
 if(actor){setAvatarPose(actor,kind);actor.userData.miAction=kind;actor.userData.miActionUntil=performance.now()+1800;}
 document.dispatchEvent(new CustomEvent("mi-sim-action",{detail:{kind,needs:{...needs},pose:actor?.userData.miPose}}));
}
function onTap(ev){
 const rect=renderer.domElement.getBoundingClientRect();
 pointer.x=((ev.clientX-rect.left)/rect.width)*2-1;
 pointer.y=-((ev.clientY-rect.top)/rect.height)*2+1;
 ray.setFromCamera(pointer,camera);
 const actor=activeAvatar||sim;
 const avatarHits=ray.intersectObjects([sim,partner].filter(Boolean),true);
 const hitList=ray.intersectObjects(objects.map(o=>o.mesh).filter(Boolean),true);
 let objectHit=hitList[0]||null, objectFound=null;
 if(objectHit){
  let node=objectHit.object;
  while(node&&node!==scene&&!objectFound){objectFound=objects.find(o=>o.mesh===node);node=node.parent;}
  if(!objectFound)objectFound=objects.find(o=>o.mesh&&new THREE.Box3().setFromObject(o.mesh).containsPoint(objectHit.point));
 }
 // Fallback hit testing against each furniture's world-space bounds. This keeps taps reliable
 // on mobile even when a grouped/model mesh does not produce a usable triangle intersection.
 for(const item of objects){
  if(!item.mesh)continue;
  item.mesh.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(item.mesh);
  if(bounds.isEmpty())continue;
  bounds.expandByScalar(.12);
  const point=new THREE.Vector3();
  if(ray.ray.intersectBox(bounds,point)){
   const distance=ray.ray.origin.distanceTo(point);
   if(!objectHit||distance<objectHit.distance){objectHit={object:item.mesh,point,distance};objectFound=item;}
  }
 }
 const avatarHit=avatarHits[0]||null;
 // Select the nearest visible target; a character behind furniture must not swallow the furniture tap.
 if(avatarHit&&(!objectHit||avatarHit.distance<objectHit.distance)){
  let node=avatarHit.object;
  while(node&&node!==scene){if(node===sim||node===partner){activeAvatar=node;selected=node===partner?"eman":"mano";document.dispatchEvent(new CustomEvent("mi-sim-select",{detail:{id:selected}}));return;}node=node.parent;}
 }
 if(objectHit&&objectFound&&actor){
  selectedObject=objectFound;
  document.dispatchEvent(new CustomEvent("mi-sim-object",{detail:objectFound}));
  return;
 }
 const ground=new THREE.Plane(new THREE.Vector3(0,1,0),0),point=new THREE.Vector3();
 if(ray.ray.intersectPlane(ground,point))walkTo(point);
}
export function initMISim(element){
 if(ready)return true;if(!element)return false;host=element;
 try{scene=new THREE.Scene();makeRoom();makeHouseRooms();const w=Math.max(320,host.clientWidth),h=Math.max(280,host.clientHeight);camera=new THREE.PerspectiveCamera(42,w/h,.1,100);updateCamera();renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:"high-performance",preserveDrawingBuffer:new URLSearchParams(location.search).has("visual-check")});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.7));renderer.setSize(w,h);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;host.innerHTML="";host.appendChild(renderer.domElement);renderer.domElement.style.cssText="width:100%;height:100%;display:block;touch-action:none";
 renderer.domElement.addEventListener("pointerdown",onTap);
 let dragging=false,lastX=0;renderer.domElement.addEventListener("pointerdown",e=>{if(e.pointerType==="mouse"&&e.button===2){dragging=true;lastX=e.clientX;}});renderer.domElement.addEventListener("pointermove",e=>{if(dragging){yaw+=(e.clientX-lastX)*.008;lastX=e.clientX;updateCamera();}});renderer.domElement.addEventListener("pointerup",()=>dragging=false);renderer.domElement.addEventListener("contextmenu",e=>e.preventDefault());
 renderer.domElement.addEventListener("wheel",e=>{zoom=THREE.MathUtils.clamp(zoom+e.deltaY*.008,7,15);updateCamera();},{passive:true});
 let pinch=0;renderer.domElement.addEventListener("touchstart",e=>{if(e.touches.length===2)pinch=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);},{passive:true});renderer.domElement.addEventListener("touchmove",e=>{if(e.touches.length===2){const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);zoom=THREE.MathUtils.clamp(zoom+(pinch-d)*.025,7,15);pinch=d;updateCamera();}},{passive:true});
 observer=new ResizeObserver(()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);});observer.observe(host);
 upgradeLifeCharacters();
 const render=()=>{raf=requestAnimationFrame(render);const dt=Math.min(clock.getDelta(),.05);for(const mixer of mixers)mixer.update(dt);if(moving&&target){const actor=activeAvatar||sim;const d=target.clone().sub(actor.position);d.y=0;if(d.length()<.16){moving=false;target=null;playLifeClip(actor,"Idle",.22);if(pendingAction){const action=pendingAction;pendingAction=null;if(action==="sit"&&actor.userData.miSeatAnchor){actor.position.copy(actor.userData.miSeatAnchor);actor.rotation.y=-Math.PI/2;actor.userData.miSeatAnchor=null;}if(action==="sleep"&&actor.userData.miBedAnchor){const anchor=actor.userData.miBedAnchor;actor.position.set(anchor.x,anchor.y??0,anchor.z);actor.rotation.y=anchor.rotationY??0;actor.userData.miBedAnchor=null;}interact(action);}}else{d.normalize();const speed=2.35;const next=actor.position.clone().addScaledVector(d,dt*speed);const radius=.34;const clear=(p)=>obstacles.every(o=>Math.hypot(p.x-o.x,p.z-o.z)>=o.r+radius)&&rectObstacles.every(o=>p.x<o.minX-radius||p.x>o.maxX+radius||p.z<o.minZ-radius||p.z>o.maxZ+radius);let resolved=next;if(!clear(next)){const slideX=actor.position.clone();slideX.x=next.x;const slideZ=actor.position.clone();slideZ.z=next.z;if(clear(slideX))resolved=slideX;else if(clear(slideZ))resolved=slideZ;else{moving=false;target=null;pendingAction=null;playLifeClip(actor,"Idle",.22);resolved=null;}}if(resolved){actor.position.copy(resolved);actor.rotation.y=Math.atan2(d.x,d.z);}}}updateCamera();renderer.render(scene,camera);};render();ready=true;return true;
 }catch(e){console.error("MI sim init",e);return false;}
}
export function moveMISim(dx,dz){const actor=activeAvatar||sim;if(!actor)return;walkTo(actor.position.clone().add(new THREE.Vector3(dx,0,dz).multiplyScalar(1.8)));}
export function doMISimAction(kind){if(kind==="sit"||kind==="sleep"){selectedObject=objects.find(o=>o.name===(kind==="sit"?"الأريكة":"السرير"))||null;if(kind==="sleep")window.__miSleepDiagnostic={stage:"dispatch",kind,objectFound:!!selectedObject,objectName:selectedObject?.name||null,meshFound:!!selectedObject?.mesh,actorFound:!!(activeAvatar||sim),objectNames:objects.map(o=>({name:o.name,mesh:!!o.mesh}))};if(selectedObject){interactMISimObject(kind);return;}}interact(kind);}
export function interactMISimObject(kind){
 const found=selectedObject,actor=activeAvatar||sim;
 if(!found||!found.mesh||!actor){if(kind==="sleep")window.__miSleepDiagnostic={stage:"early-return",objectFound:!!found,objectName:found?.name||null,meshFound:!!found?.mesh,actorFound:!!actor,objectNames:objects.map(o=>({name:o.name,mesh:!!o.mesh}))};return;}
 const bounds=new THREE.Box3().setFromObject(found.mesh),center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
 pendingAction=kind;
 if(kind==="sit"&&found.name==="الأريكة"){
  // Anchor the actor to the cushion mesh, not the whole sofa bounds.
  const seat=found.seatMesh||found.mesh;
  seat.updateMatrixWorld(true);
  const seatBounds=new THREE.Box3().setFromObject(seat);
  const seatCenter=seatBounds.getCenter(new THREE.Vector3());
  const seatSize=seatBounds.getSize(new THREE.Vector3());
  const sofaBounds=new THREE.Box3().setFromObject(found.mesh);
  const sofaCenter=sofaBounds.getCenter(new THREE.Vector3());
  // Align the avatar's pelvis with the actual cushion surface. The avatar
  // root is at floor level, so setting root Y to zero leaves the character
  // standing inside the sofa even when the leg bones are bent.
  const seatZ=seatCenter.z;
  actor.userData.miSeatAnchor={x:seatCenter.x,z:seatZ,top:seatBounds.max.y};
  target=null;moving=false;pendingAction=null;
  actor.userData.miSitToken=(actor.userData.miSitToken||0)+1;
  actor.rotation.set(0,0,0);
  actor.position.set(seatCenter.x,0,seatZ);
  // Apply the actual seated bone pose BEFORE measuring the pelvis. Measuring
  // while standing caused the root height to be calculated from the wrong rig.
  interact("sit");
  actor.updateMatrixWorld(true);
  let pelvis=null;
  actor.traverse(o=>{if(o.isBone&&!pelvis&&/(hips|pelvis)/i.test(o.name))pelvis=o;});
  let pelvisLocalY;
  if(pelvis){
   const pelvisWorld=pelvis.getWorldPosition(new THREE.Vector3());
   pelvisLocalY=actor.worldToLocal(pelvisWorld).y;
  }else{
   const avatarBounds=new THREE.Box3().setFromObject(actor);
   pelvisLocalY=(avatarBounds.max.y-avatarBounds.min.y)*.56;
  }
  const cushionClearance=.06;
  actor.position.y=seatBounds.max.y+cushionClearance-pelvisLocalY;
  actor.updateMatrixWorld(true);
  actor.userData.miSeatAnchor={x:seatCenter.x,z:seatZ,top:seatBounds.max.y,pelvisLocalY,rootY:actor.position.y,seatName:seat.name||null,seatSize:seatSize.toArray()};
  const pelvisAfter=pelvis?pelvis.getWorldPosition(new THREE.Vector3()).toArray():null;
  window.__miSitDiagnostic={...(window.__miSitDiagnostic||{}),stage:"positioned-after-pose",seatName:seat.name||null,seatTop:seatBounds.max.y,seatCenter:seatCenter.toArray(),seatSize:seatSize.toArray(),pelvisLocalY,pelvisWorld:pelvisAfter,rootPosition:actor.position.toArray(),avatarBounds:(()=>{const b=new THREE.Box3().setFromObject(actor);return {min:b.min.toArray(),max:b.max.toArray()};})()}; }else{
  actor.userData.miSeatAnchor=null;
  if(kind==="sleep"){
   // Place the avatar on the mattress directly; the old walking anchor could be blocked by room collisions.
   const bedTop=Math.max(.72,bounds.max.y-.12);
   if(actor.userData.miSeated)resetProceduralSit(actor);
   actor.userData.miSeated=false;
   actor.userData.miSleepRestore={position:actor.position.clone(),rotation:actor.rotation.clone()};
   actor.position.set(center.x,bedTop,center.z+Math.min(1.05,size.z*.28));
   actor.rotation.set(-Math.PI/2,0,0);
   actor.updateMatrixWorld(true);
   window.__miSleepDiagnostic={stage:"placed",bedCenter:center.toArray(),bedSize:size.toArray(),bedBounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},avatarPosition:actor.position.toArray(),avatarRotation:actor.rotation.toArray(),avatarPoseBefore:actor.userData.miPose||"standing"};
   target=null;moving=false;pendingAction=null;
   interact("sleep");
   window.__miSleepDiagnostic={...window.__miSleepDiagnostic,stage:"action-dispatched",avatarPosition:actor.position.toArray(),avatarRotation:actor.rotation.toArray(),avatarPoseAfter:actor.userData.miPose||"unknown",miSleeping:!!actor.userData.miSleeping};
   document.dispatchEvent(new CustomEvent("mi-sim-action-start",{detail:{object:found.name,kind}}));
   return;
  }
  const away=actor.position.clone().sub(center);away.y=0;if(away.lengthSq()<.01)away.set(0,0,1);away.normalize();
  walkTo(center.addScaledVector(away,Math.max(size.x,size.z)*.5+.85));
 }
 document.dispatchEvent(new CustomEvent("mi-sim-action-start",{detail:{object:found.name,kind}}));
}
export function selectMISim(id){selected=id;document.dispatchEvent(new CustomEvent("mi-sim-select",{detail:{id}}));}
export function pauseMISimRender(){if(raf){cancelAnimationFrame(raf);raf=0;}}
export function disposeMISim(){pauseMISimRender();observer?.disconnect();ktx2Loader?.dispose();ktx2Loader=null;renderer?.dispose();ready=false;}

export function rotateMISim(delta){yaw+=delta*.32;updateCamera();}

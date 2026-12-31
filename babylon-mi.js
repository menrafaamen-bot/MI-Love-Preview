/* MI Babylon.js rebuild prototype. This is an isolated migration branch. */
const B=window.BABYLON;
if(!B) throw new Error("Babylon.js failed to load");
const canvas=document.getElementById("renderCanvas");
const engine=new B.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true,antialias:true,powerPreference:"high-performance"});
engine.setHardwareScalingLevel(Math.min(1.35,Math.max(1,window.devicePixelRatio||1)));
const scene=new B.Scene(engine);
scene.clearColor=new B.Color4(.72,.79,.78,1);
scene.collisionsEnabled=true;
const camera=new B.ArcRotateCamera("mi-camera",-Math.PI/2,1.08,13,new B.Vector3(0,1,4),scene);
camera.lowerRadiusLimit=5;camera.upperRadiusLimit=20;camera.lowerBetaLimit=.45;camera.upperBetaLimit=1.42;
camera.wheelPrecision=45;camera.panningSensibility=0;camera.attachControl(canvas,true);camera.inputs.removeByType("ArcRotateCameraKeyboardMoveInput");
const hemi=new B.HemisphericLight("ambient",new B.Vector3(0,1,0),scene);hemi.intensity=.78;
const sun=new B.DirectionalLight("window-sun",new B.Vector3(-.5,-1,.35),scene);sun.position=new B.Vector3(8,12,-5);sun.intensity=1.05;
const shadows=new B.ShadowGenerator(1024,sun);shadows.useBlurExponentialShadowMap=true;shadows.blurKernel=16;
const mat=(name,color,rough=.8,metal=0)=>{const m=new B.PBRMaterial(name,scene);m.albedoColor=B.Color3.FromHexString(color);m.roughness=rough;m.metallic=metal;return m};
const cream=mat("warm plaster","#d8cdbb"),wood=mat("oak wood","#80583e"),darkWood=mat("dark oak","#49352c"),fabric=mat("sage upholstery","#748477"),linen=mat("linen","#e5d9c8"),stone=mat("stone","#777b79"),metal=mat("brushed metal","#858d91",.28,.72),glass=mat("window glass","#91b7c1",.18,.15);
const floor=mat("floor oak","#9b795c"),tile=mat("bathroom tile","#aeb9b7",.45),screenMat=mat("television screen","#17242b",.2);
function box(name,w,h,d,x,y,z,m,collide=true){const o=B.MeshBuilder.CreateBox(name,{width:w,height:h,depth:d},scene);o.position.set(x,y,z);o.material=m;o.checkCollisions=collide;o.receiveShadows=true;o.isPickable=true;return o}
function cylinder(name,diam,height,x,y,z,m){const o=B.MeshBuilder.CreateCylinder(name,{diameter:diam,height,tessellation:24},scene);o.position.set(x,y,z);o.material=m;o.receiveShadows=true;return o}
const ground=box("house floor",13,.25,19,0,-.15,5,floor);ground.checkCollisions=true;
box("back wall",13,3.5,.22,0,1.6,14.5,cream);
box("left wall",.22,3.5,19,-6.5,1.6,5,cream);
box("right wall",.22,3.5,19,6.5,1.6,5,cream);
box("front wall left",4,3.5,.22,-4.5,1.6,-4.5,cream);
box("front wall right",4,3.5,.22,4.5,1.6,-4.5,cream);
box("front wall lintel",5,1.2,.22,0,2.75,-4.5,cream);
box("divider left",.14,3.1,5,-1.9,1.45,3.2,cream);
box("divider right",.14,3.1,5,2.4,1.45,3.2,cream);
box("bedroom divider",4.2,3.1,.14,-4.35,1.45,9.2,cream);
box("bath divider",4.0,3.1,.14,4.35,1.45,9.2,cream);
for(const x of [-4.7,4.7]){const win=box("large window",2.2,1.5,.08,x,2.1,14.34,glass,false);win.isPickable=false}
const ceiling=box("ceiling",13,.12,19,0,3.42,5,cream,false);ceiling.isVisible=false;
function furniture(name,x,z,w,d,h,m){const g=new B.TransformNode(name,scene);const body=box(name+" body",w,h,d,x,h/2,z,m);body.parent=g;return g}
const sofa=furniture("sofa",-3.9,-.6,3.2,.95,.55,fabric);box("sofa back",3.2,1.05,.28,-3.9,1.0,-1.0,darkWood);
for(const x of [-5.05,-3.9,-2.75])box("sofa cushion",1.02,.2,.72,x,.72,-.48,linen,false);
const coffee=furniture("coffee table",-3.2,1.1,1.8,.9,.55,wood);cylinder("coffee cup",.19,.18,-3.5,.92,1.05,linen);
const tv=box("TV screen",2.2,1.3,.12,-5.65,1.55,-2.0,screenMat);box("TV console",2.5,.48,.55,-5.55,.28,-1.8,darkWood);
const dining=box("dining table",2.6,.14,1.45,3.9,.88,2.0,wood);
for(const [x,z] of [[2.8,1.0],[5.0,1.0],[2.8,3.0],[5.0,3.0]]){box("dining chair seat",.68,.16,.68,x,.5,z,fabric);box("dining chair back",.68,.8,.13,x,.91,z-.28,darkWood)}
box("kitchen cabinets",4.8,.9,.75,3.7,.48,6.4,fabric);box("kitchen counter",4.95,.12,.86,3.7,1.0,6.4,stone);box("upper cabinets",4.7,1.0,.42,3.7,2.25,6.45,darkWood);
box("fridge",1.0,2.4,.9,5.65,1.2,7.6,linen);
box("bed frame",3.0,.4,4.1,-3.95,.22,11.1,darkWood);box("mattress",2.85,.28,3.95,-3.95,.55,11.1,linen);box("duvet",2.8,.22,2.7,-3.95,.72,11.75,cream);
for(const x of [-5,-2.9])box("pillow",.9,.18,.65,x,.82,9.65,linen);
box("bathroom floor",4.0,.04,4.8,4.35,-.005,11.8,tile);
box("shower base",1.7,.16,1.8,5.2,.12,13.1,stone);box("shower glass",.06,2.2,1.8,4.35,1.2,13.1,glass,false);
box("vanity",1.5,.9,.65,2.8,.48,11.2,darkWood);cylinder("sink",.65,.12,2.8,.98,11.2,linen);
box("toilet base",.55,.55,.85,5.6,.28,10.4,linen);cylinder("toilet bowl",.68,.25,5.6,.57,10.4,linen);
const interactables=[
 {name:"الأريكة",mesh:sofa,point:new B.Vector3(-3.9,0,-.6),actions:["اجلس","شاهد التلفاز"]},
 {name:"طاولة القهوة",mesh:coffee,point:new B.Vector3(-3.2,0,1.1),actions:["اشرب القهوة"]},
 {name:"طاولة الطعام",mesh:dining,point:new B.Vector3(3.9,0,2),actions:["اجلس وتناول الطعام","تناول الطعام"]},
 {name:"المطبخ",mesh:null,point:new B.Vector3(3.7,0,6.4),actions:["اطبخ"]},
 {name:"السرير",mesh:null,point:new B.Vector3(-3.95,0,11.1),actions:["نم","اجلس على السرير"]},
 {name:"الدش",mesh:null,point:new B.Vector3(5.2,0,13.1),actions:["استحم"]},
 {name:"المرحاض",mesh:null,point:new B.Vector3(5.6,0,10.4),actions:["استخدم المرحاض"]},
 {name:"المغسلة",mesh:null,point:new B.Vector3(2.8,0,11.2),actions:["اغسل يديك"]}
];
let actors=[],activeActor=0,nearby=null,move={x:0,z:0},lastTime=performance.now(),touchLook=null;
function makeFallback(name,x){const root=new B.TransformNode(name,scene);root.position.set(x,0,4);const body=B.MeshBuilder.CreateCapsule(name+" body",{height:1.05,radius:.24},scene);body.position.y=1.0;body.material=fabric;body.parent=root;const head=B.MeshBuilder.CreateSphere(name+" head",{diameter:.42,segments:20},scene);head.position.y=1.78;head.material=mat(name+" skin","#c99378");head.parent=root;return root}
async function loadActor(file,name,x){
 try{
  const url="https://cdn.jsdelivr.net/gh/memoriesrohit/avatar-studio@main/models/";
  const result=await B.SceneLoader.ImportMeshAsync("",url,file,scene);
  const root=new B.TransformNode(name,scene);result.meshes.filter(m=>m.parent===null).forEach(m=>m.parent=root);
  let bounds=B.Mesh.MinMax(result.meshes.filter(m=>m.getTotalVertices()>0));let height=bounds.max.y-bounds.min.y;let scale=1.72/Math.max(height,.01);root.scaling.setAll(scale);root.position.set(x,-bounds.min.y*scale,4);
  result.meshes.forEach(m=>{m.checkCollisions=false;m.receiveShadows=true;if(m.getTotalVertices()>0)shadows.addShadowCaster(m)});
  return {root,groups:result.animationGroups||[],name,fallback:false};
 }catch(e){console.warn("MI avatar load failed",file,e);return {root:makeFallback(name,x),groups:[],name,fallback:true}}
}
function playAction(actor,pattern){const group=actor.groups.find(g=>new RegExp(pattern,"i").test(g.name));if(group){if(actor.currentAction===group&&group.isPlaying)return true;actor.groups.forEach(g=>{if(g!==group)g.stop()});group.start(true);actor.currentAction=group;return true}return false}
async function init(){
 const a=await loadActor("daniel_formal.glb","Mano",-1),b=await loadActor("sophia_formal.glb","Eman",1);
 actors=[a,b];a.root.position.z=4;b.root.position.z=4.9;a.root.getChildMeshes().forEach(m=>shadows.addShadowCaster(m));b.root.getChildMeshes().forEach(m=>shadows.addShadowCaster(m));window.__miBabylon={engine,scene,camera,actors,interactables,get loadedRealCharacters(){return actors.filter(a=>!a.fallback).length},get meshCount(){return scene.meshes.length}};
 actors.forEach(p=>playAction(p,"idle|stand"));
 camera.lockedTarget=a.root;
 document.getElementById("loading").style.display="none";
 document.getElementById("status").textContent="منزل MI جاهز · اختر الشخصية وتحرك نحو الأثاث";
}
function chooseNearby(){
 const actor=actors[activeActor];if(!actor)return null;
 let best=null,dist=999;
 for(const o of interactables){const d=B.Vector3.Distance(actor.root.position,o.point);if(d<2.8&&d<dist){best=o;dist=d}}
 return best;
}
function showActions(o){
 nearby=o;const panel=document.getElementById("actionPanel"),buttons=document.getElementById("actionButtons");
 if(!o){panel.style.display="none";return}
 document.getElementById("objectTitle").textContent=o.name;buttons.innerHTML="";
 o.actions.forEach(label=>{const b=document.createElement("button");b.textContent=label;b.onclick=()=>doAction(o,label);buttons.appendChild(b)});
 panel.style.display="block";
}
function doAction(o,label){
 const actor=actors[activeActor];if(!actor)return;
 const lower=label;
 const clip=lower.includes("اجلس")?"sit|sitting":lower.includes("نم")?"sleep|lie":lower.includes("قهوة")?"drink|coffee":lower.includes("طعام")?"eat|eating":lower.includes("استحم")?"shower|bath":lower.includes("مرحاض")?"toilet|sit":lower.includes("اغسل")?"wash|idle":lower.includes("اطبخ")?"cook|work":"idle";
 const found=playAction(actor,clip);
 document.getElementById("status").textContent=found?("تنفيذ: "+label):("تم اختيار: "+label+" · نحتاج ربط حركة الشخصية المناسبة لهذه الوضعية");
 showActions(null);
}
function tick(dt){
 const actor=actors[activeActor];if(!actor)return;
 const v=new B.Vector3(move.x,0,move.z);if(v.lengthSquared()>.01){v.normalize();const forward=new B.Vector3(Math.sin(camera.alpha),0,Math.cos(camera.alpha));const right=new B.Vector3(forward.z,0,-forward.x);const dir=right.scale(v.x).add(forward.scale(v.z)).normalize();actor.root.position.addInPlace(dir.scale(dt*2.6));actor.root.position.x=B.Scalar.Clamp(actor.root.position.x,-5.7,5.7);actor.root.position.z=B.Scalar.Clamp(actor.root.position.z,-3.6,13.5);actor.root.rotation.y=Math.atan2(dir.x,dir.z);playAction(actor,"walk|run")}
 else if(actor.root.position){/* idle is intentionally not restarted each frame */}
 const n=chooseNearby();if(n!==nearby)showActions(n);
 camera.target.copyFrom(actor.root.position.add(new B.Vector3(0,1,0)));
}
const stick=document.getElementById("stick"),nub=document.getElementById("nub");
function setStick(e){const r=stick.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let dx=e.clientX-cx,dy=e.clientY-cy;const len=Math.hypot(dx,dy),max=43;if(len>max){dx*=max/len;dy*=max/len}move.x=dx/max;move.z=-dy/max;nub.style.transform="translate("+dx+"px,"+dy+"px)"}
stick.addEventListener("pointerdown",e=>{stick.setPointerCapture(e.pointerId);setStick(e)});
stick.addEventListener("pointermove",e=>{if(e.buttons||e.pressure)setStick(e)});
const reset=()=>{move={x:0,z:0};nub.style.transform="translate(0,0)"};
stick.addEventListener("pointerup",reset);stick.addEventListener("pointercancel",reset);
document.getElementById("interact").onclick=()=>{const n=chooseNearby();if(n)showActions(n);else document.getElementById("status").textContent="اقترب من قطعة أثاث لعرض التفاعل"};
document.getElementById("cameraBtn").onclick=()=>{camera.alpha+=Math.PI/3};
canvas.addEventListener("pointerdown",e=>{if(e.pointerType==="touch"&&e.clientX>150)touchLook={x:e.clientX,y:e.clientY}});
canvas.addEventListener("pointermove",e=>{if(touchLook&&e.pointerType==="touch"){const dx=e.clientX-touchLook.x;camera.alpha-=dx*.006;touchLook={x:e.clientX,y:e.clientY}}});
canvas.addEventListener("pointerup",()=>touchLook=null);canvas.addEventListener("pointercancel",()=>touchLook=null);
window.addEventListener("resize",()=>engine.resize());
init().catch(e=>{document.getElementById("loading").innerHTML="تعذر تشغيل مشهد Babylon.js<small>"+String(e.message||e)+"</small>"});
engine.runRenderLoop(()=>{const now=performance.now(),dt=Math.min(.05,(now-lastTime)/1000);lastTime=now;tick(dt);scene.render()});

import * as THREE from "three";
import { buildMIHome } from "./mi-home.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { retargetClip } from "three/addons/utils/SkeletonUtils.js";

let host, scene, camera, renderer, raf, observer, ready=false, initializing=false, furnitureLoadPromise=Promise.resolve();
let sim, selected="mano", target=null, moving=false, waypoints=[], pendingAction=null, yaw=-Math.PI/2, zoom=10, cameraPitch=.397;
let needs={hunger:82,energy:76,hygiene:88,fun:72,social:80};
let last=0, clock=new THREE.Clock(), objects=[], obstacles=[], rectObstacles=[], cameraBlockers=[], mixers=[], partner=null, activeAvatar=null, selectedObject=null;
const ray=new THREE.Raycaster(), cameraRay=new THREE.Raycaster(), pointer=new THREE.Vector2();
const rocketboxSourceCache=new Map();
const vinishSourceCache=new Map();
const vinishAnimationUrl="https://characters.vinish.dev/vd-humanoid/a5-sitting-lying.glb";
const rocketboxBase="https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Animations/";
const rocketboxRigNames={"Hips":"Bip01 Pelvis","Spine":"Bip01 Spine","Spine1":"Bip01 Spine1","Spine2":"Bip01 Spine2","Neck":"Bip01 Neck","Head":"Bip01 Head","LeftShoulder":"Bip01 L Clavicle","LeftArm":"Bip01 L UpperArm","LeftForeArm":"Bip01 L Forearm","LeftHand":"Bip01 L Hand","LeftUpLeg":"Bip01 L Thigh","LeftLeg":"Bip01 L Calf","LeftFoot":"Bip01 L Foot","LeftToeBase":"Bip01 L Toe0","RightShoulder":"Bip01 R Clavicle","RightArm":"Bip01 R UpperArm","RightForeArm":"Bip01 R Forearm","RightHand":"Bip01 R Hand","RightUpLeg":"Bip01 R Thigh","RightLeg":"Bip01 R Calf","RightFoot":"Bip01 R Foot","RightToeBase":"Bip01 R Toe0"};
const mat=(color,roughness=.8,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const box=(parent,name,w,h,d,material,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.name=name;m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
function makeRoom(){
 const home=buildMIHome(scene);
 document.dispatchEvent(new CustomEvent("mi-sim-assets",{detail:{furniture:["living-room","kitchen","bedroom","bathroom","shower","toilet"]}}));
 objects=home.objects;
 window.__miHomeDiagnostics={isolated:true,legacyFurniturePipeline:false,rooms:["living-room","kitchen","bedroom","bathroom"],interactiveObjects:objects.map(o=>o.name)};
 window.__miTestInteract=(name,kind)=>{selectedObject=objects.find(o=>o.name===name)||null;return interactMISimObject(kind);};
 obstacles=[];
 rectObstacles=home.rectObstacles;
 cameraBlockers=home.cameraBlockers;
 furnitureLoadPromise=home.furnitureLoadPromise;
 makeAvatar();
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
function updateCamera(){
 const actor=activeAvatar||sim;
 const focus=new THREE.Vector3(actor?.position.x??0,1.18,(actor?.position.z??0)+.45);
 const horizontal=Math.cos(cameraPitch)*zoom;
 const dir=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
 const desired=new THREE.Vector3(focus.x+dir.x*horizontal,focus.y+Math.sin(cameraPitch)*zoom,focus.z+dir.z*horizontal);
 const offset=desired.clone().sub(focus),distance=offset.length();
 offset.normalize();
 let safeDistance=distance;
 if(cameraBlockers?.length){
  cameraRay.set(focus,offset);
  const hits=cameraRay.intersectObjects(cameraBlockers,true);
  if(hits.length&&hits[0].distance<distance)safeDistance=Math.max(2.7,hits[0].distance-.7);
 }
 camera.position.copy(focus.addScaledVector(offset,safeDistance));
 camera.lookAt(actor?.position.x??0,1.18,(actor?.position.z??0)+.45);
 camera.updateProjectionMatrix();
}
function walkTo(p){
 const actor=activeAvatar||sim;if(!actor||!p)return;
 actor.userData.miActionPath=null;
 const destination=new THREE.Vector3(THREE.MathUtils.clamp(p.x,-5.55,5.55),0,THREE.MathUtils.clamp(p.z,-4.55,16.75));
 if(actor.userData.miSeated&&!actor.userData.miStandingUp){
  actor.userData.miStandingUp=true;moving=false;target=null;
  resetProceduralSit(actor);
  playRocketboxClip(actor,"standUp").then(()=>{actor.userData.miSeated=false;actor.userData.miStandingUp=false;actor.userData.miPose="standing";target=destination;moving=actor.position.distanceTo(target)>.12;if(moving)playLifeClip(actor,"Walk",.2);}).catch(e=>{actor.userData.miSeated=false;actor.userData.miStandingUp=false;actor.userData.miPose="standing";console.warn("MI stand-up animation unavailable; restored standing pose",e);target=destination;moving=actor.position.distanceTo(target)>.12;if(moving)playLifeClip(actor,"Walk",.2);});
  return;
 }
 target=destination;waypoints=[];moving=actor.position.distanceTo(target)>.12;if(moving)playLifeClip(actor,"Walk",.22);
}
function walkToSequence(points){
 const actor=activeAvatar||sim;if(!actor||!Array.isArray(points)||!points.length)return;
 const route=points.filter(Boolean).map(p=>p.clone());
 walkTo(route[0]);
 actor.userData.miActionPath=route.slice(1);
 if(!moving&&!actor.userData.miStandingUp&&actor.userData.miActionPath.length){
  target=actor.userData.miActionPath.shift();moving=true;playLifeClip(actor,"Walk",.2);
 }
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
function beginMIHandAction(actor,kind){
 if(!actor)return false;
 const bones={};
 const aliases={arm:["rightarm","rightupperarm","bip01rupperarm"],forearm:["rightforearm","bip01rforearm"],hand:["righthand","bip01rhand"]};
 actor.traverse(o=>{
  if(!o.isBone)return;
  const n=o.name.toLowerCase().replace(/[^a-z0-9]/g,"").replace(/^mixamorig/,"").replace(/^bip01/,"");
  for(const [key,names] of Object.entries(aliases))if(!bones[key]&&names.some(v=>n===v.replace(/^bip01/,"")))bones[key]=o;
 });
 if(!bones.arm||!bones.forearm)return false;
 let prop=null;
 if(kind==="coffee"&&bones.hand){
  prop=new THREE.Group();prop.name="MI cup held in hand";
  const cupMat=new THREE.MeshStandardMaterial({color:"#eee7db",roughness:.28});
  const coffeeMat=new THREE.MeshStandardMaterial({color:"#49362b",roughness:.3});
  const body=new THREE.Mesh(new THREE.CylinderGeometry(.052,.045,.12,18),cupMat);body.position.y=.055;prop.add(body);
  const liquid=new THREE.Mesh(new THREE.CircleGeometry(.044,18),coffeeMat);liquid.rotation.x=-Math.PI/2;liquid.position.y=.116;prop.add(liquid);
  const handle=new THREE.Mesh(new THREE.TorusGeometry(.035,.009,8,16),cupMat);handle.position.set(.05,.06,0);prop.add(handle);
  prop.position.set(0,.015,.055);prop.rotation.set(0,0,0);prop.scale.setScalar(.9);bones.hand.add(prop);
 }
 actor.userData.miHandAction={kind,bones,prop,saved:Object.fromEntries(Object.entries(bones).map(([k,b])=>[k,b.quaternion.clone()])),started:performance.now()};
 actor.userData.miPose=kind==="eat"?"eating":"drinking";
 return true;
}
function updateMIHandAction(actor,now){
 const state=actor?.userData?.miHandAction;if(!state)return;
 const t=(now-state.started)/1000,phase=(t%1.65)/1.65,lift=Math.sin(phase*Math.PI*2)*.5+.5,eat=state.kind==="eat";
 state.bones.arm.quaternion.copy(state.saved.arm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(eat?-.32-.34*lift:-.62-.48*lift,0,eat?-.18:-.12)));
 state.bones.forearm.quaternion.copy(state.saved.forearm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(eat?-.72-.34*lift:-1.02-.42*lift,0,.08)));
 if(state.bones.hand)state.bones.hand.quaternion.copy(state.saved.hand).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.18,0,0)));
}
function beginMIHygieneAction(actor,kind){
 if(!actor)return false;
 const aliases={leftarm:["leftarm","leftupperarm","bip01lupperarm"],rightarm:["rightarm","rightupperarm","bip01rupperarm"],leftforearm:["leftforearm","bip01lforearm"],rightforearm:["rightforearm","bip01rforearm"]};
 const bones={};
 actor.traverse(o=>{if(!o.isBone)return;const n=o.name.toLowerCase().replace(/[^a-z0-9]/g,"").replace(/^mixamorig/,"").replace(/^bip01/,"");for(const [k,names] of Object.entries(aliases))if(!bones[k]&&names.some(v=>n===v.replace(/^bip01/,"")))bones[k]=o;});
 if(!bones.leftarm||!bones.rightarm||!bones.leftforearm||!bones.rightforearm)return false;
 actor.userData.miHygieneAction={kind,bones,saved:Object.fromEntries(Object.entries(bones).map(([k,b])=>[k,b.quaternion.clone()])),started:performance.now()};
 actor.userData.miPose=kind==="shower"?"showering":"using-toilet";return true;
}
function updateMIHygieneAction(actor,now){
 const s=actor?.userData?.miHygieneAction;if(!s)return;
 const t=(now-s.started)/1000,b=s.bones;
 if(s.kind==="shower"){
  const rub=Math.sin(t*5)*.22;
  b.leftarm.quaternion.copy(s.saved.leftarm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.72+rub,0,.52)));
  b.rightarm.quaternion.copy(s.saved.rightarm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.72-rub,0,-.52)));
  b.leftforearm.quaternion.copy(s.saved.leftforearm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.0,0,.12)));
  b.rightforearm.quaternion.copy(s.saved.rightforearm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.0,0,-.12)));
 }else{
  const sway=Math.sin(t*2.2)*.035;
  b.leftarm.quaternion.copy(s.saved.leftarm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.12+sway,0,.16)));
  b.rightarm.quaternion.copy(s.saved.rightarm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.12-sway,0,-.16)));
  b.leftforearm.quaternion.copy(s.saved.leftforearm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.3,0,.08)));
  b.rightforearm.quaternion.copy(s.saved.rightforearm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.3,0,-.08)));
 }
}
function endMIHygieneAction(actor){
 const s=actor?.userData?.miHygieneAction;if(!s)return;
 for(const [k,b] of Object.entries(s.bones))b.quaternion.copy(s.saved[k]);
 delete actor.userData.miHygieneAction;
}
function endMIHandAction(actor){
 const state=actor?.userData?.miHandAction;if(!state)return;
 for(const [key,bone] of Object.entries(state.bones))bone.quaternion.copy(state.saved[key]);
 if(state.prop?.parent)state.prop.parent.remove(state.prop);
 delete actor.userData.miHandAction;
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
 endMIHandAction(actor);
 endMIHygieneAction(actor);
 if(kind==="eat"||kind==="coffee"){
  if(kind==="eat")applyProceduralSit(actor);
  if(beginMIHandAction(actor,kind))return;
  actor.userData.miPose="standing";
  console.warn("MI hand action bones unavailable:",kind);
  return;
 }
 if(kind==="sit"){
  const token=(actor.userData.miSitToken||0)+1;actor.userData.miSitToken=token;
  resetProceduralSit(actor);
  // Prefer a local, immediate rig pose so sitting never depends on a remote FBX download.
  // If the avatar rig lacks the required leg bones, fall back to the authored clip.
  if(applyProceduralSit(actor)){
   actor.userData.miPose="seated";
   actor.updateMatrixWorld(true);
   const b=new THREE.Box3().setFromObject(actor);
   window.__miSitAnimationDiagnostic={clip:"procedural-local",root:actor.position.toArray(),bounds:{min:b.min.toArray(),max:b.max.toArray(),size:b.getSize(new THREE.Vector3()).toArray()},pose:"seated-procedural"};
   return;
  }
  try{
   const played=await playRocketboxClip(actor,"sitDown",{next:"sitIdle"});
   if(!played)throw new Error("MI sit animation unavailable: no playable animation mixer");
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
 if(kind==="toilet"){
  if(!actor.userData.miSeated&&!applyProceduralSit(actor)){actor.userData.miPose="standing";console.warn("MI toilet pose unavailable: required leg bones missing");return;}
  if(beginMIHygieneAction(actor,"toilet")){actor.userData.miPose="using-toilet";return;}
  actor.userData.miPose="seated";return;
 }
 if(kind==="shower"){
  actor.userData.miMixer?.stopAllAction();
  if(beginMIHygieneAction(actor,"shower")){actor.userData.miPose="showering";return;}
  actor.userData.miPose="standing";console.warn("MI shower pose unavailable: required arm bones missing");return;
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
async function interact(kind){
 if(!sim)return;
 pendingAction=null;moving=false;target=null;
 const effects={sit:{energy:3,fun:1},tv:{fun:16,energy:2},read:{fun:9,social:1},plant:{hygiene:5},water:{hygiene:2,fun:2},eat:{hunger:22,social:1},cook:{hunger:8,fun:3},open:{fun:1},sleep:{energy:24},change:{hygiene:4,fun:2},wash:{hygiene:14},toilet:{hygiene:3},shower:{hygiene:24,energy:2},coffee:{fun:2},social:{social:14,fun:5}};
 const e=effects[kind]||{};for(const k in e)needs[k]=Math.min(100,needs[k]+e[k]);
 const actor=activeAvatar||sim;
 if(actor){await setAvatarPose(actor,kind);actor.userData.miAction=kind;actor.userData.miActionUntil=performance.now()+1800;}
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
 if(ready||initializing)return true;if(!element)return false;host=element;initializing=true;
 try{scene=new THREE.Scene();makeRoom();const w=Math.max(320,host.clientWidth),h=Math.max(280,host.clientHeight);camera=new THREE.PerspectiveCamera(42,w/h,.1,100);updateCamera();renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:"high-performance",preserveDrawingBuffer:new URLSearchParams(location.search).has("visual-check")});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.7));renderer.setSize(w,h);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;host.innerHTML="";host.appendChild(renderer.domElement);renderer.domElement.style.cssText="width:100%;height:100%;display:block;touch-action:none;opacity:0;visibility:hidden";
 renderer.domElement.addEventListener("pointerdown",onTap);
 let dragging=false,lastX=0;renderer.domElement.addEventListener("pointerdown",e=>{if(e.pointerType==="mouse"&&e.button===2){dragging=true;lastX=e.clientX;}});renderer.domElement.addEventListener("pointermove",e=>{if(dragging){yaw+=(e.clientX-lastX)*.008;lastX=e.clientX;updateCamera();}});renderer.domElement.addEventListener("pointerup",()=>dragging=false);renderer.domElement.addEventListener("contextmenu",e=>e.preventDefault());
 renderer.domElement.addEventListener("wheel",e=>{zoom=THREE.MathUtils.clamp(zoom+e.deltaY*.008,7,15);updateCamera();},{passive:true});
 let pinch=0;renderer.domElement.addEventListener("touchstart",e=>{if(e.touches.length===2)pinch=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);},{passive:true});renderer.domElement.addEventListener("touchmove",e=>{if(e.touches.length===2){const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);zoom=THREE.MathUtils.clamp(zoom+(pinch-d)*.025,7,15);pinch=d;updateCamera();}},{passive:true});
 observer=new ResizeObserver(()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);});observer.observe(host);
 upgradeLifeCharacters();
 const render=()=>{raf=requestAnimationFrame(render);const dt=Math.min(clock.getDelta(),.05);for(const mixer of mixers)mixer.update(dt);const now=performance.now();updateMIHandAction(sim,now);updateMIHandAction(partner,now);updateMIHygieneAction(sim,now);updateMIHygieneAction(partner,now);if(moving&&target){const actor=activeAvatar||sim;const d=target.clone().sub(actor.position);d.y=0;if(d.length()<.16){moving=false;target=null;const nextWaypoint=actor.userData.miActionPath?.shift();if(nextWaypoint){target=nextWaypoint;moving=true;playLifeClip(actor,"Walk",.2);}else{actor.userData.miActionPath=null;playLifeClip(actor,"Idle",.22);if(pendingAction){const action=pendingAction;pendingAction=null;if(action==="sit"&&actor.userData.miSeatAnchor){actor.position.copy(actor.userData.miSeatAnchor);actor.rotation.y=actor.userData.miSeatRotation??-Math.PI/2;actor.userData.miSeatAnchor=null;actor.userData.miSeatRotation=undefined;}if(action==="sleep"&&actor.userData.miBedAnchor){const anchor=actor.userData.miBedAnchor;actor.position.set(anchor.x,anchor.y??0,anchor.z);actor.rotation.y=anchor.rotationY??0;actor.userData.miBedAnchor=null;}interact(action);}}}else{d.normalize();const speed=2.35;const next=actor.position.clone().addScaledVector(d,dt*speed);const radius=.34;const clear=(p)=>obstacles.every(o=>Math.hypot(p.x-o.x,p.z-o.z)>=o.r+radius)&&rectObstacles.every(o=>p.x<o.minX-radius||p.x>o.maxX+radius||p.z<o.minZ-radius||p.z>o.maxZ+radius);let resolved=next;if(!clear(next)){const slideX=actor.position.clone();slideX.x=next.x;const slideZ=actor.position.clone();slideZ.z=next.z;if(clear(slideX))resolved=slideX;else if(clear(slideZ))resolved=slideZ;else{moving=false;target=null;actor.userData.miActionPath=null;playLifeClip(actor,"Idle",.22);resolved=null;document.dispatchEvent(new CustomEvent("mi-sim-path-blocked",{detail:{action:pendingAction,position:actor.position.toArray()}}));}}if(resolved){actor.position.copy(resolved);actor.rotation.y=Math.atan2(d.x,d.z);}}}updateCamera();renderer.render(scene,camera);};
 furnitureLoadPromise.then(()=>{
  if(!renderer||!host)return;
  renderer.domElement.style.opacity="1";renderer.domElement.style.visibility="visible";
  initializing=false;ready=true;render();
  document.dispatchEvent(new CustomEvent("mi-sim-assets-ready"));
 }).catch(error=>{
  initializing=false;ready=false;
  if(host)host.innerHTML='<div role="alert" style="display:grid;place-items:center;width:100%;height:100%;padding:24px;box-sizing:border-box;background:#17201e;color:#f4eee3;text-align:center;font:16px system-ui">تعذّر تحميل الأثاث النهائي. لم نعرض الأثاث القديم أو نسخة مختلطة. أعد تحميل اللعبة للمحاولة مجدداً.</div>';
  console.error("MI final furniture set unavailable; game remains hidden:",error);
 });
 return true;
 }catch(e){initializing=false;console.error("MI sim init",e);return false;}
}
export function moveMISim(dx,dz){const actor=activeAvatar||sim;if(!actor)return;walkTo(actor.position.clone().add(new THREE.Vector3(dx,0,dz).multiplyScalar(1.8)));}
export function doMISimAction(kind){if(kind==="sleep"){selectedObject=objects.find(o=>o.name==="السرير")||null;if(kind==="sleep")window.__miSleepDiagnostic={stage:"dispatch",kind,objectFound:!!selectedObject,objectName:selectedObject?.name||null,meshFound:!!selectedObject?.mesh,actorFound:!!(activeAvatar||sim),objectNames:objects.map(o=>({name:o.name,mesh:!!o.mesh}))};if(selectedObject){interactMISimObject(kind);return;}}interact(kind);}
export function findMIPath(start,destination){
 const step=.55,minX=-5.5,minZ=-4.5,maxX=5.5,maxZ=16.5,radius=.37;
 const nxMax=Math.ceil((maxX-minX)/step)+1,nzMax=Math.ceil((maxZ-minZ)/step)+1;
 const point=(x,z)=>new THREE.Vector3(minX+x*step,0,minZ+z*step),key=(x,z)=>x+","+z;
 const free=p=>p.x>=minX&&p.x<=maxX&&p.z>=minZ&&p.z<=maxZ&&obstacles.every(o=>Math.hypot(p.x-o.x,p.z-o.z)>=o.r+radius)&&rectObstacles.every(o=>p.x<o.minX-radius||p.x>o.maxX+radius||p.z<o.minZ-radius||p.z>o.maxZ+radius);
 const cell=p=>({x:THREE.MathUtils.clamp(Math.round((p.x-minX)/step),0,nxMax-1),z:THREE.MathUtils.clamp(Math.round((p.z-minZ)/step),0,nzMax-1)});
 const nearest=c=>{if(free(point(c.x,c.z)))return c;for(let r=1;r<=7;r++)for(let dz=-r;dz<=r;dz++)for(let dx=-r;dx<=r;dx++){if(Math.max(Math.abs(dx),Math.abs(dz))!==r)continue;const q={x:c.x+dx,z:c.z+dz};if(q.x>=0&&q.x<nxMax&&q.z>=0&&q.z<nzMax&&free(point(q.x,q.z)))return q;}return null;};
 const s=nearest(cell(start)),g=nearest(cell(destination));if(!s||!g)return null;
 const queue=[s],came=new Map([[key(s.x,s.z),null]]),dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];let found=false;
 for(let head=0;head<queue.length;head++){const c=queue[head];if(c.x===g.x&&c.z===g.z){found=true;break;}for(const [dx,dz] of dirs){const x=c.x+dx,z=c.z+dz,k=key(x,z);if(x<0||x>=nxMax||z<0||z>=nzMax||came.has(k)||!free(point(x,z)))continue;if(dx&&dz&&(!free(point(c.x+dx,c.z))||!free(point(c.x,c.z+dz))))continue;came.set(k,key(c.x,c.z));queue.push({x,z});}}
 if(!found)return null;const cells=[];let k=key(g.x,g.z);while(k){const [x,z]=k.split(",").map(Number);cells.push(point(x,z));k=came.get(k);}cells.reverse();
 const turns=[cells[0]];for(let i=1;i<cells.length-1;i++){const a=cells[i-1],b=cells[i],c=cells[i+1];if(Math.sign(b.x-a.x)!==Math.sign(c.x-b.x)||Math.sign(b.z-a.z)!==Math.sign(c.z-b.z))turns.push(b);}turns.push(cells[cells.length-1]);return turns;
}
export async function interactMISimObject(kind){
 const found=selectedObject,actor=activeAvatar||sim;
 if(!found||!found.mesh||!actor){if(kind==="sleep")window.__miSleepDiagnostic={stage:"early-return",objectFound:!!found,objectName:found?.name||null,meshFound:!!found?.mesh,actorFound:!!actor,objectNames:objects.map(o=>({name:o.name,mesh:!!o.mesh}))};return;}
 const bounds=new THREE.Box3().setFromObject(found.mesh),center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
 pendingAction=kind;
 actor.userData.miSeatAnchor=null;
 actor.userData.miSeatRotation=undefined;
 if((kind==="sit"||kind==="eat")&&found.seatAnchors?.length){
  // Seating is a direct, deterministic placement: pathfinding around chairs previously
  // left pendingAction unresolved on mobile and could time out without ever posing.
  pendingAction=null;moving=false;target=null;actor.userData.miActionPath=null;
  actor.userData.miSeatAnchor=null;actor.userData.miSeatRotation=undefined;
  if(actor.userData.miSeated)resetProceduralSit(actor);
  const actorSlot=(actor===partner||actor?.name==="Eman")?1:0;
  const seat=found.seatAnchors[Math.min(actorSlot,found.seatAnchors.length-1)];
  actor.position.copy(seat.position);
  actor.rotation.y=seat.rotation??0;
  actor.updateMatrixWorld(true);
  await interact(kind);
  document.dispatchEvent(new CustomEvent("mi-sim-action-start",{detail:{object:found.name,kind,pose:actor.userData.miPose||"standing"}}));
  return;
 }
  if(kind==="sleep"){
   // Place the avatar on the mattress directly; the old walking anchor could be blocked by room collisions.
   const bedTop=.82;
   if(actor.userData.miSeated)resetProceduralSit(actor);
   actor.userData.miSeated=false;
   actor.userData.miSleepRestore={position:actor.position.clone(),rotation:actor.rotation.clone()};
   const actorSlot=(actor===partner||actor?.name==="Eman")?1:0;
   const sleepSpot=found.sleepAnchors?.[actorSlot]||new THREE.Vector3(center.x+(actorSlot?-.72:.72),0,center.z+Math.min(1.05,size.z*.28));
   actor.position.set(sleepSpot.x,bedTop+.24,sleepSpot.z);
   actor.rotation.set(-Math.PI/2,0,0);
   yaw=0;zoom=8.2;cameraPitch=.28;updateCamera();
   actor.updateMatrixWorld(true);
   window.__miSleepDiagnostic={stage:"placed",bedCenter:center.toArray(),bedSize:size.toArray(),bedBounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},avatarPosition:actor.position.toArray(),avatarRotation:actor.rotation.toArray(),avatarPoseBefore:actor.userData.miPose||"standing"};
   target=null;moving=false;pendingAction=null;
   interact("sleep");
   window.__miSleepDiagnostic={...window.__miSleepDiagnostic,stage:"action-dispatched",avatarPosition:actor.position.toArray(),avatarRotation:actor.rotation.toArray(),avatarPoseAfter:actor.userData.miPose||"unknown",miSleeping:!!actor.userData.miSleeping};
   document.dispatchEvent(new CustomEvent("mi-sim-action-start",{detail:{object:found.name,kind}}));
   return;
  }
  const away=actor.position.clone().sub(center);away.y=0;if(away.lengthSq()<.01)away.set(0,0,1);away.normalize();
  const destination=found.approachAnchor?.clone()||center.addScaledVector(away,Math.max(size.x,size.z)*.5+.85);
  const route=findMIPath(actor.position,destination);
  if(route?.length)walkToSequence(route);else{pendingAction=null;document.dispatchEvent(new CustomEvent("mi-sim-path-blocked",{detail:{action:kind,object:found.name,reason:"no-safe-route"}}));}
 document.dispatchEvent(new CustomEvent("mi-sim-action-start",{detail:{object:found.name,kind}}));
}
export function selectMISim(id){selected=id;document.dispatchEvent(new CustomEvent("mi-sim-select",{detail:{id}}));}
export function pauseMISimRender(){if(raf){cancelAnimationFrame(raf);raf=0;}}
export function disposeMISim(){pauseMISimRender();observer?.disconnect();renderer?.dispose();ready=false;}

export function rotateMISim(delta){yaw+=delta*.32;updateCamera();}

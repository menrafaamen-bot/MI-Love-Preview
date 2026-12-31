import * as THREE from "three";

const material=(color,roughness=.72,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
function mesh(parent,name,w,h,d,mat,x,y,z){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.name=name;m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;if(/wall|partition/i.test(name)&&!/skirting/i.test(name))m.userData.miCameraBlocker=true;parent.add(m);return m;}
function group(parent,name,x=0,y=0,z=0){const g=new THREE.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;}
function cylinder(parent,name,rt,rb,h,mat,x,y,z){const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,20),mat);m.name=name;m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function sphere(parent,name,r,mat,x,y,z,sx=1,sy=1,sz=1){const m=new THREE.Mesh(new THREE.SphereGeometry(r,20,14),mat);m.name=name;m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;parent.add(m);return m;}
export function buildMIHome(scene){
 const M={
  wall:material("#e9e2d6"),warmWall:material("#d8c9b6"),trim:material("#f5f0e7"),
  oak:material("#9b7655"),oakDark:material("#644936"),oakLight:material("#c09b70"),
  cream:material("#eee7db"),linen:material("#d8d0c3"),sage:material("#82978a"),
  sageDark:material("#50665a"),stone:material("#c9c5bb",.35),metal:material("#87918e",.28,.7),
  glass:new THREE.MeshPhysicalMaterial({color:"#b8d5d7",roughness:.12,metalness:.08,transparent:true,opacity:.24}),
  dark:material("#20282b",.22,.28),ceramic:material("#f2f0e9",.22),
  rug:material("#b8a48d"),plant:material("#55765b")
 };
 scene.background=new THREE.Color("#c5d3d0");scene.fog=new THREE.Fog("#c5d3d0",24,42);
 scene.add(new THREE.HemisphereLight(0xf5f5f0,0x736354,1.65));
 const sun=new THREE.DirectionalLight(0xffe5c8,2.7);sun.position.set(-6,11,7);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-13;sun.shadow.camera.right=13;sun.shadow.camera.top=13;sun.shadow.camera.bottom=-13;scene.add(sun);
 const fill=new THREE.DirectionalLight(0xc7e4ef,.85);fill.position.set(7,6,-7);scene.add(fill);
 const warm=new THREE.PointLight(0xffd9a8,.8,18);warm.position.set(0,2.7,2);scene.add(warm);
 const floorLiving=mesh(scene,"MI new living floor",12,.18,9.8,M.oak,0,-.09,-.1);
 mesh(scene,"MI kitchen floor",12,.18,4.5,M.stone,0,-.09,7.05);
 mesh(scene,"MI bedroom floor",12,.18,4.7,M.oakLight,0,-.09,11.65);
 mesh(scene,"MI bathroom floor",12,.18,4.4,material("#b8c6c3"),0,-.09,16.2);
 // Individual narrow inlays make the wood floor read as planks without excessive geometry.
 for(let z=-4.65;z<4.5;z+=.72)mesh(scene,"oak floor seam",11.8,.008,.012,M.oakDark,0,.004,z);
 // Exterior shell: front opening is the entry; room partitions retain wide walk-throughs.
 mesh(scene,"north exterior wall",12,3.3,.22,M.warmWall,0,1.65,-5);
 mesh(scene,"west exterior wall",.22,3.3,22,M.wall,-6,1.65,6);
 mesh(scene,"east exterior wall",.22,3.3,22,M.wall,6,1.65,6);
 mesh(scene,"south wall left",4.1,3.3,.22,M.wall,-3.95,1.65,17.25);
 mesh(scene,"south wall right",4.1,3.3,.22,M.wall,3.95,1.65,17.25);
 mesh(scene,"south entry lintel",3.8,.35,.22,M.trim,0,3.12,17.25);
 // Partitions with generous centered doorways.
 for(const z of [4.65,9.15,13.55]){
  mesh(scene,"room partition left",4.35,1.2,.16,M.wall,-3.82,.6,z);
  mesh(scene,"room partition right",4.35,1.2,.16,M.wall,3.82,.6,z);
  mesh(scene,"room partition lintel",3.3,.12,.18,M.trim,0,1.26,z);
 }
 // Skirting boards and tall rear windows.
 for(const x of [-5.72,5.72])mesh(scene,"wall skirting",.08,.16,21.5,M.oakDark,x,.08,6);
 mesh(scene,"panoramic window frame",3.7,2.15,.14,M.trim,-2.9,2.05,-4.82);
 mesh(scene,"panoramic window glass",3.48,1.94,.045,M.glass,-2.9,2.05,-4.72);
 for(const x of [-4.62,-1.18])mesh(scene,"window mullion",.055,1.95,.06,M.trim,x,2.05,-4.68);
 mesh(scene,"window crossbar",3.48,.055,.06,M.trim,-2.9,2.05,-4.68);
 for(const x of [-4.95,-.82]){const c=mesh(scene,"linen curtain",.34,2.6,.2,M.sage,x,2.0,-4.53);c.rotation.z=x< -2?-.04:.04;}
 // Living room rug and sectional sofa, with cushions and arms.
 mesh(scene,"living rug",5.3,.035,3.4,M.rug,-.2,.015,.05);
 const sofa=group(scene,"MI new sofa",-1.15,0,-2.15);
 mesh(sofa,"sofa base",3.25,.38,1.05,M.oakDark,0,.34,0);
 mesh(sofa,"sofa back",3.25,1.05,.3,M.sageDark,0,.9,-.38);
 for(const x of [-1.52,1.52])mesh(sofa,"sofa arm",.34,.76,1.0,M.oakDark,x,.66,.02);
 for(const x of [-1.0,0,1.0]){mesh(sofa,"seat cushion",.94,.19,.82,M.sage,x,.59,.16);mesh(sofa,"back cushion",.88,.62,.2,M.sage,x,.99,-.2);}
 for(const x of [-1.05,1.05]){const p=sphere(sofa,"decorative pillow",.3,M.cream,x,.95,-.12,.95,.75,.45);p.rotation.z=x<0?-.2:.2;}
 // Coffee table and accessories.
 const coffee=group(scene,"MI new coffee table",-.35,0,.15);
 mesh(coffee,"coffee tabletop",1.75,.13,.92,M.oakLight,0,.58,0);
 for(const x of [-.72,.72])for(const z of [-.34,.34])mesh(coffee,"coffee table leg",.08,.55,.08,M.oakDark,x,.28,z);
 cylinder(coffee,"ceramic vase",.14,.19,.35,M.cream,.48,.82,-.12);
 cylinder(coffee,"MI coffee cup",.105,.09,.2,M.cream,-.48,.75,-.12);
 cylinder(coffee,"MI coffee surface",.083,.083,.012,material("#49362b"),-.48,.858,-.12);
 const cupHandle=new THREE.Mesh(new THREE.TorusGeometry(.065,.018,8,18),M.cream);cupHandle.name="MI coffee cup handle";cupHandle.position.set(-.365,.76,-.12);cupHandle.rotation.y=Math.PI/2;coffee.add(cupHandle);
 // Media console and television.
 const tv=group(scene,"MI new television",-4.55,0,-1.05);
 mesh(tv,"media console",2.45,.5,.55,M.oakDark,0,.27,0);
 mesh(tv,"television screen",2.08,1.24,.1,M.dark,0,1.22,-.08);
 mesh(tv,"television glass",1.96,1.11,.018,material("#33464b",.12,.35),0,1.22,-.018);
 // Bookshelf with colorful spines.
 const shelf=group(scene,"MI new bookshelf",4.95,0,-3.5);
 mesh(shelf,"bookcase body",1.25,2.65,.42,M.oakDark,0,1.32,0);
 for(const y of [.42,1.03,1.64,2.25])mesh(shelf,"book shelf",1.2,.07,.46,M.oakLight,0,y,.02);
 const bookMats=["#a66c5b","#d3b98d","#6c8277","#737b91","#b0a18b"].map(c=>material(c));
 for(let row=0;row<3;row++)for(let j=0;j<5;j++){const b=mesh(shelf,"book spine",.15,.42,.25,bookMats[(row+j)%bookMats.length],-.45+j*.22,.67+row*.61,-.01);b.rotation.z=(j%2?-.035:.035);}
 // A dining nook at the transition to the kitchen.
 const dining=group(scene,"MI dining table",3.75,0,3.05);
 mesh(dining,"dining tabletop",2.05,.13,1.25,M.oakDark,0,.83,0);
 cylinder(dining,"MI dinner plate",.34,.34,.045,M.ceramic,-.48,.925,-.08);
 sphere(dining,"MI plated meal",.19,M.oakLight,-.48,.99,-.08,1,.38,.78);
 for(const x of [-.82,.82])for(const z of [-.43,.43])mesh(dining,"dining table leg",.09,.78,.09,M.oak,x,.4,z);
 const chairs=[];
 for(const [x,z,rot] of [[-1.35,0,Math.PI/2],[1.35,0,-Math.PI/2],[0,1.0,Math.PI],[0,-1.0,0]]){
  const c=group(dining,"dining chair",x,0,z);c.rotation.y=rot;
  mesh(c,"dining chair seat",.64,.16,.64,M.sage,0,.48,0);
  mesh(c,"dining chair back",.64,.78,.13,M.oakDark,0,.88,-.27);
  for(const xx of [-.24,.24])for(const zz of [-.23,.23])mesh(c,"dining chair leg",.07,.48,.07,M.oak,xx,.23,zz);
  chairs.push(c);
 }
 // Kitchen: cabinetry, stone worktop, sink, hob, extractor and island.
 const kitchen=group(scene,"MI fitted kitchen",0,0,0);
 mesh(kitchen,"kitchen base cabinets",4.65,.84,.72,M.sageDark,-3.35,.43,5.55);
 mesh(kitchen,"kitchen stone worktop",4.82,.12,.86,M.stone,-3.35,.91,5.55);
 mesh(kitchen,"kitchen upper cabinets",4.55,.96,.42,M.oakDark,-3.35,2.22,5.48);
 mesh(kitchen,"kitchen backsplash",4.7,.58,.04,M.cream,-3.35,1.52,5.08);
 mesh(kitchen,"kitchen sink",.9,.07,.56,M.metal,-4.25,1.0,5.55);
 cylinder(kitchen,"sink tap",.035,.035,.4,M.metal,-4.25,1.22,5.25);
 mesh(kitchen,"induction hob",1.05,.035,.62,M.dark,-2.7,1.0,5.55);
 for(const x of [-3.02,-2.38])for(const z of [5.38,5.72])cylinder(kitchen,"hob ring",.13,.13,.018,M.dark,x,1.03,z);
 mesh(kitchen,"kitchen fridge",.92,2.12,.88,M.cream,1.25,1.06,5.8);
 const fridgeHit=mesh(scene,"MI fridge interaction hitbox",.92,2.12,.88,new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,colorWrite:false}),1.25,1.06,5.8);
 mesh(kitchen,"fridge door seam",.012,2.0,.02,M.metal,1.25,1.06,5.34);
 mesh(kitchen,"fridge handle",.04,.68,.06,M.metal,.88,1.18,5.3);
 mesh(kitchen,"kitchen island",2.5,.92,1.15,M.oakDark,2.65,.46,7.25);
 mesh(kitchen,"kitchen island stone",2.62,.1,1.23,M.stone,2.65,.97,7.25);
 for(const x of [1.92,3.38]){cylinder(kitchen,"bar stool stem",.045,.055,.48,M.metal,x,.26,8.15);cylinder(kitchen,"bar stool seat",.3,.3,.13,M.sage,x,.55,8.15);}
 // Bedroom: bed, layered duvet, pillows and bedside furniture.
 const bed=group(scene,"MI new bed",-2.35,0,11.55);
 mesh(bed,"bed frame",3.25,.42,3.5,M.oakDark,0,.25,0);
 mesh(bed,"mattress",3.12,.32,3.35,M.cream,0,.61,0);
 mesh(bed,"duvet",3.08,.18,2.3,M.sage,0,.84,.48);
 mesh(bed,"duvet fold",3.08,.1,.34,M.cream,0,.96,-.52);
 for(const x of [-.9,.9]){mesh(bed,"bed pillow",.82,.18,.62,M.cream,x,.86,-1.15);mesh(bed,"pillow piping",.78,.025,.58,M.linen,x,.96,-1.15);}
 mesh(bed,"upholstered headboard",3.3,1.18,.18,M.oakDark,0,.91,-1.78);
 for(const x of [-2.05,2.05]){mesh(bed,"bedside cabinet",.72,.68,.68,M.oakDark,x,.34,-1.15);cylinder(bed,"bedside lamp base",.14,.16,.08,M.metal,x,.72,-1.15);cylinder(bed,"bedside lamp shade",.2,.25,.34,M.cream,x,.92,-1.15);}
 const wardrobe=group(scene,"MI wardrobe",4.0,0,11.45);
 mesh(wardrobe,"wardrobe body",2.25,2.55,.78,M.oakDark,0,1.27,0);
 for(const x of [-.55,.55]){mesh(wardrobe,"wardrobe door",1.08,2.42,.035,M.oak,x,1.28,-.41);cylinder(wardrobe,"wardrobe handle",.025,.025,.22,M.metal,x+.38,1.3,-.45);}
 // Bathroom: shower enclosure, vanity, mirror and toilet.
 const shower=group(scene,"MI shower enclosure",-3.55,0,15.95);
 mesh(shower,"shower tray",2.35,.16,2.45,M.ceramic,0,.1,0);
 for(const x of [-1.18,1.18])mesh(shower,"shower glass",.045,2.25,2.35,M.glass,x,1.22,0);
 mesh(shower,"shower glass door",2.25,2.25,.045,M.glass,0,1.22,1.16);
 cylinder(shower,"shower rail",.025,.025,2.25,M.metal,0,2.38,0);
 const vanity=group(scene,"MI bathroom vanity",1.35,0,15.15);
 mesh(vanity,"bath vanity cabinet",1.9,.78,.72,M.oakDark,0,.39,0);
 mesh(vanity,"bath vanity top",2.0,.12,.8,M.stone,0,.84,0);
 mesh(vanity,"bath basin",1.25,.14,.52,M.ceramic,0,.96,0);
 mesh(vanity,"bath mirror",1.55,1.25,.05,M.metal,0,1.92,-.4);
 const toilet=group(scene,"MI toilet",4.2,0,16.0);
 cylinder(toilet,"toilet pedestal",.32,.38,.55,M.ceramic,0,.28,0);
 mesh(toilet,"toilet bowl",.68,.22,.78,M.ceramic,0,.48,0);
 mesh(toilet,"toilet cistern",.62,.88,.2,M.ceramic,0,.95,-.3);
 // Subtle ceiling lights and plants add warmth without clutter.
 for(const z of [0,6.5,11.5,16.0]){const p=new THREE.PointLight(0xffdfb9,.8,6);p.position.set(0,2.75,z);scene.add(p);cylinder(scene,"recessed ceiling lamp",.17,.17,.045,M.trim,0,3.18,z);}
 const pot=group(scene,"indoor plant",-5.0,0,-3.5);cylinder(pot,"plant pot",.24,.3,.42,material("#a8785b"),0,.21,0);
 for(let i=0;i<8;i++){const leaf=sphere(pot,"plant leaf",.16,M.plant,Math.sin(i*2.4)*.22,.65+(i%3)*.12,Math.cos(i*2.4)*.2,.7,1.9,.55);leaf.rotation.z=Math.sin(i)*.5;}
 // Collision is built from explicit furniture footprints, never inferred from imported mesh names.
 const obstacles=[
  {minX:-6.0,maxX:6.0,minZ:-5.0,maxZ:-4.86},
  {minX:-6.0,maxX:-5.86,minZ:-4.9,maxZ:17.2},
  {minX:5.86,maxX:6.0,minZ:-4.9,maxZ:17.2},
  {minX:-6,maxX:-1.9,minZ:17.12,maxZ:17.36},{minX:1.9,maxX:6,minZ:17.12,maxZ:17.36},
  {minX:-6,maxX:-1.62,minZ:4.56,maxZ:4.73},{minX:1.62,maxX:6,minZ:4.56,maxZ:4.73},
  {minX:-6,maxX:-1.62,minZ:9.06,maxZ:9.23},{minX:1.62,maxX:6,minZ:9.06,maxZ:9.23},
  {minX:-6,maxX:-1.62,minZ:13.46,maxZ:13.63},{minX:1.62,maxX:6,minZ:13.46,maxZ:13.63},
  {minX:-2.9,maxX:1.0,minZ:-2.95,maxZ:-1.8}, // sofa back/seat zone
  {minX:-1.35,maxX:.45,minZ:-.42,maxZ:.58}, // coffee table
  {minX:-5.95,maxX:-3.0,minZ:-1.5,maxZ:-.55}, // media unit
  {minX:4.25,maxX:5.65,minZ:-4.0,maxZ:-3.0}, // bookshelf
  {minX:2.65,maxX:4.85,minZ:2.35,maxZ:3.8}, // dining table
  {minX:-5.85,maxX:-.9,minZ:5.0,maxZ:6.0}, // kitchen counters
  {minX:.7,maxX:1.8,minZ:5.25,maxZ:6.35}, // fridge
  {minX:1.3,maxX:4.0,minZ:6.65,maxZ:7.9}, // island
  {minX:-4.1,maxX:-.6,minZ:9.55,maxZ:13.5}, // bed footprint
  {minX:2.75,maxX:5.2,minZ:10.95,maxZ:12.0}, // wardrobe
  {minX:-4.85,maxX:-2.2,minZ:14.65,maxZ:17.15}, // shower
  {minX:.25,maxX:2.45,minZ:14.7,maxZ:15.75}, // vanity
  {minX:3.75,maxX:4.65,minZ:15.45,maxZ:16.65} // toilet
 ];
 const rectObstacles=obstacles;
 const cameraBlockers=[];scene.traverse(o=>{if(o.userData.miCameraBlocker)cameraBlockers.push(o);});
 const V=(x,z)=>new THREE.Vector3(x,0,z);
 const objects=[
  {name:"الأريكة",mesh:sofa,actions:[{label:"اجلس على الأريكة",kind:"sit"}],seatAnchors:[{position:V(-2.15,-1.98),rotation:0},{position:V(-.15,-1.98),rotation:0}],approachPath:[V(-2.5,1.1),V(-2.65,-.15)],approachAnchor:V(-2.65,-.15)},
  {name:"طاولة القهوة",mesh:coffee,approachAnchor:V(1.4,-.9),actions:[{label:"اشرب القهوة",kind:"coffee"}]},
  {name:"التلفاز",mesh:tv,approachAnchor:V(-2.65,-1.0),actions:[{label:"شاهد التلفاز",kind:"tv"}]},
  {name:"مكتبة الكتب",mesh:shelf,approachAnchor:V(3.8,-3.3),actions:[{label:"اقرأ كتاباً",kind:"read"}]},
  {name:"طاولة الطعام",mesh:dining,actions:[{label:"اجلس وتناول الطعام",kind:"eat"},{label:"اجلس للطعام",kind:"sit"}],seatAnchors:[{position:V(2.4,3.05),rotation:-Math.PI/2},{position:V(5.1,3.05),rotation:Math.PI/2}],approachAnchor:V(1.0,3.05)},
  {name:"المطبخ",mesh:kitchen,approachAnchor:V(0,7.25),actions:[{label:"حضّر الطعام",kind:"cook"},{label:"تناول وجبة",kind:"eat"}]},
  {name:"الثلاجة",mesh:fridgeHit,approachAnchor:V(2.15,5.8),actions:[{label:"افتح الثلاجة",kind:"open"},{label:"خذ شيئاً للأكل",kind:"eat"}]},
  {name:"السرير",mesh:bed,actions:[{label:"نم واسترح",kind:"sleep"},{label:"اجلس على السرير",kind:"sit"}],sleepAnchors:[V(-3.12,11.55),V(-1.58,11.55)],seatAnchors:[{position:V(-3.12,11.55),rotation:0},{position:V(-1.58,11.55),rotation:0}],approachAnchor:V(0,9.55)},
  {name:"خزانة الملابس",mesh:wardrobe,approachAnchor:V(2.0,12.35),actions:[{label:"غيّر ملابسك",kind:"change"}]},
  {name:"الحمّام",mesh:vanity,approachAnchor:V(0,15.15),actions:[{label:"اغسل يديك",kind:"wash"}]},
  {name:"الدش",mesh:shower,approachAnchor:V(-1.5,15.95),actions:[{label:"استحم",kind:"shower"}]},
  {name:"المرحاض",mesh:toilet,approachAnchor:V(2.8,16.0),actions:[{label:"استخدم المرحاض",kind:"toilet"}]},
  {name:"نبات الزينة",mesh:pot,actions:[{label:"اسقِ النبتة",kind:"water"}]}
 ];
 for(const item of objects){if(item.mesh)item.mesh.userData.miInteractable=true;}
 return {objects,obstacles,rectObstacles,cameraBlockers,furnitureLoadPromise:Promise.resolve()};
}

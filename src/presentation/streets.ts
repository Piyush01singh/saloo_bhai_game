import * as THREE from "three";
import { NOORABAD_BUILDINGS } from "../systems/world/noorabad";

// Reuse one illuminated shop texture. The buildings remain solid gameplay colliders.
export function dressStreets(root: THREE.Group): void {
  const shops = new THREE.TextureLoader().load("./bazaar.webp");
  shops.colorSpace = THREE.SRGBColorSpace;
  shops.anisotropy = 4;
  shops.wrapS = THREE.RepeatWrapping;
  const facade = new THREE.MeshBasicMaterial({ map: shops, toneMapped: false });
  const trim = new THREE.MeshStandardMaterial({ color: "#554b41", roughness: 0.85 });
  const cube = new THREE.BoxGeometry();
  const ledgeMatrices: THREE.Matrix4[] = [];
  const tmpObj = new THREE.Object3D();
  function front(x: number, z: number, width: number, height: number, angle: number, offset: number) {
    const geo = new THREE.PlaneGeometry(width, height);
    const uv = geo.getAttribute("uv");
    const count = Math.max(1, Math.round(width / (height * 0.62)));
    for (let i = 0; i < uv.count; i++) uv.setX(i, (offset + count * uv.getX(i)) / 5);
    const row = new THREE.Mesh(geo, facade);
    row.position.set(x, height / 2, z);
    row.rotation.y = angle;
    root.add(row);
    for (const y of [height * .48, height]) {
      tmpObj.position.set(x, y, z);
      tmpObj.rotation.set(0, angle, 0);
      tmpObj.scale.set(width + .1, .12, .4);
      tmpObj.updateMatrix();
      ledgeMatrices.push(tmpObj.matrix.clone());
    }
  }
  for (const {id, bounds: b} of NOORABAD_BUILDINGS) {
    const x = (b.minX + b.maxX) / 2;
    const z = (b.minZ + b.maxZ) / 2;
    const width = b.maxX - b.minX;
    if (id === "b.pharmacy" || id.includes("bazaar_north") || id.startsWith("b.row")) {
      front(x, b.minZ - .05, width, b.maxY, Math.PI, Math.abs(Math.floor(x)) % 5);
      front(x, b.maxZ + .05, width, b.maxY, 0, 3);
      front(b.maxX + .05, z, b.maxZ - b.minZ, b.maxY, Math.PI / 2, 0);
      front(b.minX - .05, z, b.maxZ - b.minZ, b.maxY, -Math.PI / 2, 2);
    } else if (id.includes("bazaar_south")) {
      front(x, b.minZ - .05, width, b.maxY, Math.PI, 1);
    }
  }

  // Batched shopfront trim ledges (1 draw call instead of ~40)
  if (ledgeMatrices.length > 0) {
    const ledges = new THREE.InstancedMesh(cube, trim, ledgeMatrices.length);
    ledgeMatrices.forEach((m, i) => ledges.setMatrixAt(i, m));
    ledges.instanceMatrix.needsUpdate = true;
    root.add(ledges);
  }

  // Black and yellow kerbs, water tanks, rails and luminous marquee bulbs.
  const parts: [number, number, number, number, number, number, string][] = [];
  for (const [start, end, z] of [[5,48,31.15],[13,53,19],[70,111,19],[15,45,-62],[74,111,-62]]) {
    for (let i=start; i<end; i++) parts.push([i+.5,.09,z,1,.18,.24,i%2 ? "#dda739" : "#171d22"]);
  }
  for (let i=0; i<11; i++) parts.push([-4+.66*i,.042,19,.32,.01,2.1,"#adab94"]);
  for (const x of [-11,11]) {
    for (const y of [2,5,8]) for (let j=-2; j<=2; j++) {
      parts.push([x+j*1.2,y,6.1,.95,1.95,.2,"#1d353e"]);
    }
    for (let i=-2;i<=2;i++) parts.push([x+i*1.2+.6,5,6.16,.15,10,.22,"#865445"]);
  }
  const blocks = new THREE.InstancedMesh(cube,new THREE.MeshStandardMaterial(),parts.length);
  const dummy = new THREE.Object3D();
  parts.forEach(([x,y,z,w,h,d,c],i)=>{
    dummy.position.set(x,y,z);
    dummy.scale.set(w,h,d);
    dummy.updateMatrix();
    blocks.setMatrixAt(i,dummy.matrix);
    blocks.setColorAt(i,new THREE.Color(c));
  });
  root.add(blocks);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.074,6,4),
    new THREE.MeshBasicMaterial({color:"#ffca79",toneMapped:false}), 74);
  for (let i=0; i<74; i++) bulbs.setMatrixAt(i,new THREE.Matrix4().makeTranslation(
    -8 + (i % 37)*.445, i<37 ? 4.45 : 4.76,8.55));
  root.add(bulbs);

  const wire = new THREE.LineBasicMaterial({color:"#10131a"});
  for (let i=0; i<3; i++) {
    const points: THREE.Vector3[] = [];
    for (let x=0; x<=150; x++) points.push(new THREE.Vector3(x,6.5+i*.33-Math.abs(Math.sin(x*.1))*(1+i*.1), 19+i*.35));
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),wire));
  }

  // Ground glows suggest diffuse reflections without a second scene render.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,"#fff"); g.addColorStop(.38,"#ffffff64"); g.addColorStop(1,"#ffffff00");
  ctx.fillStyle = g; ctx.fillRect(0,0,128,128);
  const glow = new THREE.CanvasTexture(canvas);
  const plane = new THREE.PlaneGeometry();
  for (const [x,z] of [[0,11],[6,22],[48,22],[82,22],[120,22],[34,-52],[12,-52],[148,22],[62,-18]]) {
    const warm = x !== 48 && x !== 120 && x !== 12;
    const paint = new THREE.MeshBasicMaterial({ map:glow, color:x===0?"#fe421c":warm?"#ffb352":"#7fcce4",
      transparent:true, opacity:.22, blending:THREE.AdditiveBlending, depthWrite:false });
    const spill = new THREE.Mesh(plane,paint);
    spill.rotation.x = -Math.PI/2;
    spill.scale.set(11,16,1);
    spill.position.set(x,.053,z);
    root.add(spill);
    if (x > 0 && z !== -18 && x !== 148) {
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({map:glow,color:paint.color,
        blending:THREE.AdditiveBlending,depthWrite:false,opacity:.6}));
      halo.position.set(x,5.65,z); halo.scale.set(4,4,1); root.add(halo);
    }
  }
}

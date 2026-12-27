// Optional offline build. See CREDITS.md for the inputs and tool versions.
// Facial landmarks are measured in metres on the original bind poses (+Z forward).
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { compactPrimitive, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { Euler, Quaternion, Vector3 } from "three";
import { join } from "node:path";

const models = [
  // Input, output, triangle budget, [eye height, half-spacing, lip height]
  ["man-in-t-shirt", "kabir-hero", 30000, [1.640, 0.034, 1.560]],
  ["business-woman", "meera", 24000, [1.562, 0.033, 1.490]],
  ["mechanic", "raghu", 24000, [1.681, 0.033, 1.611]],
  ["hiker", "commuter", 10500],
  ["female-pilot", "traveller", 10500]
];

function addIdle(doc) {
  const root = doc.getRoot();
  const clip = doc.createAnimation("Idle");
  const keys = Array.from({ length: 33 }, (_, i) => i / 4);
  const times = doc.createAccessor().setType("SCALAR").setArray(new Float32Array(keys)).setBuffer(root.listBuffers()[0]);
  const bone = name => root.listNodes().find(n => n.getName() === name);
  function track(node, angles) {
    const rest = new Quaternion(...node.getRotation());
    const values = keys.flatMap(t => {
      const phase = t * Math.PI / 4;
      const euler = new Euler(...angles(Math.sin(phase * 2), Math.sin(phase)));
      return rest.clone().multiply(new Quaternion().setFromEuler(euler)).toArray();
    });
    const output = doc.createAccessor().setType("VEC4").setArray(new Float32Array(values)).setBuffer(root.listBuffers()[0]);
    const sampler = doc.createAnimationSampler().setInput(times).setOutput(output);
    clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath("rotation").setSampler(sampler));
  }
  // Plant the lower body. Relax both arms in world space before adding breathing.
  for (const [prefix, sign] of [["Left", 1], ["Right", -1]]) {
    function align(name, child, direction) {
      const node = bone(prefix + name);
      const v = new Vector3(...bone(prefix + child).getWorldTranslation()).sub(new Vector3(...node.getWorldTranslation()));
      const parent = new Quaternion(...node.getParentNode().getWorldRotation());
      const delta = new Quaternion().setFromUnitVectors(v.normalize(), direction.normalize());
      node.setRotation(parent.invert().multiply(delta).multiply(new Quaternion(...node.getWorldRotation())).normalize().toArray());
    }
    align("Arm", "ForeArm", new Vector3(0.19 * sign, -1, -0.12));
    align("ForeArm", "Hand", new Vector3(0.06 * sign, -1, 0.34));
    track(bone(prefix + "Arm"), (breath, sway) => [0.018 * breath, 0, 0.025 * sway * sign]);
    track(bone(prefix + "ForeArm"), breath => [-0.02 * breath, 0, 0]);
  }
  track(bone("Spine02"), (breath, sway) => [-0.013 * breath, 0.016 * sway, 0.018 * sway]);
  track(bone("Spine"), breath => [-0.012 * breath, 0, 0]);
  track(bone("Head"), (breath, sway) => [0.019 * breath, -0.075 * sway, -0.023 * sway]);
}

function faceTargets(doc, mesh, prim, [eye, spacing, lip]) {
  const positions = prim.getAttribute("POSITION");
  const names = ["blinkLeft", "blinkRight", "jawOpen"];
  mesh.setWeights([0, 0, 0]);
  for (const [index, name] of names.entries()) {
    const delta = new Float32Array(positions.getCount() * 3);
    for (let i = 0; i < positions.getCount(); i++) {
      const [x, y, z] = positions.getElement(i, []);
      if (z <= 0.015) continue;
      if (index === 2) {
        // A soft jaw hinge pulls the lower lip and chin down and slightly back.
        const weight = Math.exp(-((x / 0.043) ** 2) - (((y - lip + 0.022) / 0.037) ** 2)) *
          Math.max(0, Math.min(1, (lip + 0.004 - y) / 0.011));
        delta[i * 3 + 1] = -0.012 * weight;
        delta[i * 3 + 2] = -0.003 * weight;
      } else {
        // Collapse the textured eye slit vertically, feathering into the brow and cheek.
        const dx = x - (index === 0 ? spacing : -spacing);
        const dy = y - eye;
        const weight = Math.exp(-((dx / 0.019) ** 4) - ((dy / 0.013) ** 4));
        delta[i * 3 + 1] = -(dy + 0.0018) * 0.96 * weight;
      }
    }
    const accessor = doc.createAccessor(name).setType("VEC3").setBuffer(positions.getBuffer()).setArray(delta);
    prim.addTarget(doc.createPrimitiveTarget(name).setAttribute("POSITION", accessor));
  }
}

await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
for (const [source, name, budget, face] of models) {
  const doc = await io.read(join(process.argv[2], source + ".glb"));
  await doc.transform(weld());
  const mesh = doc.getRoot().listMeshes()[0], prim = mesh.listPrimitives()[0];
  const positions = prim.getAttribute("POSITION");
  const locked = new Uint8Array(positions.getCount());
  if (face) {
    for (let i = 0; i < locked.length; i++) {
      const [x, y, z] = positions.getElement(i, []);
      if (z > 0.015 && Math.abs(x) < 0.063 && y > face[2] - 0.022 && y < face[0] + 0.028) locked[i] = 1;
    }
  }
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(prim.getIndices().getArray()), positions.getArray(), 3,
    prim.getAttribute("NORMAL").getArray(), 3, [0.002, 0.002, 0.002], locked, budget * 3, 0.025, []
  );
  prim.getIndices().setArray(indices);
  compactPrimitive(prim);
  if (face) faceTargets(doc, mesh, prim, face);
  addIdle(doc);
  const size = face ? 1024 : 512;
  if (face) await doc.transform(textureCompress({ encoder: sharp, slots: /baseColorTexture/, targetFormat: "jpeg", resize: [1536, 1536], quality: 91 }));
  await doc.transform(prune(), textureCompress({ encoder: sharp, slots: face ? /normalTexture|metallicRoughnessTexture/ : /.*/, targetFormat: "jpeg", resize: [size, size], quality: 86 }),
    meshopt({ encoder: MeshoptEncoder, level: "medium", quantizePosition: 16 }));
  await io.write("public/models/" + name + ".glb", doc);
  console.log(name, indices.length / 3, "triangles");
}

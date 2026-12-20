import * as THREE from "three";
import { models } from "./rentalModels";

// Front elevation corners (TL, TR, BR, BL) measured on a 330 × 250 reference plane.
// UVs sample the original customer assets directly. The sides, roofs and plant are solid geometry.
const types = {
  "STD-S": [7, 6, 7, [50, 36, 211, 44, 210, 245, 54, 234]],
  "STD-M": [9, 7, 6.8, [346, 53, 559, 70, 557, 236, 347, 224]],
  "STD-L": [10, 8, 4.8, [669, 104, 898, 112, 898, 207, 670, 199]],
  "FRZ-S": [7, 6, 6.9, [32, 288, 245, 300, 245, 487, 32, 477]],
  "FRZ-M": [8.6, 7, 7, [348, 295, 549, 303, 549, 490, 348, 483]],
  "FRZ-L": [10, 8, 5.6, [667, 334, 923, 347, 923, 484, 667, 473]],
};

export function warehouseScene(slots, render, outlineColor = 0xd6492b, gateColor = 0x7038a0, gateFloor = 0x9062b5) {
  const scene = new THREE.Scene();
  const loader = new THREE.TextureLoader();
  const faces = new Map();
  const boxes = [];
  const targets = [];
  const cube = new THREE.BoxGeometry();
  const block = (x, y, z, w, h, d, color, angle = 0) => boxes.push([x, y, z, w, h, d, color, angle]);
  scene.add(new THREE.HemisphereLight(0xfffcf4, 0xe2e7ec, 1.76));
  const sun = new THREE.DirectionalLight(0xfff4e5, 2.05);
  sun.position.set(-30, 54, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 130 });
  sun.shadow.normalBias = 0.035;
  sun.shadow.bias = -0.0003;
  scene.add(sun);
  const rowCount = Math.max(3, ...slots.map((s) => (Number.isInteger(s.rowIndex) ? s.rowIndex : 0) + 1));
  const extraRows = rowCount - 3;
  const padDepth = 44 + extraRows * 14;
  const padCenterZ = extraRows * 7;
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(55, 1.3, padDepth),
    new THREE.MeshStandardMaterial({ color: 0xddd9d0 }),
  );
  pad.position.set(0, -0.66, padCenterZ);
  pad.receiveShadow = true;
  scene.add(pad);
  block(0, -1.35, padCenterZ, 54.5, 0.25, padDepth - 0.5, 0x857e73);
  for (let row = 0; row < rowCount; row++) {
    const z = row * 14 - 8;
    for (let x = -23; x < 25; x += 2) block(x, 0.025, z, 1, 0.04, 0.14, 0xfffcf4);
  }
  // One shared entrance on the left perimeter, beside the middle row as in the SVG.
  const gate = new THREE.Vector3(-27.25, 5.4, 2.5);
  const backZ = -21.75;
  const frontZ = 21.75 + extraRows * 14;
  for (const side of [-1, 1]) {
    const curbZ = side === -1 ? backZ : frontZ;
    block(0, 0.15, curbZ, 55, 0.3, 0.45, 0xb8ada1);
    const edge = side === -1 ? -21.5 : 21.5 + extraRows * 14;
    const post = gate.z + side * 3.6;
    const run = Math.abs(edge - post);
    block(gate.x, 0.15, (edge + post) / 2, 0.45, 0.3, run, 0xb8ada1);
    block(-25, 0.04, (edge + post) / 2, 0.14, 0.05, run, 0xefac40);
    block(gate.x, 2.5, post, 0.66, 5, 0.66, gateColor);
    block(gate.x, 0.52, post, 0.82, 1.04, 0.82, 0x36474a);
    block(gate.x, 1.25, post, 0.7, 0.38, 0.7, 0xffbd48);
    block(gate.x, 5.5, post, 0.4, 0.26, 0.4, 0xffc04a);
  }
  block(27.25, 0.15, padCenterZ, 0.45, 0.3, padDepth - 1, 0xb8ada1);
  block(25, 0.04, padCenterZ, 0.14, 0.05, padDepth - 5, 0xefac40);
  block(gate.x, 5, gate.z, 1.5, 0.8, 8.3, gateColor);
  block(gate.x, 4.58, gate.z, 1.1, 0.09, 6.3, 0xfff8cf);
  block(gate.x, -0.14, gate.z, 6.6, 0.4, 6.5, gateFloor);
  for (const side of [-1, 1]) {
    const z = gate.z + side * 1.5;
    block(gate.x, 0.09, z, 3, 0.04, 0.32, 0xffffff);
    const head = new THREE.Mesh(
      new THREE.ConeGeometry(0.82, 1.25, 4),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    head.rotation.z = side * Math.PI / 2;
    head.scale.x = 0.04;
    head.position.set(gate.x - side * 1.9, 0.1, z);
    scene.add(head);
  }
  for (const x of [-26, 26])
    for (const z of [-19, 16]) {
      block(x, 0.85, z, 0.38, 1.7, 0.38, 0xf2a623);
      block(x, 1.15, z, 0.4, 0.4, 0.4, 0x3a3c39);
    }

  function front(code) {
    if (faces.has(code)) return faces.get(code);
    const [w, , h, points] = types[code];
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    const left = Math.floor(points[0] / 330) * 330;
    const top = Math.floor(points[1] / 250) * 250;
    [0, 1, 3, 2].forEach((idx, i) =>
      uv.setXY(i, (points[idx * 2] - left) / 330, 1 - (points[idx * 2 + 1] - top) / 250),
    );
    const texture = loader.load(models[code].image, render);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: texture });
    faces.set(code, [geo, mat]);
    return [geo, mat];
  }

  const fanGeometry = new THREE.CylinderGeometry(0.73, 0.73, 0.18, 28);
  const fanMaterial = new THREE.MeshStandardMaterial({ color: 0x252b32 });
  function fan(x, y, z, side = false) {
    const mesh = new THREE.Mesh(fanGeometry, fanMaterial);
    mesh.position.set(x, y, z);
    if (side) mesh.rotation.z = Math.PI / 2;
    else mesh.rotation.x = Math.PI / 2;
    scene.add(mesh);
    block(x + (side ? 0.12 : 0), y, z + (side ? 0 : 0.12), 0.24, 0.24, 0.24, 0x90979c);
  }

  for (const s of slots) {
    const firstBlock = boxes.length;
    const x = (s.colIndex - 1.5) * 12,
      z = (s.rowIndex - 1) * 14 - 1;
    if (s.empty) {
      block(x, 0.09, z, 9, 0.16, 9, 0xc5d7cc);
      const hit = new THREE.Mesh(cube, fanMaterial);
      hit.scale.set(9, 0.2, 9);
      hit.position.set(x, 0.1, z);
      hit.updateMatrixWorld();
      hit.userData.id = s.unitId;
      targets.push({ firstBlock, endBlock: boxes.length, hit, bounds: [hit],
        anchor: new THREE.Vector3(x, 0.5, z), w: 9, d: 9 });
      continue;
    }
    const [w, d, h] = types[s.model];
    const cold = s.isCold;
    const frame = cold ? 0x9daebd : 0xc9aa81;
    const wall = cold ? 0xd7dee4 : 0xe1ceaf;
    const trim = cold ? 0x2d6397 : 0x524b40;
    block(x, h / 2, z, w, h, d, wall);
    block(x, 0.2, z, w + 0.18, 0.35, d + 0.18, trim);
    for (const side of [-1, 1]) {
      for (let k = 1; k < 9; k++)
        block(x + (side * w) / 2, h / 2, z - d / 2 + (d * k) / 9, 0.09, h - 0.32, 0.1, frame);
      for (const edge of [-1, 1])
        block(x + side * (w / 2 - 0.09), h / 2, z + edge * (d / 2 - 0.09), 0.23, h, 0.23, frame);
    }
    for (let k = 1; k < 10; k++)
      block(x - w / 2 + (w * k) / 10, h / 2, z - d / 2, 0.1, h - 0.32, 0.09, frame);
    const door = new THREE.Mesh(...front(s.model));
    if (s.statusColor) door.material = door.material.clone();
    door.position.set(x, h / 2, z + d / 2 + 0.04);
    scene.add(door);
    if (s.model === "STD-L") {
      for (const side of [-1, 1]) {
        block(x + (side * w) / 4, h + 0.72, z, w * 0.54, 0.24, d + 0.44, 0x525a64, -side * 0.27);
        for (let k = 0; k < 6; k++)
          block(
            x + (side * (k + 0.5) * w) / 12,
            h + 1.57 - (k + 0.5) * 0.23,
            z,
            0.1,
            0.09,
            d + 0.35,
            0x697580,
          );
      }
      for (let k = 0; k < 14; k++) block(x, h + k * 0.1 + 0.05, z, (w * (14 - k)) / 14, 0.105, d, wall);
      for (const side of [-1, 1]) block(x + side * 2, h - 0.12, z + d / 2 + 0.15, 0.7, 0.19, 0.25, 0xffd17e);
    } else {
      block(x, h + 0.1, z, w + 0.18, 0.24, d + 0.22, s.model === "FRZ-L" ? trim : frame);
      block(x, h + 0.24, z, w - 0.1, 0.1, d - 0.1, wall);
      for (let k = 1; k < 10; k++) block(x - w / 2 + (w * k) / 10, h + 0.31, z, 0.09, 0.09, d - 0.14, frame);
    }
    if (s.model === "FRZ-M") {
      block(x + w / 2 + 0.48, h * 0.65, z, 0.94, 2.35, 3.1, 0xc3cbd2);
      fan(x + w / 2 + 0.98, h * 0.65, z, true);
      for (const i of [-1, 1])
        for (const j of [-1, 1]) block(x + (i * w) / 2, h, z + (j * d) / 2, 0.46, 0.48, 0.46, trim);
    }
    if (s.model === "FRZ-L") {
      for (const side of [-1, 1]) block(x + side * 2, h + 0.61, z, 0.16, 0.7, 2.15, frame);
      block(x, h + 1.74, z, 5.35, 1.8, 2.1, 0xb2beca);
      for (const dx of [-1.73, 0, 1.73]) fan(x + dx, h + 1.74, z + 1.08);
    }
    if (s.model === "STD-S" || s.model === "FRZ-S") {
      const side = cold ? -1 : 1;
      block(x + side * w * 0.22, h * 0.48, z + d / 2 + 0.14, 1, 0.2, 0.25, 0x8e9296);
      for (const y of [0.2, 0.8])
        block(x - side * w * 0.32, y * h, z + d / 2 + 0.12, 0.19, 0.72, 0.18, 0x959899);
    }
    // Pick the solid volume, including the raised roof and refrigerator hardware.
    const bounds = [];
    function addBounds(cx, cy, cz, width, height, depth, angle = 0) {
      const mesh = new THREE.Mesh(cube, fanMaterial);
      mesh.scale.set(width, height, depth);
      mesh.position.set(cx, cy, cz);
      mesh.rotation.z = angle;
      mesh.updateMatrixWorld();
      mesh.userData.id = s.unitId;
      bounds.push(mesh);
      return mesh;
    }
    const hit = addBounds(x, h / 2 + 0.15, z, w + 0.16, h + 0.3, d + 0.2);
    if (s.model === "STD-L")
      for (const side of [-1, 1])
        addBounds(x + (side * w) / 4, h + 0.72, z, w * 0.54, 0.35, d + 0.44, -side * 0.27);
    if (s.model === "FRZ-L") addBounds(x, h + 1.74, z, 5.35, 1.85, 2.35);
    if (s.model === "FRZ-M") addBounds(x + w / 2 + 0.48, h * 0.65, z, 1.2, 2.4, 3.1);
    targets.push({ firstBlock, endBlock: boxes.length, door, hit, bounds, anchor: new THREE.Vector3(x, h + 0.6, z), w, d });
  }

  const batch = new THREE.InstancedMesh(
    cube,
    new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    boxes.length,
  );
  const dummy = new THREE.Object3D();
  boxes.forEach(([x, y, z, w, h, d, color, angle], i) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.z = angle;
    dummy.updateMatrix();
    batch.setMatrixAt(i, dummy.matrix);
    batch.setColorAt(i, new THREE.Color(color));
  });
  batch.castShadow = true;
  batch.receiveShadow = true;
  scene.add(batch);
  const outline = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ color: outlineColor }));
  outline.visible = false;
  scene.add(outline);
  const tint = new THREE.Color(), grey = new THREE.Color(0x989898);
  function highlight(id, currentSlots) {
    // Recolour only the instances belonging to changed units, keeping the camera and hit boxes.
    currentSlots.forEach((slot, index) => {
      const target = targets[index];
      const dim = !!slot.dim;
      if (!!target.dim === dim) return;
      target.dim = dim;
      for (let i = target.firstBlock; i < target.endBlock; i++) {
        tint.set(boxes[i][6]);
        if (dim) tint.lerp(grey, 0.8).multiplyScalar(0.56);
        batch.setColorAt(i, tint);
      }
      batch.instanceColor.needsUpdate = true;
      target.door?.material.color.setScalar(dim ? 0.32 : 1);
    });
    const item = targets.find((t, i) => t.hit.userData.id === id && currentSlots[i].highlightModel !== false);
    outline.visible = !!item;
    if (!item) return;
    outline.position.set(item.anchor.x, 0.09, item.anchor.z);
    outline.scale.set(item.w + 1.1, 0.16, item.d + 1.1);
  }
  function dispose() {
    sun.shadow.dispose();
    batch.dispose();
    const resources = new Set([fanGeometry, fanMaterial]);
    for (const [, material] of faces.values()) resources.add(material);
    scene.traverse((o) => {
      if (o.geometry) resources.add(o.geometry);
      if (o.material) resources.add(o.material);
      if (o.material?.map) resources.add(o.material.map);
    });
    resources.forEach((resource) => resource.dispose());
  }
  return { scene, targets, gate, highlight, dispose };
}

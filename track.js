import * as THREE from "three";
import { MTLLoader } from "https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/loaders/MTLLoader.js";
import { OBJLoader } from "https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/loaders/OBJLoader.js";

if (sessionStorage.getItem("red-house-unlocked") !== "true") {
  window.location.replace(new URL("./index.html", import.meta.url).href);
}

const stage = document.querySelector(".track__canvas");
const status = document.querySelector(".track__status");
const dialoguePanel = document.querySelector(".track__dialogue");
const dialogueSpeaker = document.querySelector(".track__dialogue-speaker");
const dialogueText = document.querySelector(".track__dialogue-text");
const dialogueChoices = document.querySelector(".track__dialogue-choices");
const dialogueContinue = document.querySelector(".track__dialogue-continue");
const trackAssetPath = new URL("./assets/Git-transfer-assets/", import.meta.url).href;
const assetPath = new URL("./assets/", import.meta.url).href;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.Fog(0x000000, 27, 105);

const camera = new THREE.PerspectiveCamera(66, 1, 0.1, 1500);
camera.up.set(0, 1, 0);
camera.rotation.order = "YXZ";

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
stage.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xb9c2c8, 0x201c1a, 1.8));
const sunlight = new THREE.DirectionalLight(0xffe6c1, 2);
sunlight.position.set(-80, 140, 65);
scene.add(sunlight);

const worldUp = new THREE.Vector3(0, 1, 0);
const cameraMarkerBounds = new THREE.Box3();
const billboards = [];
const racingHorses = [];
const focusTargets = [];
const focusRaycaster = new THREE.Raycaster();
const focusReticle = new THREE.Vector2(0, 0);
const animationClock = new THREE.Clock();
let ready = false;
let initialYaw = 0;
let initialPitch = 0;
let hoveredFocusTarget = null;
let hoverStartedAt = null;
let cameraFocus = null;
let firstCharacterId = null;
let firstAnswer = null;
let secondCharacterId = null;
let dialogueTypingTimer = null;
let cameraReturnPose = null;
let afterCameraReturn = null;
const viewHalfRange = THREE.MathUtils.degToRad(62.5);
const characters = {
  lady: {
    name: "Lady",
    opening: "What a wonderful afternoon. I've been coming here for years, you know. There's something rather special about this place. Do you think it will last?",
    choices: [
      { answer: "yes", label: "Yes, I think it will.", reply: "Glad to hear people share the same opinion as me." },
      { answer: "no", label: "No, I don't think it'll last.", reply: "You are probably right, but only time will tell." }
    ]
  },
  gentleman: {
    name: "Gentleman",
    opening: "Oh hello, are you enjoying the races?",
    choices: [
      { answer: "yes", label: "Yes, I'm enjoying the races.", reply: "Interesting. It's just that I think there is certainly more profit to be made with this land." },
      { answer: "no", label: "No, not really.", reply: "I heard that a lot today. I'll have words with the higher-ups to get this place shut down for good." }
    ]
  },
  nostalgia: {
    name: "Nostalgia",
    opening: "Oh, isn't it a lovely day! Just look at the crowds! There's something magical about Hurst Park. I do hope it'll always be this way!",
    choices: [
      { answer: "yes", label: "I agree; the community keeps bringing me here.", reply: "It really is the community that makes this place so special." },
      { answer: "no", label: "It's lovely, but I don't think it'll last.", reply: "It's a shame this place may close, but nothing can make me forget what it meant to our community." }
    ]
  }
};
const outcomes = {
  open: "The track stays open and remains an active part of the community.",
  fading: "The track stays open, but the excitement around it begins to fade.",
  closed: "The track shuts down.",
  memories: "The track shuts down, but its memories remain."
};
const secondConversations = {
  gentleman: {
    yes: {
      nostalgia: ["Oh gosh! I overheard what he just said. I think with enough praise for the track we could see it remain.", "open"],
      lady: ["I'm glad to hear you love the races. I couldn't imagine losing this track, but he does raise a good point.", "fading"]
    },
    no: {
      nostalgia: ["I love coming to see the races. I would hate for it to be shut down, but I'm not sure there is much we can do anymore to keep this place alive.", "closed"],
      lady: ["Oh, you've been speaking with that gentleman, haven't you? I heard him talking about development. Goodness, what would become of this place if people like him had their way? Surely there's more to life than money!", "memories"]
    }
  },
  lady: {
    yes: {
      nostalgia: ["Ah, you've spoken with her! She knows this place so well. It really is wonderful to think of all the memories made here. I hope there'll be many more to come!", "open"],
      gentleman: ["People sure do love this place and although it probably won't get shut down, I think people are making the wrong decision for the future.", "fading"]
    },
    no: {
      nostalgia: ["Ah, you've spoken with her! She knows this place so well. It really is wonderful to think of all the memories made here. I hope there'll be many more to come!", "memories"],
      gentleman: ["I'm glad to hear you think this place is dying. I think the profit that can be made definitely outweighs a historic landmark which won't serve any purpose.", "closed"]
    }
  },
  nostalgia: {
    yes: {
      gentleman: ["I love both of your optimism, but realistically I can't see this place lasting.", "fading"],
      lady: ["Everyone being on the same page about this track gives me hope for its future.", "open"]
    },
    no: {
      gentleman: ["Ah, I couldn't help but overhear your conversation. Quite an optimistic young lady, isn't she? But optimism doesn't pay the bills! One must consider what is best for the future.", "fading"],
      lady: ["It's a shame this place may close in the future, but nothing can make me forget what it meant to our community.", "memories"]
    }
  }
};

function makeTexture(colors, seed, repeat) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create track material textures.");
  const image = context.createImageData(size, size);
  let state = seed;

  for (let index = 0; index < image.data.length; index += 4) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const noise = ((state >>> 24) / 255 - 0.5) * 24;
    image.data[index] = Math.max(0, Math.min(255, colors[0] + noise));
    image.data[index + 1] = Math.max(0, Math.min(255, colors[1] + noise));
    image.data[index + 2] = Math.max(0, Math.min(255, colors[2] + noise));
    image.data[index + 3] = 255;
  }

  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function prepareTrackMaterials(materials) {
  const dirt = materials["Material.001"];
  const grass = materials["Material.002"];
  if (!dirt || !grass) {
    throw new Error("The track materials are missing their dirt or grass definition.");
  }

  dirt.map = makeTexture([110, 75, 47], 913, 60);
  dirt.needsUpdate = true;
  grass.map = makeTexture([62, 103, 55], 2718, 60);
  grass.side = THREE.DoubleSide;
  grass.needsUpdate = true;
}

function prepareStandMaterials(stand) {
  stand.traverse((child) => {
    if (!child.isMesh) return;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach((material) => {
      material.side = THREE.DoubleSide;
      material.wireframe = false;
      material.needsUpdate = true;
    });
  });
}

async function fetchText(url, label) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${label} (${response.status}).`);
  return response.text();
}

async function loadTrackModel() {
  const [fieldText, fieldMaterialText, standText, standMaterialText, markerText] = await Promise.all([
    fetchText(new URL("Grass-field.obj", trackAssetPath), "Grass-field.obj"),
    fetchText(new URL("Grass-field.mtl", trackAssetPath), "Grass-field.mtl"),
    fetchText(new URL("Horse-stand-new.obj", assetPath), "Horse-stand-new.obj"),
    fetchText(new URL("Horse-stand-new.mtl", assetPath), "Horse-stand-new.mtl"),
    fetchText(new URL("Stand-pov.obj", trackAssetPath), "Stand-pov.obj")
  ]);
  const fieldMaterials = new MTLLoader().parse(fieldMaterialText, trackAssetPath);
  const standMaterials = new MTLLoader().parse(standMaterialText, assetPath);
  fieldMaterials.preload();
  standMaterials.preload();
  prepareTrackMaterials(fieldMaterials.materials);
  const field = new OBJLoader().setMaterials(fieldMaterials).parse(fieldText);
  const stand = new OBJLoader().setMaterials(standMaterials).parse(standText);
  const cameraMarker = new OBJLoader().parse(markerText).getObjectByName("Cone");
  if (!cameraMarker?.isMesh) {
    throw new Error('Stand-pov.obj is missing its "Cone" camera-direction marker.');
  }
  cameraMarker.visible = false;
  stand.add(cameraMarker);
  prepareStandMaterials(stand);

  const standBounds = new THREE.Box3().setFromObject(stand);
  const fieldBounds = new THREE.Box3().setFromObject(field);
  let grassPlane = null;
  field.traverse((child) => {
    if (!child.isMesh) return;
    const childMaterials = Array.isArray(child.material) ? child.material : [child.material];
    if (childMaterials.some((material) => material.name === "Material.002")) grassPlane = child;
  });
  if (!grassPlane) throw new Error('Grass-field.obj is missing its "Material.002" grass plane.');
  const fieldClearance = Math.max(
    0,
    fieldBounds.max.y - standBounds.min.y + 1
  );
  field.position.y = -fieldClearance;

  const model = new THREE.Group();
  model.name = "Race track";
  model.add(field, stand);
  scene.add(model);
  model.updateMatrixWorld(true);
  model.userData.grassSurfaceY = new THREE.Box3().setFromObject(grassPlane).max.y;
  return model;
}

async function loadReference() {
  const referenceText = await fetchText(
    new URL("Horse-race-char-ref.obj", assetPath),
    "Horse-race-char-ref.obj"
  );
  return new OBJLoader().parse(referenceText);
}

function findMarker(root, name) {
  let marker = null;
  root.traverse((child) => {
    if (child.name === name) marker = child;
  });
  if (!marker) throw new Error(`The racecourse reference is missing "${name}".`);
  return marker;
}

function getMarkerEnd(marker, y, isUpperEnd) {
  const positions = [];
  marker.traverse((child) => {
    if (!child.isMesh) return;
    const vertices = child.geometry.getAttribute("position");
    if (!vertices) return;
    for (let index = 0; index < vertices.count; index += 1) {
      const vertex = new THREE.Vector3(
        vertices.getX(index),
        vertices.getY(index),
        vertices.getZ(index)
      ).applyMatrix4(child.matrixWorld);
      if (isUpperEnd ? vertex.y >= y - 0.02 : vertex.y <= y + 0.02) {
        positions.push(vertex);
      }
    }
  });
  if (positions.length === 0) throw new Error("The camera direction marker has no usable geometry.");
  return positions.reduce((center, point) => center.add(point), new THREE.Vector3())
    .multiplyScalar(1 / positions.length);
}

function markerBounds(marker) {
  return new THREE.Box3().setFromObject(marker);
}

function addBillboardAt(position, texture, height, shouldHop = false) {
  const material = texture.userData.billboardMaterial;
  const width = height * texture.image.width / texture.image.height;
  const billboard = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  billboard.position.copy(position);
  billboard.position.y += height / 2;
  if (shouldHop) {
    billboard.userData.hop = {
      baseY: billboard.position.y,
      amplitude: 0.04 + Math.random() * 0.06,
      speed: 2.5 + Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2
    };
  }
  billboard.rotation.y = camera.rotation.y;
  billboard.renderOrder = 2;
  billboards.push(billboard);
  scene.add(billboard);
  return billboard;
}

function addBillboard(marker, texture, height, shouldHop = false) {
  const bounds = markerBounds(marker);
  const center = bounds.getCenter(new THREE.Vector3());
  return addBillboardAt(
    new THREE.Vector3(center.x, bounds.min.y, center.z),
    texture,
    height,
    shouldHop
  );
}

async function loadCharacterTextures() {
  const loader = new THREE.TextureLoader();
  const [standing, jumping, lady, topHatMan, largeHatLady] = await Promise.all([
    loader.loadAsync(new URL("./images/Stand-man.png", import.meta.url).href),
    loader.loadAsync(new URL("./images/Jump-man.png", import.meta.url).href),
    loader.loadAsync(new URL("./images/lady.png", import.meta.url).href),
    loader.loadAsync(new URL("./images/Top-hat-man.png", import.meta.url).href),
    loader.loadAsync(new URL("./images/Large-hat-lady.png", import.meta.url).href)
  ]);
  [standing, jumping, lady, topHatMan, largeHatLady].forEach((texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
  });
  return {
    standing,
    jumping,
    people: [
      { id: "lady", texture: lady },
      { id: "gentleman", texture: topHatMan },
      { id: "nostalgia", texture: largeHatLady }
    ]
  };
}

async function loadRacingHorseFrames() {
  const horses = [
    {
      lane: "Plane.005",
      files: [
        "./images/Red - Horse/Horse-R-1_0011_Layer-1.png",
        "./images/Red - Horse/Horse-R-1_0010_Horse-R-2.png",
        "./images/Red - Horse/Horse-R-1_0009_Horse-R-3.png"
      ]
    },
    {
      lane: "Plane.006",
      files: [
        "./images/Orange - Horse/Horse-R-1_0008_Horse-O-1.png",
        "./images/Orange - Horse/Horse-R-1_0007_Horse-O-2.png",
        "./images/Orange - Horse/Horse-R-1_0006_Horse-O-3.png"
      ]
    },
    {
      lane: "Plane.008",
      files: [
        "./images/White - Horse/Horse-R-1_0005_Horse-W-1.png",
        "./images/White - Horse/Horse-R-1_0004_Horse-W-2.png",
        "./images/White - Horse/Horse-R-1_0003_Horse-W-3.png"
      ]
    },
    {
      lane: "Plane.007",
      files: [
        "./images/Green Horse/Horse-R-1_0002_Horse-G-1.png",
        "./images/Green Horse/Horse-R-1_0001_Horse-G-2.png",
        "./images/Green Horse/Horse-R-1_0000_Horse-G-3.png"
      ]
    }
  ];
  const loader = new THREE.TextureLoader();

  return Promise.all(horses.map(async ({ lane, files }) => {
    const frames = await Promise.all(files.map((file) => (
      loader.loadAsync(new URL(file, import.meta.url).href)
    )));
    frames.forEach((frame) => {
      frame.colorSpace = THREE.SRGBColorSpace;
    });
    return { lane, frames };
  }));
}

function getLanePath(reference, laneName, groundY) {
  const meshes = new Set();
  reference.traverse((child) => {
    if (child.name !== laneName) return;
    child.traverse((part) => {
      if (part.isMesh) meshes.add(part);
    });
  });

  const points = [];
  meshes.forEach((mesh) => {
    const positions = mesh.geometry.getAttribute("position");
    if (!positions) return;
    for (let index = 0; index < positions.count; index += 1) {
      points.push(new THREE.Vector3(
        positions.getX(index),
        positions.getY(index),
        positions.getZ(index)
      ).applyMatrix4(mesh.matrixWorld));
    }
  });
  if (points.length === 0) {
    throw new Error(`The racecourse reference is missing lane tube "${laneName}".`);
  }

  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const startPoints = points.filter((point) => point.x <= minX + 0.5);
  const endPoints = points.filter((point) => point.x >= maxX - 0.5);
  if (startPoints.length === 0 || endPoints.length === 0 || maxX - minX < 1) {
    throw new Error(`The racecourse lane tube "${laneName}" has no usable endpoints.`);
  }

  const average = (endpoints) => endpoints
    .reduce((center, point) => center.add(point), new THREE.Vector3())
    .multiplyScalar(1 / endpoints.length);
  const start = average(startPoints);
  const end = average(endPoints);
  start.y = groundY + 0.08;
  end.y = groundY + 0.08;
  return { start, end };
}

function addRacingHorses(reference, horseFrames, groundY) {
  horseFrames.forEach(({ lane, frames }) => {
    const path = getLanePath(reference, lane, groundY);
    const height = 4.5;
    const width = height * frames[0].image.width / frames[0].image.height;
    const material = new THREE.MeshBasicMaterial({
      map: frames[0],
      transparent: true,
      alphaTest: 0.01,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false
    });
    const billboard = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      material
    );
    const progress = 0.28 + Math.random() * 0.22;
    const start = path.start.clone().lerp(path.end, progress);
    billboard.position.set(start.x, start.y + height / 2, start.z);
    billboard.rotation.y = Math.atan2(
      camera.position.x - billboard.position.x,
      camera.position.z - billboard.position.z
    );
    billboard.renderOrder = 1;
    scene.add(billboard);

    racingHorses.push({
      billboard,
      frames,
      frameIndex: 0,
      material,
      path,
      progress,
      speed: 1 / (32 + Math.random() * 14),
      height,
      lastUpdatedAt: animationClock.getElapsedTime(),
      hiddenUntil: null
    });
  });
}

async function addReferenceBillboards(reference, trackModel) {
  reference.updateMatrixWorld(true);
  const cameraMarker = findMarker(reference, "Cone.027");
  cameraMarkerBounds.copy(markerBounds(cameraMarker));
  const lowerEnd = getMarkerEnd(cameraMarker, cameraMarkerBounds.min.y, false);
  const upperEnd = getMarkerEnd(cameraMarker, cameraMarkerBounds.max.y, true);
  const direction = upperEnd.sub(lowerEnd).normalize();
  if (direction.lengthSq() === 0) throw new Error("The camera direction marker is invalid.");
  camera.position.copy(lowerEnd).addScaledVector(direction, 1.5);
  camera.position.y += 1.3;
  // The marker points back toward the viewer, so the camera looks along its reverse.
  const viewDirection = direction.negate();
  camera.position.addScaledVector(viewDirection, 1.2);
  const leftOfView = new THREE.Vector3()
    .crossVectors(worldUp, viewDirection)
    .normalize();
  camera.position.addScaledVector(leftOfView, 1.8);
  camera.rotation.set(
    Math.asin(THREE.MathUtils.clamp(viewDirection.y, -1, 1)),
    Math.atan2(-viewDirection.x, -viewDirection.z) - Math.PI / 2,
    0
  );
  initialYaw = camera.rotation.y;
  initialPitch = camera.rotation.x;

  const [textures, horseFrames] = await Promise.all([
    loadCharacterTextures(),
    loadRacingHorseFrames()
  ]);
  [textures.standing, textures.jumping, ...textures.people.map(({ texture }) => texture)].forEach((texture) => {
    texture.userData.billboardMaterial = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.01,
      depthWrite: false
    });
  });

  const cones = [];
  const spheres = [];
  reference.traverse((child) => {
    if (/^Cone(?:\.\d+)?$/.test(child.name) && child.name !== "Cone.027") cones.push(child);
    if (/^Sphere(?:\.\d+)?$/.test(child.name)) spheres.push(child);
  });
  if (cones.length === 0 || spheres.length === 0) {
    throw new Error("The racecourse reference does not contain its character markers.");
  }

  if (spheres.length !== textures.people.length) {
    throw new Error(`Expected ${textures.people.length} named character markers, found ${spheres.length}.`);
  }
  textures.people.forEach((person, index) => {
    const billboard = addBillboard(spheres[index], person.texture, 1.8);
    if (!billboard) return;
    billboard.userData.characterId = person.id;
    billboard.renderOrder = 10;
    focusTargets.push(billboard);
  });

  cones.forEach((cone, index) => {
    const texture = index % 2 === 0 ? textures.standing : textures.jumping;
    addBillboard(cone, texture, 1.8, texture === textures.jumping);
  });
  const occupiedMarkers = addLadyCrowd(spheres, cones, textures);
  addMiddleCrowd(cones, spheres, textures, occupiedMarkers)
    .forEach((cone) => occupiedMarkers.add(cone));
  addRowCrowd(cones, spheres, textures, occupiedMarkers);
  addMarkedLineCrowd(trackModel, textures);
  addRacingHorses(reference, horseFrames, trackModel.userData.grassSurfaceY);
}

function addLadyCrowd(spheres, cones, textures) {
  const claimedMarkers = new Set();
  const right = new THREE.Vector3(Math.cos(initialYaw), 0, -Math.sin(initialYaw));
  spheres.forEach((sphere, index) => {
    const bounds = markerBounds(sphere);
    const ladyCenter = bounds.getCenter(new THREE.Vector3());
    const nearbyCones = cones.map((cone) => {
    const coneBounds = markerBounds(cone);
    const center = coneBounds.getCenter(new THREE.Vector3());
    return {
      cone,
      bounds: coneBounds,
      center,
      distance: Math.hypot(center.x - ladyCenter.x, center.z - ladyCenter.z)
    };
    })
    .filter(({ cone }) => !claimedMarkers.has(cone))
    .sort((first, second) => first.distance - second.distance)
    .slice(0, 6);

    nearbyCones.forEach(({ cone, bounds: coneBounds, center }, personIndex) => {
    const texture = (index + personIndex) % 2 === 0 ? textures.standing : textures.jumping;
    const sideOffset = (personIndex % 2 === 0 ? -1 : 1)
      * (0.9 + Math.floor(personIndex / 2) * 0.65);
    const billboard = addBillboardAt(
        new THREE.Vector3(
        center.x + right.x * sideOffset,
        coneBounds.min.y,
        center.z + right.z * sideOffset
        ),
        texture,
        1.8,
        texture === textures.jumping
      );
    if (billboard) claimedMarkers.add(cone);
    });
  });
  return claimedMarkers;
}

function addMiddleCrowd(cones, spheres, textures, occupiedMarkers) {
  const forward = new THREE.Vector3(-Math.sin(initialYaw), 0, -Math.cos(initialYaw));
  const right = new THREE.Vector3(Math.cos(initialYaw), 0, -Math.sin(initialYaw));
  const ladyPositions = spheres.map((sphere) => {
    const bounds = markerBounds(sphere);
    const center = bounds.getCenter(new THREE.Vector3());
    return new THREE.Vector3(center.x, bounds.min.y, center.z);
  });
  const centralCones = cones.map((cone) => {
    const bounds = markerBounds(cone);
    const center = bounds.getCenter(new THREE.Vector3());
    const offset = new THREE.Vector3(
      center.x - camera.position.x,
      0,
      center.z - camera.position.z
    );
    const depth = offset.dot(forward);
    return {
      cone,
      bounds,
      center,
      depth,
      centerRatio: Math.abs(offset.dot(right)) / Math.max(depth, 1)
    };
  })
    .filter(({ cone, center, depth }) => (
      depth > 0
      && !occupiedMarkers.has(cone)
      && ladyPositions.every((lady) => (
        Math.hypot(center.x - lady.x, center.z - lady.z) > 2.2
      ))
    ))
    .sort((first, second) => first.centerRatio - second.centerRatio)
    .slice(0, 12);

  const addedMarkers = new Set();
  centralCones.forEach(({ cone, bounds, center }, index) => {
    const side = index % 2 === 0 ? -1 : 1;
    const texture = index % 2 === 0 ? textures.jumping : textures.standing;
    const billboard = addBillboardAt(
      new THREE.Vector3(
        center.x + right.x * side * 1.1,
        bounds.min.y,
        center.z + right.z * side * 1.1
      ),
      texture,
      1.8,
      texture === textures.jumping
    );
    if (billboard) addedMarkers.add(cone);
  });
  return addedMarkers;
}

function addMarkedLineCrowd(trackModel, textures) {
  const marks = [
    [0.19, 0.65],
    [0.21, 0.67],
    [0.23, 0.69],
    [0.245, 0.62],
    [0.28, 0.62],
    [0.32, 0.63],
    [0.44, 0.65],
    [0.50, 0.64],
    [0.61, 0.67]
  ];
  camera.updateMatrixWorld(true);
  trackModel.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster();

  marks.forEach(([x, y], index) => {
    raycaster.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), camera);
    const surface = raycaster.intersectObject(trackModel, true).find(({ face, object }) => {
      if (!face) return false;
      const normal = face.normal.clone().transformDirection(object.matrixWorld);
      return Math.abs(normal.y) > 0.6;
    });
    if (!surface) {
      throw new Error(`Could not find a stand surface for marked crowd position ${index + 1}.`);
    }

    const texture = index % 2 === 0 ? textures.standing : textures.jumping;
    addBillboardAt(
      surface.point,
      texture,
      1.8,
      texture === textures.jumping
    );
  });
}

function addRowCrowd(cones, spheres, textures, claimedMarkers) {
  const ladyPositions = spheres.map((sphere) => {
    const bounds = markerBounds(sphere);
    const center = bounds.getCenter(new THREE.Vector3());
    return new THREE.Vector3(center.x, bounds.min.y, center.z);
  });
  cones.forEach((cone, index) => {
    if (index % 2 !== 0 || claimedMarkers.has(cone)) return;
    const bounds = markerBounds(cone);
    const center = bounds.getCenter(new THREE.Vector3());
    const position = new THREE.Vector3(center.x, bounds.min.y, center.z);
    if (ladyPositions.some((lady) => (
      Math.hypot(position.x - lady.x, position.z - lady.z) <= 2.2
    ))) return;
    const side = index % 4 === 0 ? -1 : 1;
    const texture = index % 4 === 0 ? textures.jumping : textures.standing;
    addBillboardAt(
      new THREE.Vector3(position.x, position.y, position.z + side * 0.7),
      texture,
      1.8,
      texture === textures.jumping
    );
  });
}

function updateRacingHorse(horse, time) {
  const frameIndex = Math.floor(time / 0.12) % horse.frames.length;
  if (frameIndex !== horse.frameIndex) {
    horse.material.map = horse.frames[frameIndex];
    horse.frameIndex = frameIndex;
  }

  if (horse.hiddenUntil !== null) {
    if (time < horse.hiddenUntil) return;
    horse.hiddenUntil = null;
    horse.progress = 1;
    horse.lastUpdatedAt = time;
    horse.billboard.visible = true;
  }

  horse.progress -= (time - horse.lastUpdatedAt) * horse.speed;
  horse.lastUpdatedAt = time;
  if (horse.progress <= 0) {
    horse.progress = 0;
    horse.billboard.visible = false;
    horse.hiddenUntil = time + 15;
    return;
  }

  horse.billboard.position.set(
    THREE.MathUtils.lerp(horse.path.start.x, horse.path.end.x, horse.progress),
    horse.path.start.y + horse.height / 2,
    THREE.MathUtils.lerp(horse.path.start.z, horse.path.end.z, horse.progress)
  );
  horse.billboard.rotation.y = Math.atan2(
    camera.position.x - horse.billboard.position.x,
    camera.position.z - horse.billboard.position.z
  );
}

function resize() {
  const width = Math.max(window.innerWidth, 1);
  const height = Math.max(window.innerHeight, 1);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function rotateCamera(deltaX, deltaY) {
  if (cameraFocus || !dialoguePanel.hidden) return;
  camera.rotation.y = THREE.MathUtils.clamp(
    camera.rotation.y - deltaX * 0.002,
    initialYaw - viewHalfRange,
    initialYaw + viewHalfRange
  );
  camera.rotation.x = THREE.MathUtils.clamp(
    camera.rotation.x - deltaY * 0.002,
    Math.max(-Math.PI / 2 + 0.05, initialPitch - viewHalfRange),
    Math.min(Math.PI / 2 - 0.05, initialPitch + viewHalfRange)
  );
}

function beginCameraFocus(intersection, time) {
  const originalPosition = camera.position.clone();
  const originalQuaternion = camera.quaternion.clone();
  const viewDirection = camera.getWorldDirection(new THREE.Vector3());
  const travelDistance = Math.max(0, intersection.distance - 1.8);
  cameraReturnPose = {
    position: originalPosition.clone(),
    quaternion: originalQuaternion.clone()
  };

  cameraFocus = {
    originalPosition,
    originalQuaternion,
    startPosition: originalPosition.clone(),
    endPosition: originalPosition.clone().addScaledVector(viewDirection, travelDistance),
    startQuaternion: originalQuaternion.clone(),
    endQuaternion: originalQuaternion.clone(),
    target: intersection.object,
    startedAt: time,
    returning: false
  };
  hoveredFocusTarget = null;
  hoverStartedAt = null;
}

function restoreCameraPosition(time, onComplete) {
  if (!cameraReturnPose) {
    onComplete?.();
    return;
  }
  cameraFocus = {
    startPosition: camera.position.clone(),
    endPosition: cameraReturnPose.position.clone(),
    startQuaternion: camera.quaternion.clone(),
    endQuaternion: cameraReturnPose.quaternion.clone(),
    startedAt: time,
    returning: true
  };
  afterCameraReturn = onComplete ?? null;
}

function typeDialogue(text, onComplete) {
  if (dialogueTypingTimer !== null) window.clearInterval(dialogueTypingTimer);
  dialogueText.textContent = "";
  let index = 0;
  dialogueTypingTimer = window.setInterval(() => {
    index += 1;
    dialogueText.textContent = text.slice(0, index);
    if (index >= text.length) {
      window.clearInterval(dialogueTypingTimer);
      dialogueTypingTimer = null;
      onComplete?.();
    }
  }, 24);
}

function showChoices(choices, onChoose) {
  dialogueChoices.replaceChildren();
  choices.forEach(({ answer, label }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.dataset.answer = answer;
    dialogueChoices.appendChild(button);
  });
  dialogueChoices.hidden = false;
  dialogueChoices.dataset.action = onChoose;
  dialogueChoices.querySelector("button")?.focus();
}

function showContinue(label, action) {
  dialogueContinue.textContent = label;
  dialogueContinue.dataset.action = action;
  dialogueContinue.hidden = false;
  dialogueContinue.focus();
}

function startCharacterConversation(characterId) {
  const character = characters[characterId];
  if (!character) throw new Error(`No dialogue is defined for character "${characterId}".`);
  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
  dialoguePanel.hidden = false;
  dialogueSpeaker.textContent = character.name;
  dialogueChoices.hidden = true;
  dialogueContinue.hidden = true;

  if (firstCharacterId === null) {
    firstCharacterId = characterId;
    typeDialogue(character.opening, () => showChoices(character.choices, "first-answer"));
    return;
  }

  if (characterId === firstCharacterId) {
    throw new Error("The second conversation must be with a different character.");
  }
  secondCharacterId = characterId;
  const conversation = secondConversations[firstCharacterId]?.[firstAnswer]?.[secondCharacterId];
  if (!conversation) {
    throw new Error(`No second-conversation branch for ${firstCharacterId}, ${firstAnswer}, ${secondCharacterId}.`);
  }
  typeDialogue(conversation[0], () => showContinue("See what happens to the track", "show-outcome"));
}

function continueToSecondCharacter() {
  dialoguePanel.hidden = true;
  dialogueChoices.hidden = true;
  dialogueContinue.hidden = true;
  restoreCameraPosition(animationClock.getElapsedTime());
}

dialogueChoices.addEventListener("click", (event) => {
  const choice = event.target.closest("button[data-answer]");
  if (!choice || dialogueChoices.dataset.action !== "first-answer") return;
  firstAnswer = choice.dataset.answer;
  dialogueChoices.hidden = true;
  const response = characters[firstCharacterId].choices.find(({ answer }) => answer === firstAnswer);
  typeDialogue(response.reply, () => showContinue("Speak to one more person", "second-person"));
});

dialogueContinue.addEventListener("click", () => {
  if (dialogueContinue.dataset.action === "second-person") {
    continueToSecondCharacter();
    return;
  }
  if (dialogueContinue.dataset.action !== "show-outcome") return;
  const result = secondConversations[firstCharacterId]?.[firstAnswer]?.[secondCharacterId]?.[1];
  if (!Object.hasOwn(outcomes, result)) {
    throw new Error(`No track outcome is defined for ${firstCharacterId}, ${firstAnswer}, ${secondCharacterId}.`);
  }
  const outcomeUrl = new URL(`./outcome.html?result=${encodeURIComponent(result)}`, import.meta.url).href;
  dialoguePanel.hidden = true;
  dialogueContinue.hidden = true;
  restoreCameraPosition(animationClock.getElapsedTime(), () => {
    window.location.href = outcomeUrl;
  });
});

function updateCameraFocus(time) {
  if (cameraFocus) {
    const progress = Math.min((time - cameraFocus.startedAt) / 0.7, 1);
    const eased = progress * progress * (3 - 2 * progress);
    camera.position.lerpVectors(
      cameraFocus.startPosition,
      cameraFocus.endPosition,
      eased
    );
    camera.quaternion.slerpQuaternions(
      cameraFocus.startQuaternion,
      cameraFocus.endQuaternion,
      eased
    );
    if (progress === 1 && cameraFocus.returning) {
      cameraFocus = null;
      cameraReturnPose = null;
      const onComplete = afterCameraReturn;
      afterCameraReturn = null;
      onComplete?.();
    } else if (progress === 1) {
      const focusedCharacterId = cameraFocus.target.userData.characterId;
      cameraFocus = null;
      startCharacterConversation(focusedCharacterId);
    }
    return;
  }

  if (dialoguePanel && !dialoguePanel.hidden) return;
  if (focusTargets.length === 0) return;
  camera.updateMatrixWorld(true);
  focusTargets.forEach((target) => target.updateMatrixWorld(true));
  focusRaycaster.setFromCamera(focusReticle, camera);
  const intersection = focusRaycaster.intersectObjects(focusTargets, false)[0];
  const target = intersection?.object ?? null;
  if (target && target.userData.characterId === firstCharacterId) {
    hoveredFocusTarget = null;
    hoverStartedAt = null;
    return;
  }

  if (target !== hoveredFocusTarget) {
    hoveredFocusTarget = target;
    hoverStartedAt = target ? time : null;
  }
  if (!intersection || hoverStartedAt === null || time - hoverStartedAt < 3) return;

  beginCameraFocus(intersection, time);
}

function lockPointerToReticle() {
  if (!ready || document.pointerLockElement === renderer.domElement) return;

  const showError = (error) => {
    console.error("Could not lock the mouse to the track view.", error);
    status.textContent = "Mouse lock failed. Click the scene or press B to try again.";
    status.classList.add("is-error");
  };

  try {
    const request = renderer.domElement.requestPointerLock();
    if (request && typeof request.catch === "function") request.catch(showError);
  } catch (error) {
    showError(error);
  }
}

renderer.domElement.addEventListener("pointerdown", () => {
  lockPointerToReticle();
});

renderer.domElement.addEventListener("pointermove", (event) => {
  if (ready && document.pointerLockElement === renderer.domElement) {
    rotateCamera(event.movementX, event.movementY);
  }
});

document.addEventListener("pointerlockchange", () => {
  if (!ready) return;
  status.classList.remove("is-error");
  status.textContent = document.pointerLockElement === renderer.domElement
    ? "Mouse locked to the white dot. Press B to free it."
    : "Mouse free. Click the scene or press B to lock it to the white dot.";
});

document.addEventListener("keydown", (event) => {
  if (!ready || event.repeat) return;
  if (event.key.toLowerCase() === "q" && cameraFocus) {
    event.preventDefault();
    restoreCameraPosition(animationClock.getElapsedTime());
    return;
  }
  if (event.key.toLowerCase() !== "b") return;
  event.preventDefault();
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock();
  } else {
    lockPointerToReticle();
  }
});

document.addEventListener("pointerlockerror", () => {
  console.error("The browser could not lock the mouse to the track view.");
  status.textContent = "Mouse lock failed. Click the scene or press B to try again.";
  status.classList.add("is-error");
});
window.addEventListener("resize", resize);
resize();

renderer.setAnimationLoop(() => {
  const time = animationClock.getElapsedTime();
  billboards.forEach((billboard) => {
    billboard.rotation.y = camera.rotation.y;
    const hop = billboard.userData.hop;
    if (hop) {
      billboard.position.y = hop.baseY
        + Math.max(0, Math.sin(time * hop.speed + hop.phase)) * hop.amplitude;
    }
  });
  racingHorses.forEach((horse) => updateRacingHorse(horse, time));
  updateCameraFocus(time);
  renderer.render(scene, camera);
});

Promise.all([loadTrackModel(), loadReference()])
  .then(async ([trackModel, reference]) => {
    await addReferenceBillboards(reference, trackModel);
    ready = true;
    status.textContent = "Click the scene or press B to lock the mouse to the white dot.";
  })
  .catch((error) => {
    console.error("Unable to initialize the track scene.", error);
    status.textContent = "The track could not be loaded. Check the local server and asset files.";
    status.classList.add("is-error");
  });

import * as THREE from "three";
import { MTLLoader } from "https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/loaders/MTLLoader.js";
import { OBJLoader } from "https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/loaders/OBJLoader.js";

if (sessionStorage.getItem("red-house-unlocked") !== "true") {
  window.location.replace(new URL("./index.html", import.meta.url).href);
}

const stage = document.querySelector(".racecourse__canvas");
const status = document.querySelector(".racecourse__status");
const enterButton = document.querySelector(".racecourse__enter");
const controlsHint = document.querySelector(".racecourse__controls");
const dialoguePanel = document.querySelector(".racecourse__dialogue");
const dialogueText = document.querySelector(".racecourse__dialogue-text");
const dialogueChoices = document.querySelector(".racecourse__choices");
const dialogueDone = document.querySelector(".racecourse__dialogue-done");
const assetPath = new URL("./assets/Git-transfer-assets/", import.meta.url).href;
const modelAssetPath = new URL("./assets/", import.meta.url).href;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.Fog(0x000000, 27, 105);

const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 700);
camera.up.set(0, 1, 0);
camera.rotation.order = "YXZ";

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
stage.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xb9c2c8, 0x201c1a, 1.8));
const sunlight = new THREE.DirectionalLight(0xffe6c1, 2);
sunlight.position.set(-80, 140, 65);
scene.add(sunlight);

const fieldPivot = new THREE.Group();
scene.add(fieldPivot);
let fieldModel = null;
const heldKeys = new Set();
const movement = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const worldUp = new THREE.Vector3(0, 1, 0);
const fieldTiltAxis = new THREE.Vector3(0, 0, 1);
const fieldYawRotation = new THREE.Quaternion();
const fieldTiltRotation = new THREE.Quaternion();
const standBounds = new THREE.Box3();
const gazeRaycaster = new THREE.Raycaster();
const screenCenter = new THREE.Vector2(0, 0);
const dialogueAnchor = new THREE.Vector3();
const sueBounds = new THREE.Box3();
const fieldClearanceMargin = 1;
let fieldClearance = 0;
let fieldPlaneY = 0;
let sueModel = null;
let conversationOpen = false;
let conversationCompleted = false;
let gazeDuration = 0;
let typingInterval = null;
let pointerLocked = false;
let fallbackControls = false;
let draggingPointerId = null;
let lastPointerPosition = null;
let ready = false;
let previousFrameTime = 0;
let initialYaw = 0;
let baseFieldYaw = 0;

function makeTexture(colors, seed, repeat) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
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

async function loadModel(
  modelName,
  materialName,
  basePath = assetPath,
  prepareMaterials = () => {},
  stripTextureMaps = false
) {
  const materialResponse = await fetch(new URL(materialName, basePath));
  if (!materialResponse.ok) {
    throw new Error(`Could not load ${materialName} (${materialResponse.status}).`);
  }

  const materialSource = await materialResponse.text();
  const materialText = stripTextureMaps
    ? materialSource.replace(/^map_Kd\s+.+$/gm, "")
    : materialSource;
  const materials = new MTLLoader().parse(materialText, basePath);
  materials.preload();
  prepareMaterials(materials.materials);

  const modelResponse = await fetch(new URL(modelName, basePath));
  if (!modelResponse.ok) {
    throw new Error(`Could not load ${modelName} (${modelResponse.status}).`);
  }

  const modelText = await modelResponse.text();
  return new OBJLoader().setMaterials(materials).parse(modelText);
}

async function loadStandaloneObj(modelName) {
  const response = await fetch(new URL(modelName, assetPath));
  if (!response.ok) {
    throw new Error(`Could not load ${modelName} (${response.status}).`);
  }
  return new OBJLoader().parse(await response.text());
}

async function loadCameraMarker() {
  const response = await fetch(new URL("Stand-pov.obj", assetPath));
  if (!response.ok) {
    throw new Error(`Could not load Stand-pov.obj (${response.status}).`);
  }
  return new OBJLoader().parse(await response.text()).getObjectByName("Cone");
}

function prepareFieldMaterials(materials) {
  materials["Material.001"].map = makeTexture([110, 75, 47], 913, 60);
  materials["Material.001"].needsUpdate = true;
  materials["Material.002"].map = makeTexture([62, 103, 55], 2718, 60);
  materials["Material.002"].side = THREE.DoubleSide;
  materials["Material.002"].needsUpdate = true;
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

function getConeDirection(cone) {
  const bounds = new THREE.Box3().setFromObject(cone);
  const center = bounds.getCenter(new THREE.Vector3());
  const positions = cone.geometry.getAttribute("position");
  let tip = null;

  for (let index = 0; index < positions.count; index += 1) {
    const vertex = new THREE.Vector3(
      positions.getX(index),
      positions.getY(index),
      positions.getZ(index)
    ).applyMatrix4(cone.matrixWorld);
    if (!tip || vertex.x > tip.x) tip = vertex;
  }

  const direction = tip.sub(center).normalize();
  return { center, direction };
}

async function loadRacecourse() {
  // The split exports retain the horse-course reference coordinates; the combined OBJ is not rendered.
  const [field, stand, sue, cone] = await Promise.all([
    loadModel("Grass-field.obj", "Grass-field.mtl", assetPath, prepareFieldMaterials, true),
    loadModel("Horse-stand-new.obj", "Horse-stand-new.mtl", modelAssetPath),
    loadStandaloneObj("Sue.obj"),
    loadCameraMarker()
  ]);

  if (!cone?.isMesh) {
    throw new Error('Stand-pov.obj is missing its "Cone" camera-direction marker.');
  }

  cone.visible = false;
  stand.add(cone);
  prepareStandMaterials(stand);
  stand.updateMatrixWorld(true);
  const { center: coneCenter, direction } = getConeDirection(cone);
  standBounds.setFromObject(stand);
  scene.add(stand);

  const fieldBounds = new THREE.Box3().setFromObject(field);
  let grassPlane = null;
  field.traverse((child) => {
    if (!child.isMesh) return;
    const childMaterials = Array.isArray(child.material) ? child.material : [child.material];
    if (childMaterials.some((material) => material.name === "Material.002")) grassPlane = child;
  });
  if (!grassPlane) {
    throw new Error('Grass-field.obj is missing its "Material.002" grass plane.');
  }
  const grassBounds = new THREE.Box3().setFromObject(grassPlane);
  fieldPlaneY = (grassBounds.min.y + grassBounds.max.y) / 2;
  fieldClearance = Math.max(
    0,
    fieldBounds.max.y - standBounds.min.y + fieldClearanceMargin
  );
  camera.position.copy(coneCenter).addScaledVector(direction, -0.3);
  initialYaw = Math.atan2(-direction.x, -direction.z);
  camera.rotation.set(Math.asin(direction.y) - 0.12, initialYaw, 0);

  const fieldPivotX = standBounds.max.x;
  const fieldPivotZ = coneCenter.z;
  fieldPivot.position.set(fieldPivotX, fieldPlaneY - fieldClearance, fieldPivotZ);
  const standLight = new THREE.PointLight(0xffd9ae, 0.9, 28, 2);
  standLight.position.copy(coneCenter).add(new THREE.Vector3(0, 2.4, 0));
  scene.add(standLight);

  const sueMaterial = new THREE.MeshStandardMaterial({
    color: 0xd5cdbb,
    roughness: 0.8
  });
  sue.traverse((child) => {
    if (child.isMesh) child.material = sueMaterial;
  });
  const originalSueBounds = new THREE.Box3().setFromObject(sue);
  const originalSueCenter = originalSueBounds.getCenter(new THREE.Vector3());
  const sueScale = 0.45;
  const horizontalForward = direction.clone().setY(0).normalize();
  const leftOfPlayer = new THREE.Vector3().crossVectors(worldUp, horizontalForward).normalize();
  const suePosition = camera.position.clone()
    .addScaledVector(horizontalForward, 4)
    .addScaledVector(leftOfPlayer, 2);
  suePosition.y = camera.position.y - 0.6;
  sue.scale.setScalar(sueScale);
  sue.position.copy(suePosition).addScaledVector(originalSueCenter, -sueScale);
  sue.name = "Sue";
  scene.add(sue);
  sueModel = sue;

  fieldModel = field;
  field.position.set(-fieldPivotX, -fieldPlaneY, -fieldPivotZ);
  fieldPivot.add(field);
  baseFieldYaw = 0.018;
}

function resize() {
  const width = Math.max(window.innerWidth, 1);
  const height = Math.max(window.innerHeight, 1);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function updateMovement(deltaTime) {
  if (conversationOpen || (!pointerLocked && !fallbackControls)) return;

  const speed = 16 * Math.min(deltaTime, 0.05);
  forward.set(-Math.sin(camera.rotation.y), 0, -Math.cos(camera.rotation.y));
  right.set(Math.cos(camera.rotation.y), 0, -Math.sin(camera.rotation.y));
  movement.set(0, 0, 0);

  if (heldKeys.has("KeyW")) movement.add(forward);
  if (heldKeys.has("KeyS")) movement.sub(forward);
  if (heldKeys.has("KeyD")) movement.add(right);
  if (heldKeys.has("KeyA")) movement.sub(right);
  if (movement.lengthSq() > 0) camera.position.addScaledVector(movement.normalize(), speed);
}

enterButton.addEventListener("click", () => {
  if (!ready) return;
  try {
    const lockRequest = renderer.domElement.requestPointerLock();
    lockRequest?.catch(enableFallbackControls);
  } catch (error) {
    enableFallbackControls(error);
  }
});

function typeDialogue(text, onComplete) {
  if (typingInterval !== null) window.clearInterval(typingInterval);
  dialogueText.textContent = "";
  let characterIndex = 0;
  typingInterval = window.setInterval(() => {
    characterIndex += 1;
    dialogueText.textContent = text.slice(0, characterIndex);
    if (characterIndex >= text.length) {
      window.clearInterval(typingInterval);
      typingInterval = null;
      onComplete?.();
    }
  }, 32);
}

function beginSueConversation() {
  if (!sueModel || conversationCompleted) return;
  conversationOpen = true;
  gazeDuration = 0;
  dialoguePanel.hidden = false;
  dialogueChoices.hidden = true;
  dialogueDone.hidden = true;
  enterButton.hidden = true;
  controlsHint.textContent = "Choose an answer to continue";
  if (pointerLocked) document.exitPointerLock();
  typeDialogue("What made you come out here today?", () => {
    if (!conversationOpen) return;
    dialogueChoices.hidden = false;
    dialogueChoices.querySelector("button")?.focus();
  });
}

function closeSueConversation() {
  conversationOpen = false;
  conversationCompleted = true;
  dialoguePanel.hidden = true;
  enterButton.hidden = pointerLocked;
  controlsHint.textContent = fallbackControls
    ? "W A S D to move · Drag to look"
    : "W A S D to move · Mouse to look · Esc to release";
  status.textContent = "The stands are ready. Step into the view.";
}

dialogueChoices.addEventListener("click", (event) => {
  const choice = event.target.closest("button[data-response]");
  if (!choice || !conversationOpen) return;
  dialogueChoices.hidden = true;
  typeDialogue(choice.dataset.response, () => {
    if (!conversationOpen) return;
    dialogueDone.hidden = false;
    dialogueDone.focus();
  });
});

dialogueDone.addEventListener("click", closeSueConversation);

function updateSueInteraction(deltaTime) {
  if (!sueModel || conversationOpen || conversationCompleted) return;
  gazeRaycaster.setFromCamera(screenCenter, camera);
  if (gazeRaycaster.intersectObject(sueModel, true).length === 0) {
    gazeDuration = 0;
    return;
  }
  gazeDuration += Math.min(deltaTime, 0.05);
  if (gazeDuration >= 2) beginSueConversation();
}

function positionDialogue() {
  if (!conversationOpen || !sueModel) return;
  sueBounds.setFromObject(sueModel);
  dialogueAnchor.set(
    (sueBounds.min.x + sueBounds.max.x) / 2,
    sueBounds.max.y + 0.2,
    (sueBounds.min.z + sueBounds.max.z) / 2
  ).project(camera);
  const halfWidth = dialoguePanel.offsetWidth / 2;
  const panelHeight = dialoguePanel.offsetHeight;
  const x = THREE.MathUtils.clamp(
    (dialogueAnchor.x * 0.5 + 0.5) * window.innerWidth,
    halfWidth + 8,
    window.innerWidth - halfWidth - 8
  );
  const y = THREE.MathUtils.clamp(
    (-dialogueAnchor.y * 0.5 + 0.5) * window.innerHeight,
    panelHeight + 8,
    window.innerHeight - 8
  );
  dialoguePanel.style.left = `${x}px`;
  dialoguePanel.style.top = `${y}px`;
}

function enableFallbackControls(error) {
  console.warn("Pointer lock is unavailable; enabling drag-to-look controls.", error);
  fallbackControls = true;
  enterButton.textContent = "Click to capture mouse";
  controlsHint.textContent = "W A S D to move · Drag to look";
  status.textContent = "Mouse capture is unavailable. Drag the view to look around.";
  renderer.domElement.style.cursor = "grab";
}

document.addEventListener("pointerlockchange", () => {
  pointerLocked = document.pointerLockElement === renderer.domElement;
  enterButton.hidden = pointerLocked || conversationOpen;
  if (pointerLocked) {
    fallbackControls = false;
    enterButton.textContent = "Enter stands view";
    controlsHint.textContent = conversationOpen
      ? "Choose an answer to continue"
      : "W A S D to move · Mouse to look · Esc to release";
    status.textContent = "Mouse look active. Press Esc to release.";
  } else if (ready && !fallbackControls) {
    enterButton.hidden = conversationOpen;
    enterButton.textContent = "Enter stands view";
    controlsHint.textContent = conversationOpen
      ? "Choose an answer to continue"
      : "W A S D to move · Mouse to look · Esc to release";
    status.textContent = conversationOpen
      ? "Sue is waiting for your answer."
      : "The stands are ready. Step into the view.";
  }
});

function rotateCamera(deltaX, deltaY) {
  if (conversationOpen) return;
  camera.rotation.y -= deltaX * 0.002;
  camera.rotation.x = THREE.MathUtils.clamp(
    camera.rotation.x - deltaY * 0.002,
    -Math.PI / 2 + 0.05,
    Math.PI / 2 - 0.05
  );
}

document.addEventListener("mousemove", (event) => {
  if (pointerLocked) rotateCamera(event.movementX, event.movementY);
});

renderer.domElement.addEventListener("pointerdown", (event) => {
  if (pointerLocked || !fallbackControls || conversationOpen) return;
  draggingPointerId = event.pointerId;
  lastPointerPosition = { x: event.clientX, y: event.clientY };
  renderer.domElement.setPointerCapture(event.pointerId);
  renderer.domElement.style.cursor = "grabbing";
});

renderer.domElement.addEventListener("pointermove", (event) => {
  if (event.pointerId !== draggingPointerId || !lastPointerPosition) return;
  rotateCamera(
    event.clientX - lastPointerPosition.x,
    event.clientY - lastPointerPosition.y
  );
  lastPointerPosition = { x: event.clientX, y: event.clientY };
});

function stopDragging() {
  draggingPointerId = null;
  lastPointerPosition = null;
  if (fallbackControls) renderer.domElement.style.cursor = "grab";
}

renderer.domElement.addEventListener("pointerup", stopDragging);
renderer.domElement.addEventListener("pointercancel", stopDragging);
renderer.domElement.addEventListener("lostpointercapture", stopDragging);

document.addEventListener("keydown", (event) => {
  if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(event.code)) {
    heldKeys.add(event.code);
    event.preventDefault();
  }
});

document.addEventListener("keyup", (event) => heldKeys.delete(event.code));
window.addEventListener("blur", () => heldKeys.clear());
window.addEventListener("resize", resize);
resize();

renderer.setAnimationLoop((time) => {
  const deltaTime = previousFrameTime ? (time - previousFrameTime) / 1000 : 0;
  previousFrameTime = time;
  updateMovement(deltaTime);
  camera.updateMatrixWorld();
  updateSueInteraction(deltaTime);
  positionDialogue();
  if (fieldModel) {
    const fieldYaw = baseFieldYaw
      + Math.sin(time * 0.00016) * 0.025
      - (camera.rotation.y - initialYaw) * 0.012;
    const downwardTilt = Math.max(0, -camera.rotation.x) * 0.65;
    fieldYawRotation.setFromAxisAngle(worldUp, fieldYaw);
    fieldTiltRotation.setFromAxisAngle(fieldTiltAxis, downwardTilt);
    fieldPivot.quaternion.copy(fieldTiltRotation).multiply(fieldYawRotation);
  }
  renderer.render(scene, camera);
});

loadRacecourse()
  .then(() => {
    ready = true;
    status.textContent = "The stands are ready. Step into the view.";
    enterButton.disabled = false;
  })
  .catch((error) => {
    console.error("Unable to initialize the racecourse scene.", error);
    status.textContent = "The racecourse could not be loaded. Check the local server and asset files.";
    status.classList.add("is-error");
    enterButton.textContent = "Scene unavailable";
  });

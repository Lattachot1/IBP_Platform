/** The plant as a sketch in 3D, without React: a tank, two reactor pairs, the stock and a truck. Not to scale. */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { openStage, placeNames, type Name3D } from '@/components/three/canvas';

import { STATE_COLOR, type FactoryDay } from './types';

const PALLETS = 6;
const TANK_HEIGHT = 2.3;
const FLOOR = { width: 14.6, depth: 8.4 };
/** RX1-2 and RX3-4, the two of a pair behind each other. */
const PAIRS = [-1.9, 1.9];
const PLACES = [-1.6, 1.6];
/** where the camera stands, seen from the middle of the plant */
const VIEWS = { side: new THREE.Vector3(-5.6, 7.4, 14).normalize(), above: new THREE.Vector3(0, 1, 0.02).normalize() };
const TARGET = new THREE.Vector3(0, 1, 0);
/** What has to stay in the picture from every side: the floor and the names over the parts. */
const EDGE = [
  ...[-0.5, 0.5].flatMap((x) => [-0.5, 0.5].map((z) => new THREE.Vector3(x * FLOOR.width, 0, z * FLOOR.depth))),
  ...PAIRS.flatMap((x) => [-1.2, 1.2].map((side) => new THREE.Vector3(x + side, 5, 0))),
].map((point) => point.sub(TARGET));
export type FactoryView = keyof typeof VIEWS;

export interface FactoryScene {
  show: (day: FactoryDay) => void;
  look: (view: FactoryView) => void;
  dispose: () => void;
}

/** Throws when the browser cannot draw in 3D. */
export function createFactory(host: HTMLElement, onLost: () => void): FactoryScene {
  let destination: THREE.Vector3 | null = null;
  const stage = openStage(host, {
    onLost,
    onResize(width, height) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      draw();
    },
  });
  const { renderer, labels, calm } = stage;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const reflections = pmrem.fromScene(room, 0.04);
  scene.environment = reflections.texture;
  scene.environmentIntensity = 0.55;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x0a2036, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(-4, 12, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x6db3ff, 1.5);
  rim.position.set(8, 5, -8);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(33, 1, 0.1, 80);
  const direction = VIEWS.side.clone();
  /** Goes just far enough away along `direction` to have the whole plant in the picture. */
  const stand = () => {
    const right = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
    const up = direction.clone().cross(right);
    const high = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.94;
    const distance = Math.max(...EDGE.map((p) => p.dot(direction) + Math.max(Math.abs(p.dot(right)) / (high * camera.aspect), Math.abs(p.dot(up)) / high)));
    camera.position.copy(direction).multiplyScalar(distance).add(TARGET);
  };
  stand();
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(TARGET);
  controls.enableDamping = !calm;
  controls.enablePan = false;
  controls.enableZoom = false;                                    // the wheel belongs to the page
  controls.maxPolarAngle = Math.PI / 2.15;
  renderer.domElement.style.touchAction = 'pan-y';

  // ---- materials and parts ----
  const materials: THREE.Material[] = [];
  const surface = (color: string, roughness: number, metalness = 0) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    materials.push(material);
    return material;
  };
  const steel = surface('#b4c0c9', 0.32, 0.85);
  const iron = surface('#4a6076', 0.6, 0.35);
  const pipe = surface('#7f9db5', 0.35, 0.6);
  const floor = surface('#16324d', 0.95);
  const pad = surface('#214666', 0.9);
  const wood = surface('#c9a26a', 1);
  const rubber = surface('#e6ebf0', 0.8);
  const paint = surface('#d8b45a', 0.7);
  const cabin = surface('#4c9bef', 0.45, 0.2);

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, [x, y, z]: [number, number, number], parent: THREE.Object3D = scene) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const tube = (radius: number, height: number, sides = 40) => new THREE.CylinderGeometry(radius, radius, height, sides);
  const line = (points: [number, number, number][]) =>
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.08), 60, 0.07, 8, false), pipe, [0, 0, 0]);

  add(box(FLOOR.width, 0.2, FLOOR.depth), floor, [0, -0.1, 0]);
  const grid = new THREE.GridHelper(FLOOR.width, 28, 0x2c5476, 0x1f4261);
  grid.scale.z = FLOOR.depth / FLOOR.width;
  grid.position.y = 0.006;
  scene.add(grid);

  // ---- names over the parts ----
  const names: Name3D[] = [];
  const nameAt = (x: number, y: number, z: number): HTMLElement => {
    const element = document.createElement('span');
    element.className = 'absolute left-0 top-0 flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[#061729]/85 px-2 py-1 text-[11px] font-medium leading-4 text-white';
    labels.appendChild(element);
    names.push({ element, at: new THREE.Vector3(x, y, z) });
    return element;
  };
  const write = (element: HTMLElement, text: string, color?: string | null) => {
    element.textContent = text;
    if (!color) return;
    const mark = document.createElement('i');
    mark.className = 'h-2 w-2 shrink-0 rounded-full';
    mark.style.background = color;
    element.prepend(mark);
  };

  // ---- reactors ----
  for (const x of PAIRS) add(box(2.5, 0.08, 6), pad, [x, 0.04, 0]);
  const reactor = (x: number, z: number) => {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    scene.add(group);
    for (const [lx, lz] of [[-0.48, -0.45], [-0.48, 0.45], [0.48, -0.45], [0.48, 0.45]]) add(tube(0.065, 0.6, 8), iron, [lx, 0.4, lz], group);
    add(tube(0.74, 1.75), steel, [0, 1.55, 0], group);
    add(new THREE.SphereGeometry(0.74, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), steel, [0, 2.42, 0], group);
    add(tube(0.15, 0.32, 16), iron, [0, 3.2, 0], group);
    for (const y of [0.82, 2.25]) add(new THREE.TorusGeometry(0.747, 0.024, 6, 48), pipe, [0, y, 0], group).rotation.x = Math.PI / 2;
    for (const lz of [-0.14, 0.14]) add(box(0.035, 2.25, 0.035), pipe, [0.84, 1.5, lz], group);
    for (let rung = 0; rung < 8; rung += 1) add(box(0.06, 0.03, 0.28), pipe, [0.84, 0.6 + rung * 0.26, 0], group);
    const motor = new THREE.Group();
    motor.position.set(0, 3.42, 0);
    group.add(motor);
    add(tube(0.22, 0.16, 20), iron, [0, 0, 0], motor);
    for (let blade = 0; blade < 4; blade += 1) add(box(0.5, 0.04, 0.1), steel, [0, 0.1, 0], motor).rotation.y = (blade * Math.PI) / 4;
    const band = new THREE.MeshStandardMaterial({ roughness: 0.5, emissiveIntensity: 0.55 });
    materials.push(band);
    add(tube(0.757, 0.34, 48), band, [0, 1.52, 0], group);
    return { motor, band };
  };
  const pairs = PAIRS.map((x) => ({ reactors: PLACES.map((z) => reactor(x, z)), name: nameAt(x, 4.5, 0), turning: false }));

  // ---- tank, pipes, stock, truck ----
  const [tankX, tankZ] = [-5.6, 0.4];
  add(tube(1.12, TANK_HEIGHT + 0.2), new THREE.MeshPhysicalMaterial({ color: '#9fc3dd', transparent: true, opacity: 0.22, roughness: 0.1, depthWrite: false }), [tankX, 0.1 + (TANK_HEIGHT + 0.2) / 2, tankZ]).castShadow = false;
  const liquid = add(tube(1.06, 1), surface('#2aa57c', 0.35), [tankX, 0.6, tankZ]);
  for (const y of [0.12, TANK_HEIGHT + 0.32]) add(tube(1.18, 0.1), iron, [tankX, y, tankZ]);
  for (let i = 0; i < 6; i += 1) add(box(0.06, TANK_HEIGHT + 0.2, 0.06), iron, [tankX + 1.15 * Math.cos((i * Math.PI) / 3), 1.3, tankZ + 1.15 * Math.sin((i * Math.PI) / 3)]);
  const tankName = nameAt(tankX, TANK_HEIGHT + 0.95, tankZ);

  line([[tankX, 0.5, 1.4], [tankX, 0.5, 3.45], [3.4, 0.5, 3.45], [4.4, 0.5, 3.45]]);
  for (const x of PAIRS) for (const z of PLACES) line([[x + 0.4, 0.9, z], [x + 1.05, 0.9, z], [x + 1.05, 0.5, 3.45]]);

  const pallets = Array.from({ length: PALLETS }, (_, i) => {
    const group = new THREE.Group();
    group.position.set(4.9 + (i % 2) * 1.25, 0, -2.9 + Math.floor(i / 2) * 1.3);
    scene.add(group);
    add(box(1.05, 0.14, 1), wood, [0, 0.1, 0], group);
    for (const x of [-0.26, 0.26]) for (const z of [-0.24, 0.24]) add(box(0.48, 0.72, 0.44), rubber, [x, 0.54, z], group);
    return group;
  });
  const stockName = nameAt(6.3, 1.5, -2.2);

  const truck = new THREE.Group();
  truck.position.set(5.6, 0, 2.5);
  scene.add(truck);
  add(box(1.9, 0.95, 0.95), rubber, [-0.35, 0.95, 0], truck);
  add(box(0.6, 0.75, 0.9), cabin, [1, 0.75, 0], truck);
  add(box(2.6, 0.1, 0.8), iron, [0, 0.4, 0], truck);
  for (const x of [-0.95, -0.35, 1]) for (const z of [-0.42, 0.42]) add(tube(0.21, 0.14, 20), iron, [x, 0.22, z], truck).rotation.x = Math.PI / 2;
  const truckName = nameAt(5.6, 1.9, 2.5);
  for (let i = 0; i < 6; i += 1) add(box(0.34, 0.012, 0.1), paint, [4 + i * 0.6, 0.012, 3.35]).rotation.y = -0.5;

  const flowing = new THREE.MeshBasicMaterial({ color: '#5fe0b2' });
  materials.push(flowing);
  const beads = Array.from({ length: 9 }, () => add(new THREE.SphereGeometry(0.085, 10, 8), flowing, [0, 0.52, 3.45]));

  // ---- drawing: all the time while something runs and the picture is on screen ----
  let state: FactoryDay | null = null;
  let frame = 0;
  let before = 0;
  let visible = true;
  let level = 0;
  const running = () => !calm && visible && pairs.some((pair) => pair.turning);
  function draw() {
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    frame = 0;
    const seconds = Math.min(0.05, (now - before) / 1000);
    before = now;
    let moving = running();
    if (destination) {
      direction.lerp(destination, calm ? 1 : 1 - Math.exp(-5 * seconds)).normalize();
      if (direction.distanceTo(destination) < 0.003) destination = null;
      moving = true;
    } else {
      controls.update();                                          // the hand of the user
      direction.copy(camera.position).sub(TARGET).normalize();
    }
    stand();
    camera.lookAt(TARGET);
    const target = state?.tank ?? 0;
    if (Math.abs(target - level) > 0.002) {
      level = calm ? target : level + (target - level) * (1 - Math.exp(-8 * seconds));
      moving = true;
    }
    const height = Math.max(0.02, level * TANK_HEIGHT);
    liquid.scale.y = height;
    liquid.position.y = 0.16 + height / 2;
    pairs.forEach((pair) => { if (pair.turning && !calm) pair.reactors.forEach(({ motor }) => { motor.rotation.y += seconds * 2.4; }); });
    const flow = pairs.some((pair) => pair.turning);
    beads.forEach((bead, i) => {
      bead.visible = flow;
      bead.position.x = tankX + ((((calm ? 0 : now / 5200) + i / beads.length) % 1) * 9.8);
    });
    renderer.render(scene, camera);
    placeNames(names, camera, host);
    if (moving) draw();
  }
  controls.addEventListener('change', draw);
  controls.addEventListener('start', () => { destination = null; });
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) draw();
  });
  seen.observe(host);

  return {
    show(day) {
      state = day;
      day.pairs.forEach(({ status, color: grade, label }, i) => {
        const pair = pairs[i];
        const color = status === 'prod' ? grade ?? '#4c9bef' : STATE_COLOR[status];
        pair.reactors.forEach(({ band }) => {
          band.color.set(color);
          band.emissive.set(status === 'idle' ? '#000000' : color);
        });
        pair.turning = status === 'prod';
        write(pair.name, label, color);
      });
      write(tankName, day.tankLabel);
      write(stockName, day.stockLabel);
      const shown = Math.ceil(Math.min(1, day.stock) * PALLETS);
      pallets.forEach((pallet, i) => { pallet.visible = i < shown; });
      truck.visible = day.truckLabel !== null;
      truckName.style.display = day.truckLabel === null ? 'none' : '';
      if (day.truckLabel) write(truckName, day.truckLabel);
      draw();
    },

    look(view) {
      destination = VIEWS[view];
      draw();
    },

    dispose() {
      cancelAnimationFrame(frame);
      frame = -1;
      seen.disconnect();
      controls.dispose();
      scene.traverse((part) => {
        const mesh = part as THREE.Mesh;
        mesh.geometry?.dispose();
      });
      materials.forEach((material) => material.dispose());
      grid.dispose();
      reflections.dispose();
      stage.dispose();
    },
  };
}

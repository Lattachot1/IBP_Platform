/** The globe itself, without React: it draws a new picture only when something has moved. */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { openStage, toPixels } from '@/components/three/canvas';

import { OUTLINES, outlineOf, type Outline } from '../countries';
import { STAGE, TONES, type GlobePoint, type GlobeRoute, type GlobeShip } from './types';

const MAP_WIDTH = 4096;
const LAND = '#1c3a59';
const BORDER = '#0f2a45';
const LIT = ['#24527f', '#3a79b8'];             // countries with little and with much to deliver
const STEPS = 64;
const LABELS = 9;
const FLIGHT_MS = 900;
/** Ships reach a new day's position in about this time. */
const SAIL_MS = 320;
/** The top of the highest line: also a line over the pole stays inside the picture. */
const HIGHEST = 0.11;
const NEAREST = 1.7;
const FARTHEST = 5.5;

const toVector = ({ lat, lon }: { lat: number; lon: number }) => {
  const [a, b] = [THREE.MathUtils.degToRad(lat), THREE.MathUtils.degToRad(lon)];
  return new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b));
};

/** The way between two points; short ones stay low. A sketch: no ship sails like that. */
function arcBetween(from: THREE.Vector3, to: THREE.Vector3): THREE.CatmullRomCurve3 {
  const angle = Math.max(from.angleTo(to), 1e-3);
  return new THREE.CatmullRomCurve3(Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS;
    return from.clone().multiplyScalar(Math.sin((1 - t) * angle)).addScaledVector(to, Math.sin(t * angle)).normalize()
      .multiplyScalar(1.004 + Math.sin(Math.PI * t) * Math.min(HIGHEST, 0.015 + angle * 0.13));
  }));
}

function drawOutline(g: CanvasRenderingContext2D, { geometry }: Outline) {
  const { width, height } = g.canvas;
  g.beginPath();
  for (const polygon of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
    for (const ring of polygon) {
      ring.forEach(([lon, lat], i) => {
        const [x, y] = [((lon + 180) / 360) * width, ((90 - lat) / 180) * height];
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
    }
  }
}

/** The map around the globe; `lit`: country -> share of the biggest destination. */
function drawMap(canvas: HTMLCanvasElement, lit: Record<string, number>) {
  const g = canvas.getContext('2d')!;
  const { width, height } = canvas;
  g.fillStyle = STAGE;
  g.fillRect(0, 0, width, height);
  g.strokeStyle = 'rgba(148, 184, 220, 0.10)';
  g.lineWidth = 2;
  for (let lon = 0; lon < 360; lon += 30) g.strokeRect((lon / 360) * width, 0, 0, height);
  for (let lat = 30; lat < 180; lat += 30) g.strokeRect(0, (lat / 180) * height, width, 0);

  g.strokeStyle = BORDER;
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  const [little, much] = LIT.map((hex) => new THREE.Color(hex));
  const shades = new Map(Object.entries(lit).map(([country, share]) => [outlineOf(country), `#${little.clone().lerp(much, Math.sqrt(share)).getHexString()}`]));
  for (const outline of OUTLINES) {
    drawOutline(g, outline);
    g.fillStyle = shades.get(outline) ?? LAND;
    g.fill('evenodd');
    g.stroke();
  }
}

/** Darker towards the edge, with a thin glow around it. */
const shade = (side: THREE.Side, color: string, opacity: string, blending: THREE.Blending) => new THREE.ShaderMaterial({
  side, blending, transparent: true, depthWrite: false,
  uniforms: { color: { value: new THREE.Color(color) } },
  vertexShader: 'varying vec3 n; varying vec3 v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
  fragmentShader: `uniform vec3 color; varying vec3 n; varying vec3 v; void main() { gl_FragColor = vec4(color, ${opacity}); }`,
});

export interface GlobeEvents {
  onSelect: (route: string | null) => void;
  onHover: (route: string | null, event: { clientX: number; clientY: number }) => void;
  onLost: () => void;
}

export interface GlobeScene {
  light: (lit: Record<string, number>) => void;
  show: (routes: GlobeRoute[], ships: GlobeShip[], selected: string | null) => void;
  /** turn to a route, or back to the first view */
  look: (route: string | null) => void;
  zoom: (factor: number) => void;
  dispose: () => void;
}

/** Throws when the browser cannot draw in 3D. */
export function createGlobe(host: HTMLElement, home: GlobePoint, events: GlobeEvents): GlobeScene {
  let sized = false;
  const stage = openStage(host, {
    onLost: events.onLost,
    onResize(width, height) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (!sized) flyTo(start, overview());
      sized = true;
      draw();
    },
  });
  const { renderer, labels, calm } = stage;
  const canvas = renderer.domElement;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
  const start = toVector({ lat: 20, lon: 84 });
  camera.position.copy(start).multiplyScalar(4);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !calm;
  controls.enablePan = false;
  controls.enableZoom = false;                  // the wheel belongs to the page; there are buttons
  controls.rotateSpeed = 0.55;
  canvas.style.touchAction = 'pan-y';

  // ---- earth ----
  const map = document.createElement('canvas');
  [map.width, map.height] = [MAP_WIDTH, MAP_WIDTH / 2];
  const texture = new THREE.CanvasTexture(map);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const sphere = new THREE.SphereGeometry(1, 96, 64);
  const earth = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ map: texture }));
  const limb = new THREE.Mesh(sphere, shade(THREE.FrontSide, '#04101d', 'pow(1.0 - max(dot(n, v), 0.0), 2.2) * 0.85', THREE.NormalBlending));
  limb.scale.setScalar(1.001);
  const glow = new THREE.Mesh(sphere, shade(THREE.BackSide, '#3d8fe0', 'pow(max(dot(n, -v), 0.0), 3.5) * 1.6', THREE.AdditiveBlending));
  glow.scale.setScalar(1.14);
  scene.add(earth, limb, glow);

  // ---- what moves ----
  const world = new THREE.Group();
  const fleet = new THREE.Group();
  scene.add(world, fleet);
  const from = toVector(home);
  const materials = new Map<string, THREE.MeshBasicMaterial>();
  const material = (color: string, opacity = 1) => {
    const key = `${color}|${opacity}`;
    if (!materials.has(key)) materials.set(key, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: THREE.DoubleSide }));
    return materials.get(key)!;
  };
  const dot = new THREE.CircleGeometry(1, 28);
  const ring = new THREE.RingGeometry(1.5, 1.9, 36);
  const hull = new THREE.ConeGeometry(0.0125, 0.044, 14);
  const hitDot = new THREE.SphereGeometry(0.035, 8, 6);

  interface Line { curve: THREE.CatmullRomCurve3; to: THREE.Vector3; angle: number; thin: THREE.TubeGeometry; thick: THREE.TubeGeometry; hit: THREE.TubeGeometry }
  const lines = new Map<string, Line>();
  const lineTo = (route: GlobeRoute): Line => {
    const known = lines.get(route.id);
    if (known) return known;
    const to = toVector(route);
    const curve = route.inbound ? arcBetween(to, from) : arcBetween(from, to);
    const tube = (radius: number, sides: number) => new THREE.TubeGeometry(curve, STEPS, radius, sides, false);
    const line = { curve, to, angle: from.angleTo(to), thin: tube(0.0026, 6), thick: tube(0.005, 8), hit: tube(0.02, 5) };
    lines.set(route.id, line);
    return line;
  };

  interface Ship { mesh: THREE.Mesh; route: string; target: number; shown: number }
  const ships = new Map<string, Ship>();
  const place = (ship: Ship) => {
    const line = lines.get(ship.route);
    if (!line) return;
    const t = Math.min(1, Math.max(0, ship.shown));
    ship.mesh.position.copy(line.curve.getPoint(t));
    ship.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.curve.getTangent(t));
  };

  let hits: THREE.Object3D[] = [];
  let captions: { element: HTMLElement; at: THREE.Vector3; width: number }[] = [];
  const caption = (text: string, at: THREE.Vector3, strong: boolean) => {
    const element = document.createElement('span');
    element.textContent = text;
    element.className = `absolute left-0 top-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] leading-4 ${strong ? 'bg-white font-semibold text-slate-900' : 'bg-[#0a2036]/75 text-slate-100'}`;
    labels.appendChild(element);
    captions.push({ element, at, width: element.offsetWidth });
  };

  // ---- drawing ----
  let frame = 0;
  let before = 0;
  let flight: { since: number; from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  const draw = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  /** Where the camera stands on the way to `flight.to`: around the globe, not through it. */
  function fly(now: number): boolean {
    if (!flight) return false;
    const t = calm ? 1 : Math.min(1, (now - flight.since) / FLIGHT_MS);
    const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
    const [a, b] = [flight.from.clone().normalize(), flight.to.clone().normalize()];
    const turn = new THREE.Quaternion().setFromUnitVectors(a, b);
    const direction = a.applyQuaternion(new THREE.Quaternion().slerp(turn, eased));
    camera.position.copy(direction.multiplyScalar(THREE.MathUtils.lerp(flight.from.length(), flight.to.length(), eased)));
    if (t >= 1) flight = null;
    return true;
  }

  function sail(ms: number): boolean {
    let moving = false;
    ships.forEach((ship) => {
      const rest = ship.target - ship.shown;
      if (rest === 0) return;
      ship.shown = calm || Math.abs(rest) < 0.0005 ? ship.target : ship.shown + rest * (1 - Math.exp((-3 * ms) / SAIL_MS));
      place(ship);
      moving = true;
    });
    return moving;
  }

  /** Names beside their points: only on this side of the globe, and never on top of each other. */
  function name() {
    const { clientWidth: width, clientHeight: height } = host;
    const taken: [number, number, number][] = [];
    for (const { element, at, width: wide } of captions) {
      const facing = at.clone().normalize().dot(camera.position.clone().sub(at).normalize()) > 0.12;
      const point = toPixels(at, camera, host) ?? { x: -1, y: -1 };
      const x = Math.min(width - wide - 4, point.x + 9);
      const y = point.y - 10;
      const free = facing && x > 0 && y > 0 && y < height - 16 && taken.every(([left, top, long]) => Math.abs(top - y) > 21 || x > left + long + 4 || x + wide + 4 < left);
      element.style.visibility = free ? 'visible' : 'hidden';
      if (!free) continue;
      element.style.transform = `translate(${x}px, ${y}px)`;
      taken.push([x, y, wide]);
    }
  }

  function tick(now: number) {
    frame = 0;
    const ms = Math.min(60, now - before);
    before = now;
    const flying = fly(now);
    const sailing = sail(ms);
    controls.update();                          // announces a change while the camera still turns
    renderer.render(scene, camera);
    name();
    if (flying || sailing) draw();
  }
  controls.addEventListener('change', draw);
  controls.addEventListener('start', () => { flight = null; });

  /** Far enough for the whole globe, also in a narrow frame. */
  const overview = () => (camera.aspect >= 1.15 ? 3.9 : Math.min(FARTHEST, 4.45 / Math.max(0.6, camera.aspect)));
  const flyTo = (direction: THREE.Vector3, distance: number) => {
    flight = { since: performance.now(), from: camera.position.clone(), to: direction.clone().normalize().multiplyScalar(THREE.MathUtils.clamp(distance, NEAREST, FARTHEST)) };
    draw();
  };

  // ---- pointer ----
  const raycaster = new THREE.Raycaster();
  const hit = (event: PointerEvent): string | null => {
    const box = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), camera);
    const behind = (raycaster.intersectObject(earth)[0]?.distance ?? Infinity) + 0.02;
    return (raycaster.intersectObjects(hits).find((h) => h.distance <= behind)?.object.userData.route as string | undefined) ?? null;
  };
  let down = { x: 0, y: 0 };
  const listeners: [string, (event: PointerEvent) => void][] = [
    ['pointerdown', (event) => { down = { x: event.clientX, y: event.clientY }; }],
    ['pointermove', (event) => {
      const route = event.buttons ? null : hit(event);
      canvas.style.cursor = route ? 'pointer' : 'grab';
      events.onHover(route, event);
    }],
    ['pointerleave', (event) => events.onHover(null, event)],
    ['pointerup', (event) => {
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) < 5) events.onSelect(hit(event));
    }],
  ];
  for (const [type, listener] of listeners) canvas.addEventListener(type as 'pointermove', listener);
  const wheel = (event: WheelEvent) => {
    if (!event.ctrlKey) return;                 // also what pinching a touchpad sends
    event.preventDefault();
    flight = null;
    camera.position.setLength(THREE.MathUtils.clamp(camera.position.length() * Math.exp(event.deltaY * 0.004), NEAREST, FARTHEST));
    draw();
  };
  canvas.addEventListener('wheel', wheel, { passive: false });

  return {
    light(lit) {
      drawMap(map, lit);
      texture.needsUpdate = true;
      draw();
    },

    show(routes, shipsNow, selected) {
      world.clear();
      hits = [];
      captions = [];
      labels.replaceChildren();
      const most = Math.max(1, ...routes.map((r) => r.tons));
      const flat = (mesh: THREE.Mesh, at: THREE.Vector3, size: number) => {
        mesh.position.copy(at).multiplyScalar(1.004);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), at);
        mesh.scale.setScalar(size);
        world.add(mesh);
      };
      for (const route of routes) {
        const line = lineTo(route);
        const chosen = route.id === selected;
        const opacity = chosen ? 1 : (route.tone === 'idle' ? 0.32 : 0.9) * (selected ? 0.4 : 1);
        world.add(new THREE.Mesh(chosen ? line.thick : line.thin, material(TONES[route.tone], opacity)));
        flat(new THREE.Mesh(dot, material(TONES[route.tone], Math.min(1, opacity + 0.35))), line.to, 0.007 + 0.013 * Math.sqrt(route.tons / most));
        const wide = new THREE.Mesh(line.hit);
        const end = new THREE.Mesh(hitDot);
        end.position.copy(line.to);
        end.updateMatrixWorld();
        for (const target of [end, wide]) {
          target.userData.route = route.id;
          hits.push(target);
        }
      }
      flat(new THREE.Mesh(dot, material('#ffffff')), from, 0.014);
      flat(new THREE.Mesh(ring, material('#ffffff', 0.7)), from, 0.014);

      const chosen = routes.find((r) => r.id === selected);
      if (chosen) caption(chosen.name, lines.get(chosen.id)!.to, true);
      caption(home.name, from, false);
      routes.filter((r) => r !== chosen && (!selected || r.tone !== 'idle'))
        .sort((a, b) => Number(b.tone !== 'idle') - Number(a.tone !== 'idle') || b.tons - a.tons).slice(0, LABELS)
        .forEach((r) => caption(r.name, lines.get(r.id)!.to, false));

      const present = new Set(shipsNow.map((s) => s.id));
      ships.forEach((ship, id) => {
        if (present.has(id)) return;
        fleet.remove(ship.mesh);
        ships.delete(id);
      });
      for (const { id, route, tone, progress } of shipsNow) {
        const look = material(selected && route !== selected ? TONES[tone] : '#ffffff', selected && route !== selected ? 0.5 : 1);
        const known = ships.get(id);
        if (known) {
          known.mesh.material = look;
          known.target = progress;
          continue;
        }
        const ship = { mesh: new THREE.Mesh(hull, look), route, target: progress, shown: progress };
        place(ship);
        fleet.add(ship.mesh);
        ships.set(id, ship);
      }
      draw();
    },

    look(route) {
      const line = route ? lines.get(route) : undefined;
      if (!line) flyTo(start, overview());
      else flyTo(line.curve.getPoint(0.5), Math.min(overview(), 2.5 + line.angle * 0.75));
    },

    zoom(factor) {
      flyTo(camera.position, camera.position.length() * factor);
    },

    dispose() {
      cancelAnimationFrame(frame);
      frame = -1;                               // nothing is drawn any more
      controls.dispose();
      for (const [type, listener] of listeners) canvas.removeEventListener(type as 'pointermove', listener);
      canvas.removeEventListener('wheel', wheel);
      lines.forEach(({ thin, thick, hit: wide }) => [thin, thick, wide].forEach((geometry) => geometry.dispose()));
      [sphere, dot, ring, hull, hitDot].forEach((geometry) => geometry.dispose());
      for (const mesh of [earth, limb, glow]) mesh.material.dispose();
      materials.forEach((m) => m.dispose());
      texture.dispose();
      stage.dispose();
    },
  };
}

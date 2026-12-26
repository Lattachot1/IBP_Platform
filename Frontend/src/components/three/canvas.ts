/** What every 3D picture needs around its scene: a canvas that follows the size of its box, a layer for names, and an end. */

import * as THREE from 'three';

export interface Stage3D {
  renderer: THREE.WebGLRenderer;
  /** names in HTML, over the canvas */
  labels: HTMLDivElement;
  /** the user asked the system for less motion */
  calm: boolean;
  dispose: () => void;
}

/** Throws when the browser cannot draw in 3D. */
export function openStage(host: HTMLElement, { onResize, onLost }: { onResize: (width: number, height: number) => void; onLost: () => void }): Stage3D {
  // the picture stays until something moves, also in a print-out
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  const canvas = renderer.domElement;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  host.appendChild(canvas);
  const labels = document.createElement('div');
  labels.className = 'pointer-events-none absolute inset-0 overflow-hidden';
  labels.setAttribute('aria-hidden', 'true');
  host.appendChild(labels);

  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height);
    onResize(width, height);
  });
  resize.observe(host);
  const lost = (event: Event) => {
    event.preventDefault();
    onLost();
  };
  canvas.addEventListener('webglcontextlost', lost);

  return {
    renderer,
    labels,
    calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    dispose() {
      resize.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      labels.remove();
    },
  };
}

/** A name over a part of a scene. */
export interface Name3D {
  element: HTMLElement;
  at: THREE.Vector3;
}

/** Puts names above their points: inside the box, and higher where they would cover each other. */
export function placeNames(names: Name3D[], camera: THREE.Camera, host: HTMLElement): void {
  const taken: { left: number; right: number; top: number; bottom: number }[] = [];
  names.forEach(({ element, at }) => {
    const point = element.style.display === 'none' ? null : toPixels(at, camera, host);
    element.style.visibility = point ? 'visible' : 'hidden';
    if (!point) return;
    const [width, height] = [element.offsetWidth, element.offsetHeight];
    const left = Math.max(4, Math.min(host.clientWidth - width - 4, point.x - width / 2));
    let top = point.y - height;
    taken.forEach((other) => {
      if (left < other.right && left + width > other.left && top < other.bottom && top + height > other.top) top = other.top - height - 2;
    });
    taken.push({ left, right: left + width, top, bottom: top + height });
    element.style.transform = `translate(${left}px, ${Math.max(4, top)}px)`;
  });
}

/** A point of the scene in pixels of its box; null when it is behind the camera. */
export function toPixels(point: THREE.Vector3, camera: THREE.Camera, host: HTMLElement): { x: number; y: number } | null {
  const at = point.clone().project(camera);
  return at.z > 1 ? null : { x: ((at.x + 1) / 2) * host.clientWidth, y: ((1 - at.y) / 2) * host.clientHeight };
}

/**
 * Three.js WebGL Stage for the actual OWL (.glb) 3D Robotic Owl model.
 * Optimized with lazy initialization, visibility/intersection pause, DPR capping,
 * cyber-blue studio lighting, soft grounded shadow, and clean WebGL fallback.
 */

import * as THREE from '../assets/vendor/three/three.module.js';
import { GLTFLoader } from '../assets/vendor/three/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../assets/vendor/three/environments/RoomEnvironment.js';
import { APP_CONFIG } from '../config/app.config.js';
import { OwlAnimator } from './owl-animator.js';

function isWebGLAvailable() {
  try {
    const testCanvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (testCanvas.getContext('webgl2') || testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

export class Owl3DScene {
  constructor(container, { onReady, onFallback } = {}) {
    this.container = container;
    this.onReady = onReady;
    this.onFallback = onFallback;

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.pmrem = null;
    this.envRT = null;
    this.animator = null;
    this.owlPivot = null;

    this.rafId = null;
    this.lastTime = 0;
    this.isInViewport = true;
    this.isPageVisible = !document.hidden;
    this.isDisposed = false;
    this.hasStarted = false;

    this._onResize = () => this.resize();
    this._onVisibilityChange = () => {
      this.isPageVisible = !document.hidden;
      this.syncLoop();
    };
  }

  initLazy() {
    if (this.hasStarted || this.isDisposed) return;

    if (!isWebGLAvailable()) {
      this.activateFallback('webgl-unavailable');
      return;
    }

    const start = () => {
      if (this.hasStarted || this.isDisposed) return;
      this.hasStarted = true;
      this.mount();
    };

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          this.isInViewport = Boolean(entry?.isIntersecting);
          if (this.isInViewport && !this.hasStarted) {
            io.disconnect();
            if ('requestIdleCallback' in window) {
              window.requestIdleCallback(start, { timeout: 350 });
            } else {
              setTimeout(start, 60);
            }
          } else {
            this.syncLoop();
          }
        },
        { threshold: 0.05 }
      );
      io.observe(this.container);
      this._io = io;
    } else {
      start();
    }
  }

  mount() {
    try {
      const width = Math.max(88, this.container.clientWidth || 120);
      const height = Math.max(88, this.container.clientHeight || 120);

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.shadowMap.enabled = false;

      renderer.domElement.className = 'w-full h-full block pointer-events-none select-none';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      this.container.innerHTML = '';
      this.container.appendChild(renderer.domElement);
      this.renderer = renderer;

      const scene = new THREE.Scene();
      this.scene = scene;

      const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
      camera.position.set(0, 0.04, 3.65);
      camera.lookAt(0, -0.02, 0);
      this.camera = camera;

      // Subtle metallic PBR reflection environment
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      this.pmrem = pmrem;
      this.envRT = envRT;

      // Clean natural studio lighting on the 3D owl with zero harsh background glow
      const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 1.35);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
      keyLight.position.set(2.2, 3.2, 3.8);
      keyLight.castShadow = false;
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.85);
      fillLight.position.set(-2.4, 1.5, 2.2);
      scene.add(fillLight);

      const haloGroup = null;
      const accentLight = null;

      // Owl pivot group
      const owlPivot = new THREE.Group();
      scene.add(owlPivot);
      this.owlPivot = owlPivot;

      // Load the actual GLB model (optimized texture version with fallback to original root GLB)
      this.loadModel(owlPivot, haloGroup, accentLight);

      window.addEventListener('resize', this._onResize);
      document.addEventListener('visibilitychange', this._onVisibilityChange);

      if ('IntersectionObserver' in window && !this._loopObserver) {
        this._loopObserver = new IntersectionObserver(
          (entries) => {
            this.isInViewport = Boolean(entries[0]?.isIntersecting);
            this.syncLoop();
          },
          { threshold: 0.01 }
        );
        this._loopObserver.observe(this.container);
      }
    } catch (err) {
      this.activateFallback(err?.message || 'webgl-init-error');
    }
  }

  loadModel(owlPivot, haloGroup, accentLight) {
    const loader = new GLTFLoader();
    const handleLoaded = (gltf) => {
      if (this.isDisposed) return;
      const root = gltf.scene;

      // Normalize bounding box & center cleanly
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const scaleFactor = 1.88 / Math.max(size.y, 0.001);
      root.scale.setScalar(scaleFactor);
      root.position.set(-center.x * scaleFactor, -center.y * scaleFactor, -center.z * scaleFactor);

      root.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          if (obj.material) {
            obj.material.envMapIntensity = 0.78;
          }
        }
      });

      owlPivot.add(root);

      // Create subtle robotic cyber-eyelid shutters precisely aligned over measured eye sockets
      const eyeShutters = this.createEyeShutters(scaleFactor, center);
      eyeShutters.forEach((s) => owlPivot.add(s));

      this.animator = new OwlAnimator({
        owlPivot,
        modelRoot: root,
        eyeShutters,
        haloGroup,
        accentLight,
        animations: gltf.animations || [],
      });

      this.resize();
      this.syncLoop();
      if (typeof this.onReady === 'function') {
        this.onReady(this);
      }
    };

    loader.load(
      APP_CONFIG.modelUrl,
      handleLoaded,
      undefined,
      () => {
        // Fallback to original unoptimized GLB path if needed
        loader.load(APP_CONFIG.fallbackModelUrl, handleLoaded, undefined, () => {
          this.activateFallback('model-load-failed');
        });
      }
    );
  }

  createEyeShutters(scaleFactor, center) {
    const shutterMat = new THREE.MeshStandardMaterial({
      color: 0x10254b,
      metalness: 0.68,
      roughness: 0.34,
      emissive: 0x091833,
      emissiveIntensity: 0.35,
    });

    // Eye centers measured directly from GLB mesh geometry (+X: 0.238, 0.479, 0.548 | -X: -0.232, 0.490, 0.548)
    const eyeSpecs = [
      { x: 0.238, y: 0.479, z: 0.548, ry: 0.16 },
      { x: -0.232, y: 0.490, z: 0.548, ry: -0.16 },
    ];

    return eyeSpecs.map((spec) => {
      const geo = new THREE.CircleGeometry(0.145 * scaleFactor, 28);
      const mesh = new THREE.Mesh(geo, shutterMat);
      mesh.position.set(
        (spec.x - center.x) * scaleFactor,
        (spec.y - center.y) * scaleFactor,
        (spec.z - center.z) * scaleFactor
      );
      mesh.rotation.y = spec.ry;
      mesh.visible = false;
      return mesh;
    });
  }

  activateFallback(reason) {
    this.dispose();
    if (typeof this.onFallback === 'function') {
      this.onFallback(reason);
    }
  }

  setState(state) {
    this.animator?.setState(state);
  }

  setPointer(nx, ny) {
    this.animator?.setPointer(nx, ny);
  }

  setHovered(isHovered) {
    this.animator?.setHovered(isHovered);
  }

  triggerInteraction() {
    this.animator?.triggerInteraction();
  }

  resize() {
    if (!this.renderer || !this.camera || !this.container) return;
    const width = Math.max(88, this.container.clientWidth || 120);
    const height = Math.max(88, this.container.clientHeight || 120);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  syncLoop() {
    const rect = this.container.getBoundingClientRect();
    const isDisplayed = rect.width > 0 && rect.height > 0;
    const shouldRun =
      !this.isDisposed &&
      this.renderer &&
      this.isPageVisible &&
      this.isInViewport &&
      isDisplayed;

    if (shouldRun && this.rafId === null) {
      this.lastTime = performance.now();
      const tick = (now) => {
        if (this.isDisposed) return;
        const dt = (now - this.lastTime) / 1000;
        this.lastTime = now;
        this.animator?.update(dt);
        this.renderer.render(this.scene, this.camera);
        this.rafId = window.requestAnimationFrame(tick);
      };
      this.rafId = window.requestAnimationFrame(tick);
    } else if (!shouldRun && this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  dispose() {
    this.isDisposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this._io?.disconnect();
    this._loopObserver?.disconnect();
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);

    if (this.scene) {
      this.scene.traverse((obj) => {
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose?.());
        } else {
          obj.material?.dispose?.();
        }
      });
    }
    this.envRT?.dispose?.();
    this.pmrem?.dispose?.();
    this.renderer?.dispose?.();
  }
}

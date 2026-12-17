/**
 * Layered procedural & AnimationMixer controller for the 3D Robotic Owl.
 * Supports: idle, blink, looking, thinking, speaking, greeting, interaction.
 */

import * as THREE from '../assets/vendor/three/three.module.js';

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export class OwlAnimator {
  constructor({ owlPivot, modelRoot, eyeShutters = [], haloGroup = null, accentLight = null, animations = [] }) {
    this.owlPivot = owlPivot;
    this.modelRoot = modelRoot;
    this.eyeShutters = eyeShutters;
    this.haloGroup = haloGroup;
    this.accentLight = accentLight;

    // Initialize AnimationMixer only if the loaded GLB actually contains clips
    this.mixer = null;
    this.activeAction = null;
    if (Array.isArray(animations) && animations.length > 0 && modelRoot) {
      this.mixer = new THREE.AnimationMixer(modelRoot);
      const idleClip = animations[0];
      if (idleClip) {
        this.activeAction = this.mixer.clipAction(idleClip);
        this.activeAction.play();
      }
    }

    this.state = 'idle'; // 'idle' | 'thinking' | 'speaking' | 'greeting'
    this.stateTimer = 0;
    this.elapsed = 0;

    // Pointer look target normalized [-1..1]
    this.pointerX = 0;
    this.pointerY = 0;
    this.hovered = false;

    // Smoothly damped transform channels
    this.curYaw = 0;
    this.curPitch = 0;
    this.curRoll = 0;
    this.curY = 0;
    this.curScale = 1;

    // Blink scheduler
    this.blinkTimer = 1.6;
    this.blinkDuration = 0.22;
    this.blinkElapsed = -1;
    this.doubleBlinkQueued = false;

    // One-shot interaction bounce
    this.bounceEnergy = 0;
  }

  setState(nextState) {
    if (this.state === nextState && nextState !== 'greeting') return;
    this.state = nextState;
    this.stateTimer = 0;
    if (nextState === 'greeting') {
      this.triggerBlink(true);
      this.bounceEnergy = 1.0;
    }
  }

  setPointer(nx, ny) {
    this.pointerX = THREE.MathUtils.clamp(nx, -1, 1);
    this.pointerY = THREE.MathUtils.clamp(ny, -1, 1);
  }

  setHovered(isHovered) {
    this.hovered = Boolean(isHovered);
    if (isHovered) {
      this.bounceEnergy = Math.max(this.bounceEnergy, 0.45);
    }
  }

  triggerInteraction() {
    this.bounceEnergy = 1.0;
    this.triggerBlink(false);
  }

  triggerBlink(doubleBlink = false) {
    if (this.blinkElapsed < 0) {
      this.blinkElapsed = 0;
    }
    this.doubleBlinkQueued = doubleBlink;
  }

  update(rawDt) {
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;
    this.stateTimer += dt;

    if (this.mixer) {
      this.mixer.update(dt);
    }

    // --- 1. Natural Blinking ---
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.triggerBlink(Math.random() < 0.22);
      this.blinkTimer = 2.6 + Math.random() * 2.8;
    }

    let blinkAmount = 0;
    if (this.blinkElapsed >= 0) {
      this.blinkElapsed += dt;
      const p = this.blinkElapsed / this.blinkDuration;
      if (p >= 1) {
        this.blinkElapsed = -1;
        if (this.doubleBlinkQueued) {
          this.doubleBlinkQueued = false;
          this.blinkElapsed = 0;
        }
      } else {
        // Crisp natural close-open curve
        blinkAmount = Math.pow(Math.sin(p * Math.PI), 0.72);
      }
    }

    for (const pair of this.eyeShutters) {
      if (!pair?.upperLid || !pair?.lowerLid) continue;
      if (blinkAmount > 0.04) {
        pair.upperLid.visible = true;
        pair.lowerLid.visible = true;
        // Hinged top & bottom curved lids close smoothly to meet cleanly with a thin cyber crease
        pair.upperLid.scale.y = THREE.MathUtils.lerp(0.02, 1.01, blinkAmount);
        pair.lowerLid.scale.y = THREE.MathUtils.lerp(0.02, 0.99, blinkAmount);
      } else {
        pair.upperLid.visible = false;
        pair.lowerLid.visible = false;
      }
    }

    // --- 2. Organic Looking + Cursor Tracking ---
    const ambientLookX = Math.sin(this.elapsed * 0.65) * 0.09 + Math.sin(this.elapsed * 0.27) * 0.05;
    const ambientLookY = Math.cos(this.elapsed * 0.52) * 0.04;

    let targetYaw = this.pointerX * 0.34 + ambientLookX;
    let targetPitch = -this.pointerY * 0.16 + ambientLookY;
    let targetRoll = -this.pointerX * 0.05;
    let targetY = Math.sin(this.elapsed * 1.9) * 0.042;
    let targetScale = 1 + Math.sin(this.elapsed * 1.9) * 0.011;

    if (this.hovered) {
      targetY += 0.055;
      targetScale += 0.035;
    }

    // --- 3. Behavioral States (Thinking / Speaking / Greeting) ---
    let haloSpeed = 0.55;
    let lightIntensity = 1.35 + Math.sin(this.elapsed * 2.2) * 0.18;
    let lightColorHex = 0x38bdf8;

    if (this.state === 'thinking') {
      targetYaw = 0.24 + Math.sin(this.elapsed * 1.4) * 0.08;
      targetPitch = -0.13 + Math.cos(this.elapsed * 2.8) * 0.035;
      targetRoll = 0.09;
      targetY = 0.065 + Math.sin(this.elapsed * 3.1) * 0.025;
      haloSpeed = 2.6;
      lightIntensity = 1.9 + Math.sin(this.elapsed * 6.5) * 0.45;
      lightColorHex = 0x6effce;
    } else if (this.state === 'speaking') {
      const nod = Math.sin(this.elapsed * 9.5) * 0.055;
      const sway = Math.sin(this.elapsed * 3.8) * 0.085;
      targetYaw = this.pointerX * 0.18 + sway;
      targetPitch = nod - 0.03;
      targetRoll = Math.cos(this.elapsed * 4.5) * 0.045;
      targetY = 0.03 + Math.abs(Math.sin(this.elapsed * 4.8)) * 0.028;
      haloSpeed = 1.35;
      lightIntensity = 1.65 + Math.sin(this.elapsed * 8.0) * 0.3;
      lightColorHex = 0x38bdf8;
    } else if (this.state === 'greeting') {
      const t = this.stateTimer;
      const wave = Math.sin(t * 7.5) * Math.exp(-t * 1.6);
      targetYaw = wave * 0.38;
      targetPitch = -0.14 * Math.sin(Math.min(t, 1.2) * Math.PI);
      targetRoll = wave * 0.12;
      targetY = 0.1 * Math.abs(Math.sin(t * 4.5)) * Math.exp(-t * 1.3);
      targetScale = 1.05;
      haloSpeed = 2.2;
      lightIntensity = 2.1;
      lightColorHex = 0x6effce;
      if (t > 1.55) {
        this.state = 'idle';
      }
    }

    // Tactile click/hover bounce decay
    if (this.bounceEnergy > 0.001) {
      targetY += Math.sin(this.bounceEnergy * Math.PI) * 0.075;
      targetScale += this.bounceEnergy * 0.04;
      this.bounceEnergy = damp(this.bounceEnergy, 0, 7.5, dt);
    }

    // Smoothly interpolate all transforms
    this.curYaw = damp(this.curYaw, targetYaw, 7.5, dt);
    this.curPitch = damp(this.curPitch, targetPitch, 7.5, dt);
    this.curRoll = damp(this.curRoll, targetRoll, 6.5, dt);
    this.curY = damp(this.curY, targetY, 6.5, dt);
    this.curScale = damp(this.curScale, targetScale, 8.0, dt);

    if (this.owlPivot) {
      this.owlPivot.rotation.set(this.curPitch, this.curYaw, this.curRoll);
      this.owlPivot.position.y = this.curY;
      this.owlPivot.scale.setScalar(this.curScale);
    }

    if (this.haloGroup) {
      this.haloGroup.rotation.z += dt * haloSpeed;
      const pulse = 1 + Math.sin(this.elapsed * 2.4) * 0.03;
      this.haloGroup.scale.set(pulse, pulse, 1);
    }

    if (this.accentLight) {
      this.accentLight.intensity = damp(this.accentLight.intensity, lightIntensity, 8.0, dt);
      this.accentLight.color.setHex(lightColorHex);
    }
  }
}

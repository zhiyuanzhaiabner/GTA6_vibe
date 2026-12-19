import * as THREE from 'three';
import { WORLD } from '../core/config';
import type { InputManager } from '../core/input';

export interface CameraPreset {
  id: string;
  label: string;
  pos: [number, number, number];
  lookAt: [number, number, number];
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'financial',
    label: 'Financial District & Banks',
    pos: [52, 138, 290],
    lookAt: [330, 82, -90],
  },
  {
    id: 'market',
    label: 'Market St Storefronts',
    pos: [58, 7.5, 16],
    lookAt: [260, 22, 0],
  },
  {
    id: 'chinatown',
    label: 'Chinatown Walk-In Strip',
    pos: [6, 14, -262],
    lookAt: [120, 14, -440],
  },
  {
    id: 'goldengate',
    label: 'Golden Gate Bridge',
    pos: [-285, 145, WORLD.BRIDGE_SOUTH_Z + 110],
    lookAt: [0, 74, (WORLD.BRIDGE_SOUTH_Z + WORLD.BRIDGE_NORTH_Z) * 0.5],
  },
  {
    id: 'military',
    label: 'Fort Solis Air Base',
    pos: [WORLD.MILITARY_MIN_X + 60, 128, WORLD.MILITARY_MAX_Z + 80],
    lookAt: [
      (WORLD.MILITARY_MIN_X + WORLD.MILITARY_MAX_X) * 0.5,
      WORLD.MILITARY_BASE_Y + 6,
      (WORLD.MILITARY_MIN_Z + WORLD.MILITARY_MAX_Z) * 0.5,
    ],
  },
  {
    id: 'countryside',
    label: 'Marin & Wine Country',
    pos: [-360, 165, WORLD.COUNTRYSIDE_MAX_Z + 180],
    lookAt: [0, 48, (WORLD.COUNTRYSIDE_MIN_Z + WORLD.COUNTRYSIDE_MAX_Z) * 0.5],
  },
  {
    id: 'airport',
    label: 'SFO Intl Airport',
    pos: [WORLD.AIRPORT_MAX_X + 160, 145, WORLD.AIRPORT_MIN_Z - 140],
    lookAt: [
      (WORLD.AIRPORT_MIN_X + WORLD.AIRPORT_MAX_X) * 0.5,
      18,
      (WORLD.AIRPORT_MIN_Z + WORLD.AIRPORT_MAX_Z) * 0.5,
    ],
  },
  {
    id: 'port',
    label: 'Container Port',
    pos: [WORLD.PORT_MIN_X - 110, 125, WORLD.PORT_MAX_Z + 80],
    lookAt: [
      (WORLD.PORT_MIN_X + WORLD.PORT_MAX_X) * 0.5,
      18,
      (WORLD.PORT_MIN_Z + WORLD.PORT_MAX_Z) * 0.5,
    ],
  },
  {
    id: 'victorian',
    label: 'Painted Ladies / Lombard',
    pos: [-188, 72, -310],
    lookAt: [-188, 34, -445],
  },
  {
    id: 'wharf',
    label: "Fisherman's Wharf",
    pos: [890, 46, -240],
    lookAt: [690, 14, -180],
  },
  {
    id: 'mission',
    label: 'Mission & SoMa Murals',
    pos: [-20, 28, 360],
    lookAt: [210, 20, 440],
  },
  {
    id: 'park',
    label: 'Golden Gate Park',
    pos: [-580, 36, 160],
    lookAt: [-520, 10, 0],
  },
  {
    id: 'station',
    label: 'Central Station',
    pos: [-96, 22, 855],
    lookAt: [0, 8, 798],
  },
  {
    id: 'beach',
    label: 'Ocean Beach & Pier',
    pos: [WORLD.BEACH_WATERLINE_X - 90, 42, 180],
    lookAt: [WORLD.BEACH_BOARDWALK_X, 16, -60],
  },
];

export class FlyCamera {
  public yaw = 0;
  public pitch = 0;
  public baseSpeed = 54;
  public currentSpeed = 0;
  public velocity = new THREE.Vector3();

  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private forward = new THREE.Vector3();
  private right = new THREE.Vector3();
  private moveDir = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  private transitionActive = false;
  private targetPos = new THREE.Vector3();
  private targetYaw = 0;
  private targetPitch = 0;

  public orbitDemo = true;
  private orbitAngle = 0.0;

  constructor(public camera: THREE.PerspectiveCamera) {
    this.camera.rotation.order = 'YXZ';
    this.setLookAt(
      new THREE.Vector3(-64, 5.2, 34),
      new THREE.Vector3(-48, 8.5, -24)
    );
  }

  public setLookAt(pos: THREE.Vector3, target: THREE.Vector3): void {
    this.transitionActive = false;
    this.camera.position.copy(pos);
    const dir = target.clone().sub(pos).normalize();
    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.99, 0.99));
    this.applyRotation();
    this.velocity.set(0, 0, 0);
  }

  public flyTo(preset: CameraPreset, instant = false): void {
    const p = new THREE.Vector3(...preset.pos);
    const t = new THREE.Vector3(...preset.lookAt);
    if (instant) {
      this.setLookAt(p, t);
      return;
    }
    const dir = t.clone().sub(p).normalize();
    this.targetPos.copy(p);
    this.targetYaw = Math.atan2(-dir.x, -dir.z);
    this.targetPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.99, 0.99));
    this.transitionActive = true;
    this.velocity.set(0, 0, 0);
  }

  public getForward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
  }

  private applyRotation(): void {
    this.euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);
  }

  public update(dt: number, input: InputManager): void {
    if (this.orbitDemo) {
      this.orbitAngle += dt * 0.042;
      const r = 580;
      const ox = 80 + Math.cos(this.orbitAngle + 2.1) * r;
      const oz = -240 + Math.sin(this.orbitAngle + 2.1) * r;
      const oy = 175 + Math.sin(this.orbitAngle * 1.4) * 22;
      this.setLookAt(new THREE.Vector3(ox, oy, oz), new THREE.Vector3(140, 62, -260));
      return;
    }

    // Mouse look
    const { dx, dy } = input.consumeLook();
    if (dx !== 0 || dy !== 0) {
      this.transitionActive = false;
      const sens = 0.0022;
      this.yaw -= dx * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -Math.PI * 0.49, Math.PI * 0.49);
    }

    // Scroll wheel adjusts fly speed smoothly
    const wheel = input.consumeWheel();
    if (wheel !== 0) {
      this.baseSpeed = THREE.MathUtils.clamp(this.baseSpeed * (wheel < 0 ? 1.18 : 0.85), 10, 380);
    }

    // Keyboard movement cancels smooth transition
    const fwdIn = (input.isDown('KeyW') || input.isDown('ArrowUp') ? 1 : 0) -
      (input.isDown('KeyS') || input.isDown('ArrowDown') ? 1 : 0);
    const sideIn = (input.isDown('KeyD') || input.isDown('ArrowRight') ? 1 : 0) -
      (input.isDown('KeyA') || input.isDown('ArrowLeft') ? 1 : 0);
    const upIn = (input.isDown('KeyE') || input.isDown('Space') ? 1 : 0) -
      (input.isDown('KeyQ') || input.isDown('KeyC') ? 1 : 0);

    if (fwdIn !== 0 || sideIn !== 0 || upIn !== 0) {
      this.transitionActive = false;
    }

    if (this.transitionActive) {
      const k = 1 - Math.exp(-4.5 * dt);
      this.camera.position.lerp(this.targetPos, k);
      let dyaw = this.targetYaw - this.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      this.yaw += dyaw * k;
      this.pitch += (this.targetPitch - this.pitch) * k;
      this.applyRotation();
      if (this.camera.position.distanceToSquared(this.targetPos) < 0.08) {
        this.transitionActive = false;
      }
      this.currentSpeed = this.camera.position.distanceTo(this.targetPos) * 4;
      return;
    }

    this.applyRotation();
    this.forward.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.right.crossVectors(this.forward, this.up).normalize();

    this.moveDir.set(0, 0, 0);
    this.moveDir.addScaledVector(this.forward, fwdIn);
    this.moveDir.addScaledVector(this.right, sideIn);
    this.moveDir.addScaledVector(this.up, upIn);
    if (this.moveDir.lengthSq() > 0) this.moveDir.normalize();

    const mult =
      input.isDown('ShiftLeft') || input.isDown('ShiftRight')
        ? 2.8
        : input.isDown('ControlLeft') || input.isDown('ControlRight')
          ? 0.28
          : 1.0;

    const targetVel = this.moveDir.multiplyScalar(this.baseSpeed * mult);
    const damp = 1 - Math.exp(-8.5 * dt);
    this.velocity.lerp(targetVel, damp);
    this.camera.position.addScaledVector(this.velocity, dt);

    // Keep camera above ocean floor / underground
    if (this.camera.position.y < 1.1) {
      this.camera.position.y = 1.1;
      if (this.velocity.y < 0) this.velocity.y = 0;
    }
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, WORLD.COUNTRYSIDE_MIN_X - 400, WORLD.COUNTRYSIDE_MAX_X + 400);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, WORLD.COUNTRYSIDE_MIN_Z - 300, WORLD.AIRPORT_MAX_Z + 400);
    this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 1.1, 1200);

    this.currentSpeed = this.velocity.length();
  }
}

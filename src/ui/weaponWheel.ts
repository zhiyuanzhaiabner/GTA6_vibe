import { WEAPON_LIST } from '../core/config';
import type { WeaponId, WeaponSpec } from '../core/types';

const WHEEL_SIZE = 440;
const WHEEL_CENTER = WHEEL_SIZE / 2;
const INNER_R = 88;
const OUTER_R = 198;
const LABEL_R = 144;
const GAP_RAD = 0.032;

function polarToCartesian(cx: number, cy: number, r: number, angleRad: number): [number, number] {
  return [cx + Math.cos(angleRad) * r, cy + Math.sin(angleRad) * r];
}

function buildWedgePath(startAngle: number, endAngle: number): string {
  const a0 = startAngle + GAP_RAD / 2;
  const a1 = endAngle - GAP_RAD / 2;
  const [ox0, oy0] = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, OUTER_R, a0);
  const [ox1, oy1] = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, OUTER_R, a1);
  const [ix1, iy1] = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, INNER_R, a1);
  const [ix0, iy0] = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, INNER_R, a0);
  const largeArc = a1 - a0 > Math.PI ? 1 : 0;

  return [
    `M ${ox0.toFixed(2)} ${oy0.toFixed(2)}`,
    `A ${OUTER_R} ${OUTER_R} 0 ${largeArc} 1 ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `L ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    `A ${INNER_R} ${INNER_R} 0 ${largeArc} 0 ${ix0.toFixed(2)} ${iy0.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function getWeaponGlyph(id: WeaponId): string {
  switch (id) {
    case 'pistol':
      return '🔫';
    case 'pdw':
      return '⚡';
    case 'carbine':
      return '🎯';
    case 'sniper':
      return '⊕';
    case 'shotgun':
      return '💥';
    case 'minigun':
      return '⚙';
    case 'rpg':
      return '🚀';
    case 'sticky':
      return '💣';
    default:
      return '•';
  }
}

export class WeaponWheel {
  public isOpen = false;

  private root: HTMLElement;
  private wedgePaths = new Map<WeaponId, SVGPathElement>();
  private wedgeLabels = new Map<WeaponId, HTMLElement>();
  private elCenterName!: HTMLElement;
  private elCenterCat!: HTMLElement;
  private elCenterAmmo!: HTMLElement;
  private elCursorDot!: HTMLElement;

  private highlightedId: WeaponId = WEAPON_LIST[0].id;
  private initialId: WeaponId = WEAPON_LIST[0].id;
  private cursorX = 0;
  private cursorY = 0;
  private onSelect: (id: WeaponId) => void;

  constructor(onSelect: (id: WeaponId) => void) {
    this.onSelect = onSelect;
    this.root = document.createElement('div');
    this.root.id = 'weapon-wheel-overlay';
    this.root.className = 'weapon-wheel-overlay';
    this.render();
    document.body.appendChild(this.root);
    this.setHighlighted(this.highlightedId);
  }

  private render(): void {
    const count = WEAPON_LIST.length;
    const step = (Math.PI * 2) / count;

    const svgWedges = WEAPON_LIST.map((w, i) => {
      const mid = -Math.PI / 2 + i * step;
      const start = mid - step / 2;
      const end = mid + step / 2;
      const d = buildWedgePath(start, end);
      return `<path class="ww-wedge" data-weapon="${w.id}" d="${d}" />`;
    }).join('');

    const htmlLabels = WEAPON_LIST.map((w, i) => {
      const mid = -Math.PI / 2 + i * step;
      const [lx, ly] = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, LABEL_R, mid);
      const pctX = (lx / WHEEL_SIZE) * 100;
      const pctY = (ly / WHEEL_SIZE) * 100;
      return `
        <div class="ww-label" data-weapon-label="${w.id}" style="left:${pctX.toFixed(2)}%;top:${pctY.toFixed(2)}%;">
          <div class="ww-label-top">
            <span class="ww-glyph">${getWeaponGlyph(w.id)}</span>
            <span class="ww-cat">${w.category}</span>
          </div>
          <div class="ww-name">${w.name}</div>
          <div class="ww-ammo">∞</div>
        </div>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="ww-stage">
        <svg class="ww-svg" viewBox="0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}" width="${WHEEL_SIZE}" height="${WHEEL_SIZE}">
          <circle class="ww-outer-halo" cx="${WHEEL_CENTER}" cy="${WHEEL_CENTER}" r="${OUTER_R + 6}" />
          ${svgWedges}
          <circle class="ww-inner-ring" cx="${WHEEL_CENTER}" cy="${WHEEL_CENTER}" r="${INNER_R - 4}" />
        </svg>
        <div class="ww-labels">${htmlLabels}</div>
        <div class="ww-cursor-dot" id="ww-cursor-dot"></div>
        <div class="ww-center">
          <div class="ww-center-cat" id="ww-center-cat">HANDGUN</div>
          <div class="ww-center-name" id="ww-center-name">Heavy Pistol</div>
          <div class="ww-center-ammo" id="ww-center-ammo">∞ AMMO</div>
          <div class="ww-center-hint">TAB / CLICK</div>
        </div>
      </div>
    `;

    this.elCenterName = this.root.querySelector('#ww-center-name')!;
    this.elCenterCat = this.root.querySelector('#ww-center-cat')!;
    this.elCenterAmmo = this.root.querySelector('#ww-center-ammo')!;
    this.elCursorDot = this.root.querySelector('#ww-cursor-dot')!;

    this.root.querySelectorAll<SVGPathElement>('.ww-wedge').forEach((path) => {
      const id = path.dataset.weapon as WeaponId;
      this.wedgePaths.set(id, path);
      path.addEventListener('mouseenter', () => {
        if (!this.isOpen) return;
        this.setHighlighted(id);
      });
      path.addEventListener('mousedown', (e) => {
        if (!this.isOpen) return;
        e.preventDefault();
        e.stopPropagation();
        this.setHighlighted(id);
        this.initialId = id;
        this.onSelect(id);
      });
    });

    this.root.querySelectorAll<HTMLElement>('.ww-label').forEach((label) => {
      const id = label.dataset.weaponLabel as WeaponId;
      this.wedgeLabels.set(id, label);
    });
  }

  public open(currentId: WeaponId): void {
    this.isOpen = true;
    this.initialId = currentId;
    this.cursorX = 0;
    this.cursorY = 0;
    this.updateCursorDot();
    this.setHighlighted(currentId);
    this.root.classList.add('open');
  }

  public close(): WeaponId | null {
    if (!this.isOpen) return null;
    this.isOpen = false;
    this.root.classList.remove('open');
    const chosen = this.highlightedId;
    if (chosen && chosen !== this.initialId) {
      this.onSelect(chosen);
    }
    return chosen;
  }

  public setHighlighted(id: WeaponId): void {
    const spec: WeaponSpec | undefined = WEAPON_LIST.find((w) => w.id === id);
    if (!spec) return;
    this.highlightedId = id;

    this.wedgePaths.forEach((path, wId) => {
      path.classList.toggle('active', wId === id);
    });
    this.wedgeLabels.forEach((label, wId) => {
      label.classList.toggle('active', wId === id);
    });

    this.elCenterCat.textContent = spec.category;
    this.elCenterName.textContent = spec.name;
    this.elCenterAmmo.textContent = spec.id === 'sticky' ? '∞ C4 · RMB DETONATE' : '∞ AMMO';
  }

  public handleMouseMove(dx: number, dy: number): void {
    if (!this.isOpen) return;
    this.cursorX += dx;
    this.cursorY += dy;

    const maxR = 115;
    const dist = Math.hypot(this.cursorX, this.cursorY);
    if (dist > maxR) {
      const scale = maxR / dist;
      this.cursorX *= scale;
      this.cursorY *= scale;
    }

    this.updateCursorDot();

    if (dist > 18) {
      let angle = Math.atan2(this.cursorY, this.cursorX) + Math.PI / 2;
      if (angle < 0) angle += Math.PI * 2;
      const step = (Math.PI * 2) / WEAPON_LIST.length;
      const idx = Math.floor(((angle + step / 2) % (Math.PI * 2)) / step);
      const weapon = WEAPON_LIST[idx];
      if (weapon && weapon.id !== this.highlightedId) {
        this.setHighlighted(weapon.id);
      }
    }
  }

  private updateCursorDot(): void {
    const clampedR = Math.min(Math.hypot(this.cursorX, this.cursorY), INNER_R - 14);
    const angle = Math.atan2(this.cursorY, this.cursorX);
    const x = Math.cos(angle) * clampedR;
    const y = Math.sin(angle) * clampedR;
    this.elCursorDot.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    this.elCursorDot.style.opacity = clampedR > 12 ? '1' : '0';
  }
}

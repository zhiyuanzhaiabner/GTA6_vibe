export class InputManager {
  private keysDown = new Set<string>();
  private keysPressed = new Set<string>();
  private mouseButtons = new Set<number>();
  private mousePressed = new Set<number>();
  private lookDX = 0;
  private lookDY = 0;
  private wheelDelta = 0;
  private isDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  public pointerLocked = false;
  public mouseX = window.innerWidth * 0.5;
  public mouseY = window.innerHeight * 0.5;
  public uiBlocking = false;
  private canvas: HTMLCanvasElement;
  private onUserGestureCallbacks: (() => void)[] = [];
  private gestureFired = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.bind();
  }

  public onFirstGesture(cb: () => void): void {
    if (this.gestureFired) {
      cb();
      return;
    }
    this.onUserGestureCallbacks.push(cb);
  }

  private fireGesture(): void {
    if (this.gestureFired) return;
    this.gestureFired = true;
    for (const cb of this.onUserGestureCallbacks) cb();
    this.onUserGestureCallbacks.length = 0;
  }

  public requestPointerLock(): void {
    try {
      const result = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          // Pointer lock can be rejected in automated browsers; drag-look remains active.
        });
      }
    } catch {
      // Ignore pointer lock rejection.
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore.
      }
    }
  }

  private bind(): void {
    window.addEventListener('keydown', (e) => {
      this.fireGesture();
      if (e.code === 'Tab' || e.code === 'F1' || e.code === 'Space') {
        if (!this.uiBlocking || e.code === 'Tab' || e.code === 'F1') {
          e.preventDefault();
        }
      }
      if (!e.repeat && !this.keysDown.has(e.code)) {
        this.keysPressed.add(e.code);
      }
      this.keysDown.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.mouseButtons.clear();
      this.isDragging = false;
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });

    document.addEventListener('pointerlockerror', () => {
      this.pointerLocked = false;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      this.fireGesture();
      if (this.uiBlocking) return;
      if (!this.mouseButtons.has(e.button)) {
        this.mousePressed.add(e.button);
      }
      this.mouseButtons.add(e.button);
      if (e.button === 2 || (!this.pointerLocked && e.button === 1)) {
        this.isDragging = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
      if (e.button === 0 && !this.pointerLocked && !this.uiBlocking) {
        this.requestPointerLock();
      }
    });

    window.addEventListener('mouseup', (e) => {
      this.mouseButtons.delete(e.button);
      if (e.button === 2 || e.button === 1) {
        this.isDragging = false;
      }
    });

    window.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      if (this.uiBlocking) return;
      if (this.pointerLocked) {
        this.lookDX += Math.max(-180, Math.min(180, e.movementX));
        this.lookDY += Math.max(-180, Math.min(180, e.movementY));
      } else if (this.isDragging) {
        this.lookDX += (e.clientX - this.lastMouseX) * 1.35;
        this.lookDY += (e.clientY - this.lastMouseY) * 1.35;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener(
      'wheel',
      (e) => {
        if (this.uiBlocking) return;
        if (Math.abs(e.deltaY) > 1) {
          this.wheelDelta += Math.sign(e.deltaY);
        }
      },
      { passive: true }
    );
  }

  public isDown(code: string): boolean {
    if (this.uiBlocking) return false;
    return this.keysDown.has(code);
  }

  public isDownRaw(code: string): boolean {
    return this.keysDown.has(code);
  }

  public wasPressed(code: string): boolean {
    if (this.uiBlocking) return false;
    return this.keysPressed.has(code);
  }

  public wasPressedRaw(code: string): boolean {
    return this.keysPressed.has(code);
  }

  public isMouseDown(button: number): boolean {
    if (this.uiBlocking) return false;
    return this.mouseButtons.has(button);
  }

  public wasMousePressed(button: number): boolean {
    if (this.uiBlocking) return false;
    return this.mousePressed.has(button);
  }

  public consumeLook(): { dx: number; dy: number } {
    const dx = this.lookDX;
    const dy = this.lookDY;
    this.lookDX = 0;
    this.lookDY = 0;
    return { dx, dy };
  }

  public consumeWheel(): number {
    const d = this.wheelDelta;
    this.wheelDelta = 0;
    return d;
  }

  public endFrame(): void {
    this.keysPressed.clear();
    this.mousePressed.clear();
  }
}

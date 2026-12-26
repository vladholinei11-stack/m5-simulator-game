import { clamp, damp } from '../util/geo';
import type { Settings } from './Settings';

export interface DriveInput { throttle: number; brake: number; steer: number; handbrake: number; }
export type Action = 'pause' | 'reset' | 'headlights' | 'left' | 'right' | 'hazard' | 'wipers' | 'mode' | 'time' | 'weather' | 'horn' | 'hornUp' | 'screen';

/** A source of analogue driving input. Steering wheels, pads and keyboards all implement this. */
export interface InputDevice { id: string; poll(dt: number, speed: number): DriveInput | null; }

const KEYMAP: Record<string, Action> = {
  Escape: 'pause', KeyR: 'reset', KeyL: 'headlights', KeyQ: 'left', KeyE: 'right', KeyX: 'hazard',
  KeyV: 'wipers', KeyM: 'mode', KeyT: 'time', KeyY: 'weather', KeyH: 'horn', KeyI: 'screen',
};

class KeyboardDevice implements InputDevice {
  id = 'keyboard'; private th = 0; private br = 0; private st = 0;
  constructor(private keys: Set<string>, private settings: Settings) {}
  private any(...k: string[]) { return k.some(c => this.keys.has(c)); }
  poll(dt: number, speed: number): DriveInput {
    const w = this.any('KeyW', 'ArrowUp'), s = this.any('KeyS', 'ArrowDown');
    this.th = damp(this.th, w ? 1 : 0, w ? 5 : 12, dt);
    this.br = damp(this.br, s ? 1 : 0, s ? 6 : 14, dt);
    const target = (this.any('KeyD', 'ArrowRight') ? 1 : 0) - (this.any('KeyA', 'ArrowLeft') ? 1 : 0);
    // a speed-sensitive limit keeps a digital key usable at 250 km/h
    const limit = 1 / (1 + Math.pow(speed / 19, 1.7));
    this.st = damp(this.st, target * limit, (target === 0 ? 4.2 : 2.6) * this.settings.data.steerSpeed, dt);
    if (Math.abs(this.st) < 0.0005) this.st = 0;
    return { throttle: this.th, brake: this.br, steer: this.st, handbrake: this.keys.has('Space') ? 1 : 0 };
  }
}

/** Gamepads and USB racing wheels exposed through the Gamepad API. */
class GamepadDevice implements InputDevice {
  id = 'gamepad'; private seen = false; private prev: boolean[] = [];
  constructor(private settings: Settings, private act: (a: Action) => void) {}
  poll(): DriveInput | null {
    const gp = [...(navigator.getGamepads?.() ?? [])].find(g => g && g.connected);
    if (!gp) { this.seen = false; return null; }
    const wheel = gp.mapping !== 'standard' || /wheel|racing|g29|g27|g920|g923|t300|t150|fanatec|moza/i.test(gp.id);
    const ax = (i: number) => gp.axes[i] ?? 0, bt = (i: number) => gp.buttons[i]?.value ?? 0;
    let steer: number, throttle: number, brake: number;
    if (wheel) {
      const pedal = (i: number) => (ax(i) === 0 && !this.seen ? 0 : clamp((1 - ax(i)) / 2)); // pedals report 0 until first touched
      steer = ax(0); throttle = pedal(2); brake = pedal(gp.axes.length > 5 ? 5 : 3);
    } else {
      const d = 0.08, x = ax(0);
      steer = Math.abs(x) < d ? 0 : Math.sign(x) * Math.pow((Math.abs(x) - d) / (1 - d), 1.7) * 0.75; throttle = bt(7); brake = bt(6);
    }
    if (throttle > 0.02 || brake > 0.02 || Math.abs(steer) > 0.02) this.seen = true;
    const map: [number, Action][] = [[9, 'pause'], [3, 'reset'], [4, 'left'], [5, 'right'], [2, 'headlights'], [1, 'wipers'], [8, 'mode']];
    for (const [b, a] of map) { const p = !!gp.buttons[b]?.pressed; if (p && !this.prev[b]) this.act(a); this.prev[b] = p; }
    if (!this.seen) return null;
    return { throttle, brake, steer: this.settings.data.wheelInvert ? -steer : steer, handbrake: bt(0) };
  }
}

export class Input {
  readonly state: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
  look = { x: 0, y: 0 }; enabled = false;
  private drag = false;
  private keys = new Set<string>(); private devices: InputDevice[]; private ls: ((a: Action) => void)[] = [];
  /** Tests and replays can drive the car by assigning this. */
  override: Partial<DriveInput> | null = null;

  constructor(settings: Settings, dom: HTMLElement) {
    const act = (a: Action) => this.ls.forEach(l => l(a));
    this.devices = [new GamepadDevice(settings, act), new KeyboardDevice(this.keys, settings)];
    addEventListener('keydown', e => {
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && this.enabled) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code); const a = KEYMAP[e.code]; if (a) act(a);
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); if (e.code === 'KeyH') act('hornUp'); });
    addEventListener('blur', () => { this.keys.clear(); act('hornUp'); });
    dom.addEventListener('pointerdown', e => { if (this.enabled) { this.drag = true; try { dom.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } } });
    dom.addEventListener('pointerup', () => { this.drag = false; });
    dom.addEventListener('pointercancel', () => { this.drag = false; });
    dom.addEventListener('pointermove', e => {
      if (!this.drag) return;
      const k = 0.0032 * settings.data.lookSens;
      this.look.x = clamp(this.look.x - e.movementX * k, -1.75, 1.35); this.look.y = clamp(this.look.y - e.movementY * k, -0.95, 0.42);
    });
  }
  on(l: (a: Action) => void) { this.ls.push(l); }
  /** Extension point: put a new device in front of the built-in ones. */
  addDevice(d: InputDevice) { this.devices.unshift(d); }
  update(dt: number, speed: number) {
    // the head returns to straight ahead once the mouse is released and the car is rolling
    if (!this.drag && speed > 1.5) { this.look.x = damp(this.look.x, 0, 2.2, dt); this.look.y = damp(this.look.y, 0, 2.2, dt); }
    let got: DriveInput | null = null;
    for (const d of this.devices) { const r = d.poll(dt, speed); if (r) { got = r; break; } }
    Object.assign(this.state, this.enabled && got ? got : { throttle: 0, brake: 0, steer: 0, handbrake: 0 }, this.override ?? {});
  }
}

import * as THREE from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { DriverCamera } from '../camera/DriverCamera';
import { Environment } from '../environment/Environment';
import { Graphics } from '../graphics/Graphics';
import { G } from '../graphics/globals';
import { manager, noiseTexture } from '../graphics/textures';
import { AMBIENT, Cockpit } from '../interior/Cockpit';
import { MODES } from '../interior/Displays';
import { Menu } from '../ui/Menu';
import { damp, V } from '../util/geo';
import { Vehicle } from '../vehicle/Vehicle';
import { Action, Input } from './Input';
import { Settings, WeatherMode } from './Settings';

const frame = () => new Promise<void>(r => { const t = setTimeout(r, 60); requestAnimationFrame(() => { clearTimeout(t); r(); }); });

export class Game {
  readonly settings = new Settings(); readonly menu: Menu; gfx!: Graphics; env!: Environment; cockpit!: Cockpit; car!: Vehicle; input!: Input; camera = new DriverCamera(); audio: AudioEngine;
  playing = false; private lights = 1; private lightK = 1; private ind = 0; private hazard = false; private blinkT = 0; private indTurn = false; private last = 0; private avg = 16; private adaptT = 0; private hold = 0; private rose = false; private fpsT = 0; private frames = 0; private tail = new THREE.PointLight(0xff1408, 0, 14, 1.8);

  constructor(private canvas: HTMLCanvasElement, ui: HTMLElement) { this.menu = new Menu(ui, this.settings); this.audio = new AudioEngine(this.settings); }

  async init() {
    const m = this.menu; m.progress(0.06, 'Графика'); await frame(); G.uNoise.value = noiseTexture(); this.gfx = new Graphics(this.canvas, this.settings);
    const loaded = new Promise<void>(r => { manager.onLoad = () => r(); setTimeout(r, 20000); });
    m.progress(0.2, 'Сажаю лес'); await frame(); this.env = new Environment(this.gfx, this.settings); this.gfx.world.add(this.tail);
    m.progress(0.45, 'Собираю салон'); await frame(); this.cockpit = new Cockpit(this.gfx, this.env, this.settings);
    m.progress(0.68, 'Физика'); await frame(); this.car = await Vehicle.create(this.env); this.input = new Input(this.settings, this.canvas); this.input.on(a => this.action(a));
    m.progress(0.8, 'Текстуры'); await loaded; m.progress(0.92, 'Шейдеры'); await frame(); this.tick(1 / 60); this.tick(1 / 60); this.cockpit.displays.update(2, this.car.state, this.info(), 1, true);
    this.wire(); m.progress(1, 'Готово'); m.show('main'); this.last = performance.now(); this.gfx.renderer.setAnimationLoop(t => this.loop(t));
  }

  private wire() {
    const m = this.menu; m.onStart = () => this.play(); m.onResume = () => this.play(); m.onReset = () => this.car.reset(); m.onQuit = () => { this.car.place(30); m.show('main'); };
    addEventListener('resize', () => this.gfx.resize()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); }); addEventListener('gamepadconnected', () => m.say('Контроллер подключён'));
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.pause(); m.say('Видеокарта сбросила контекст, перезагрузите страницу'); });
    this.settings.onChange(k => {
      if (['quality', 'dof', 'bloom', 'all'].includes(k)) { this.gfx.scale = 1; this.gfx.rebuild(); if (k === 'quality' || k === 'all') { this.env.applyQuality(); this.cockpit.applyQuality(); } }
      if (k === 'fov') this.gfx.resize(); if (k === 'time' || k === 'all') this.env.time = this.settings.data.time; if (k === 'weather' || k === 'all') this.env.weather.snap(this.settings.data.weather);
      if (k === 'adaptive' && !this.settings.data.adaptive) { this.gfx.scale = 1; this.gfx.resize(); } if (k === 'showFps' && !this.settings.data.showFps) this.menu.setFps(null);
    });
  }
  play() { this.playing = true; this.input.enabled = true; this.menu.show(null); (document.activeElement as HTMLElement | null)?.blur(); this.last = performance.now(); void this.audio.start().then(() => this.audio.setPaused(!this.playing)); }
  pause() { if (!this.playing) return; this.playing = false; this.input.enabled = false; this.audio.setPaused(true); this.menu.show('pause'); }

  private action(a: Action) {
    const m = this.menu; if (a === 'pause') { if (this.playing) this.pause(); else m.escape(); return; } if (a === 'hornUp') { this.audio.setHorn(false); return; } if (!this.playing) return; const D = this.settings.data;
    if (a === 'reset') { this.car.reset(); m.say('Машина на дороге'); } if (a === 'headlights') { this.lights = (this.lights + 1) % 3; m.say(['Фары выключены', 'Ближний свет', 'Дальний свет'][this.lights]); }
    if (a === 'left' || a === 'right') { const d = a === 'left' ? -1 : 1; this.hazard = false; this.ind = this.ind === d ? 0 : d; this.blinkT = 0; this.indTurn = false; } if (a === 'hazard') { this.hazard = !this.hazard; this.ind = 0; this.blinkT = 0; }
    if (a === 'wipers') { const g = this.cockpit.glass, o = [4, 0, 1, 2, 3]; g.mode = o[(o.indexOf(g.mode) + 1) % 5]; m.say(['Дворники выключены', 'Дворники с паузой', 'Дворники', 'Дворники быстро', 'Дворники авто'][g.mode]); }
    if (a === 'mode') { this.car.cycleMode(); m.say(MODES[this.car.state.mode].name); } if (a === 'horn') this.audio.setHorn(true); if (a === 'screen') { this.settings.set('ambient', (D.ambient + 1) % AMBIENT.length); }
    if (a === 'time') { this.settings.set('time', (this.env.time + 1) % 24); m.say(`Время ${String(Math.floor(this.env.time)).padStart(2, '0')}:${String(Math.floor((this.env.time % 1) * 60)).padStart(2, '0')}`); }
    if (a === 'weather') { const o: WeatherMode[] = ['clear', 'light', 'heavy', 'dynamic'], n = o[(o.indexOf(D.weather) + 1) % 4]; this.settings.set('weather', n); m.say({ clear: 'Ясно', light: 'Снег', heavy: 'Метель', dynamic: 'Погода меняется' }[n]); }
  }
  private get blink() { return this.blinkT % 0.72 < 0.36; }
  private info() { const b = this.blink, e = this.env; return { lights: this.lights, left: b && (this.hazard || this.ind < 0), right: b && (this.hazard || this.ind > 0), time: e.time, temp: -9 - Math.round(4 * e.sky.night), units: this.settings.data.units, ambient: '', s: this.car.s, snow: e.weather.snow }; }

  /** One simulation and render step. Exposed so that tests can run the game deterministically. */
  tick(dt: number) {
    G.uTime.value += dt; const { car, env, input, gfx } = this, S = car.state; this.blinkT += dt; S.assists = this.settings.data.assists;
    if (this.playing) { input.update(dt, Math.abs(S.speed)); car.update(dt, input.state); if (this.ind) { if (S.steerAngle * this.ind > 1.1) this.indTurn = true; else if (this.indTurn && S.steerAngle * this.ind < 0.25) { this.ind = 0; this.indTurn = false; } } }
    this.lightK = damp(this.lightK, this.lights, 14, dt); this.camera.update(dt, car, input, this.settings, gfx.cabinCam, gfx.worldCam, G.uTime.value);
    const eu = new THREE.Euler().setFromQuaternion(car.quat, 'YXZ'); env.update(dt, { pos: car.pos, quat: car.quat, vel: car.vel, s: car.s, lat: car.lat, dir: car.dir, lights: this.lightK, yaw: eu.y }, gfx.worldCam.position);
    this.tail.position.copy(V(0, 0.75, 3.0).applyQuaternion(car.quat).add(car.pos)); this.tail.intensity = (this.lights ? 3.2 : 0) + S.brake * 22; this.tail.color.setHex(car.drive.reverse ? 0xffe8d8 : 0xff1408);
    this.cockpit.update(dt, S, this.info(), car); if (this.playing) this.audio.update(dt, car, { blink: this.blink, blinking: !!this.ind || this.hazard, wipe: this.cockpit.glass.swish, snow: env.weather.snow });
    gfx.render({ dt, time: G.uTime.value, exposure: env.sky.exposure, night: env.sky.night, extra: r => this.cockpit.offscreen(r, dt, S.speed, car.matrix) }); this.frames++;
  }
  private loop(now: number) {
    const raw = now - this.last; this.last = now; const dt = Math.min(0.05, Math.max(0.001, raw / 1000)); this.tick(dt); if (raw < 250) this.avg += (Math.min(raw, 60) - this.avg) * 0.05;
    // dynamic resolution keeps the frame time under 16.7 ms without touching the look of materials
    if (this.settings.data.adaptive && this.frames > 240 && (this.adaptT += dt) > 1) {
      this.adaptT = 0; this.hold--; const g = this.gfx; let s = g.scale;
      if (this.avg > 18.6) { if (this.rose) this.hold = 25; s = Math.max(0.68, s - (this.avg > 25 ? 0.12 : 0.06)); this.rose = false; }
      // on a 60 Hz display a steady frame time cannot show spare capacity, so climb step by step and back off if it was too much
      else if (s < 1 && this.hold <= 0) { s = Math.min(1, s + 0.06); this.rose = true; this.hold = 2; } else this.rose = false;
      if (Math.abs(s - g.scale) > 0.01) { g.scale = s; g.resize(); }
    }
    if (this.settings.data.showFps && (this.fpsT += dt) > 0.4) { this.fpsT = 0; const i = this.gfx.renderer.info.render; this.menu.setFps(`${Math.round(1000 / this.avg)} FPS  ${this.gfx.w}×${this.gfx.h}  ${i.calls} вызовов  ${(i.triangles / 1e6).toFixed(1)}M`); }
  }
}

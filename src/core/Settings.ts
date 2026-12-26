export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export interface GfxPreset { scale: number; msaa: number; shadow: number; cabinShadow: number; ao: boolean; aoHalf: boolean; mirrors: number; lamps: number; dist: number; lod: number; }
export const PRESETS: Record<Quality, GfxPreset> = {
  low: { scale: 0.75, msaa: 0, shadow: 1024, cabinShadow: 1024, ao: false, aoHalf: true, mirrors: 0.5, lamps: 2, dist: 170, lod: 0.6 },
  medium: { scale: 0.9, msaa: 2, shadow: 2048, cabinShadow: 2048, ao: true, aoHalf: true, mirrors: 0.75, lamps: 2, dist: 220, lod: 0.8 },
  high: { scale: 1, msaa: 4, shadow: 2048, cabinShadow: 2048, ao: true, aoHalf: true, mirrors: 1, lamps: 3, dist: 280, lod: 1 },
  ultra: { scale: 1.1, msaa: 4, shadow: 2048, cabinShadow: 2560, ao: true, aoHalf: true, mirrors: 1.25, lamps: 4, dist: 330, lod: 1.25 },
};
export type WeatherMode = 'clear' | 'light' | 'heavy' | 'dynamic';
export interface SettingsData {
  quality: Quality; dof: boolean; motionBlur: boolean; bloom: boolean; adaptive: boolean; fov: number; headMotion: number; showFps: boolean;
  master: number; engine: number; road: number; ambience: number;
  steerSpeed: number; lookSens: number; assists: boolean; wheelInvert: boolean;
  time: number; dayLength: number; weather: WeatherMode; ambient: number; units: 'kmh' | 'mph';
}
const DEFAULTS: SettingsData = {
  quality: 'high', dof: true, motionBlur: true, bloom: true, adaptive: true, fov: 60, headMotion: 0.7, showFps: false,
  master: 0.8, engine: 0.9, road: 0.8, ambience: 0.8,
  steerSpeed: 1, lookSens: 1, assists: true, wheelInvert: false,
  time: 23.2, dayLength: 0, weather: 'dynamic', ambient: 0, units: 'kmh',
};
const KEY = 'm5-sim-settings-v2';
type Listener = (k: keyof SettingsData | 'all') => void;

export class Settings {
  data: SettingsData = { ...DEFAULTS };
  private ls: Listener[] = [];
  constructor() { try { Object.assign(this.data, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* corrupted storage falls back to defaults */ } }
  get gfx() { return PRESETS[this.data.quality]; }
  set<K extends keyof SettingsData>(k: K, v: SettingsData[K]) { this.data[k] = v; this.save(); this.ls.forEach(l => l(k)); }
  reset() { this.data = { ...DEFAULTS }; this.save(); this.ls.forEach(l => l('all')); }
  onChange(l: Listener) { this.ls.push(l); }
  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* private mode */ } }
}

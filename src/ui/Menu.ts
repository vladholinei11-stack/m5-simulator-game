import type { Settings, SettingsData } from '../core/Settings';
import { AMBIENT } from '../interior/Cockpit';
import './menu.css';

type Screen = 'main' | 'pause' | 'settings' | 'controls' | null;
type Row = { k: keyof SettingsData; t: string; d?: string } & ({ kind: 'choice'; o: [string | number, string][] } | { kind: 'range'; min: number; max: number; step: number; f?: (v: number) => string } | { kind: 'bool' });
const pct = (v: number) => `${Math.round(v * 100)}%`, clock = (v: number) => `${String(Math.floor(v)).padStart(2, '0')}:${String(Math.round((v % 1) * 60) % 60).padStart(2, '0')}`;

const TABS: Record<string, Row[]> = {
  'Графика': [
    { k: 'quality', t: 'Качество', kind: 'choice', o: [['low', 'Низкое'], ['medium', 'Среднее'], ['high', 'Высокое'], ['ultra', 'Ультра']] },
    { k: 'adaptive', t: 'Держать 60 FPS', d: 'Меняет внутреннее разрешение на лету', kind: 'bool' }, { k: 'fov', t: 'Угол обзора', kind: 'range', min: 48, max: 74, step: 1, f: v => `${v}°` },
    { k: 'motionBlur', t: 'Размытие в движении', kind: 'bool' }, { k: 'dof', t: 'Глубина резкости', kind: 'bool' }, { k: 'bloom', t: 'Свечение огней', kind: 'bool' }, { k: 'showFps', t: 'Счётчик FPS', kind: 'bool' },
  ],
  'Звук': [{ k: 'master', t: 'Общая громкость', kind: 'range', min: 0, max: 1, step: 0.05, f: pct }, { k: 'engine', t: 'Двигатель и выхлоп', kind: 'range', min: 0, max: 1, step: 0.05, f: pct }, { k: 'road', t: 'Шины и снег', kind: 'range', min: 0, max: 1, step: 0.05, f: pct }, { k: 'ambience', t: 'Ветер и салон', kind: 'range', min: 0, max: 1, step: 0.05, f: pct }],
  'Мир': [
    { k: 'time', t: 'Время суток', kind: 'range', min: 0, max: 23.75, step: 0.25, f: clock }, { k: 'dayLength', t: 'Смена дня и ночи', kind: 'choice', o: [[0, 'Стоп'], [48, '48 мин'], [24, '24 мин'], [8, '8 мин']] },
    { k: 'weather', t: 'Погода', kind: 'choice', o: [['clear', 'Ясно'], ['light', 'Снег'], ['heavy', 'Метель'], ['dynamic', 'Меняется']] }, { k: 'ambient', t: 'Подсветка салона', kind: 'choice', o: AMBIENT.map((a, i) => [i, ['Синяя', 'Фиолетовая', 'Оранжевая', 'Белая', 'Красная'][i] ?? a.name]) }, { k: 'units', t: 'Единицы скорости', kind: 'choice', o: [['kmh', 'км/ч'], ['mph', 'миль/ч']] },
  ],
  'Вождение': [
    { k: 'assists', t: 'ABS и DSC', d: 'Без них машина срывается в занос намного легче', kind: 'bool' }, { k: 'steerSpeed', t: 'Скорость руления', kind: 'range', min: 0.5, max: 1.8, step: 0.1, f: v => `${v.toFixed(1)}×` }, { k: 'headMotion', t: 'Движение головы', kind: 'range', min: 0, max: 1.5, step: 0.1, f: pct }, { k: 'lookSens', t: 'Чувствительность взгляда', kind: 'range', min: 0.3, max: 2, step: 0.1, f: v => `${v.toFixed(1)}×` }, { k: 'wheelInvert', t: 'Инвертировать руль или геймпад', kind: 'bool' },
  ],
};
const KEYS: [string, string][] = [['W', 'Газ'], ['S', 'Тормоз, затем задний ход'], ['A  D', 'Руль'], ['Пробел', 'Ручник'], ['R', 'Вернуть на дорогу'], ['Esc', 'Пауза'], ['L', 'Фары: ближний, дальний, выкл'], ['Q  E', 'Поворотники'], ['X', 'Аварийка'], ['V', 'Дворники'], ['M', 'Режим: Comfort, Sport, Sport Plus'], ['H', 'Сигнал'], ['T', 'Сдвинуть время на час'], ['Y', 'Сменить погоду'], ['I', 'Цвет подсветки'], ['Мышь', 'Зажать и осмотреться']];

export class Menu {
  private root: HTMLElement; private toast: HTMLElement; private fps: HTMLElement; private load: HTMLElement; private screen: Screen = null; private back: Screen = 'main'; private tab = 'Графика'; private tt = 0;
  onStart: () => void = () => {}; onResume: () => void = () => {}; onQuit: () => void = () => {}; onReset: () => void = () => {};
  constructor(host: HTMLElement, private set: Settings) {
    host.innerHTML = '<div class="load"><div class="mark"><i></i><i></i><i></i></div><h1>M5</h1><p role="status">Загрузка</p><div class="bar"><b></b></div></div><main class="menu" hidden></main><div class="toast" role="status"></div><div class="fps" hidden></div>';
    this.load = host.querySelector('.load')!; this.root = host.querySelector('.menu')!; this.toast = host.querySelector('.toast')!; this.fps = host.querySelector('.fps')!;
    addEventListener('keydown', e => { if (this.screen && ['ArrowDown', 'ArrowUp'].includes(e.code)) { const f = [...this.root.querySelectorAll<HTMLElement>('button,input')], i = f.indexOf(document.activeElement as HTMLElement); f[(i + (e.code === 'ArrowDown' ? 1 : -1) + f.length) % f.length]?.focus(); e.preventDefault(); } });
  }
  progress(f: number, t: string) { this.load.querySelector<HTMLElement>('b')!.style.transform = `scaleX(${f})`; this.load.querySelector('p')!.textContent = t; if (f >= 1) { this.load.classList.add('gone'); setTimeout(() => this.load.remove(), 900); } }
  fail(t: string) { this.load.querySelector('p')!.textContent = t; this.load.classList.add('bad'); }
  get open() { return this.screen !== null; }
  say(t: string) { this.toast.textContent = t; this.toast.classList.add('on'); clearTimeout(this.tt); this.tt = window.setTimeout(() => this.toast.classList.remove('on'), 1500); }
  setFps(t: string | null) { this.fps.hidden = !t; if (t) this.fps.textContent = t; }
  /** Escape inside the menu: one level up. Returns true when handled. */
  escape() { if (this.screen === 'settings' || this.screen === 'controls') { this.show(this.back); return true; } if (this.screen === 'pause') { this.onResume(); return true; } return this.screen === 'main'; }

  show(s: Screen) {
    if ((s === 'settings' || s === 'controls') && (this.screen === 'main' || this.screen === 'pause')) this.back = this.screen; this.screen = s; const r = this.root; if (!s) { r.classList.remove('in'); setTimeout(() => { if (!this.screen) r.hidden = true; }, 450); return; }
    r.hidden = false; r.dataset.screen = s; r.innerHTML = ''; const el = (h: string) => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild as HTMLElement; };
    const btns = (list: [string, () => void, string?][]) => { const n = document.createElement('nav'); for (const [t, f, c] of list) { const b = document.createElement('button'); b.textContent = t; if (c) b.className = c; b.onclick = f; n.append(b); } return n; };
    if (s === 'main') { r.append(el('<header><div class="mark"><i></i><i></i><i></i></div><h1>M5</h1><p>Ночь, снег и лесная дорога</p></header>'), btns([['Начать поездку', () => this.onStart(), 'go'], ['Настройки', () => this.show('settings')], ['Управление', () => this.show('controls')]])); }
    if (s === 'pause') r.append(el('<header><h2>Пауза</h2></header>'), btns([['Продолжить', () => this.onResume(), 'go'], ['Вернуть на дорогу', () => { this.onReset(); this.onResume(); }], ['Настройки', () => this.show('settings')], ['Управление', () => this.show('controls')], ['В главное меню', () => this.onQuit()]]));
    if (s === 'controls') { r.append(el('<header><h2>Управление</h2><p>Геймпад и USB-руль определяются сами, как только вы нажмёте на них педаль</p></header>'), el(`<dl>${KEYS.map(k => `<div><dt>${k[0].split('  ').map(q => `<kbd>${q}</kbd>`).join('')}</dt><dd>${k[1]}</dd></div>`).join('')}</dl>`), btns([['Назад', () => this.show(this.back)]])); }
    if (s === 'settings') {
      const tabs = document.createElement('div'); tabs.className = 'tabs'; tabs.setAttribute('role', 'tablist'); for (const t of Object.keys(TABS)) { const b = document.createElement('button'); b.textContent = t; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(t === this.tab)); b.onclick = () => { this.tab = t; this.show('settings'); this.root.querySelector<HTMLElement>('[aria-selected=true]')?.focus(); }; tabs.append(b); }
      const body = document.createElement('section'); for (const q of TABS[this.tab]) body.append(this.row(q)); r.append(el('<header><h2>Настройки</h2></header>'), tabs, body, btns([['Назад', () => this.show(this.back)], ['Сбросить всё', () => { this.set.reset(); this.show('settings'); this.say('Настройки сброшены'); }, 'dim']]));
    }
    void r.offsetWidth; r.classList.add('in'); r.querySelector<HTMLElement>('nav button, .tabs [aria-selected=true]')?.focus({ preventScroll: true });
  }
  private row(q: Row) {
    const d = document.createElement('div'), v = this.set.data[q.k]; d.className = 'row'; const id = `s-${q.k}`; d.innerHTML = `<label id="${id}">${q.t}${q.d ? `<small>${q.d}</small>` : ''}</label>`; const w = document.createElement('div'); w.className = 'val'; const put = (x: unknown) => this.set.set(q.k, x as never);
    if (q.kind === 'range') { const i = document.createElement('input'), o = document.createElement('output'); i.type = 'range'; i.min = String(q.min); i.max = String(q.max); i.step = String(q.step); i.value = String(v); i.setAttribute('aria-labelledby', id); const f = () => { o.textContent = q.f ? q.f(+i.value) : i.value; i.style.setProperty('--p', `${((+i.value - q.min) / (q.max - q.min)) * 100}%`); }; i.oninput = () => { put(+i.value); f(); }; f(); w.append(i, o); }
    else { const o: [unknown, string][] = q.kind === 'bool' ? [[false, 'Выкл'], [true, 'Вкл']] : q.o; w.classList.add('seg'); w.setAttribute('role', 'radiogroup'); w.setAttribute('aria-labelledby', id); for (const [x, t] of o) { const b = document.createElement('button'); b.textContent = t; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(x === v)); b.onclick = () => { put(x); w.querySelectorAll('button').forEach(z => z.setAttribute('aria-checked', String(z === b))); }; w.append(b); } }
    d.append(w); return d;
  }
}

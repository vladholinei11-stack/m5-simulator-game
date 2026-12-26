import { Game } from './core/Game';

const game = new Game(document.getElementById('view') as HTMLCanvasElement, document.getElementById('ui')!);
game.init().catch(e => { console.error(e); game.menu.fail('Не удалось запустить игру. Нужен браузер с WebGL 2 и включённым аппаратным ускорением.'); });
if (import.meta.env.DEV) Object.assign(window, { game });
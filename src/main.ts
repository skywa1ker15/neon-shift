import './style.css';
import { Game } from './game/game';
import { UI } from './ui/ui';

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

const canvas = document.getElementById('game') as HTMLCanvasElement;
if (!webglAvailable()) {
  document.getElementById('ui')!.innerHTML =
    '<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;font-family:sans-serif;color:#fff;text-align:center;padding:20px">NEON SHIFT needs WebGL 2. Please use an up-to-date desktop browser (Chrome, Edge, Firefox or Safari) with hardware acceleration enabled.</div>';
} else {
  const game = new Game(canvas);
  const ui = new UI(game);
  game.ui = ui;
  game.applySettings();
  // the boot splash stays up until the first click (audio autoplay unlock)
  void game.showMenu();
  // Expose a small debug surface for automated testing.
  (window as unknown as { __ns: unknown }).__ns = { game, ui };
}

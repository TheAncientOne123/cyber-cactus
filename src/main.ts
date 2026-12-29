import './style.css';
import { SCENARIOS, type Scenario } from './config';
import { Game } from './game';
import { Input } from './input';
import { certsFor, loadMeta, saveMeta } from './meta';
import { render, type Camera } from './render';
import { UI } from './ui';

const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const cam: Camera = { x: -80, y: 0, zoom: 0.85 };
const meta = loadMeta();

let game = new Game(SCENARIOS[0], meta);
game.paused = true;
let ended = false;

const input = new Input(canvas, cam, () => game);
const ui = new UI(() => game, input, meta, startRun);

function startRun(s: Scenario) {
  game = new Game(s, meta);
  ended = false;
  input.selected = null;
  input.cableFrom = null;
  input.setTool('select');
  cam.x = -80; cam.y = 0; cam.zoom = 0.85;
  ui.hideOverlay();
  ui.tab = 'skills';
  ui.refresh(true);
}

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(canvas.clientWidth * dpr);
  canvas.height = Math.floor(canvas.clientHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now: number) {
  const dt = (now - last) / 1000;
  last = now;
  game.update(dt);

  if (game.over && !ended) {
    ended = true;
    const score = game.score;
    const earned = certsFor(score);
    meta.certs += earned;
    meta.runs++;
    meta.best = Math.max(meta.best, score);
    saveMeta(meta);
    ui.showGameOver(score, earned);
  }

  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render(ctx, game, cam, input, canvas.clientWidth, canvas.clientHeight, now / 1000);
  ui.refresh();
  requestAnimationFrame(frame);
}

ui.showStart();
requestAnimationFrame(frame);

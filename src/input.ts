import { DEVICES, type Kind } from './config';
import type { Game } from './game';
import type { Camera } from './render';

export type Tool = 'select' | 'cable' | 'delete' | Kind;

export class Input {
  tool: Tool = 'select';
  selected: number | null = null;
  hoverDevice: number | null = null;
  hoverLink: number | null = null;
  cableFrom: number | null = null;
  mouseWorld = { x: 0, y: 0 };
  mouseScreen = { x: 0, y: 0 };
  mouseInside = false;

  private dragging: number | null = null;
  private panning = false;
  private panMoved = false;
  private last = { x: 0, y: 0 };

  onToast: (msg: string, bad?: boolean) => void = () => {};
  onChange: () => void = () => {};

  constructor(private canvas: HTMLCanvasElement, private cam: Camera, public game: () => Game) {
    canvas.addEventListener('mousedown', e => this.down(e));
    window.addEventListener('mousemove', e => this.move(e));
    window.addEventListener('mouseup', e => this.up(e));
    canvas.addEventListener('mouseleave', () => { this.mouseInside = false; this.hoverDevice = null; });
    canvas.addEventListener('mouseenter', () => { this.mouseInside = true; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    window.addEventListener('keydown', e => this.key(e));
  }

  setTool(t: Tool) {
    this.tool = t;
    this.cableFrom = null;
    this.onChange();
  }

  private toWorld(sx: number, sy: number) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (sx - r.left - r.width / 2) / this.cam.zoom + this.cam.x,
      y: (sy - r.top - r.height / 2) / this.cam.zoom + this.cam.y,
    };
  }

  private deviceAt(x: number, y: number): number | null {
    let best: number | null = null, bestD = Infinity;
    for (const d of this.game().devices.values()) {
      const dist = Math.hypot(d.x - x, d.y - y);
      const r = DEVICES[d.kind].size + 8;
      if (dist < r && dist < bestD) { best = d.id; bestD = dist; }
    }
    return best;
  }

  private linkAt(x: number, y: number): number | null {
    const g = this.game();
    const tol = 7 / this.cam.zoom;
    for (const l of g.links.values()) {
      const a = g.devices.get(l.a)!, b = g.devices.get(l.b)!;
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(a.x + dx * t - x, a.y + dy * t - y) < tol) return l.id;
    }
    return null;
  }

  private down(e: MouseEvent) {
    const g = this.game();
    const w = this.toWorld(e.clientX, e.clientY);
    this.last = { x: e.clientX, y: e.clientY };

    if (e.button === 1 || e.button === 2) {
      if (e.button === 2 && this.cableFrom !== null) { this.cableFrom = null; return; }
      if (e.button === 2 && this.tool !== 'select') { this.setTool('select'); return; }
      this.panning = true;
      this.panMoved = false;
      return;
    }

    const hit = this.deviceAt(w.x, w.y);
    switch (this.tool) {
      case 'select':
        if (hit !== null) {
          this.selected = hit;
          const k = g.devices.get(hit)!.kind;
          if (k !== 'host' && k !== 'internet') this.dragging = hit;
        } else {
          this.selected = null;
          this.panning = true;
          this.panMoved = false;
        }
        this.onChange();
        break;
      case 'cable':
        if (hit === null) { this.cableFrom = null; break; }
        if (this.cableFrom === null) this.cableFrom = hit;
        else {
          const err = g.connect(this.cableFrom, hit);
          if (err) this.onToast(err, true);
          // Encadenar: el siguiente cable sale del mismo dispositivo de red
          const from = g.devices.get(this.cableFrom)!;
          const to = g.devices.get(hit)!;
          if (!err && (to.kind === 'host' || to.kind === 'server')) this.cableFrom = from.id;
          else this.cableFrom = err ? this.cableFrom : hit;
          if (from.id === hit) this.cableFrom = null;
        }
        break;
      case 'delete': {
        if (hit !== null) {
          const err = g.removeDevice(hit);
          if (err) this.onToast(err, true);
        } else {
          const l = this.linkAt(w.x, w.y);
          if (l !== null) g.removeLink(l);
        }
        if (this.selected !== null && !g.devices.has(this.selected)) this.selected = null;
        this.onChange();
        break;
      }
      default: {
        if (hit !== null) { this.selected = hit; this.onChange(); break; }
        const err = g.place(this.tool, Math.round(w.x / 10) * 10, Math.round(w.y / 10) * 10);
        if (err) this.onToast(err, true);
        else if (!e.shiftKey) this.setTool('select');
      }
    }
  }

  private move(e: MouseEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.mouseScreen = { x: e.clientX - r.left, y: e.clientY - r.top };
    this.mouseWorld = this.toWorld(e.clientX, e.clientY);
    if (this.panning) {
      const dx = e.clientX - this.last.x, dy = e.clientY - this.last.y;
      if (Math.abs(dx) + Math.abs(dy) > 0) this.panMoved = true;
      this.cam.x -= dx / this.cam.zoom;
      this.cam.y -= dy / this.cam.zoom;
    } else if (this.dragging !== null) {
      this.game().move(this.dragging, this.mouseWorld.x, this.mouseWorld.y);
    }
    this.last = { x: e.clientX, y: e.clientY };
    if (this.mouseInside) {
      this.hoverDevice = this.deviceAt(this.mouseWorld.x, this.mouseWorld.y);
      this.hoverLink = this.hoverDevice === null ? this.linkAt(this.mouseWorld.x, this.mouseWorld.y) : null;
    }
  }

  private up(_e: MouseEvent) {
    this.panning = false;
    this.dragging = null;
  }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    const before = this.toWorld(e.clientX, e.clientY);
    this.cam.zoom = Math.min(2.2, Math.max(0.35, this.cam.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    const after = this.toWorld(e.clientX, e.clientY);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
  }

  private key(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const g = this.game();
    const map: Record<string, Tool> = { '1': 'select', '2': 'router', '3': 'switch', '4': 'firewall', '5': 'server', c: 'cable', x: 'delete' };
    const k = e.key.toLowerCase();
    if (map[k]) this.setTool(map[k]);
    else if (k === 'escape') { this.cableFrom = null; this.setTool('select'); }
    else if (k === ' ') { e.preventDefault(); g.paused = !g.paused; this.onChange(); }
    else if (k === 'delete' || k === 'backspace') {
      if (this.selected !== null) { const err = g.removeDevice(this.selected); if (err) this.onToast(err, true); else this.selected = null; this.onChange(); }
    }
  }
}

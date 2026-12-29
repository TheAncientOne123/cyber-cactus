import { DEPTS, DEVICES, MALICIOUS, PACKET_COLORS } from './config';
import type { Device, Game } from './game';
import type { Input } from './input';

export interface Camera { x: number; y: number; zoom: number; }

const C = {
  bg: '#0b1117',
  grid: '#141e27',
  gridMajor: '#1b2833',
  link: '#5c7080',
  text: '#d7e3ec',
  muted: '#7a8c99',
  device: '#1a2733',
  deviceStroke: '#4f6a7d',
};

export function render(ctx: CanvasRenderingContext2D, g: Game, cam: Camera, input: Input, w: number, h: number, time: number) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  drawGrid(ctx, cam, w, h);
  drawOffices(ctx, g);

  // Enlaces
  const cap = g.linkCapacity;
  for (const l of g.links.values()) {
    const a = g.devices.get(l.a)!, b = g.devices.get(l.b)!;
    const stormy = g.storm.has(l.a) && g.storm.has(l.b);
    const ratio = l.load / cap;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = g.has('fibra') ? 3.5 : g.has('cat6') ? 3 : 2.2;
    if (l.blocked) {
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = '#455a64';
    } else if (stormy) {
      ctx.strokeStyle = Math.sin(time * 12) > 0 ? '#ff1744' : '#7f0000';
    } else {
      ctx.strokeStyle = ratio > 0.85 ? '#ef5350' : ratio > 0.55 ? '#ffca28' : g.has('fibra') ? '#4fc3f7' : C.link;
    }
    if (input.hoverLink === l.id && input.tool === 'delete') ctx.strokeStyle = '#ff5252';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Vista previa del cable
  if (input.cableFrom !== null) {
    const a = g.devices.get(input.cableFrom);
    if (a) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(input.mouseWorld.x, input.mouseWorld.y);
      ctx.strokeStyle = '#80deea';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Paquetes
  for (const p of g.packets) {
    const pos = g.packetPos(p);
    if (!pos) continue;
    ctx.fillStyle = PACKET_COLORS[p.kind];
    if (MALICIOUS.has(p.kind)) {
      const s = 5;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y - s);
      ctx.lineTo(pos.x + s, pos.y);
      ctx.lineTo(pos.x, pos.y + s);
      ctx.lineTo(pos.x - s, pos.y);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Dispositivos
  for (const d of g.devices.values()) drawDevice(ctx, g, d, input, time);

  // Partículas
  for (const p of g.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    if (p.text) {
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    } else {
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }
  }
  ctx.globalAlpha = 1;

  // Fantasma de colocación
  if (input.tool !== 'select' && input.tool !== 'cable' && input.tool !== 'delete' && input.mouseInside) {
    const def = DEVICES[input.tool];
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = g.bits >= g.deviceCost(input.tool) ? '#80deea' : '#ef5350';
    ctx.lineWidth = 2;
    ctx.strokeRect(input.mouseWorld.x - def.size, input.mouseWorld.y - def.size, def.size * 2, def.size * 2);
    ctx.globalAlpha = 1;
  }

  ctx.restore();

  // Tooltip (coordenadas de pantalla)
  const hov = input.hoverDevice !== null ? g.devices.get(input.hoverDevice) : undefined;
  if (hov) drawTooltip(ctx, g, hov, input.mouseScreen.x, input.mouseScreen.y, w);
}

function drawGrid(ctx: CanvasRenderingContext2D, cam: Camera, w: number, h: number) {
  const step = 40;
  const hw = w / 2 / cam.zoom, hh = h / 2 / cam.zoom;
  const x0 = Math.floor((cam.x - hw) / step) * step, x1 = cam.x + hw;
  const y0 = Math.floor((cam.y - hh) / step) * step, y1 = cam.y + hh;
  ctx.lineWidth = 1 / cam.zoom;
  for (let x = x0; x < x1; x += step) {
    ctx.strokeStyle = x % (step * 5) === 0 ? C.gridMajor : C.grid;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
  }
  for (let y = y0; y < y1; y += step) {
    ctx.strokeStyle = y % (step * 5) === 0 ? C.gridMajor : C.grid;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  }
}

function drawOffices(ctx: CanvasRenderingContext2D, g: Game) {
  const present = new Set([...g.devices.values()].map(d => d.dept).filter(Boolean));
  for (const [dept, c] of Object.entries(g.deptCenters)) {
    if (!present.has(dept as keyof typeof DEPTS)) continue;
    const info = DEPTS[dept as keyof typeof DEPTS];
    ctx.beginPath();
    ctx.arc(c.x, c.y, 210, 0, Math.PI * 2);
    ctx.fillStyle = info.color + '0d';
    ctx.fill();
    ctx.strokeStyle = info.color + '30';
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = info.color + '90';
    ctx.fillText(`Oficina ${info.name}`, c.x, c.y - 220);
  }
}

function drawDevice(ctx: CanvasRenderingContext2D, g: Game, d: Device, input: Input, time: number) {
  const s = DEVICES[d.kind].size;
  const selected = input.selected === d.id || input.cableFrom === d.id;
  const hovered = input.hoverDevice === d.id;

  // Halo de estado
  if (d.infected) {
    ctx.beginPath();
    ctx.arc(d.x, d.y, s + 10 + Math.sin(time * 6) * 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(239,83,80,0.22)';
    ctx.fill();
  } else if (g.storm.has(d.id)) {
    ctx.beginPath();
    ctx.arc(d.x, d.y, s + 12, 0, Math.PI * 2);
    ctx.fillStyle = Math.sin(time * 12) > 0 ? 'rgba(255,23,68,0.35)' : 'rgba(255,23,68,0.1)';
    ctx.fill();
  }

  ctx.lineWidth = selected ? 3 : hovered ? 2.5 : 1.8;
  const stroke = selected ? '#80deea' : d.dept ? DEPTS[d.dept].color : C.deviceStroke;

  switch (d.kind) {
    case 'internet': drawCloud(ctx, d.x, d.y, s, selected || hovered); break;
    case 'router': {
      ctx.beginPath();
      ctx.arc(d.x, d.y, s, 0, Math.PI * 2);
      ctx.fillStyle = '#1e3a4f';
      ctx.fill();
      ctx.strokeStyle = selected ? stroke : '#4fc3f7';
      ctx.stroke();
      arrows(ctx, d.x, d.y, s * 0.55, '#b3e5fc');
      break;
    }
    case 'switch': {
      roundRect(ctx, d.x - s * 1.2, d.y - s * 0.6, s * 2.4, s * 1.2, 5);
      ctx.fillStyle = '#1d3b2f';
      ctx.fill();
      ctx.strokeStyle = selected ? stroke : '#66bb6a';
      ctx.stroke();
      ctx.strokeStyle = '#c8e6c9';
      ctx.lineWidth = 1.6;
      for (const [dy, dir] of [[-4, 1], [4, -1]] as const) {
        ctx.beginPath();
        ctx.moveTo(d.x - 12, d.y + dy); ctx.lineTo(d.x + 12, d.y + dy);
        const tip = d.x + 12 * dir;
        ctx.moveTo(tip, d.y + dy); ctx.lineTo(tip - 4 * dir, d.y + dy - 3);
        ctx.moveTo(tip, d.y + dy); ctx.lineTo(tip - 4 * dir, d.y + dy + 3);
        ctx.stroke();
      }
      break;
    }
    case 'firewall': {
      roundRect(ctx, d.x - s, d.y - s * 0.8, s * 2, s * 1.6, 4);
      ctx.fillStyle = '#4a2420';
      ctx.fill();
      ctx.strokeStyle = selected ? stroke : '#ff7043';
      ctx.stroke();
      ctx.strokeStyle = '#ffab91';
      ctx.lineWidth = 1;
      const top = d.y - s * 0.8, rows = 4, rh = (s * 1.6) / rows;
      for (let r = 1; r < rows; r++) {
        ctx.beginPath(); ctx.moveTo(d.x - s, top + r * rh); ctx.lineTo(d.x + s, top + r * rh); ctx.stroke();
      }
      for (let r = 0; r < rows; r++) {
        const off = r % 2 ? s / 2 : 0;
        for (let x = d.x - s + off + s / 2; x < d.x + s; x += s) {
          ctx.beginPath(); ctx.moveTo(x, top + r * rh); ctx.lineTo(x, top + (r + 1) * rh); ctx.stroke();
        }
      }
      break;
    }
    case 'server': {
      roundRect(ctx, d.x - s * 0.7, d.y - s, s * 1.4, s * 2, 4);
      ctx.fillStyle = '#2a2342';
      ctx.fill();
      ctx.strokeStyle = selected ? stroke : '#9575cd';
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const y = d.y - s + 7 + i * 12;
        ctx.fillStyle = '#b39ddb';
        ctx.fillRect(d.x - s * 0.5, y, s, 3);
        ctx.fillStyle = d.infected ? '#ef5350' : '#69f0ae';
        ctx.fillRect(d.x + s * 0.35, y + 5, 3, 3);
      }
      break;
    }
    case 'host': {
      roundRect(ctx, d.x - s, d.y - s * 0.8, s * 2, s * 1.3, 3);
      ctx.fillStyle = d.infected ? '#4a1616' : d.reachable ? '#16303a' : '#222b33';
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.stroke();
      ctx.fillStyle = stroke;
      ctx.fillRect(d.x - 2, d.y + s * 0.5, 4, 5);
      ctx.fillRect(d.x - 8, d.y + s * 0.5 + 5, 16, 2.5);
      if (d.infected) {
        ctx.font = 'bold 13px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff8a80';
        ctx.fillText('☣', d.x, d.y + 3);
      } else if (d.reachable) {
        ctx.fillStyle = '#4dd0e1';
        ctx.fillRect(d.x - s + 4, d.y - s * 0.8 + 4, (s * 2 - 8) * (0.4 + 0.6 * Math.abs(Math.sin(time + d.id))), 2);
      }
      break;
    }
  }

  // Escaneado: ojo amarillo
  if (d.scanned > 0 && !d.infected) {
    ctx.font = '12px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffee58';
    ctx.fillText('◎', d.x + s + 4, d.y - s);
  }

  // Paciencia de hosts sin red
  if (d.kind === 'host' && !d.reachable) {
    const frac = Math.max(0, d.patience / 75);
    ctx.beginPath();
    ctx.arc(d.x, d.y, s + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.strokeStyle = frac > 0.5 ? '#ffca28' : frac > 0.25 ? '#ff9800' : '#ef5350';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Etiqueta
  ctx.font = '11px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = C.muted;
  const ly = d.y + (d.kind === 'internet' ? s + 8 : d.kind === 'server' ? s + 14 : s + 14);
  const used = g.portsUsed(d.id), total = g.portsOf(d);
  ctx.fillText(d.kind === 'host' ? d.name : `${d.name} ${used}/${total}`, d.x, ly);
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, hi: boolean) {
  ctx.beginPath();
  ctx.arc(x - s * 0.45, y + s * 0.1, s * 0.45, Math.PI * 0.5, Math.PI * 1.5);
  ctx.arc(x - s * 0.1, y - s * 0.3, s * 0.45, Math.PI, Math.PI * 1.85);
  ctx.arc(x + s * 0.45, y - s * 0.05, s * 0.4, Math.PI * 1.3, Math.PI * 0.5);
  ctx.closePath();
  ctx.fillStyle = '#1c2f45';
  ctx.fill();
  ctx.strokeStyle = hi ? '#80deea' : '#90caf9';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = 'bold 13px system-ui';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#bbdefb';
  ctx.fillText('INTERNET', x, y + 5);
}

function arrows(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i + Math.PI / 4;
    const cx = Math.cos(a), cy = Math.sin(a);
    const inward = i % 2 === 0;
    const from = inward ? r : r * 0.25, to = inward ? r * 0.25 : r;
    ctx.beginPath();
    ctx.moveTo(x + cx * from, y + cy * from);
    ctx.lineTo(x + cx * to, y + cy * to);
    const tx = x + cx * to, ty = y + cy * to;
    const back = inward ? 1 : -1;
    ctx.moveTo(tx, ty); ctx.lineTo(tx + (cx * 4 - cy * 3) * back, ty + (cy * 4 + cx * 3) * back);
    ctx.moveTo(tx, ty); ctx.lineTo(tx + (cx * 4 + cy * 3) * back, ty + (cy * 4 - cx * 3) * back);
    ctx.stroke();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTooltip(ctx: CanvasRenderingContext2D, g: Game, d: Device, mx: number, my: number, w: number) {
  const lines: [string, string][] = [];
  lines.push([`${d.name} · ${DEVICES[d.kind].name}${d.dept ? ' · ' + DEPTS[d.dept].name : ''}`, '#e0f7fa']);
  if (d.kind === 'host' || d.kind === 'server') {
    if (d.infected) lines.push(['☣ INFECTADO — click para limpiar', '#ff8a80']);
    else if (d.reachable) lines.push(['✔ Conectado a Internet', '#a5d6a7']);
    else lines.push([`✖ ${d.reason || 'Sin red'}`, '#ffcc80']);
    if (d.scanned > 0) lines.push(['◎ Escaneado: vulnerable', '#fff59d']);
  } else {
    lines.push([`Puertos: ${g.portsUsed(d.id)}/${g.portsOf(d)}`, '#b0bec5']);
    if (g.storm.has(d.id)) lines.push(['🌪 En tormenta de broadcast', '#ff8a80']);
  }
  ctx.font = '12px system-ui, sans-serif';
  const width = Math.max(...lines.map(([t]) => ctx.measureText(t).width)) + 18;
  const height = lines.length * 17 + 10;
  let x = mx + 16, y = my + 16;
  if (x + width > w - 330) x = mx - width - 12;
  ctx.fillStyle = 'rgba(10,18,26,0.94)';
  ctx.strokeStyle = '#2c4252';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, width, height, 6);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'left';
  lines.forEach(([t, c], i) => {
    ctx.fillStyle = c;
    ctx.fillText(t, x + 9, y + 20 + i * 17);
  });
}

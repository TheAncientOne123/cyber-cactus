import {
  BLUE_TOOLS, CABLE_COST, DEPTS, DEVICES, HIRES, MALICIOUS, SKILLS,
  type Dept, type Kind, type PKind, type Scenario,
} from './config';
import type { Meta } from './meta';

export interface Device {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  name: string;
  dept?: Dept;
  infected: boolean;
  infectedFor: number;
  scanned: number;
  patience: number;
  reachable: boolean;
  everConnected: boolean;
  reason: string;
  genTimer: number;
  lateralTimer: number;
}

export interface Link {
  id: number;
  a: number;
  b: number;
  load: number;
  blocked: boolean;
}

export interface Packet {
  kind: PKind;
  path: number[];
  seg: number;
  t: number;
  value: number;
  link: number | null;
  dead: boolean;
}

export interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; color: string; text?: string;
}

export interface Boon {
  id: string;
  name: string;
  desc: string;
  apply: (g: Game) => void;
}

const PATIENCE = 75;
const MAX_HOSTS = 48;
const BOON_EVERY = 150;

export class Game {
  devices = new Map<number, Device>();
  links = new Map<number, Link>();
  private linkKey = new Map<string, number>();
  packets: Packet[] = [];
  particles: Particle[] = [];
  logs: { msg: string; cls: string }[] = [];
  private seen = new Set<string>();
  private nextId = 1;
  private counters: Record<string, number> = {};

  bits = 150;
  osi = 0;
  contracts = 1;
  secops = 4;
  integrity = 100;
  maxIntegrity = 100;

  elapsed = 0;
  speed = 1;
  paused = false;
  over = false;

  skills = new Set<string>();
  tools: Record<string, number> = {};
  hires: Record<string, number> = {};
  stats = { delivered: 0, dropped: 0, blocked: 0, infections: 0, bitsEarned: 0, hostsConnected: 0 };

  osiProgress = 0;
  osiNext = 30;
  costMult = 1;
  capBonus = 0;
  ispPorts = DEVICES.internet.ports;

  private hostTimer = 0;
  private attackTimer = 45; // periodo de gracia
  boonTimer = BOON_EVERY;
  private secopsTimer = 30;
  private contractTimer = 60;
  private soporteTimer = 6;
  private ddosQueue: { target: number; left: number; timer: number }[] = [];

  pendingBoon: Boon[] | null = null;
  internetId: number;
  deptCenters: Record<Dept, { x: number; y: number }>;

  routes = new Map<number, number[]>();
  private serverRoutes = new Map<number, Map<number, number[]>>();
  domain = new Map<number, string>();
  storm = new Set<number>();
  topoDirty = true;

  constructor(public scenario: Scenario, public meta: Meta) {
    const up = meta.upgrades;
    this.bits += (up.seed ?? 0) * 100 + scenario.bonusBits;
    this.osi += up.networking ?? 0;
    this.maxIntegrity += (up.redund ?? 0) * 20;
    this.integrity = this.maxIntegrity;
    if (up.ccna) this.skills.add('rip');
    if (up.secplus) this.tools.av = 1;

    this.internetId = this.addDevice('internet', -520, 0).id;

    // Centros de "oficinas" por departamento, repartidos alrededor del mapa
    const angles = shuffle([-1.1, -0.35, 0.35, 1.1]);
    const depts: Dept[] = ['ventas', 'ti', 'rrhh', 'finanzas'];
    this.deptCenters = {} as Record<Dept, { x: number; y: number }>;
    depts.forEach((d, i) => {
      const r = 380 + Math.random() * 220;
      this.deptCenters[d] = { x: -150 + Math.cos(angles[i]) * r, y: Math.sin(angles[i]) * r * 1.1 };
    });

    for (let i = 0; i < 3; i++) this.spawnHost('ventas');
    this.hostTimer = 20;

    this.log('Bienvenido, sysadmin. Conecta el ISP a un Router [2], luego un Switch [3] y cablea [C] los PCs.', 'info');
    this.log('Cada paquete que llega a destino te da bits. Si un PC espera demasiado sin red, pierdes integridad.', 'info');
  }

  // ─── Utilidades ────────────────────────────────────────────────────────────

  has(skill: string) { return this.skills.has(skill); }
  lvl(tool: string) { return this.tools[tool] ?? 0; }
  hired(id: string) { return (this.hires[id] ?? 0) > 0; }

  log(msg: string, cls = '') {
    this.logs.unshift({ msg, cls });
    if (this.logs.length > 40) this.logs.pop();
  }

  once(key: string, msg: string, cls = 'tip') {
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.log(msg, cls);
  }

  get threatLevel() { return 1 + this.elapsed / 140; }
  get linkCapacity() {
    return (this.has('fibra') ? 20 : this.has('cat6') ? 10 : 6) + this.capBonus;
  }
  get packetSpeed() {
    return 150 * (this.has('fibra') ? 1.25 : 1) * (this.has('ospf') ? 1.3 : 1);
  }
  get hopLimit() { return this.has('ospf') ? Infinity : this.has('rip') ? 15 : 1; }
  get incomeMult() {
    return this.scenario.income * (this.hired('consultor') ? 1.3 : 1) * (this.has('ospf') ? 1.15 : 1);
  }
  deviceCost(kind: Kind) { return Math.round(DEVICES[kind].cost * this.costMult); }

  private addDevice(kind: Kind, x: number, y: number, dept?: Dept): Device {
    const id = this.nextId++;
    this.counters[kind] = (this.counters[kind] ?? 0) + 1;
    const prefix = kind === 'host' ? 'PC-' : DEVICES[kind].short;
    const d: Device = {
      id, kind, x, y, dept,
      name: kind === 'internet' ? 'ISP' : `${prefix}${this.counters[kind]}`,
      infected: false, infectedFor: 0, scanned: 0, patience: PATIENCE,
      reachable: kind === 'internet', everConnected: false, reason: '',
      genTimer: Math.random() * 2, lateralTimer: 7,
    };
    this.devices.set(id, d);
    this.topoDirty = true;
    return d;
  }

  portsOf(d: Device) { return d.kind === 'internet' ? this.ispPorts : DEVICES[d.kind].ports; }
  portsUsed(id: number) {
    let n = 0;
    for (const l of this.links.values()) if (l.a === id || l.b === id) n++;
    return n;
  }
  linkBetween(a: number, b: number) {
    const id = this.linkKey.get(a < b ? `${a}-${b}` : `${b}-${a}`);
    return id === undefined ? undefined : this.links.get(id);
  }
  neighbors(id: number): { other: number; link: Link }[] {
    const out: { other: number; link: Link }[] = [];
    for (const l of this.links.values()) {
      if (l.a === id) out.push({ other: l.b, link: l });
      else if (l.b === id) out.push({ other: l.a, link: l });
    }
    return out;
  }

  private spawnHost(dept?: Dept) {
    const hosts = [...this.devices.values()].filter(d => d.kind === 'host').length;
    if (hosts >= MAX_HOSTS) return;
    if (!dept) {
      const pool: Dept[] = ['ventas'];
      if (hosts >= 4) pool.push('ti');
      if (hosts >= 9) pool.push('rrhh');
      if (hosts >= 15) pool.push('finanzas');
      dept = pool[Math.floor(Math.random() * pool.length)];
      if (hosts === 4) dept = 'ti';
      if (hosts === 9) dept = 'rrhh';
      if (hosts === 15) dept = 'finanzas';
    }
    const c = this.deptCenters[dept];
    for (let tries = 0; tries < 60; tries++) {
      const r = 40 + Math.random() * (150 + tries * 3);
      const a = Math.random() * Math.PI * 2;
      const x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r;
      let ok = true;
      for (const o of this.devices.values()) {
        if (Math.hypot(o.x - x, o.y - y) < 70) { ok = false; break; }
      }
      if (ok) {
        const h = this.addDevice('host', x, y, dept);
        if (this.elapsed > 1) this.log(`Nuevo empleado de ${DEPTS[dept].name}: ${h.name} necesita red.`, 'muted');
        return;
      }
    }
  }

  // ─── Acciones del jugador ─────────────────────────────────────────────────

  place(kind: Kind, x: number, y: number): string | null {
    const cost = this.deviceCost(kind);
    if (this.bits < cost) return `Necesitas ${cost} bits`;
    for (const o of this.devices.values()) {
      if (Math.hypot(o.x - x, o.y - y) < 50) return 'Muy cerca de otro dispositivo';
    }
    this.bits -= cost;
    this.addDevice(kind, x, y);
    return null;
  }

  connect(a: number, b: number): string | null {
    if (a === b) return null;
    const A = this.devices.get(a), B = this.devices.get(b);
    if (!A || !B) return null;
    if (this.linkBetween(a, b)) return 'Ya están conectados';
    const kinds = [A.kind, B.kind];
    const endpoint = (k: Kind) => k === 'host' || k === 'server';
    if (kinds.includes('internet')) {
      const other = A.kind === 'internet' ? B : A;
      if (other.kind !== 'router' && other.kind !== 'firewall') {
        this.once('isp-l3', 'El ISP te entrega una IP pública: necesitas un dispositivo de capa 3 (router o firewall) para recibirla.');
        return 'El ISP solo se conecta a un Router o Firewall';
      }
    }
    if (endpoint(A.kind) && endpoint(B.kind)) return 'Dos endpoints no se conectan directo: usa un switch';
    if (this.portsUsed(a) >= this.portsOf(A)) return `${A.name} no tiene puertos libres`;
    if (this.portsUsed(b) >= this.portsOf(B)) return `${B.name} no tiene puertos libres`;
    if (this.bits < CABLE_COST) return `Necesitas ${CABLE_COST} bits para el cable`;
    this.bits -= CABLE_COST;
    const id = this.nextId++;
    this.links.set(id, { id, a, b, load: 0, blocked: false });
    this.linkKey.set(a < b ? `${a}-${b}` : `${b}-${a}`, id);
    this.topoDirty = true;
    return null;
  }

  removeLink(id: number) {
    const l = this.links.get(id);
    if (!l) return;
    this.links.delete(id);
    this.linkKey.delete(l.a < l.b ? `${l.a}-${l.b}` : `${l.b}-${l.a}`);
    this.topoDirty = true;
  }

  removeDevice(id: number): string | null {
    const d = this.devices.get(id);
    if (!d) return null;
    if (d.kind === 'internet' || d.kind === 'host') return 'No puedes eliminar eso';
    for (const { link } of this.neighbors(id)) this.removeLink(link.id);
    this.devices.delete(id);
    this.bits += Math.floor(this.deviceCost(d.kind) / 2);
    this.topoDirty = true;
    return null;
  }

  move(id: number, x: number, y: number) {
    const d = this.devices.get(id);
    if (!d || d.kind === 'host' || d.kind === 'internet') return;
    d.x = x; d.y = y;
  }

  clean(id: number): string | null {
    const d = this.devices.get(id);
    if (!d || !d.infected) return null;
    if (this.secops < 2) return 'Necesitas 2 SecOps';
    this.secops -= 2;
    this.disinfect(d);
    return null;
  }

  private disinfect(d: Device) {
    d.infected = false;
    d.infectedFor = 0;
    d.scanned = 0;
    this.burst(d.x, d.y, '#66bb6a', '✔');
  }

  buySkill(id: string): string | null {
    const s = SKILLS.find(s => s.id === id);
    if (!s || this.has(id)) return null;
    if (!s.req.every(r => this.has(r))) return 'Requisitos pendientes';
    if (this.osi < s.cost) return 'Puntos OSI insuficientes';
    this.osi -= s.cost;
    this.skills.add(id);
    if (id === 'ups') { this.maxIntegrity += 25; this.integrity += 25; }
    this.topoDirty = true;
    this.log(`Desbloqueado: ${s.name}`, 'good');
    return null;
  }

  buyTool(id: string): string | null {
    const t = BLUE_TOOLS.find(t => t.id === id);
    if (!t) return null;
    const lv = this.lvl(id);
    if (lv >= t.costs.length) return null;
    if (t.req && !this.has(t.req)) return 'Requiere ' + t.req.toUpperCase();
    if (this.secops < t.costs[lv]) return 'SecOps insuficiente';
    this.secops -= t.costs[lv];
    this.tools[id] = lv + 1;
    this.log(`Blue Team: ${t.name} nivel ${lv + 1}`, 'good');
    return null;
  }

  hire(id: string): string | null {
    const h = HIRES.find(h => h.id === id);
    if (!h) return null;
    if (h.meta && !this.meta.upgrades[h.meta]) return 'Bloqueado (meta)';
    if (this.contracts < h.cost) return 'Contratos insuficientes';
    this.contracts -= h.cost;
    this.hires[id] = (this.hires[id] ?? 0) + h.duration;
    if (id === 'pentest') for (const d of this.devices.values()) d.scanned = 0;
    this.log(`Contratado: ${h.name} (${h.duration}s)`, 'good');
    return null;
  }

  pickBoon(i: number) {
    if (!this.pendingBoon) return;
    const b = this.pendingBoon[i];
    b.apply(this);
    this.log(`Evento: ${b.name}`, 'good');
    this.pendingBoon = null;
  }

  // ─── Topología: STP, dominios de broadcast, rutas ─────────────────────────

  private recompute() {
    this.topoDirty = false;
    for (const l of this.links.values()) l.blocked = false;

    // Union-find sobre enlaces switch-switch: detectar loops de capa 2
    const parent = new Map<number, number>();
    const find = (x: number): number => {
      let p = parent.get(x) ?? x;
      if (p !== x) { p = find(p); parent.set(x, p); }
      return p;
    };
    const cycles: Link[] = [];
    const sorted = [...this.links.values()].sort((a, b) => a.id - b.id);
    for (const l of sorted) {
      const A = this.devices.get(l.a)!, B = this.devices.get(l.b)!;
      if (A.kind !== 'switch' || B.kind !== 'switch') continue;
      const ra = find(l.a), rb = find(l.b);
      if (ra === rb) cycles.push(l);
      else parent.set(ra, rb);
    }
    this.storm.clear();
    if (cycles.length) {
      if (this.has('stp')) {
        for (const l of cycles) l.blocked = true;
        this.once('stp-block', 'STP detectó un loop y puso un enlace en estado BLOCKING (línea punteada). Si otro enlace cae, toma el relevo.', 'good');
      } else {
        const roots = new Set(cycles.map(l => find(l.a)));
        for (const d of this.devices.values()) {
          if (d.kind === 'switch' && roots.has(find(d.id))) this.storm.add(d.id);
        }
        this.once('storm', '🌪 ¡Tormenta de broadcast! Hay un loop entre switches: las tramas circulan para siempre. Quita un enlace o desbloquea STP.', 'bad');
      }
    }

    // Dominio de broadcast de cada endpoint
    this.domain.clear();
    for (const d of this.devices.values()) {
      if (d.kind !== 'host' && d.kind !== 'server') continue;
      const sw = this.neighbors(d.id).find(n => this.devices.get(n.other)?.kind === 'switch');
      this.domain.set(d.id, sw ? `s${find(sw.other)}` : `h${d.id}`);
    }

    // BFS desde Internet
    const prev = this.bfs(this.internetId);
    this.routes.clear();
    let hopFail = false;
    for (const d of this.devices.values()) {
      if (d.kind !== 'host' && d.kind !== 'server') continue;
      const path = this.pathFrom(prev, this.internetId, d.id);
      d.reachable = false;
      if (this.portsUsed(d.id) === 0) d.reason = 'Sin cable';
      else if (!path) {
        const sw = this.neighbors(d.id).some(n => this.storm.has(n.other));
        d.reason = sw ? 'Tormenta de broadcast (loop L2)' : 'Sin ruta a Internet';
      } else {
        const routers = path.filter(id => this.devices.get(id)!.kind === 'router').length;
        if (routers > this.hopLimit) {
          d.reason = `Ruta con ${routers} routers: necesitas un protocolo de enrutamiento (RIP)`;
          hopFail = true;
        } else {
          d.reachable = true;
          d.reason = '';
          this.routes.set(d.id, path);
          if (!d.everConnected) {
            d.everConnected = true;
            this.stats.hostsConnected++;
            if (this.stats.hostsConnected % 4 === 0) {
              this.contracts++;
              this.log('Tu red crece: +1 Contrato', 'good');
            }
          }
        }
      }
    }
    if (hopFail) this.once('hops', 'Sin protocolo de enrutamiento, cada router solo conoce sus redes directamente conectadas. Desbloquea RIP en L3.');

    // Rutas internas desde cada servidor
    this.serverRoutes.clear();
    for (const d of this.devices.values()) {
      if (d.kind !== 'server') continue;
      const p = this.bfs(d.id);
      const m = new Map<number, number[]>();
      for (const h of this.devices.values()) {
        if (h.kind !== 'host') continue;
        const path = this.pathFrom(p, d.id, h.id);
        if (path) m.set(h.id, path);
      }
      this.serverRoutes.set(d.id, m);
    }
  }

  /** BFS que no atraviesa endpoints ni switches en tormenta, y respeta STP. */
  private bfs(start: number): Map<number, number> {
    const prev = new Map<number, number>();
    const seen = new Set([start]);
    const q = [start];
    while (q.length) {
      const cur = q.shift()!;
      const cd = this.devices.get(cur)!;
      if (cur !== start && (cd.kind === 'host' || cd.kind === 'server' || cd.kind === 'internet')) continue;
      for (const { other, link } of this.neighbors(cur)) {
        if (link.blocked || seen.has(other) || this.storm.has(other)) continue;
        seen.add(other);
        prev.set(other, cur);
        q.push(other);
      }
    }
    return prev;
  }

  private pathFrom(prev: Map<number, number>, start: number, end: number): number[] | null {
    if (!prev.has(end)) return null;
    const path = [end];
    let cur = end;
    while (cur !== start) {
      cur = prev.get(cur)!;
      path.push(cur);
    }
    return path.reverse();
  }

  // ─── Paquetes ─────────────────────────────────────────────────────────────

  private send(kind: PKind, path: number[], value = 0) {
    if (path.length < 2) return;
    const p: Packet = { kind, path, seg: 0, t: 0, value, link: null, dead: false };
    if (this.enterLink(p)) this.packets.push(p);
  }

  private capFor(kind: PKind) {
    const c = this.linkCapacity;
    return (kind === 'data' || kind === 'internal') && this.has('qos') ? c * 1.5 : c;
  }

  /** Intenta entrar al siguiente enlace del camino. Devuelve false si se descarta. */
  private enterLink(p: Packet): boolean {
    const l = this.linkBetween(p.path[p.seg], p.path[p.seg + 1]);
    if (!l || l.blocked) { p.dead = true; return false; }
    if (l.load >= this.capFor(p.kind)) {
      p.dead = true;
      if (p.kind === 'data' || p.kind === 'internal') {
        this.stats.dropped++;
        const d = this.devices.get(p.path[p.seg])!;
        this.burst(d.x, d.y, '#ff7043', '×', 1);
        this.once('drop', 'Enlace saturado: los paquetes se descartan (drop). Mejora el cableado (Cat6 / Fibra), activa QoS o reparte la carga.');
      }
      return false;
    }
    l.load++;
    p.link = l.id;
    return true;
  }

  private leaveLink(p: Packet) {
    if (p.link === null) return;
    const l = this.links.get(p.link);
    if (l) l.load = Math.max(0, l.load - 1);
    p.link = null;
  }

  private firewallBlock(kind: PKind): number {
    const soc = this.hired('soc') ? 0.2 : 0;
    if (kind === 'phish') return this.has('mailfilter') ? 0.5 + soc : 0.05;
    if (kind === 'ddos') return this.has('ratelimit') ? 0.8 : 0.1;
    return 0.45 + 0.1 * this.lvl('fwrules') + (this.has('acl') ? 0.15 : 0) + soc;
  }

  private infectChance(kind: PKind, target: Device): number {
    const pentest = this.hired('pentest') ? 0.6 : 1;
    let c = 0;
    if (kind === 'malware') {
      c = 0.65 * (1 - 0.22 * this.lvl('av')) * (target.scanned > 0 ? 1.5 : 1) * (this.has('dnsfilter') ? 0.75 : 1);
      if (this.lvl('ids') > 0) c *= 0.85;
    } else if (kind === 'lateral') {
      c = 0.5 * (1 - 0.22 * this.lvl('av')) * (this.has('portsec') ? 0.5 : 1);
    } else if (kind === 'phish') {
      c = 0.55 * (1 - 0.27 * this.lvl('awareness'));
    }
    return Math.min(0.95, c * pentest);
  }

  private arrive(p: Packet, node: Device): boolean {
    // Inspección en firewalls intermedios
    if (node.kind === 'firewall' && MALICIOUS.has(p.kind)) {
      if (Math.random() < this.firewallBlock(p.kind)) {
        this.stats.blocked++;
        if (p.kind !== 'ddos' || Math.random() < 0.2) this.secops++;
        this.burst(node.x, node.y, '#42a5f5', '🛡', 1);
        this.once('fwblock', `🛡 ${node.name} bloqueó tráfico malicioso. Cada bloqueo da SecOps para tu Blue Team.`, 'good');
        return false;
      }
    }
    return true;
  }

  private deliver(p: Packet, d: Device) {
    switch (p.kind) {
      case 'data':
      case 'internal': {
        const nat = p.kind === 'data' && this.has('nat') ? 1.2 : 1;
        const v = p.value * this.incomeMult * nat;
        this.bits += v;
        this.stats.bitsEarned += v;
        this.stats.delivered++;
        if (++this.osiProgress >= this.osiNext) {
          this.osiProgress = 0;
          this.osiNext = Math.round(this.osiNext * 1.12);
          this.osi++;
          this.log('+1 Punto OSI. Abre el árbol de habilidades.', 'good');
        }
        break;
      }
      case 'scan': {
        const ids = this.lvl('ids');
        const chance = ids === 0 ? 0 : (ids === 1 ? 0.4 : 0.7) + (this.has('rspan') ? 0.25 : 0) + (this.hired('soc') ? 0.2 : 0);
        if (Math.random() < chance) {
          this.secops++;
          this.stats.blocked++;
          this.burst(d.x, d.y, '#42a5f5', '👁', 1);
        } else {
          d.scanned = 25;
          this.once('scan', `🔍 Escaneo de puertos contra ${d.name}. Un host escaneado es más vulnerable a malware. (SPAN + IDS los detectan)`);
        }
        break;
      }
      case 'malware':
      case 'lateral':
      case 'phish': {
        if (d.infected) break;
        if (Math.random() < this.infectChance(p.kind, d)) {
          d.infected = true;
          d.infectedFor = 0;
          d.lateralTimer = 10;
          this.stats.infections++;
          this.burst(d.x, d.y, '#ef5350', '☣');
          const what = p.kind === 'phish' ? 'cayó en un phishing' : p.kind === 'lateral' ? 'fue infectado por movimiento lateral' : 'fue infectado por un troyano';
          this.log(`☣ ${d.name} ${what}`, 'bad');
          if (p.kind === 'phish') this.once('phish', '🎣 Los firewalls casi no frenan el phishing: el eslabón es la persona. Invierte en Concientización (Blue Team).');
          else this.once('infect', 'Un host infectado no produce y drena integridad. Haz click sobre él y límpialo (2 SecOps). Firewall + Antivirus previenen.');
        }
        break;
      }
      case 'ddos':
        this.integrity -= 0.35;
        break;
    }
  }

  private positionOf(p: Packet) {
    const a = this.devices.get(p.path[p.seg]);
    const b = this.devices.get(p.path[p.seg + 1]);
    if (!a || !b) return null;
    return { x: a.x + (b.x - a.x) * p.t, y: a.y + (b.y - a.y) * p.t, a, b };
  }

  packetPos(p: Packet) { return this.positionOf(p); }

  private stepPackets(dt: number) {
    const speed = this.packetSpeed;
    for (const p of this.packets) {
      if (p.dead) continue;
      let dist = speed * dt * (p.kind === 'ddos' ? 1.2 : 1);
      while (dist > 0 && !p.dead) {
        const pos = this.positionOf(p);
        if (!pos || (p.link !== null && !this.links.has(p.link))) { p.dead = true; break; }
        const len = Math.max(1, Math.hypot(pos.b.x - pos.a.x, pos.b.y - pos.a.y));
        const remain = (1 - p.t) * len;
        if (dist < remain) { p.t += dist / len; dist = 0; break; }
        dist -= remain;
        this.leaveLink(p);
        p.seg++;
        p.t = 0;
        const node = pos.b;
        if (p.seg === p.path.length - 1) {
          p.dead = true;
          this.deliver(p, node);
          break;
        }
        if (!this.arrive(p, node)) { p.dead = true; break; }
        if (!this.enterLink(p)) break;
      }
    }
    this.packets = this.packets.filter(p => {
      if (p.dead) this.leaveLink(p);
      return !p.dead;
    });
  }

  // ─── Amenazas ─────────────────────────────────────────────────────────────

  private launchAttack() {
    const targets = [...this.routes.keys()].map(id => this.devices.get(id)!).filter(d => !d.infected);
    if (!targets.length) return;
    const el = this.elapsed;
    const weights: [PKind, number][] = [
      ['scan', 40],
      ['malware', el > 100 ? 30 : 0],
      ['phish', el > 150 ? 25 * this.scenario.phish : 0],
      ['ddos', el > 300 ? 6 : 0],
    ];
    const kind = weighted(weights);
    // Servidores atraen más malware
    const servers = targets.filter(t => t.kind === 'server');
    const target = kind === 'malware' && servers.length && Math.random() < 0.4
      ? pick(servers) : pick(targets);

    if (this.lvl('honeypot') && Math.random() < 0.2) {
      this.secops++;
      this.stats.blocked++;
      this.once('honeypot', '🍯 Un atacante mordió el honeypot: perdió su tiempo y tú obtuviste inteligencia (+SecOps).', 'good');
      return;
    }
    if (kind === 'ddos') {
      this.ddosQueue.push({ target: target.id, left: 25, timer: 0 });
      this.log(`⚠ DDoS en curso contra ${target.name}`, 'bad');
      this.once('ddos', 'Un DDoS satura tus enlaces con basura. Rate limiting (L4) en firewalls lo mitiga.');
      return;
    }
    if (kind === 'phish') this.send('phish', this.routes.get(target.id)!);
    else this.send(kind, this.routes.get(target.id)!);
  }

  private lateral(src: Device) {
    const srcDom = this.domain.get(src.id);
    const acl = this.has('acl');
    const vlan = this.has('vlan');
    const cands = [...this.devices.values()].filter(d => {
      if ((d.kind !== 'host' && d.kind !== 'server') || d.infected || d.id === src.id) return false;
      const same = this.domain.get(d.id) === srcDom;
      if (!same) return !acl && Math.random() < 0.3;
      if (vlan && src.dept && d.dept && src.dept !== d.dept) return false;
      return true;
    });
    if (!cands.length) return;
    const target = pick(cands);
    const path = this.pathFrom(this.bfs(src.id), src.id, target.id);
    if (path) this.send('lateral', path);
  }

  // ─── Loop principal ───────────────────────────────────────────────────────

  update(rawDt: number) {
    if (this.over || this.paused || this.pendingBoon) {
      this.stepParticles(rawDt);
      return;
    }
    const total = Math.min(rawDt, 0.1) * this.speed;
    const steps = Math.ceil(total / 0.05);
    for (let i = 0; i < steps; i++) this.tick(total / steps);
    this.stepParticles(rawDt);
  }

  private tick(dt: number) {
    this.elapsed += dt;
    if (this.topoDirty) this.recompute();

    // Llegada de nuevos empleados
    this.hostTimer -= dt;
    if (this.hostTimer <= 0) {
      this.spawnHost();
      this.hostTimer = Math.max(9, 28 - this.elapsed / 30) / this.scenario.hostRate;
    }

    let anyInfected = false;
    for (const d of this.devices.values()) {
      if (d.kind === 'host' || d.kind === 'server') {
        if (d.scanned > 0) d.scanned -= dt;

        if (d.kind === 'host' && !d.reachable) {
          d.patience -= dt;
          if (d.patience <= 0) {
            this.integrity -= 10;
            d.patience = 45;
            this.log(`😠 ${d.name} lleva demasiado sin red (-10 integridad)`, 'bad');
          }
        } else {
          d.patience = Math.min(PATIENCE, d.patience + dt * 5);
        }

        if (d.infected) {
          anyInfected = true;
          d.infectedFor += dt;
          this.integrity -= (d.kind === 'server' ? 0.9 : 0.3) * dt;
          d.lateralTimer -= dt;
          if (d.lateralTimer <= 0) {
            d.lateralTimer = 10;
            this.lateral(d);
          }
          const edr = this.lvl('edr');
          if (edr && d.infectedFor > (edr === 1 ? 25 : 12)) {
            this.disinfect(d);
            this.log(`EDR contuvo la amenaza en ${d.name}`, 'good');
          }
          continue;
        }

        // Generación de tráfico legítimo
        d.genTimer -= dt;
        if (d.genTimer <= 0) {
          if (d.kind === 'host' && d.reachable) {
            d.genTimer = 2.6 * (0.7 + Math.random() * 0.6);
            const path = this.routes.get(d.id)!;
            this.send('data', Math.random() < 0.5 ? path : [...path].reverse(), 2);
          } else if (d.kind === 'server') {
            d.genTimer = 1.8 * (0.7 + Math.random() * 0.6);
            const m = this.serverRoutes.get(d.id);
            const opts = m ? [...m.entries()].filter(([h]) => !this.devices.get(h)?.infected) : [];
            if (opts.length) {
              const [, path] = pick(opts);
              this.send('internal', Math.random() < 0.5 ? path : [...path].reverse(), 3);
            }
          } else {
            d.genTimer = 1;
          }
        }
      }
    }

    // Director de amenazas
    this.attackTimer -= dt;
    if (this.attackTimer <= 0) {
      this.launchAttack();
      this.attackTimer = Math.max(1.6, 11 / this.threatLevel) / this.scenario.attackRate * (0.6 + Math.random() * 0.8);
    }
    for (const q of this.ddosQueue) {
      q.timer -= dt;
      if (q.timer <= 0 && q.left > 0) {
        q.timer = 0.08;
        q.left--;
        const path = this.routes.get(q.target);
        if (path) this.send('ddos', path);
      }
    }
    this.ddosQueue = this.ddosQueue.filter(q => q.left > 0);

    // Contratos activos
    for (const k of Object.keys(this.hires)) {
      this.hires[k] -= dt;
      if (this.hires[k] <= 0) {
        delete this.hires[k];
        this.log(`Terminó el contrato: ${HIRES.find(h => h.id === k)?.name}`, 'muted');
      }
    }
    if (this.hired('soporte')) {
      this.soporteTimer -= dt;
      if (this.soporteTimer <= 0) {
        this.soporteTimer = 6;
        const inf = [...this.devices.values()].filter(d => d.infected).sort((a, b) => b.infectedFor - a.infectedFor);
        if (inf.length) { this.disinfect(inf[0]); this.log(`Soporte limpió ${inf[0].name}`, 'good'); }
      }
    }

    // Ingresos periódicos
    this.secopsTimer -= dt;
    if (this.secopsTimer <= 0) { this.secopsTimer = 30; this.secops++; }
    this.contractTimer -= dt;
    if (this.contractTimer <= 0) { this.contractTimer = 60; this.contracts++; }

    if (!anyInfected) this.integrity = Math.min(this.maxIntegrity, this.integrity + 0.2 * dt);

    this.stepPackets(dt);

    this.boonTimer -= dt;
    if (this.boonTimer <= 0) {
      this.boonTimer = BOON_EVERY;
      this.pendingBoon = rollBoons(this);
    }

    if (this.integrity <= 0) {
      this.integrity = 0;
      this.over = true;
    }
  }

  burst(x: number, y: number, color: string, text?: string, n = 6) {
    if (text) this.particles.push({ x, y: y - 20, vx: 0, vy: -25, life: 1.2, max: 1.2, color, text });
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 60;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6, max: 0.6, color });
    }
  }

  private stepParticles(dt: number) {
    for (const p of this.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    }
    this.particles = this.particles.filter(p => p.life > 0);
  }

  get score() {
    return Math.floor(this.stats.bitsEarned / 10 + this.stats.blocked * 5 + this.elapsed / 2 + this.stats.hostsConnected * 10);
  }
}

// ─── Eventos roguelite (elige 1 de 3) ────────────────────────────────────────

const BOONS: Boon[] = [
  { id: 'angel', name: 'Inversión ángel', desc: '+150 bits', apply: g => { g.bits += 150; } },
  { id: 'becario', name: 'Becario certificado', desc: '+2 Puntos OSI', apply: g => { g.osi += 2; } },
  { id: 'auditoria', name: 'Auditoría aprobada', desc: '+4 SecOps', apply: g => { g.secops += 4; } },
  { id: 'licitacion', name: 'Licitación ganada', desc: '+2 Contratos', apply: g => { g.contracts += 2; } },
  {
    id: 'patch', name: 'Patch Tuesday', desc: 'Limpia todos los hosts infectados y +2 SecOps',
    apply: g => { for (const d of g.devices.values()) { d.infected = false; d.scanned = 0; } g.secops += 2; },
  },
  { id: 'isp', name: 'Upgrade del ISP', desc: '+1 puerto en el ISP', apply: g => { g.ispPorts++; } },
  { id: 'reacond', name: 'Hardware reacondicionado', desc: 'Dispositivos -20% de costo (esta run)', apply: g => { g.costMult *= 0.8; } },
  {
    id: 'cultura', name: 'Cultura de seguridad', desc: 'Concientización +1 nivel gratis (o +4 SecOps)',
    apply: g => { if (g.lvl('awareness') < 3) g.tools.awareness = g.lvl('awareness') + 1; else g.secops += 4; },
  },
  { id: 'guardia', name: 'Equipo de guardia', desc: '+30 integridad', apply: g => { g.integrity = Math.min(g.maxIntegrity, g.integrity + 30); } },
  { id: 'fibraoscura', name: 'Fibra oscura', desc: '+3 capacidad en todos los enlaces', apply: g => { g.capBonus += 3; } },
];

function rollBoons(g: Game): Boon[] {
  const pool = BOONS.filter(b => !(b.id === 'patch' && ![...g.devices.values()].some(d => d.infected)) || Math.random() < 0.3);
  return shuffle(pool).slice(0, 3);
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function pick<T>(arr: T[]): T { return arr[Math.floor(Math.random() * arr.length)]; }

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function weighted<T>(items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [v, w] of items) { if ((r -= w) <= 0) return v; }
  return items[0][0];
}

import {
  BLUE_TOOLS, CABLE_COST, DEPTS, DEVICES, HIRES, LAYERS, META_UPGRADES, PLACEABLE, SCENARIOS, SKILLS,
  type Scenario,
} from './config';
import type { Game } from './game';
import type { Input, Tool } from './input';
import { buyMeta, type Meta } from './meta';

type Tab = 'skills' | 'blue' | 'hires' | 'info';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

export class UI {
  tab: Tab = 'skills';
  private panelSig = '';
  private toastTimer = 0;

  constructor(
    private game: () => Game,
    private input: Input,
    private meta: Meta,
    private startRun: (s: Scenario) => void,
  ) {
    this.buildToolbar();
    $('#tabs').addEventListener('click', e => {
      const t = (e.target as HTMLElement).closest('[data-tab]') as HTMLElement | null;
      if (t) { this.tab = t.dataset.tab as Tab; this.refresh(true); }
    });
    $('#panel-body').addEventListener('click', e => this.action(e));
    $('#overlay').addEventListener('click', e => this.action(e));
    $('#speed').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('[data-speed]') as HTMLElement | null;
      if (!b) return;
      const g = this.game();
      const v = b.dataset.speed!;
      if (v === 'pause') g.paused = !g.paused;
      else { g.speed = Number(v); g.paused = false; }
      this.refresh(true);
    });
    input.onToast = (m, bad) => this.toast(m, bad);
    input.onChange = () => {
      if (input.selected !== null) this.tab = 'info';
      this.refresh(true);
    };
  }

  private buildToolbar() {
    const tools: { id: Tool; label: string; key: string; icon: string }[] = [
      { id: 'select', label: 'Seleccionar', key: '1', icon: '➤' },
      { id: 'router', label: 'Router', key: '2', icon: '⊕' },
      { id: 'switch', label: 'Switch', key: '3', icon: '⇄' },
      { id: 'firewall', label: 'Firewall', key: '4', icon: '▦' },
      { id: 'server', label: 'Servidor', key: '5', icon: '▤' },
      { id: 'cable', label: 'Cable', key: 'C', icon: '〰' },
      { id: 'delete', label: 'Eliminar', key: 'X', icon: '✖' },
    ];
    const tb = $('#toolbar');
    tb.innerHTML = tools.map(t => `
      <button class="tool" data-tool="${t.id}" title="${t.label} [${t.key}]">
        <span class="ti">${t.icon}</span>
        <span class="tl">${t.label}</span>
        <span class="tc" data-cost="${t.id}"></span>
        <kbd>${t.key}</kbd>
      </button>`).join('');
    tb.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('[data-tool]') as HTMLElement | null;
      if (b) this.input.setTool(b.dataset.tool as Tool);
    });
  }

  toast(msg: string, bad = false) {
    const el = $('#toast');
    el.textContent = msg;
    el.className = bad ? 'show bad' : 'show';
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { el.className = ''; }, 2200);
  }

  private action(e: Event) {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el) return;
    const g = this.game();
    const [act, id] = el.dataset.act!.split(':');
    let err: string | null = null;
    switch (act) {
      case 'skill': err = g.buySkill(id); break;
      case 'tool': err = g.buyTool(id); break;
      case 'hire': err = g.hire(id); break;
      case 'clean': err = g.clean(Number(id)); break;
      case 'remove': err = g.removeDevice(Number(id)); this.input.selected = null; break;
      case 'boon': g.pickBoon(Number(id)); this.hideOverlay(); break;
      case 'scenario': this.startRun(SCENARIOS.find(s => s.id === id)!); break;
      case 'meta': if (buyMeta(this.meta, id)) this.showStart(); break;
      case 'menu': this.showStart(); break;
    }
    if (err) this.toast(err, true);
    this.refresh(true);
  }

  // ─── Refresco por frame (barato) ──────────────────────────────────────────

  refresh(force = false) {
    const g = this.game();
    $('#cur-bits').textContent = Math.floor(g.bits).toString();
    $('#cur-osi').textContent = g.osi.toString();
    $('#cur-osi-prog').style.width = `${(g.osiProgress / g.osiNext) * 100}%`;
    $('#cur-contracts').textContent = g.contracts.toString();
    $('#cur-secops').textContent = g.secops.toString();
    const pct = Math.max(0, g.integrity / g.maxIntegrity);
    const bar = $('#integrity-bar');
    bar.style.width = `${pct * 100}%`;
    bar.style.background = pct > 0.5 ? '#66bb6a' : pct > 0.25 ? '#ffa726' : '#ef5350';
    $('#integrity-text').textContent = `${Math.ceil(g.integrity)}/${g.maxIntegrity}`;
    const t = Math.floor(g.elapsed);
    $('#clock').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    $('#threat').textContent = `Amenaza ${g.threatLevel.toFixed(1)}`;
    $('#boon-timer').textContent = `Evento en ${Math.ceil(g.boonTimer)}s`;

    document.querySelectorAll<HTMLElement>('[data-speed]').forEach(b => {
      const v = b.dataset.speed;
      b.classList.toggle('on', v === 'pause' ? g.paused : !g.paused && Number(v) === g.speed);
    });
    document.querySelectorAll<HTMLElement>('[data-tool]').forEach(b => {
      b.classList.toggle('on', b.dataset.tool === this.input.tool);
    });
    document.querySelectorAll<HTMLElement>('[data-cost]').forEach(el => {
      const k = el.dataset.cost!;
      if ((PLACEABLE as string[]).includes(k)) {
        const c = g.deviceCost(k as never);
        el.textContent = `${c}b`;
        el.classList.toggle('poor', g.bits < c);
      } else if (k === 'cable') el.textContent = `${CABLE_COST}b`;
    });
    document.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === this.tab));

    // Log
    const logSig = g.logs.length + (g.logs[0]?.msg ?? '');
    const logEl = $('#log');
    if (logEl.dataset.sig !== logSig) {
      logEl.dataset.sig = logSig;
      logEl.innerHTML = g.logs.slice(0, 8).map(l => `<div class="${l.cls}">${l.msg}</div>`).join('');
    }

    // Panel (solo re-render si cambió algo relevante)
    const sig = [
      this.tab, g.osi, g.contracts, g.secops, [...g.skills].join(), JSON.stringify(g.tools),
      Object.entries(g.hires).map(([k, v]) => k + (this.tab === 'hires' ? Math.ceil(v / 5) : '')).join(),
      this.input.selected, this.selectedSig(),
    ].join('|');
    if (force || sig !== this.panelSig) {
      this.panelSig = sig;
      $('#panel-body').innerHTML = this.renderPanel();
    }

    if (g.pendingBoon && $('#overlay').dataset.kind !== 'boon') this.showBoon();
  }

  private selectedSig() {
    const g = this.game();
    const d = this.input.selected !== null ? g.devices.get(this.input.selected) : undefined;
    if (!d) return '';
    return `${d.infected}${d.reachable}${d.reason}${g.portsUsed(d.id)}${d.scanned > 0}`;
  }

  private renderPanel(): string {
    switch (this.tab) {
      case 'skills': return this.renderSkills();
      case 'blue': return this.renderBlue();
      case 'hires': return this.renderHires();
      case 'info': return this.renderInfo();
    }
  }

  private renderSkills() {
    const g = this.game();
    let html = `<p class="hint">Gana <b>Puntos OSI</b> entregando paquetes. Cada capa del modelo OSI desbloquea protocolos reales.</p>`;
    for (const [layer, name] of Object.entries(LAYERS)) {
      html += `<h4>${name}</h4><div class="cards">`;
      for (const s of SKILLS.filter(s => s.layer === Number(layer))) {
        const owned = g.has(s.id);
        const reqOk = s.req.every(r => g.has(r));
        const afford = g.osi >= s.cost;
        const cls = owned ? 'owned' : !reqOk ? 'locked' : afford ? 'ok' : 'poor';
        const reqTxt = !reqOk ? `<small class="req">Requiere: ${s.req.map(r => SKILLS.find(x => x.id === r)?.name).join(', ')}</small>` : '';
        html += `<button class="card ${cls}" data-act="skill:${s.id}" ${owned ? 'disabled' : ''}>
          <div class="ch"><b>${s.name}</b><span>${owned ? '✔' : `${s.cost} OSI`}</span></div>
          <small>${s.desc}</small>${reqTxt}</button>`;
      }
      html += `</div>`;
    }
    return html;
  }

  private renderBlue() {
    const g = this.game();
    let html = `<p class="hint">Herramientas defensivas pagadas con <b>SecOps</b>. Obtienes SecOps al bloquear/detectar ataques y cada 30s.</p><div class="cards">`;
    for (const t of BLUE_TOOLS) {
      const lv = g.lvl(t.id);
      const max = lv >= t.costs.length;
      const reqOk = !t.req || g.has(t.req);
      const cost = t.costs[lv];
      const cls = max ? 'owned' : !reqOk ? 'locked' : g.secops >= cost ? 'ok' : 'poor';
      const pips = t.costs.map((_, i) => `<i class="${i < lv ? 'f' : ''}"></i>`).join('');
      html += `<button class="card ${cls}" data-act="tool:${t.id}" ${max ? 'disabled' : ''}>
        <div class="ch"><b>${t.name}</b><span>${max ? 'MAX' : `${cost} SecOps`}</span></div>
        <div class="pips">${pips}</div>
        <small>${t.desc}</small>
        ${!reqOk ? `<small class="req">Requiere ${SKILLS.find(s => s.id === t.req)?.name} (L2)</small>` : ''}</button>`;
    }
    html += `</div>
      <h4>Estado de defensa</h4>
      <ul class="stats">
        <li>Amenazas bloqueadas/detectadas: <b>${g.stats.blocked}</b></li>
        <li>Infecciones sufridas: <b>${g.stats.infections}</b></li>
        <li>Hosts infectados ahora: <b>${[...g.devices.values()].filter(d => d.infected).length}</b></li>
      </ul>`;
    return html;
  }

  private renderHires() {
    const g = this.game();
    let html = `<p class="hint">Contrata a terceros con <b>Contratos</b>. Ganas 1 cada 60s y 1 por cada 4 hosts conectados.</p><div class="cards">`;
    for (const h of HIRES) {
      const locked = h.meta && !this.meta.upgrades[h.meta];
      const active = g.hires[h.id];
      const cls = locked ? 'locked' : g.contracts >= h.cost ? 'ok' : 'poor';
      html += `<button class="card ${cls}" data-act="hire:${h.id}" ${locked ? 'disabled' : ''}>
        <div class="ch"><b>${h.name}</b><span>${h.cost} ⚑</span></div>
        <small>${h.desc} Dura ${h.duration}s.</small>
        ${active ? `<small class="active">Activo: ${Math.ceil(active)}s restantes</small>` : ''}
        ${locked ? `<small class="req">Desbloquéalo con la certificación OSCP (meta)</small>` : ''}</button>`;
    }
    return html + `</div>`;
  }

  private renderInfo() {
    const g = this.game();
    const d = this.input.selected !== null ? g.devices.get(this.input.selected) : undefined;
    const legend = `
      <h4>Leyenda de paquetes</h4>
      <ul class="legend">
        <li><i style="background:#4dd0e1"></i>Datos (Internet)</li>
        <li><i style="background:#9ccc65"></i>Tráfico interno (servidor)</li>
        <li><i class="dm" style="background:#ffee58"></i>Escaneo de puertos</li>
        <li><i class="dm" style="background:#ef5350"></i>Troyano / malware</li>
        <li><i class="dm" style="background:#f06292"></i>Phishing</li>
        <li><i class="dm" style="background:#ff9800"></i>DDoS</li>
        <li><i class="dm" style="background:#b71c1c"></i>Movimiento lateral</li>
      </ul>
      <h4>Controles</h4>
      <ul class="stats">
        <li><kbd>1-5</kbd> herramientas · <kbd>C</kbd> cable · <kbd>X</kbd> eliminar</li>
        <li>Cable: click origen → click destino. Desde un switch puedes encadenar varios PCs.</li>
        <li>Click derecho / arrastrar fondo: mover cámara · rueda: zoom</li>
        <li><kbd>Espacio</kbd> pausa · <kbd>Shift</kbd>+click coloca varios</li>
      </ul>`;
    if (!d) return `<p class="hint">Selecciona un dispositivo para ver sus detalles.</p>${legend}`;
    const def = DEVICES[d.kind];
    let html = `<h3>${d.name} <small>${def.name}${d.dept ? ' · ' + DEPTS[d.dept].name : ''}</small></h3><p class="hint">${def.desc}</p>`;
    html += `<ul class="stats"><li>Puertos usados: <b>${g.portsUsed(d.id)}/${g.portsOf(d)}</b></li>`;
    if (d.kind === 'host' || d.kind === 'server') {
      html += `<li>Estado: <b>${d.infected ? '☣ Infectado' : d.reachable ? '✔ Conectado' : '✖ ' + (d.reason || 'Sin red')}</b></li>`;
      const route = g.routes.get(d.id);
      if (route) html += `<li>Ruta: <code>${route.map(id => g.devices.get(id)?.name).join(' → ')}</code></li>`;
      if (d.scanned > 0) html += `<li>◎ Fue escaneado: más vulnerable por ${Math.ceil(d.scanned)}s</li>`;
    }
    html += `</ul>`;
    if (d.infected) html += `<button class="btn danger" data-act="clean:${d.id}">Limpiar host (2 SecOps)</button>`;
    if (d.kind !== 'host' && d.kind !== 'internet') html += `<button class="btn" data-act="remove:${d.id}">Eliminar (reembolso 50%)</button>`;
    return html + legend;
  }

  // ─── Overlays ─────────────────────────────────────────────────────────────

  private overlay(kind: string, html: string) {
    const o = $('#overlay');
    o.dataset.kind = kind;
    o.innerHTML = `<div class="modal">${html}</div>`;
    o.classList.remove('hidden');
  }

  hideOverlay() {
    const o = $('#overlay');
    o.classList.add('hidden');
    o.dataset.kind = '';
  }

  showStart() {
    const m = this.meta;
    const scen = SCENARIOS.map(s => `
      <button class="card ok" data-act="scenario:${s.id}">
        <div class="ch"><b>${s.name}</b></div><small>${s.desc}</small>
      </button>`).join('');
    const ups = META_UPGRADES.map(u => {
      const lv = m.upgrades[u.id] ?? 0;
      const max = lv >= u.costs.length;
      const cls = max ? 'owned' : m.certs >= u.costs[lv] ? 'ok' : 'poor';
      return `<button class="card ${cls}" data-act="meta:${u.id}" ${max ? 'disabled' : ''}>
        <div class="ch"><b>${u.name}</b><span>${max ? '✔' : `${u.costs[lv]} 🎓`}</span></div>
        <div class="pips">${u.costs.map((_, i) => `<i class="${i < lv ? 'f' : ''}"></i>`).join('')}</div>
        <small>${u.desc}</small></button>`;
    }).join('');
    this.overlay('start', `
      <div class="title"><span class="logo">🌵</span><div><h1>CyberCactus</h1><p>Construye la red. Defiéndela. Escala.</p></div></div>
      <h3>Elige tu cliente</h3>
      <div class="cards grid2">${scen}</div>
      <h3>Certificaciones <span class="certs">🎓 ${m.certs}</span> <small>Runs: ${m.runs} · Mejor puntaje: ${m.best}</small></h3>
      <div class="cards grid3">${ups}</div>`);
  }

  showBoon() {
    const g = this.game();
    if (!g.pendingBoon) return;
    this.overlay('boon', `
      <h2>📨 Evento de la empresa</h2>
      <p class="hint">La gerencia te ofrece algo. Elige uno:</p>
      <div class="cards grid3">${g.pendingBoon.map((b, i) => `
        <button class="card ok big" data-act="boon:${i}">
          <div class="ch"><b>${b.name}</b></div><small>${b.desc}</small>
        </button>`).join('')}</div>`);
  }

  showGameOver(score: number, earned: number) {
    const g = this.game();
    const t = Math.floor(g.elapsed);
    this.overlay('over', `
      <h2>💥 Tu red colapsó</h2>
      <p class="hint">Cliente: ${g.scenario.name} · Sobreviviste ${Math.floor(t / 60)}m ${t % 60}s</p>
      <ul class="stats big">
        <li>Paquetes entregados: <b>${g.stats.delivered}</b></li>
        <li>Paquetes descartados: <b>${g.stats.dropped}</b></li>
        <li>Amenazas bloqueadas: <b>${g.stats.blocked}</b></li>
        <li>Infecciones: <b>${g.stats.infections}</b></li>
        <li>Hosts conectados: <b>${g.stats.hostsConnected}</b></li>
        <li>Puntaje: <b>${score}</b></li>
      </ul>
      <p class="earned">+${earned} 🎓 Certificaciones</p>
      <button class="btn primary" data-act="menu">Volver al menú</button>`);
  }
}

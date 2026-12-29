// ─── Definiciones estáticas del juego ────────────────────────────────────────

export type Kind = 'internet' | 'router' | 'switch' | 'firewall' | 'server' | 'host';
export type Dept = 'ventas' | 'ti' | 'rrhh' | 'finanzas';
export type PKind = 'data' | 'internal' | 'scan' | 'malware' | 'phish' | 'ddos' | 'lateral';

export interface DeviceDef {
  name: string;
  short: string;
  ports: number;
  cost: number;
  size: number;
  desc: string;
}

export const DEVICES: Record<Kind, DeviceDef> = {
  internet: { name: 'ISP / Internet', short: 'ISP', ports: 3, cost: 0, size: 46, desc: 'Tu proveedor. Solo entrega servicio a un dispositivo de capa 3 (router o firewall).' },
  router: { name: 'Router', short: 'R', ports: 4, cost: 60, size: 24, desc: 'Capa 3. Conecta tu red al ISP y enruta entre redes. Separa dominios de broadcast.' },
  switch: { name: 'Switch', short: 'SW', ports: 8, cost: 35, size: 24, desc: 'Capa 2. Conecta muchos hosts en un mismo dominio de broadcast.' },
  firewall: { name: 'Firewall', short: 'FW', ports: 4, cost: 120, size: 24, desc: 'Inspecciona el tráfico que lo atraviesa y bloquea amenazas.' },
  server: { name: 'Servidor', short: 'SRV', ports: 2, cost: 150, size: 22, desc: 'Genera tráfico interno valioso hacia los hosts que alcanza. Objetivo jugoso para atacantes.' },
  host: { name: 'PC', short: 'PC', ports: 1, cost: 0, size: 18, desc: 'Un empleado que necesita conectividad.' },
};

export const CABLE_COST = 5;
export const PLACEABLE: Kind[] = ['router', 'switch', 'firewall', 'server'];

export const DEPTS: Record<Dept, { name: string; color: string }> = {
  ventas: { name: 'Ventas', color: '#4fc3f7' },
  ti: { name: 'TI', color: '#81c784' },
  rrhh: { name: 'RRHH', color: '#ffb74d' },
  finanzas: { name: 'Finanzas', color: '#ce93d8' },
};

export const PACKET_COLORS: Record<PKind, string> = {
  data: '#4dd0e1',
  internal: '#9ccc65',
  scan: '#ffee58',
  malware: '#ef5350',
  phish: '#f06292',
  ddos: '#ff9800',
  lateral: '#b71c1c',
};

export const MALICIOUS: Set<PKind> = new Set(['scan', 'malware', 'phish', 'ddos', 'lateral']);

// ─── Árbol de habilidades (Puntos OSI) ───────────────────────────────────────

export interface Skill {
  id: string;
  name: string;
  layer: number;
  cost: number;
  req: string[];
  desc: string;
}

export const LAYERS: Record<number, string> = {
  1: 'L1 · Física',
  2: 'L2 · Enlace',
  3: 'L3 · Red',
  4: 'L4 · Transporte',
  7: 'L7 · Aplicación',
};

export const SKILLS: Skill[] = [
  { id: 'cat6', name: 'Cable Cat6', layer: 1, cost: 1, req: [], desc: 'Capacidad de enlace 6 → 10 paquetes simultáneos.' },
  { id: 'fibra', name: 'Fibra óptica', layer: 1, cost: 3, req: ['cat6'], desc: 'Capacidad 20 y +25% velocidad de paquetes.' },
  { id: 'ups', name: 'UPS redundante', layer: 1, cost: 2, req: [], desc: '+25 integridad máxima.' },

  { id: 'stp', name: 'STP (802.1D)', layer: 2, cost: 1, req: [], desc: 'Spanning Tree bloquea enlaces redundantes entre switches y evita tormentas de broadcast.' },
  { id: 'vlan', name: 'VLAN (802.1Q)', layer: 2, cost: 2, req: [], desc: 'Segmenta por departamento: el malware lateral solo alcanza hosts del mismo departamento.' },
  { id: 'portsec', name: 'Port Security', layer: 2, cost: 2, req: ['vlan'], desc: '-50% de éxito de movimiento lateral.' },
  { id: 'span', name: 'SPAN', layer: 2, cost: 1, req: [], desc: 'Port mirroring: copia el tráfico a un puerto de análisis. Requisito del IDS.' },
  { id: 'rspan', name: 'RSPAN', layer: 2, cost: 2, req: ['span'], desc: 'SPAN remoto entre switches: +25% detección del IDS.' },

  { id: 'rip', name: 'RIP v2', layer: 3, cost: 1, req: [], desc: 'Protocolo vector-distancia. Permite hasta 15 routers en la ruta (sin él: solo 1).' },
  { id: 'ospf', name: 'OSPF', layer: 3, cost: 3, req: ['rip'], desc: 'Estado de enlace: saltos ilimitados, +30% velocidad y +15% bits.' },
  { id: 'acl', name: 'ACLs', layer: 3, cost: 2, req: [], desc: '+15% bloqueo en firewalls y el malware ya no salta entre subredes.' },
  { id: 'nat', name: 'NAT / PAT', layer: 3, cost: 1, req: [], desc: '+20% bits por cada paquete de Internet.' },

  { id: 'qos', name: 'QoS', layer: 4, cost: 2, req: [], desc: 'El tráfico legítimo usa capacidad reservada (+50% capacidad para datos).' },
  { id: 'ratelimit', name: 'Rate limiting', layer: 4, cost: 2, req: [], desc: 'Los firewalls descartan el 80% del tráfico DDoS.' },

  { id: 'mailfilter', name: 'Filtro de correo', layer: 7, cost: 2, req: [], desc: 'Secure Email Gateway: los firewalls bloquean el 50% del phishing.' },
  { id: 'dnsfilter', name: 'Filtrado DNS', layer: 7, cost: 2, req: [], desc: '-25% probabilidad de infección por malware.' },
];

// ─── Blue Team (SecOps) ──────────────────────────────────────────────────────

export interface BlueTool {
  id: string;
  name: string;
  costs: number[];
  req?: string;
  desc: string;
}

export const BLUE_TOOLS: BlueTool[] = [
  { id: 'fwrules', name: 'Reglas de firewall', costs: [3, 6, 10], desc: '+10% de bloqueo por nivel en todos tus firewalls.' },
  { id: 'av', name: 'Antivirus', costs: [3, 6, 10], desc: '-22% probabilidad de infección por malware por nivel.' },
  { id: 'awareness', name: 'Concientización', costs: [4, 8, 12], desc: 'Capacita a tus empleados contra phishing e ingeniería social: -27% por nivel.' },
  { id: 'ids', name: 'IDS', costs: [4, 8], req: 'span', desc: 'Detecta escaneos de puertos (40% / 70%). Cada detección da SecOps.' },
  { id: 'edr', name: 'EDR', costs: [8, 14], desc: 'Limpia automáticamente hosts infectados (25s / 12s).' },
  { id: 'honeypot', name: 'Honeypot', costs: [6], desc: '20% de los ataques caen en un señuelo: +1 SecOps cada vez.' },
];

// ─── Contratos a terceros ────────────────────────────────────────────────────

export interface Hire {
  id: string;
  name: string;
  cost: number;
  duration: number;
  meta?: string;
  desc: string;
}

export const HIRES: Hire[] = [
  { id: 'soporte', name: 'Técnico de soporte', cost: 2, duration: 90, desc: 'Limpia un host infectado cada 6s.' },
  { id: 'consultor', name: 'Consultor de redes', cost: 2, duration: 120, desc: '+30% bits por paquete.' },
  { id: 'soc', name: 'SOC tercerizado (MSSP)', cost: 3, duration: 90, desc: '+20% bloqueo en firewalls y +20% detección IDS.' },
  { id: 'pentest', name: 'Red Team (pentest)', cost: 4, duration: 90, meta: 'redteam', desc: 'Encuentran tus fallas antes que el atacante: -40% infecciones y limpia hosts escaneados.' },
];

// ─── Escenarios (cliente de la run) ──────────────────────────────────────────

export interface Scenario {
  id: string;
  name: string;
  desc: string;
  income: number;
  attackRate: number;
  phish: number;
  hostRate: number;
  bonusBits: number;
}

export const SCENARIOS: Scenario[] = [
  { id: 'startup', name: 'Startup', desc: 'Cliente equilibrado. Ideal para aprender.', income: 1, attackRate: 1, phish: 1, hostRate: 1, bonusBits: 0 },
  { id: 'hospital', name: 'Hospital', desc: 'Mucho phishing, pero datos valiosos. +30% bits, phishing x1.6.', income: 1.3, attackRate: 1, phish: 1.6, hostRate: 1, bonusBits: 0 },
  { id: 'universidad', name: 'Universidad', desc: 'Llegan hosts sin parar. Hosts x1.4, phishing x1.3.', income: 1, attackRate: 1, phish: 1.3, hostRate: 1.4, bonusBits: 50 },
  { id: 'banco', name: 'Banco', desc: 'Objetivo prioritario. Ataques x1.5, bits +50%, +100 bits iniciales.', income: 1.5, attackRate: 1.5, phish: 1, hostRate: 1, bonusBits: 100 },
];

// ─── Meta-progresión (Certificaciones, persiste entre runs) ─────────────────

export interface MetaUpgrade {
  id: string;
  name: string;
  costs: number[];
  desc: string;
}

export const META_UPGRADES: MetaUpgrade[] = [
  { id: 'seed', name: 'Capital semilla', costs: [3, 6, 9], desc: '+100 bits iniciales por nivel.' },
  { id: 'networking', name: 'Network+', costs: [3, 5, 7], desc: '+1 Punto OSI inicial por nivel.' },
  { id: 'ccna', name: 'CCNA', costs: [5], desc: 'Empiezas cada run con RIP desbloqueado.' },
  { id: 'secplus', name: 'Security+', costs: [5], desc: 'Empiezas con Antivirus nivel 1.' },
  { id: 'redund', name: 'Alta disponibilidad', costs: [4, 8], desc: '+20 integridad máxima por nivel.' },
  { id: 'redteam', name: 'OSCP', costs: [8], desc: 'Desbloquea el contrato de Red Team (pentest).' },
];

# 🌵 CyberCactus

Rogue-lite semi-idle de redes y ciberseguridad. Construyes una red tipo Packet Tracer, el tráfico fluye solo y tú la escalas y la defiendes.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + build en dist/
```

## Stack
TypeScript + Vite, sin framework. El mapa se dibuja en **Canvas 2D** (`render.ts`) y los menús son **HTML/CSS** (`ui.ts`).

| Archivo | Qué hace |
|---|---|
| `src/config.ts` | Datos: dispositivos, skills OSI, Blue Team, contratos, escenarios, meta-mejoras |
| `src/game.ts` | Simulación: topología, STP, dominios de broadcast, rutas (BFS), paquetes, amenazas |
| `src/render.ts` | Dibujo del canvas (grid, enlaces, dispositivos, paquetes, tooltips) |
| `src/input.ts` | Mouse/teclado: colocar, cablear, arrastrar, cámara |
| `src/ui.ts` | Barra superior, toolbar, panel con pestañas, overlays |
| `src/meta.ts` | Meta-progresión persistente (localStorage) |

## Loop de juego
- **Bits** ← cada paquete entregado → compras routers, switches, firewalls, servidores y cables.
- **Puntos OSI** ← cada N paquetes → árbol de skills por capa (Cat6, Fibra, STP, VLAN, SPAN/RSPAN, RIP, OSPF, ACL, NAT, QoS, Rate limiting, filtro de correo…).
- **Contratos** ← tiempo + hosts conectados → terceros temporales (soporte, consultor, SOC, Red Team).
- **SecOps** ← bloquear/detectar ataques → Blue Team (reglas de firewall, antivirus, concientización, IDS, EDR, honeypot).
- **Integridad**: baja con hosts infectados, hosts sin red demasiado tiempo y DDoS. En 0 termina la run.
- **Certificaciones** 🎓: al terminar la run; compras mejoras permanentes.
- Cada 150 s, un **evento** te deja elegir 1 de 3 bonus.

## Reglas de red que el juego enseña
- El ISP solo se conecta a capa 3 (router o firewall).
- Sin protocolo de enrutamiento solo puede haber 1 router entre Internet y el host; RIP permite 15; OSPF, sin límite.
- Un loop entre switches provoca una **tormenta de broadcast**; STP bloquea el enlace redundante.
- Los enlaces tienen capacidad; si se saturan, los paquetes se descartan.
- El malware se mueve lateralmente dentro del dominio de broadcast; las VLAN lo limitan por departamento y las ACL entre subredes.
- Los firewalls casi no frenan el phishing; para eso está la concientización.

## Roadmap
- Modo **Red Team**: atacar redes de IA / rivales con tus propios equipos.
- Más dispositivos: access points (WiFi), balanceadores, VPN entre sedes.
- Redundancia real: failover si cae un enlace (STP/HSRP).
- Ransomware, insider threats, APT con múltiples fases (kill chain).
- Sonido, guardado a mitad de run, tutorial guiado.

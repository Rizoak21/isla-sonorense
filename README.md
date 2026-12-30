# Proyecto Isla · versión sonorense

Juego web para jugar con amigos o contra bots: colonizar una isla con madera, arcilla,
lana, heno y mineral. Tablero de 3–4 y de 5–6 jugadores, mapache bandido, perros
guardianes y nombres de pueblos de Cajeme y Sonora. Sin fines de lucro; nombre, arte y
textos propios.

## Estado

**Se juega 1 humano contra bots (Principiante, Medio, Difícil o Diablo), de 3 a 6 jugadores.
En línea se juega con amigos por salas (servidor en Cloudflare). Trae un tutorial para principiantes.**
`index.html` es el juego; `prueba-motor.html` deja ver una partida completa entre bots.

| Fase | Contenido | Estado |
| --- | --- | --- |
| 1 | Motor de reglas, tablero, pruebas | Lista |
| 2 | Interfaz local: 1 humano contra bots | Lista |
| 3 | Bots Medio, Difícil y Diablo | Hecha |
| 4 | En línea (Cloudflare Durable Objects) | En curso: servidor publicado; falta subirle lo último y probarlo con amigos |
| 5 | Chat, bitácora, PWA, pulido | En curso: chat, bitácora, app instalable y tutorial hechos |

## Estructura

```text
index.html            el juego: inicio, tablero, mano, dados, comercio, cartas y bitácora
prueba-motor.html     página de prueba: tableros y partida entre bots
motor/                reglas puras, sin interfaz ni red (las comparten navegador, servidor y bots)
  datos.js            cantidades de base y 5–6, costos, nombres de pueblos, opciones de sala
  azar.js             azar con semilla (el servidor decide los dados en línea)
  tablero.js          coordenadas, vértices, aristas, puertos, espiral, anti-grumos, 6 y 8
  reglas.js           crearPartida, aplicar(estado, jugador, acción), accionesLegales, puntos
  vista.js            lo que puede ver cada jugador (oculta cartas ajenas y el mazo)
  sala.js             reglas de la sala en línea: valores por defecto, limpieza, tiempos
servidor/             en línea: Cloudflare Workers + Durable Objects (un objeto por sala, SQLite)
  sala.js             lógica de la sala, sin red: espera, aceptar reglas, partida, relojes, bots
  worker.js           el Worker y el Durable Object (WebSockets con hibernación)
ia/                   bots: solo reciben su vista (vistaPara), nunca cartas ajenas
  principiante.js     azar con pesos
  medio.js            función de valor simple (pesos en valor.js)
  bots.js             elige el bot según la dificultad
  worker.js           Web Worker para que la pantalla no se congele mientras piensan
web/                  interfaz
  app.js              ciclo de juego, toques en el tablero, ventanas, comercio, guardado, salas
  tutorial.js         tutorial para principiantes, con dibujos hechos con el arte del juego
  red.js              conexión con el servidor de salas (reconecta sola con la llave)
  tablero-svg.js      tablero en dos capas: fondo fijo y piezas/resaltados
  dados.js            dados 3D (Three.js) o planos si no hay WebGL
  ui.js, textos.js    iconos, cartas y textos de la bitácora
  estilos.css         rejilla horizontal para celular y PC
  vendor/             Three.js r128 (licencia MIT)
arte/                 ilustraciones en WebP (terrenos y cartas)
pruebas/              pruebas automáticas
```

## Probarlo

Los módulos de JavaScript necesitan un servidor (no abren con doble clic):

```bash
python -m http.server 8000      # o: npx serve
# abrir http://localhost:8000
```

En GitHub Pages funciona directo: Settings > Pages > Deploy from branch > `main` / raíz.

### En línea (servidor de salas)

```bash
npm run servidor                # servidor local en ws://localhost:8787 (wrangler dev)
# abrir http://localhost:8000/?servidor=ws://localhost:8787 en dos navegadores
npm run publicar                # publica en Cloudflare (pide entrar a la cuenta)
```

Al publicar, poner la dirección `wss://…workers.dev` en `SERVIDOR_PUBLICADO` (`web/red.js`).

Pruebas (Node 20 o más nuevo):

```bash
npm test
```

Simulan decenas de partidas completas de 3 a 6 jugadores (también Medio contra Principiante,
con los bots viendo solo su vista) y revisan en cada jugada que no
se pierdan ni se creen cartas, que las piezas cuadren, la regla de distancia, el Gran
camino, el armado a mano (espiral, máximo 3 iguales juntos, 6 y 8 separados), la vista
oculta y el comercio entre jugadores.

## Cómo usar el motor

```js
import { crearPartida, aplicar, accionesLegales, quienesActuan } from './motor/reglas.js';

let estado = crearPartida({
  jugadores: [
    { id: 'j1', nombre: 'Rizo', tipo: 'humano' },
    { id: 'j2', nombre: 'Bot 1', tipo: 'bot', dificultad: 'principiante' },
    { id: 'j3', nombre: 'Bot 2', tipo: 'bot', dificultad: 'principiante' },
  ],
  config: { bancoLimitado: false, seisYOchoJuntos: false },
});

quienesActuan(estado);                 // ['j1'] — quién debe jugar
accionesLegales(estado, 'j1');         // jugadas válidas, para resaltar en pantalla
estado = aplicar(estado, 'j1', { tipo: 'colocarInicial', vertice: 'v12', arista: 'a20' }).estado;
```

Acciones: `iniciarEspiral`, `colocarFicha`, `colocarAuto`, `colocarInicial`, `tirarDados`,
`descartar`, `moverMapache`, `robar`, `construir` (`que`: camino, poblado, ciudad),
`comprarDesarrollo`, `jugarDesarrollo` (perroGuardian, obraPublica, tesoro, embargo),
`caminoGratis`, `comerciarBanco`, `proponerOferta`, `responderOferta`, `cerrarOferta`,
`cancelarOferta`, `terminarTurno`, `pasar` (construcción especial de 5–6).

## Fuentes

Reglas consultadas en [JSettlers2](https://github.com/jdmonin/JSettlers2) (GPLv3) y modelo
de tablero inspirado en [Catanatron](https://github.com/bcollazo/catanatron) (GPL-3.0).
El código de este proyecto es propio.

## Aviso legal

Proyecto independiente de aficionados, gratis y sin fines de lucro. No está afiliado, patrocinado ni aprobado por ninguna editorial, empresa o autor de juegos de mesa; los nombres y marcas de otros juegos pertenecen a sus dueños y cualquier parecido de nombres es coincidencia o referencia general al género. El código, las ilustraciones, los nombres y los textos son propios: no contiene código, arte, logotipos ni textos de reglamento de otros juegos de mesa. Usa Three.js (licencia MIT). El código se comparte con licencia GPL-3.0.

# Proyecto Isla · instrucciones del proyecto

Juego web para jugar con amigos (sin fines de lucro): colonizar una isla hexagonal con
recursos, estilo sonorense. 1 humano contra bots o varios humanos en línea, de 3 a 6
jugadores. Nombre, arte y textos propios: **nunca usar el nombre "Catan", su logo, su arte
ni el texto de su reglamento**.

Plan completo y detallado: https://claude.ai/artifact/6mYWSpQi94LDDEoxBzUr7c
Si este archivo y el plan no coinciden, manda el plan.

## Reglas para trabajar en el código

- JavaScript con módulos ES, sin frameworks. Nombres de variables, funciones y textos en español.
- `motor/` son reglas puras: sin DOM, sin red, sin `Math.random` (el azar sale de `azar.js`
  con la semilla del estado). Lo usan el navegador, el servidor y los bots.
- Toda jugada pasa por `aplicar(estado, jugadorId, accion)`; nunca modificar el estado a mano.
- El servidor es la autoridad en línea: dados, mazo y robos los decide él; a cada jugador
  se le manda solo `vistaPara(estado, id)`.
- Antes de terminar un cambio al motor o a los bots: `npm test` debe pasar completo.
- Los bots solo reciben `vistaPara(estado, id)`; `accionesLegales` y `puntos` funcionan sobre esa vista
  (cartas ajenas como `{ total }`, mazo como `{ quedan }`).
- Fuentes de consulta: JSettlers2 (reglas) y Catanatron (IA), ambos GPL-3.0. El código es propio.

## Componentes

| | Base (3–4) | Grande (5–6) |
| --- | --- | --- |
| Fichas | 19 (filas 3-4-5-4-3) | 30 (filas 3-4-5-6-5-4-3), 2 desiertos |
| Números | 18 | 28 |
| Puertos | 9: cuatro 3:1 + uno 2:1 por recurso | 11: cinco 3:1 + seis 2:1 (lana doble) |
| Cartas de recurso | 19 de cada una | 24 de cada una |
| Desarrollo | 25 | 34 |
| Piezas por jugador | 15 caminos, 5 poblados, 4 ciudades | igual |

Recursos: **madera, arcilla, lana, heno, mineral** (heno, no cereal).
Costos: camino = madera + arcilla · poblado = madera + arcilla + lana + heno ·
ciudad = 2 heno + 3 mineral · desarrollo = lana + heno + mineral.

## Nombres propios

| Original | En este juego |
| --- | --- |
| Ladrón | Mapache (bandido, sin sombrero) |
| Caballero | Perro guardián (corre al mapache a otra ficha y te quedas 1 carta de un vecino de ahí) |
| Construcción de carreteras | Obra pública (2 caminos gratis) |
| Descubrimiento | Tesoro (2 recursos del banco) |
| Monopolio | Embargo (todos te dan un recurso que nombras) |
| Punto de victoria | Monumento (1 punto oculto) |
| Mayor ejército | La jauría (3+ perros guardianes, 2 puntos) |
| Mayor ruta comercial | Gran camino (5+ caminos seguidos, 2 puntos) |
| Poblado / ciudad | Casa de adobe / pueblo tipo misión |

Nombre de la app: **Saguaro Hexagonal** (elegido por Rizo, 18-dic-2026; en la pantalla de inicio del teléfono dice
"Saguaro"). Pueblos: lista de Cajeme primero (Ciudad Obregón, Cócorit,
Esperanza, Pueblo Yaqui…), luego Sonora; está en `motor/datos.js`.

## Sala y anfitrión

- Un solo anfitrión por sala (quien la crea). Solo él elige y cambia reglas.
- Invitación: código de 5 caracteres sin letras confusas o enlace `…/?sala=CODIGO`;
  botón "Invitar" con el menú de compartir del teléfono.
- **Portada (hecha, 18-dic-2026):** dos botones, **Anfitrión** (crea la sala; jugar solo = todos los asientos con
  bots) y **Unirse a sala** (escribir el código; el enlace `?sala=` lo abre ya escrito). Menú del anfitrión ("Tu
  sala"): código visible, Copiar código, Copiar enlace, Invitar (menú de compartir, si el aparato lo tiene),
  asientos (tú + bots con nivel), reglas con su ojito y Jugar.
- **Sala en línea (hecha, 18-dic-2026; servidor publicado):** al abrir "Tu sala" se crea en el
  servidor. Cada asiento puede ser bot (con nivel) o **Abierto (amigo)**; quien entra se sienta en el primer
  asiento abierto (si no hay, queda mirando) y el anfitrión ve su nombre, si ya **aceptó** o cuántos segundos le
  quedan, o "Sin conexión", y una ✕ para **sacarlo** (ya no puede volver a esa sala). Candado para **cerrar la
  sala** (nadie nuevo entra). Jugar: con amigos sentados (todos aceptaron) la partida la lleva el servidor; sin
  amigos se juega en el aparato contra bots; los asientos abiertos que queden se llenan con bots Medio.
  Pantalla del invitado: nombre, color (los de otros humanos bloqueados), asientos, resumen de reglas con ojito
  (lo que cambió va marcado), barra de 90 s y "Acepto las reglas"/"Acepto los cambios". Cambiar la dificultad
  de un bot también cuenta como cambio de reglas.
- Quien entra ve el resumen de reglas y tiene **90 s para aceptar**; si el anfitrión cambia
  algo, se marca el cambio y los 90 s vuelven a empezar. Quien no acepta queda de espectador.
- Si el anfitrión se va antes de empezar, el rol pasa al humano con más tiempo en la sala.
- Llave personal por jugador para volver a su asiento si se cae la conexión (guardada en el aparato por
  código de sala). Al recargar la página con `?sala=` de la última sala, vuelve solo; en la portada aparece
  "Volver a la sala XXXXX". Antes de empezar, el asiento de quien se desconecta se guarda 60 s.
- Si no vuelve a tiempo, juega por él un **bot nivel Medio** (siempre Medio por defecto);
  solo el anfitrión cambia ese nivel. Al volver, el jugador recupera el control.
- Cambiar dificultad de un bot durante la partida: público (bitácora y aviso), entra en vigor
  en la siguiente ronda, nunca durante el turno del anfitrión, máximo uno por bot por ronda.
  En línea el anfitrión toca el recuadro del bot en el listado; el nivel nuevo se ve como "Medio → Principiante".
- **Reloj de turno en línea:** 120 s por decisión (solo con 2 o más humanos; regla `relojTurno` de la sala).
  Si se acaba (o el jugador no está), el bot Medio hace lo que faltaba; si el jugador está conectado, el bot se
  retira en cuanto esa decisión quedó hecha. Mientras corre una oferta, el reloj de quien ofrece espera.
  En el listado: "Sin red" (recuadro atenuado) y "Con bot" cuando un bot juega por alguien.
- **Espectadores:** quien está en la sala sin asiento (sale en "Mirando:" de la espera) ve la partida sin cartas de nadie.
  **Con la partida empezada nadie nuevo entra, ni a mirar** (Rizo, 19-dic-2026): solo vuelve quien ya estaba, con su
  llave; los demás reciben "Esa partida ya empezó…" (motivo `enJuego`). Al volver a la espera (Cambiar reglas) se
  puede entrar otra vez con el código.
- **Revancha (hecha, 18-dic-2026, Rizo):** al terminar, la ventana de resultados trae **Revancha** (otra partida ya,
  mismas reglas, mismos jugadores y niveles, isla nueva) y **Cambiar reglas** (vuelve a "Tu sala" sin salir ni crear
  otra sala; si el anfitrión cambia algo, los demás lo aceptan con sus 90 s, si no, ya están aceptados). En línea solo
  el anfitrión las ve; los demás ven "El anfitrión decide si hay revancha" y la nueva partida les empieza sola. Los
  asientos de quien se fue quedan abiertos (bot Medio al empezar). Si cierras los resultados, el botón de terminar
  turno dice "Resultados y revancha". Servidor: mensaje `revancha` (`directo: true|false`), `partida.n` cuenta las
  partidas de la sala. Al terminar, el listado cuenta los monumentos de todos.

## Opciones de la sala (por defecto)

Puntos para ganar 10 · quién coloca recursos y números: Sistema / anfitrión / otro jugador
(defecto Sistema) · fichas visibles u ocultas para quien coloca (defecto ocultas) · 6 y 8
juntos: bloqueados (el anfitrión decide) · puertos: Sistema (al azar en cada partida) o a mano · **banco ilimitado** (opción
limitado) · nombres personalizados permitidos · reloj de comercio 45 s por oferta · reloj de
turno: sin límite contra bots, 120 s en línea · velocidad de bots normal · mapache amistoso apagado · reparto en ambas casas iniciales encendido · listado por puntos encendido · sin límites (mazo y piezas) apagado · desarrollo por turno 1 · construcción especial (5–6) apagada.

## Armado del tablero

- Primero todos los recursos, luego todos los números, en **espiral**: la primera ficha en
  cualquier ficha del borde, sentido horario o antihorario, se llena el anillo exterior sin
  saltar lugares y se sigue hacia adentro (base 12→6→1, grande 16→10→4).
- Máximo 3 recursos iguales juntos. El desierto no lleva número y la espiral lo salta.
- Quien coloca tiene 10 s por ficha; si no, el sistema pone una al azar respetando las reglas.
- **Armado a mano (hecho, 18-dic-2026):** en "Tu sala", botón **Armado de la isla** (junto a Puntos) abre una ventana:
  quién pone los recursos y quién los números (Sistema, tú o cualquier asiento) y, para cada uno, **A ciegas** (toca el
  lugar marcado y sale una al azar) o **A la vista** (elige abajo cuál va; las que romperían una regla salen apagadas).
  Se juega tocando una ficha de la orilla, luego Horario/Antihorario; 20 s para empezar y 10 s por ficha
  (`TIEMPOS_SALA.armadoInicio`/`armadoFicha`). Mientras se arma, la mano se cambia por la bolsa (fichas con cuántas
  quedan) y todos ven la isla llenarse. Los bots colocan al azar. Reglas de la sala `colocaRecursos`/`colocaNumeros`
  ('sistema' o número de asiento, 0 = anfitrión) y `recursosVisibles`/`numerosVisibles`; en línea el reloj lo lleva el
  servidor y si quien coloca no está conectado el sistema sigue sin esperar.
- **Puertos (Rizo, 22-dic-2026):** ya no son fijos. Tercera fila de la ventana de armado: **Sistema** (se barajan al
  azar en cada partida) o **a mano** (cualquier asiento, a ciegas o a la vista), después de los números. Los lugares no
  cambian: los mismos 9 u 11 muelles repartidos parejo por la costa; solo cambia qué puerto va en cada uno. Quien
  coloca toca un muelle, elige Horario/Antihorario y sigue de muelle en muelle alrededor de la isla (20 s / 10 s por
  puerto); no hay restricciones de dónde va cada tipo. Motor: los lugares están en `tablero.puertos` (la topología no
  cambia) y el tipo en `e.puertos` (`tipoPuerto(e, id)`); etapa `'puertos'` del armado; reglas `colocaPuertos` y
  `puertosVisibles`; `config.puertos` = 'barajados' (o 'fijos', el orden de siempre, solo para pruebas). En el resumen
  del invitado el armado es una sola casilla (Sistema / A mano / Te toca) y su ojito dice quién pone qué.

## Inicio y turnos

- Empieza quien saque la suma más alta con 2 dados; empates vuelven a tirar solo los empatados.
- Sentido **horario** (el turno pasa al de la izquierda).
- Colocación en serpiente: A, B, C, D, D, C, B, A. **Reparto en ambas casas** (opción de la sala, encendida
  por defecto: así juegan Rizo y sus amigos): cada casa inicial, al ponerse, da 1 recurso por ficha que toca.
  Apagada: solo la segunda casa reparte.
- Con 7: quien tenga más de 7 cartas descarta la mitad; luego se mueve el mapache y se roba.
- Una carta de desarrollo por turno; no la comprada ese turno. El monumento no se juega.
  **Desarrollo por turno** (opción de la sala, 18-dic-2026, Rizo): 1 (defecto) a 5, o Todas (sin tope), en las
  reglas de "Tu sala" con su ojito y en el resumen del invitado. Motor: `desarrolloPorTurno` en la config (0 = sin
  tope), contador `desarrollosEsteTurno` por jugador, `topeDesarrollo`/`desarrollosRestantes`; regla de la sala
  `desarrolloPorTurno` (`CARTAS_POR_TURNO` en `motor/sala.js`). Los bots juegan las que les convengan dentro del tope.
- **Sin límites** (opción de la sala, apagada por defecto, para partidas caóticas o metas altas): al vaciarse el
  mazo de desarrollo se baraja uno completo nuevo (ninguna carta tiene tope) y los caminos, poblados y ciudades de
  cada jugador nunca se acaban. Se siguen jugando las cartas por turno de "Desarrollo por turno" y nunca la recién comprada; La jauría y Gran
  camino siguen únicos.
- 5–6 jugadores: fase de construcción especial al final de cada turno **solo si se activa** (opción de
  la sala, apagada por defecto: así juegan Rizo y sus amigos). Se activa en la pantalla de inicio.
- Se gana solo en tu propio turno.
- **Final por estancamiento (Rizo):** si la partida está atorada (nadie puede sumar directo: sin lugar para
  poblado, sin poblados que subir a ciudad y el mazo vacío) y en **10 rondas** seguidas nadie sube su mejor
  puntaje, gana quien va arriba. Aviso a la **5ª ronda**. Desempate: más puntos, luego camino más largo, luego quien
  sigue en el orden de turno. (`rondasEstancamiento`, `avisoEstancamiento` en `motor/datos.js`.)
- **Aviso de meta alta:** al tocar Jugar con más de 12 puntos y sin "Sin límites", se avisa que la partida se puede
  atorar y se ofrece prender Sin límites o jugar así.

## Comercio, chat y bitácora

- Ofertas entre jugadores: 45 s por oferta, contraoferta suma 15 s (tope 60 s), máximo 5
  ofertas por turno. El banco y los puertos no usan reloj (4:1, 3:1 o 2:1).
- **Contraofertas (hechas, 18-dic-2026):** quien recibe una oferta tiene Ni loco, **Contraoferta** y Trato hecho.
  La contraoferta empieza con la oferta volteada y se ajusta (Doy / Pido); va solo a quien ofreció, una por
  jugador y por oferta, y le suma 15 s al reloj de la oferta sin que le queden más de 60 s (`venceTrasContra` en
  `motor/sala.js`). Quien ofreció la ve en su lista ("Das … Recibes …") con "Cerrar trato". No cuenta como una
  de sus 5 ofertas. Motor: `responderOferta` con `contra: { da, pide }` (desde el lado de quien contesta),
  respuesta `'contra'`, `comercio.contras`, `terminosTrato`. Los bots Medio y Difícil contraofrecen cuando la
  oferta no les conviene y una cercana sí (dar una carta menos, pedir una más o cambiar una carta;
  `contraofertasCercanas`); Principiante no. Si un bot juega por quien ofreció, cierra la que le convenga.
- **Bots que proponen tratos (hecho, 18-dic-2026):** en su turno, después de construir y antes de ir al banco,
  un bot ofrece 1 carta por 1 (o 2 por 1 de lo que le sobra, si el banco no se lo da 2:1) **solo si ese cambio le
  completa algo que construir**, y **hasta dos ofertas por turno** (`OFERTAS_BOT` en `ia/valor.js`; `proponerTrato`,
  `candidatasOferta`). **La segunda mejora la primera** (Rizo, 18-dic-2026): solo si nadie tomó la primera, y da una
  carta más o pide una menos (`mejorasDe`, `mejoraA`). Igual con las contraofertas: si un bot le contraofrece por
  segunda vez en el turno a quien ofrece, la nueva da lo mismo o más y pide lo mismo o menos que su contraoferta
  anterior (`contrasPosibles`). A quién: Medio, a quien tiene cartas y produce lo que pide; Difícil y Diablo, a quien
  probablemente lo tiene (cuenta de cartas) y con quien el trato le conviene lo suficiente (al líder le pide más);
  Principiante, a veces (1 de cada 4 turnos que podría). Nunca a quien está a 1–2 puntos de ganar. Con una persona
  entre los destinos, el bot espera su respuesta (o los 45 s) y luego cierra el mejor trato o retira la oferta. La
  persona ve "Bot X te ofrece un trato" con Ni loco / Contraoferta / Trato hecho. El bot dice "¿Tienen madera?" en su globo; si cierra con otro o
  retira la oferta, aviso. Medido: unas 0.9 ofertas por turno de bot, 1 de cada 5 termina en trato.
- **"No tengo" siempre (Rizo, 18-dic-2026):** en toda oferta recibida (de bot o de persona) salen Ni loco, **No tengo**,
  Contraoferta y Trato hecho (apagado si no te alcanza), y también al armar la contraoferta; se puede decir aunque
  tengas las cartas (no revela la mano). Motor: `responderOferta` con `noTengo: true`. Quien ofreció ve junto a cada
  "Trato hecho" o contraoferta un **No tengo** además de "Cerrar trato": acción `declinarTrato { con }` (esa respuesta
  queda en no, la oferta sigue abierta; evento `tratoDeclinado`); a quien se lo dicen le sale "X te dijo: No tengo".
- **La oferta recibida no se pierde (Rizo, 30-dic-2026):** tocar fuera de la ventana no la cierra mientras no contestes. La ✕
  (o Escape) la guarda y en el panel, en lugar de la indicación, queda el botón **Ver oferta** con los segundos que le
  quedan (`#ver-oferta`, `ofertaOculta`); conserva la contraoferta a medias. Igual contra bots y en línea. Si llega con otra ventana
  abierta, sale al cerrarla.
- Frases rápidas con un toque (se mandan como código, no texto). Los bots también las usan.
- Chat solo entre humanos. La **bitácora** (últimos 3 turnos) va en panel aparte del chat.
- **Chat (hecho, 18-dic-2026, `web/chat.js`):** solo en línea y solo si hay otro humano en la sala. En la espera,
  botón **Chat** en la cabecera de "Tu sala" y de la sala del invitado (abre un cajón a la derecha); en la partida,
  pestañas **Bitácora | Chat** en el panel derecho. Globo rojo con los mensajes sin leer; el mensaje sale también
  en el globo del recuadro de quien lo mandó (3.5 s) y, en la espera, como aviso abajo. Botón de frases rápidas
  junto a la caja de texto: ¡Hola!, ¿Alguien tiene…? (eliges el recurso), Mejora tu oferta, Último trato, No tengo,
  Gracias, ¡Bien jugado!, ¡Suerte! (Trato hecho y Ni loco van en los botones de la oferta). 200 caracteres por
  mensaje, 1 mensaje (o frase) por segundo, se guardan los últimos 100 en la sala (`CHAT` en `servidor/sala.js`) y
  quien vuelve los recibe. Lo escrito se pinta como texto, nunca como HTML. En el celular, al escribir, la caja y
  los últimos mensajes suben arriba para que el teclado no los tape.
- **Comentarios de los jugadores (hecho, 18-dic-2026, Rizo):** dos tipos. **Durante la partida:** menú ☰ → "Dejar un
  comentario": Algo falló / Una idea / Otra cosa, texto (1000 caracteres) y firma (tu nombre, opcional). **Al final:**
  en la ventana de resultados, "¿Qué tal la partida?" con 5 estrellas; un toque abre la ventana con las estrellas, "Lo que
  más te gustó" y "Lo que mejorarías"; al mandar vuelve a los resultados con "¡Gracias por tu opinión!". Cada comentario
  lleva solo: versión, aparato (sistema y navegador), pantalla, en línea o contra bots (y sala), jugadores, niveles de
  bots, turno, puntos y si ganó. Sin internet se guarda en el aparato y se manda solo al volver la red
  (`web/comentarios.js`). Servidor: `POST /comentarios` → Durable Object `BuzonDO` (SQLite, máximo 3000, 20 por aparato
  cada 10 min; limpieza en `servidor/buzon.js`). Rizo los lee en **`comentarios.html`** (https://rizoak21.github.io/isla-sonorense/comentarios.html)
  con la clave del buzón: resumen, filtros (Durante, Al final, Fallas, Ideas), Copiar los mostrados (para pegárselos a
  Claude) y Borrar. La clave se pone una vez desde la PC: `npx wrangler@4 secret put CLAVE_BUZON`.
- **Bitácora:** cada línea lleva icono (la pieza construida en el color del jugador, un dado o el punto de su
  color) y cada turno dice de quién es ("Turno 12 · Ana").

## Bots

Principiante (azar con pesos) · Medio (función de valor simple) · Difícil (valor completo +
tácticas) · Diablo (Alpha-Beta / MCTS con información oculta). Los bots solo eligen entre
`accionesLegales`, nunca ven cartas ajenas, y rechazan tratos con quien está a 1–2 puntos de ganar.
Hechos los cuatro. Medio (`ia/medio.js` + pesos en `ia/valor.js`) le gana a Principiante 24 de 24.
**Difícil** (`ia/dificil.js`): prueba cada jugada legal en un "mundo posible" y elige con la función de
valor completa (`ia/evaluar.js`, pesos en `PESOS_DIFICIL`); planea cambios al banco + construcción, cuenta
cartas ajenas con la bitácora (`ia/cartas.js`), mapache al líder, roba a quien más probable tenga lo que le
falta, embargo del recurso que más juntan los demás, perros por La jauría, y pide más en tratos con el líder.
Unos 2 ms por jugada. **Diablo** (`ia/diablo.js`): Monte Carlo con información oculta: arma mundos posibles
desde su vista (`ia/mundo.js`: manos ajenas según la cuenta de cartas, desarrollo y mazo según lo no visto,
dados nuevos), en cada uno juega sus 5 mejores candidatas + la de Difícil + terminar turno, termina su turno con
Difícil y simula 3 turnos ajenos con Medio. **Solo se aparta de la jugada de Difícil si, mundo por mundo, la otra
sale mejor con claridad** (`confianza`: 1 error estándar); con pocos mundos juega como Difícil en vez de al azar.
La colocación inicial simula lo que tomarán los demás. Piensa 0.7 s por decisión (`AJUSTES_DIABLO`; en el
servidor, 16 mundos fijos). Medido (asientos parejos): Difícil 240 de 400 contra Medio (60 %) en mesas de 3 a 6,
pero en mesas de 6 Difícil y Medio quedan parejos. **18-dic-2026 (Rizo le ganó fácil a Diablo):** sin la regla de
confianza, en mesas de 6 Diablo alcanzaba ~20 mundos y elegía casi al azar; con ella, Diablo le gana a Difícil 31 de
40 en mesas de 6 y 66 de 100 en mesas de 4, y a Medio 28 de 40 en mesas de 6. Un "humano de prueba" que propone
muchos tratos no gana más que uno que no trata: los tratos con los bots no son la fuga. En el navegador piensan en un Web Worker (`ia/worker.js`).
`aplicar` copia el estado con `clonarEstado` (comparte la topología del tablero, que no cambia): 4 veces más rápido.

## Arte decidido

- **Fichas de terreno:** ilustraciones (arte/terrenos/*.webp) recortadas en hexágono, borde
  dorado, nombre abajo en listón dorado. Desierto = atardecer sonorense.
- **Fichas de número:** círculo crema con aro dorado, número en Cambria café oscuro, **6 y 8
  en rojo**, puntitos de probabilidad debajo.
- **Mapache:** arriba del número con brillo blanco; el número lleva círculo rojo sólido y raya
  roja transparente mientras esté ahí. La ficha no se oscurece.
- **Piezas:** SVG plano con el color del jugador. **Paleta de 12 colores (aprobada 18-dic-2026):** azul, rojo,
  naranja, blanco, verde, morado, rosa, turquesa, negro, amarillo, rosa claro y lima (`COLORES` en `motor/datos.js`,
  tonos en `web/piezas.js`). Cada humano elige el suyo al entrar a la sala, sin repetir; los bots toman los que
  queden. Descartados por perderse en el tablero: café, guinda y azul marino.
- **Camino:** empedrado; cada piedra del color del jugador, juntas oscuras.
- **Mar:** un gran hexágono con marco dorado (lados planos arriba y abajo), olas, espuma en la costa.
- **Puertos:** muelles de madera con 2 pasarelas a sus vértices, plataforma con pilotes,
  lanchita; ficha 3:1 con "?" o recorte circular del recurso para 2:1.
- **Cartas de recurso:** las mismas ilustraciones con borde dorado.
- **Cartas de desarrollo:** marco azul; especiales (La jauría, Gran camino): marco guinda.
- **Reversos de carta (aprobados 17-dic-2026):** SVG en `arte/cartas/reverso-recurso.svg` (borde dorado, atardecer
  sonorense en ficha hexagonal, 5 fichitas de recurso, listón RECURSO) y `arte/cartas/reverso-desarrollo.svg` (marco azul,
  misión en medallón redondo con estrella, listón DESARROLLO). Texto en trazos; se regeneran con `diseño/reversos.py`.
  Los usará la animación de robo/descarte (carta que vuela).
- **Carta de costos:** fondo crema con marco dorado; cada fila es una suma de recursos = pieza
  (piezas en dorado), con aire entre los signos. Está en `diseño/Carta de costos.png`.
- **Dados:** 3D (Three.js r128, copiado en `web/vendor/`, sin CDN), plástico, esquinas redondeadas. Dado 1 amarillo con puntos rojos,
  dado 2 rojo con puntos amarillos. Resultado en la cara de arriba. Ruedan en una **charola
  fija** del panel lateral; al caer brillan las fichas que producen; con 7 el mapache brinca.
  Si no hay WebGL, dados planos del mismo estilo.
- **Ícono de la app (18-dic-2026):** saguaro dentro de un hexágono (lado plano arriba) con borde dorado, atardecer
  sonorense detrás (sol, cerros morados, desierto), fondo azul marino `#0B2F4D`. Se genera con `diseño/icono.py`
  (`arte/icono/icono.svg` y `icono-mascara.svg`, este con el hexágono dentro de la zona segura de Android) y los PNG
  con `node herramientas/iconos.mjs`.
- Paleta base en azules; tipografía Cambria para títulos.

## Pantalla

- **Solo horizontal.** En vertical, aviso "Gira tu teléfono" que bloquea el juego. En Android,
  al tocar "Jugar": pantalla completa + `screen.orientation.lock('landscape')`. En PC, si la
  ventana queda más alta que ancha: "Agranda la ventana para jugar".
- PC y celular juegan en la misma sala. En PC: resaltado con el cursor y atajos (espacio =
  tirar, Enter = terminar turno; cuando te van a robar, R = Revolver y L = Listo, Rizo 23-dic-2026).
- **Tablero acostado:** la isla va girada 90° (fichas con lado plano arriba) y el mar es un gran hexágono
  con lados planos arriba y abajo, más ancho que alto; así llena mejor la pantalla horizontal.
  Solo giran las posiciones (`dibujarTablero(estado, { horizontal: true })`, por defecto).
- Textos y números siempre derechos.
- **Celular acostado** (pantalla táctil de 500 px de alto o menos): ventanas y avisos van más grandes (letra ×1.28,
  ×1.22 en pantallas de 700 px de ancho o menos) para leerse sin acercarse (Rizo, 18-dic-2026).
- **Pantalla de juego (Fase 2):** columna de jugadores a la izquierda (**ordenada por puntos**, de mayor a
  menor; empates en orden de turno; se desliza al subir o bajar; el de turno va resaltado; opción de la sala
  "Listado por puntos", encendida por defecto; apagada = orden de turno), tablero al
  centro con zoom (pellizco, rueda o botones +, − y 100 % abajo a la derecha, en la franja libre junto a la isla; teclas + − 0) y arrastre, tu mano abajo (5 recursos, cartas de desarrollo,
  piezas que te quedan) y panel a la derecha: indicación, charola de dados con Tirar/Terminar,
  construir (con su costo), Comerciar, Costos y bitácora de los últimos 3 turnos. Los lugares
  donde se puede jugar se resaltan y nunca quedan más chicos que un dedo; tocar cerca basta.
- **Listado de jugadores:** cada recuadro muestra cartas, desarrollo, perros, premios y sus construcciones
  (poblados y ciudades en el tablero). Junto al camino va el **camino más largo** (caminos seguidos que cuentan para
  Gran camino, con `largoCamino`), no el total construido (Rizo, 21-dic-2026); el total sale al pasar el cursor. Tu recuadro lleva **borde dorado** (Rizo, 19-dic-2026) para ubicarte de
  un vistazo; el del turno, aro dorado claro con brillo. Los puntos de los rivales son solo los que están a la vista
  (sin monumentos ocultos); los tuyos sí cuentan tus monumentos; al terminar se ven todos.
- **Lo que te falta para los premios (Rizo, 22-dic-2026):** La jauría y Gran camino están siempre a la vista en la esquina
  de abajo a la izquierda del tablero (`#premios`): **en gris con "Faltan N"** mientras no son tuyas y a color con "Tuya"
  cuando las ganas (ya no salen entre tus cartas de desarrollo). N cuenta contra el mínimo (3 perros jugados, 5 caminos
  seguidos) o, si un rival ya llegó ahí, contra uno más que él (empatar no basta): `faltaPremio` en `motor/reglas.js`.
  Un toque abre la carta grande con quién la tiene, cuánto necesitas y cuánto llevas. El tamaño se calcula para no tocar
  el marco del mar (`acomodarPremios`). No sale al armar la isla ni para quien solo mira.
- **Robos (contra bots):** sin cartas volando sobre el tablero (a Rizo no le gusta). El recuadro de quien pierde
  parpadea en rojo y el de quien roba en verde; si te roban, aviso grande rojo al centro 5 s (verde 3.5 s si robas
  tú), se cierra con un toque. Descartes: parpadeo rojo.
- **Robo boca abajo (hecho, 18-dic-2026, aprobado por Rizo):** cuando roba una persona (en línea o contra bots), las
  cartas de la víctima se revuelven y quien roba las ve boca abajo (reverso de recurso): un toque levanta una, otro
  toque (o "Robar esta carta") se la lleva; 15 s, y al acabarse se lleva la levantada o una al azar. Si la víctima
  también es persona, antes tiene 10 s para acomodarlas (toca dos para cambiarlas, Revolver, Listo) y luego ve cuál
  señala quien roba (levantada con aro rojo). Solo esa carta se voltea, para los dos; los demás ven el aviso de siempre.
  **Cuando un bot te roba (19-dic-2026, Rizo: "para que se vea más humano"):** igual que entre personas: tienes 10 s
  para acomodar tus cartas (Listo, o se quedan como están), luego el bot levanta una al azar (la ves con aro rojo) y
  al segundo se la lleva; nunca ve el orden. Entre bots, al azar al instante. Motor: fase `robarCarta` (`e.robo`, acciones `acomodarCartas`,
  `listoCartas`, `apuntarCarta`, `elegirCarta`); el orden solo lo ve la víctima. Tiempos en `TIEMPOS_SALA` (`motor/sala.js`).
- **Modo automático:** botón con robot junto al menú; el bot Medio juega por ti (también descartes y robos)
  hasta que lo vuelves a tocar. Se apaga solo al empezar o continuar una partida.
- **Carta de las cartas de desarrollo (hecha, 19-dic-2026, Rizo):** botón **Cartas** junto a Costos (y en el menú ☰ "Para qué sirve cada carta de desarrollo"). Mismo estilo que la carta de costos (crema con marco dorado): cada carta con su dibujo, cuántas hay en el mazo (base o grande; "Sin límite" con Sin límites) y para qué sirve; aparte los premios (La jauría, Gran camino, 2 puntos) y abajo cuántas se juegan por turno según la sala (`cartasDesarrollo` en `web/app.js`). En el celular va con letra más grande y se desliza.
- **Tutorial para principiantes (hecho, 30-dic-2026, Rizo):** botón **Tutorial: cómo se juega** en la portada y botón **? Tutorial**
  sobre el mapa (esquina de arriba a la derecha, en la franja libre fuera del mar; en pantallas de 760 px de ancho o menos solo el "?").
  23 páginas cortas (`web/tutorial.js`), cada una con dibujo a la izquierda y texto a la derecha: meta, puntos, pantalla, terrenos,
  números, arranque, turno, reparto, costos, caminos, poblados, ciudades, cartas, banco, puertos, proponer y recibir tratos, el 7,
  mapache, premios y consejos. Botón **Temas** para brincar a cualquiera; flechas del teclado en PC. Los dibujos usan el arte del juego y
  una isla de ejemplo fija. Recuerda la página mientras no se recargue; los puntos, el reparto inicial y las cartas por turno
  salen según la partida en curso. Contra bots la partida espera mientras se lee; en línea sigue corriendo. **Si cambia una regla o
  un botón, actualizar también su página del tutorial.**
- `index.html` es el juego; `prueba-motor.html` es la página vieja de bots contra bots.
- **Aviso legal (hecho, 19-dic-2026, Rizo):** en la portada, abajo, "Juego de aficionados, gratis y sin fines de lucro. Aviso legal", y en el menú ☰ el botón **Aviso legal**. La ventana (`avisoLegal` en `web/app.js`) dice que es un proyecto independiente sin fines de lucro, sin relación con editoriales ni autores de otros juegos (parecidos de nombre = coincidencia o referencia al género; las marcas ajenas son de sus dueños), que código, arte, nombres y textos son propios y no contiene código, arte, logos ni reglamento de otros juegos, que usa Three.js (MIT) y el código es GPL-3.0, que se usa bajo responsabilidad propia y sin garantías (el chat no tiene filtro, se habla como en Sonora y puede haber lenguaje fuerte, decisión de Rizo; lo que escriben los jugadores en chat, nombres y comentarios es responsabilidad de quien lo escribe), y ofrece "Escribir al creador" (abre Dejar un comentario) por si alguien con derechos ve un problema. Debajo del recuadro de la portada: "© <año> Saguaro Hexagonal by RIZOAK21. Todos los derechos reservados." (el año se pone solo con la fecha del aparato; todo el renglón abre el Aviso legal).
- **Sonidos (hechos, 19-dic-2026, Rizo):** todos hechos al momento con Web Audio en `web/sonido.js` (sin archivos de
  audio, todo propio): dados rodando, camino (piedras), casa (martillazos), pueblo (campana), carta de desarrollo,
  tintín al recibir recursos, mapache con el 7, robo (notas que bajan si pierdes, suben si ganas), descarte, "te toca",
  oferta o contraoferta para ti (toc-toc), trato cerrado (monedas), premio (La jauría, Gran camino), victoria o
  derrota, mensaje de chat y tic-tac en los últimos 10 s del reloj de turno en línea. Construir y cartas suenan para
  todos; lo demás solo si te toca a ti. Botón de bocina junto al robot (silenciar) y en el menú ☰ "Sonido: sí/no" con
  volumen; se guarda en el aparato (`isla-sonido`). Suena desde el primer toque (regla de los navegadores).
  **Embargo y ganar recursos (Rizo, 22-dic-2026):** ganar recursos (reparto, casas iniciales, Tesoro) = arpegio de piano en
  Re menor como «Saguaro Hexagonal Fondo» (Fa, La, Re…), una nota por carta (hasta 8) y un destello. Embargo (lo oyen
  todos) = sello grave + el arpegio tenso de «Saguaro Hexagonal Robo» (Mi, Sol, Si♭, Do♯); quien lo juega oye que resuelve
  arriba con monedas, los demás oyen que cae (Re, La, Fa, Re). `SONIDOS.recibir`/`SONIDOS.embargo` y `piano()` en `web/sonido.js`.
  **Más sonidos con su efecto visual (Rizo eligió todos, 22-dic-2026):** perro guardián (dos ladridos), obra pública (tres
  martillazos en piedra), tesoro (cofre que rechina y brillo de monedas), descarte con el 7 (cartas que caen, una por
  carta; quedito si es de otro), alguien queda a 1 punto de ganar con lo que se ve (redoble y timbal, una vez por jugador
  y partida; si eres tú, cierra con un arpegio) y te quitan La jauría o el Gran camino (aullido). **Visual:** un **sello**
  sobre el recuadro del jugador en el listado (icono y palabra, 2.2 s, `sello()` en `web/app.js`): ⚖️ Embargo de…,
  🐕 Perro guardián, 🔨 Obra pública, 💰 Tesoro, −N Descartó (rojo), 🏆 premio ganado, 🐺 Perdió… (rojo), ⚠️ ¡A 1 punto!
  (naranja); con Embargo parpadean en rojo los demás y en verde quien lo jugó; el recuadro de quien está a 1 punto
  **late en naranja** mientras siga así (clase `casi`). Nada vuela sobre el tablero.
- **Festejo al ganar (Rizo, 22-dic-2026):** antes de los resultados sale un letrero grande con fuegos artificiales
  (`web/festejo.js`, canvas `#festejo`, todo propio). **Si ganas tú**, por montón: "¡Ganaste!" en dorado con tu pueblo, 9 s,
  salva de salida, lluvia de cohetes y gran final (redondos, sauces, aros, estrellas, hexágonos y **saguaros** de luz) con
  confeti; los fuegos siguen unos 15 s detrás de los resultados. **Si gana otro** (o si solo miras): "Ganó X", 4.5 s, unos
  cuantos cohetes con su color. Un toque, Enter, espacio o Escape pasa a los resultados (no en los primeros 0.9 s). Sale una
  vez por partida, no al reabrir los resultados. Truenos y silbidos: `SONIDOS.trueno`/`SONIDOS.cohete`. Si el aparato va
  lento baja solo la nitidez y la cantidad; con "reducir movimiento" sale solo el letrero. Tiempos y cantidades en `PLAN`.
- **Música (pistas de Rizo, 20-dic-2026):** dos pistas de RIZOAK21 (hechas con ayuda de IA, Gemini; ficha de autoría
  en `arte/musica/Ficha de registro y autoría musical.md`): **«Saguaro Hexagonal Fondo»** (`arte/musica/fondo.mp3`, ~3 min)
  se repite siempre, en todas las pantallas, con un cruce de 3 s entre vueltas; **«Saguaro Hexagonal Robo»**
  (`arte/musica/robo.mp3`, tema del mapache, ~45 s) suena **solo para quien está siendo robado** (fase `robarCarta` con
  `e.robo.victima` = tú): el fondo baja al 15 % en 1.5 s y el robo entra en 1.2 s; al acabar el robo sigue 1.2 s y sale
  en 2.5 s mientras el fondo regresa (si la pista se acaba antes, sale sola). Una vez por robo. Código en `web/sonido.js`
  (`musicaRobo`, `NIVEL_PISTAS` 0.3 porque las pistas vienen fuertes). Los MP3 se recortaron del silencio de las orillas,
  a 128 kbps, con título y autor; se guardan en el aparato (sw.js). Menú ☰: **Música: sí/no** y **Efectos: sí/no**,
  cada uno con su volumen (música 40 % por defecto), y los créditos; también en el Aviso legal. La bocina silencia todo.
  Se calla con la app en segundo plano. (Antes sonaba un vals sintetizado, "Vals del saguaro"; Rizo lo cambió por sus pistas.)
- **Cronómetro y fecha (hecho, 19-dic-2026, Rizo):** solo información, no cambia nada del juego. Recuadro chico en un renglón en la
  **esquina de arriba a la izquierda de la pantalla** (Rizo, 20-dic-2026: "en una esquina"), encima del listado de
  jugadores (área `crono` de la rejilla de `#juego`), con el tiempo de la partida (m:ss, o h:mm:ss) y la fecha en que
  empezó ("19 dic 2026", sin hora). Contra bots cuenta solo el tiempo con la partida a la vista (se
  guarda con "Continuar partida"; si la dejas y vuelves otro día no suma la espera); en línea cuenta desde que el
  servidor la empezó (`empezo`/`termino` en el mensaje `partida`). Al terminar se detiene y los resultados dicen
  "Partida del … · duró …".
- La partida se guarda sola en el aparato (localStorage) después de cada jugada: "Continuar partida".
- **Revisión de encuadres:** todo diseño se mide antes de darse por bueno; ningún elemento puede
  salirse de su recuadro ni quedar pegado a otro.

## Servidor

Interfaz en GitHub Pages. Contra bots todo corre en el navegador (bots en Web Worker).
En línea: **Cloudflare Workers + Durable Objects**, un objeto por sala, estado guardado en
SQLite después de cada jugada.

- **Publicado (18-dic-2026)** en la cuenta de Cloudflare de Rizo: `https://isla-sonorense.saguaro-hex-21.workers.dev`
  (`SERVIDOR_PUBLICADO` en `web/red.js`). Para subir cambios del servidor: `git pull` y `npm run publicar` desde la PC
  de Rizo (Node 22.19 o más nuevo; este entorno de Claude no llega a Cloudflare).
- `servidor/sala.js`: la sala sin red (se prueba en `pruebas/sala.test.js`); `servidor/worker.js`: Worker +
  Durable Object `SalaDO` con WebSockets que duermen (hibernación) y alarma para relojes y bots;
  `wrangler.toml` en la raíz. Reglas de la sala compartidas en `motor/sala.js`; conexión de la página en `web/red.js`.
- Mensajes: la página manda `hola` (llave, nombre, color, y `crear` si es el anfitrión), `aceptar`, `perfil`,
  `sentarse`, `reglas`/`asiento`/`sacar`/`cerrar`/`iniciar`/`revancha` (anfitrión), `jugada` (numerada: el servidor ignora
  repetidas), `auto`, `nivelBot`, `chat` (texto), `frase` (código, y `recurso` para "¿Alguien tiene…?"), `salir`.
  El servidor manda `sala`, `partida` (vista completa la primera vez; luego sin tablero y solo la bitácora nueva),
  `chat` (`historial` al entrar o `m` con cada mensaje), `chatEspera`, `aviso`, `error`, `fuera`, `rechazo`. Al terminar se ve todo.
- Los bots juegan en el servidor; Diablo piensa con 16 mundos fijos (en Workers el reloj no avanza mientras
  calcula): unos 55 ms por decisión, 0.6 s la más larga.
- **Buzón de comentarios:** `POST /comentarios` (texto JSON), `GET /comentarios?clave=…` y `POST /comentarios/borrar`
  (`{ clave, ids }`); la clave es el secreto `CLAVE_BUZON` de Cloudflare (sin él, leer responde 503). Migración `v2` en
  `wrangler.toml` crea `BuzonDO`. Para probar en local: archivo `.dev.vars` con `CLAVE_BUZON=…` (no va al repositorio).
- La sala se borra 6 h sin actividad o media hora después de terminar. Freno a quien prueba muchos códigos.
- **Salas activas para el creador (hecho, 19-dic-2026, Rizo):** `salas.html` (https://rizoak21.github.io/isla-sonorense/salas.html)
  con la misma clave del buzón: cuántas salas hay, cuáles juegan, personas conectadas y, por sala, estado (espera, jugando,
  terminada), asientos, bots, turno o fase, puntaje visible más alto, meta y última actividad. **Sin código, nombres, cartas
  ni chat, y no deja entrar a ver** (Rizo lo decidió así). Servidor: `GET /salas?clave=…`; cada `SalaDO` anota
  `Sala.resumen()` en el Durable Object `RegistroDO` (migración `v3`) por su id interno, no por el código.
- Probar en la PC: `npm run servidor` (wrangler dev, puerto 8787) y abrir el juego con `?servidor=ws://localhost:8787`
  (se queda guardado en ese navegador). Publicar: `npm run publicar` y poner la dirección `wss://…` en
  `SERVIDOR_PUBLICADO` de `web/red.js`.

## Repositorio y flujo de trabajo

- Carpeta en la PC: `C:\Users\thali\Documents\Catan` (abrirla con "Agregar carpeta" en la app de Claude de escritorio).
- GitHub: https://github.com/Rizoak21/isla-sonorense (rama `main`).
- Página publicada (GitHub Pages): https://rizoak21.github.io/isla-sonorense/
- Para subir cambios, en Git Bash dentro de la carpeta: `git add .` → `git commit -m "..."` → `git push`.
- **Mantener este archivo al día:** cada cambio de regla, decisión de diseño o avance de fase se anota
  en `CLAUDE.md` de la carpeta (y en el plan si aplica). Copiarlo a las instrucciones del Proyecto en
  Claude (lo hace el chat principal del proyecto) depende del tamaño del cambio:
  - **Inmediato:** cambios grandes o importantes: una regla del juego, una fase terminada, una decisión
    de arte, del servidor o de la sala, o algo que cambie cómo se trabaja.
  - **Puede esperar:** ajustes chicos (textos, un valor por defecto de la interfaz, detalles de diseño);
    se juntan y se copian al cerrar la fase o cuando Rizo lo pida. Rizo decide en caso de duda.
- **GitHub (conectado desde el 17-dic-2026):** Claude hace commit y push a `main` al terminar cada tarea
  (no por cada archivo). **No** copia archivos a la carpeta de la PC (es un clon de git y se traba el pull):
  Rizo hace `git pull` en Git Bash para traer lo nuevo.
- **Caché:** GitHub Pages guarda los archivos 10 min en el navegador. Antes de cada commit que toque `motor/`,
  `web/` o `ia/`, correr `npm run versionar`: pone `?v=<huella>` a los módulos y al CSS en `index.html`, así
  basta recargar (F5) para ver lo nuevo. También escribe en `sw.js` la versión y la lista de archivos que se guardan
  en el aparato.
- **Versión nueva con la app abierta (30-dic-2026, a Rizo no le salía el tutorial):** el teléfono deja la app en segundo plano sin
  volver a pedir la página. Al regresar a ella o a la portada se revisa `version.json` y, si cambió, se recarga sola
  (`buscarVersionNueva` en `web/app.js`; solo en la portada, nunca a media partida). Con `?v=` el `sw.js` espera a la red sin el tope de 4 s.
- **App instalable (PWA):** `manifest.webmanifest` (pantalla completa, horizontal) y `sw.js`. La página se pide
  primero a la red (4 s; si no, la copia guardada) y lo demás sale de la copia guardada, que cambia de caja con
  cada versión, así que con una recarga llega lo nuevo. Sin internet se juega contra bots; lo en línea necesita red.
  Instalar en Android: abrir la página en Chrome → menú ⋮ → "Instalar app" (o "Agregar a pantalla principal").
  **Pasos en pantalla (18-dic-2026):** en el celular, debajo del aviso "Gira tu teléfono" (que sigue mandando), un
  recuadro "Instálalo como app" con los pasos de Android (Chrome, menú ⋮) o de iPhone (Safari, Compartir → Agregar a
  inicio); en Android con Chrome sale además el botón **Instalar Saguaro** (un toque). No sale en PC, ya instalada,
  ni si tocaron "Ya la tengo / no mostrar" (`prepararInstalacion` en `web/app.js`).
- El zip con el arte original en alta resolución no va en el repositorio (`diseño/*.zip` en `.gitignore`).

## Fases

1. Motor y tablero — **lista** (`npm test` pasa; publicada en GitHub Pages)
2. Interfaz local: 1 humano contra bots — **cerrada** (18-dic-2026: Rizo jugó una partida de 6 completa en su
   celular sin fallos; armado del tablero a mano y bots que proponen tratos hechos el mismo día).
3. Bots Medio, Difícil y Diablo — **hecha** (18-dic-2026; medidas en "Bots"). Falta el criterio: que Rizo
   juegue contra Difícil y Diablo y los sienta más fuertes.
4. En línea (salas, reconexión, reloj de comercio y contraofertas) — **en curso** (18-dic-2026): servidor,
   sala, partida en línea, ofertas entre humanos con reloj de 45 s, reloj de turno y reconexión hechos, probados
   en local (wrangler dev + dos navegadores) y servidor publicado en Cloudflare. Robo boca abajo y
   contraofertas hechos (18-dic-2026); armado a mano en línea hecho (18-dic-2026). Falta: publicar el servidor con lo
   último y probarlo con amigos.
5. Chat, bitácora, PWA, pulido — **en curso**: PWA instalable (18-dic-2026); chat entre humanos con frases rápidas
   y bitácora con iconos (18-dic-2026); comentarios de los jugadores durante y al final de la partida (18-dic-2026). Falta: publicar el servidor con el chat y el buzón (`npm run publicar` y `npx wrangler@4 secret put CLAVE_BUZON`) y el pulido
   que salga al jugar con amigos.

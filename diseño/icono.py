# Genera el ícono de Saguaro Hexagonal: saguaro dentro de un hexágono con borde dorado, atardecer sonorense.
# Uso: python3 diseño/icono.py  -> arte/icono/icono.svg (normal) y arte/icono/icono-mascara.svg (Android, zona segura)
# Los PNG se sacan de estos SVG con Chrome (herramientas/iconos.mjs).
import math, pathlib

def hexagono(cx, cy, r):
    # lado plano arriba y abajo, como las fichas del tablero acostado
    return ' '.join(f'{cx + r*math.cos(math.radians(a)):.1f},{cy + r*math.sin(math.radians(a)):.1f}' for a in range(0, 360, 60))

def icono(r, fondo_redondo):
    c = 256
    ro = r            # aro dorado exterior
    ri = r * 0.86     # dentro del aro
    s = ri / 200      # escala del dibujo interior (diseñado para ri = 200)
    def X(x): return f'{c + x*s:.1f}'
    def Y(y): return f'{c + y*s:.1f}'
    def L(v): return f'{v*s:.1f}'
    fondo = (f'<rect width="512" height="512" rx="{96 if fondo_redondo else 0}" fill="#0B2F4D"/>')
    # saguaro: tronco y dos brazos (izquierdo más bajo, derecho más alto), puntas redondas
    w = 34   # grueso del tronco
    wa = 26  # grueso de brazos
    saguaro = (
        f'<g fill="#2E6B34" stroke="#173D1C" stroke-width="{L(5)}" stroke-linejoin="round">'
        # brazo izquierdo: sale del tronco a y=40, sube a y=-50
        f'<path d="M{X(-10)},{Y(52)} H{X(-62)} a{L(16)},{L(16)} 0 0 1 {L(-16)},{L(-16)} V{Y(-48)} a{L(wa/2)},{L(wa/2)} 0 0 1 {L(wa)},0 V{Y(26)} H{X(-10)} Z"/>'
        # brazo derecho: sale a y=10, sube a y=-80
        f'<path d="M{X(10)},{Y(20)} H{X(60)} a{L(16)},{L(16)} 0 0 0 {L(16)},{L(-16)} V{Y(-82)} a{L(wa/2)},{L(wa/2)} 0 0 0 {L(-wa)},0 V{Y(-6)} H{X(10)} Z"/>'
        # tronco
        f'<path d="M{X(-w/2)},{Y(150)} V{Y(-118)} a{L(w/2)},{L(w/2)} 0 0 1 {L(w)},0 V{Y(150)} Z"/>'
        '</g>'
        # costillas claras
        f'<g stroke="#5FA35A" stroke-width="{L(4)}" stroke-linecap="round" fill="none">'
        f'<path d="M{X(-6)},{Y(-112)} V{Y(140)}"/><path d="M{X(6)},{Y(-112)} V{Y(140)}"/>'
        f'<path d="M{X(-65)},{Y(-44)} V{Y(30)}"/><path d="M{X(63)},{Y(-78)} V{Y(0)}"/>'
        '</g>'
    )
    defs = (
        '<defs>'
        '<linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#1E5C8F"/><stop offset=".45" stop-color="#C8607A"/>'
        '<stop offset=".7" stop-color="#F29A45"/><stop offset="1" stop-color="#F7D26A"/></linearGradient>'
        '<linearGradient id="oro" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#F7E08A"/><stop offset=".5" stop-color="#C9A227"/><stop offset="1" stop-color="#8A6A12"/></linearGradient>'
        f'<clipPath id="dentro"><polygon points="{hexagono(c, c, ri)}"/></clipPath>'
        '</defs>'
    )
    escena = (
        f'<g clip-path="url(#dentro)">'
        f'<rect x="0" y="0" width="512" height="512" fill="url(#cielo)"/>'
        f'<circle cx="{X(-128)}" cy="{Y(64)}" r="{L(34)}" fill="#FFE9A8"/>'
        # cerros morados
        f'<path d="M{X(-240)},{Y(95)} L{X(-150)},{Y(40)} L{X(-95)},{Y(72)} L{X(-20)},{Y(30)} L{X(70)},{Y(80)} L{X(140)},{Y(45)} L{X(240)},{Y(90)} V{Y(240)} H{X(-240)} Z" fill="#6B3F6E"/>'
        # suelo de desierto
        f'<path d="M{X(-240)},{Y(120)} Q{X(0)},{Y(100)} {X(240)},{Y(118)} V{Y(240)} H{X(-240)} Z" fill="#B5652F"/>'
        f'{saguaro}'
        '</g>'
    )
    aro = (f'<polygon points="{hexagono(c, c, (ro+ri)/2)}" fill="none" stroke="url(#oro)" stroke-width="{ro-ri:.1f}" stroke-linejoin="round"/>'
           f'<polygon points="{hexagono(c, c, ro)}" fill="none" stroke="#5C4210" stroke-width="3" stroke-linejoin="round"/>'
           f'<polygon points="{hexagono(c, c, ri)}" fill="none" stroke="#5C4210" stroke-width="3" stroke-linejoin="round"/>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">{defs}{fondo}{escena}{aro}</svg>\n'

raiz = pathlib.Path(__file__).resolve().parent.parent / 'arte' / 'icono'
raiz.mkdir(parents=True, exist_ok=True)
(raiz / 'icono.svg').write_text(icono(238, True))
# maskable: el hexágono entero dentro del círculo seguro de Android (radio 0.4 × 512 = 204.8)
(raiz / 'icono-mascara.svg').write_text(icono(204, False))
print('listo')

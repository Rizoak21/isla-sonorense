# Genera arte/cartas/reverso-*.svg. Uso: python3 diseño/reversos.py arte/cartas (requiere fonttools y la fuente Caladea Bold).
"""Genera los reversos de carta (SVG) con el texto convertido a trazos (Caladea Bold, métrica de Cambria)."""
import math, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

FUENTE = TTFont('/usr/share/fonts/truetype/crosextra/Caladea-Bold.ttf')
GS = FUENTE.getGlyphSet()
CMAP = FUENTE.getBestCmap()
UPM = FUENTE['head'].unitsPerEm


def texto(cad, cx, base, tam, espacio=0.0, color='#3A2A12'):
    """Texto centrado en cx con línea base en `base`, como un solo path."""
    esc = tam / UPM
    anchos = [GS[CMAP[ord(c)]].width * esc for c in cad]
    total = sum(anchos) + espacio * (len(cad) - 1)
    x = cx - total / 2
    pen = SVGPathPen(GS)
    for c, a in zip(cad, anchos):
        tp = TransformPen(pen, (esc, 0, 0, -esc, x, base))
        GS[CMAP[ord(c)]].draw(tp)
        x += a + espacio
    return f'<path fill="{color}" d="{pen.getCommands()}"/>'


def hexa(cx, cy, r, plano_arriba=True):
    ang0 = 0 if plano_arriba else 30
    pts = [(cx + r * math.cos(math.radians(ang0 + 60 * i)), cy + r * math.sin(math.radians(ang0 + 60 * i))) for i in range(6)]
    return ' '.join(f'{x:.2f},{y:.2f}' for x, y in pts)


def listón(cx, y, ancho, alto, letrero, tam, espacio):
    """Listón dorado con puntas en cola de golondrina y el letrero adentro."""
    x0, x1 = cx - ancho / 2, cx + ancho / 2
    m = y + alto / 2
    cola = 14
    # colas (detrás, más oscuras)
    colas = (f'<path d="M{x0-cola+4},{y+5} L{x0+10},{y+5} L{x0+10},{y+alto+5} L{x0-cola+4},{y+alto+5} L{x0-cola+11},{m+5} Z" fill="#8A6A12" stroke="#5C4210" stroke-width="1.2" stroke-linejoin="round"/>'
             f'<path d="M{x1+cola-4},{y+5} L{x1-10},{y+5} L{x1-10},{y+alto+5} L{x1+cola-4},{y+alto+5} L{x1+cola-11},{m+5} Z" fill="#8A6A12" stroke="#5C4210" stroke-width="1.2" stroke-linejoin="round"/>')
    cinta = f'<rect x="{x0}" y="{y}" width="{ancho}" height="{alto}" rx="3" fill="url(#oro)" stroke="#5C4210" stroke-width="1.4"/>'
    filo = f'<rect x="{x0+3}" y="{y+3}" width="{ancho-6}" height="{alto-6}" rx="2" fill="none" stroke="#FBF3DF" stroke-opacity="0.55" stroke-width="0.8"/>'
    base = m + tam * 0.34
    return colas + cinta + filo + texto(letrero, cx, base, tam, espacio)


DEFS_COMUNES = '''<linearGradient id="oro" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F7E08A"/><stop offset="0.5" stop-color="#C9A227"/><stop offset="1" stop-color="#8A6A12"/></linearGradient>
<linearGradient id="oroV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7E08A"/><stop offset="0.55" stop-color="#C9A227"/><stop offset="1" stop-color="#8A6A12"/></linearGradient>'''


def esquinas(x0, y0, x1, y1, d=5):
    """Rombitos dorados en las cuatro esquinas de un recuadro."""
    out = []
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
        out.append(f'<path d="M{x},{y-d} L{x+d},{y} L{x},{y+d} L{x-d},{y} Z" fill="url(#oro)" stroke="#5C4210" stroke-width="0.8"/>')
    return ''.join(out)


def reverso_recurso():
    W, H = 250, 350
    cx, cy, r = 125, 168, 80          # medallón hexagonal (lado plano arriba, como las fichas)
    alto_hex = r * math.sqrt(3)
    # rejilla de hexágonos tenues para el fondo
    rej = []
    rr = 15
    for fila in range(-1, 16):
        for col in range(-1, 11):
            x = col * rr * 1.5
            y = fila * rr * math.sqrt(3) + (rr * math.sqrt(3) / 2 if col % 2 else 0)
            rej.append(f'<polygon points="{hexa(x, y, rr)}"/>')
    # sol, cerros y saguaros dentro del medallón
    paisaje = f'''<rect x="{cx-r}" y="{cy-alto_hex/2}" width="{2*r}" height="{alto_hex}" fill="url(#cielo)"/>
<circle cx="{cx}" cy="{cy+8}" r="30" fill="url(#sol)"/>
<g stroke="#FBE3A6" stroke-opacity="0.55" stroke-width="2.2" stroke-linecap="round">{''.join(f'<line x1="{cx+40*math.cos(math.radians(a)):.1f}" y1="{cy+8-40*math.sin(math.radians(a)):.1f}" x2="{cx+52*math.cos(math.radians(a)):.1f}" y2="{cy+8-52*math.sin(math.radians(a)):.1f}"/>' for a in range(15, 180, 22))}</g>
<path d="M{cx-r},{cy+22} L{cx-58},{cy+6} L{cx-40},{cy+16} L{cx-18},{cy-2} L{cx+4},{cy+18} L{cx+30},{cy+2} L{cx+52},{cy+14} L{cx+r},{cy+4} L{cx+r},{cy+alto_hex/2} L{cx-r},{cy+alto_hex/2} Z" fill="#8E3B4E"/>
<path d="M{cx-r},{cy+36} L{cx-46},{cy+24} L{cx-20},{cy+34} L{cx+14},{cy+22} L{cx+44},{cy+32} L{cx+r},{cy+26} L{cx+r},{cy+alto_hex/2} L{cx-r},{cy+alto_hex/2} Z" fill="#5A2440"/>
<path d="M{cx-r},{cy+50} Q{cx},{cy+40} {cx+r},{cy+50} L{cx+r},{cy+alto_hex/2} L{cx-r},{cy+alto_hex/2} Z" fill="#2E1430"/>
{saguaro(cx-36, cy+52, 0.95)}{saguaro(cx+38, cy+50, 0.75, espejo=True)}'''
    # cinco fichitas de recurso arriba
    colores = [('#3E7A3A', '#244D22'), ('#C8643A', '#7E3A1E'), ('#9CC95A', '#5E8A2E'), ('#E7B93C', '#9A7416'), ('#8C96A3', '#4E5763')]
    rf, gap = 9.5, 9
    ancho_fila = 5 * 2 * rf + 4 * gap
    x = W / 2 - ancho_fila / 2 + rf
    fichitas = []
    for f, s in colores:
        fichitas.append(f'<polygon points="{hexa(x, 50, rf)}" fill="{f}" stroke="#F7E08A" stroke-width="1.6" stroke-linejoin="round"/>')
        x += 2 * rf + gap
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
<defs>{DEFS_COMUNES}
<radialGradient id="mar" cx="0.5" cy="0.45" r="0.75"><stop offset="0" stop-color="#1E5F96"/><stop offset="0.6" stop-color="#123E66"/><stop offset="1" stop-color="#0B2F4D"/></radialGradient>
<linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2B4C7E"/><stop offset="0.45" stop-color="#C8607A"/><stop offset="0.8" stop-color="#F29A4A"/></linearGradient>
<radialGradient id="sol"><stop offset="0" stop-color="#FFF4C2"/><stop offset="0.7" stop-color="#FCD36A"/><stop offset="1" stop-color="#F5A23C"/></radialGradient>
<clipPath id="campo"><rect x="10" y="10" width="{W-20}" height="{H-20}" rx="9"/></clipPath>
<clipPath id="medallon"><polygon points="{hexa(cx, cy, r)}"/></clipPath>
</defs>
<rect x="0.75" y="0.75" width="{W-1.5}" height="{H-1.5}" rx="14" fill="url(#oro)" stroke="#5C4210" stroke-width="1.5"/>
<rect x="10" y="10" width="{W-20}" height="{H-20}" rx="9" fill="url(#mar)" stroke="#5C4210" stroke-width="1.5"/>
<g clip-path="url(#campo)" fill="none" stroke="#F7E08A" stroke-opacity="0.10" stroke-width="1.2">{''.join(rej)}</g>
<rect x="20" y="20" width="{W-40}" height="{H-40}" rx="6" fill="none" stroke="#C9A227" stroke-opacity="0.85" stroke-width="1.2"/>
{esquinas(20, 20, W-20, H-20)}
{''.join(fichitas)}
<g clip-path="url(#medallon)">{paisaje}</g>
<polygon points="{hexa(cx, cy, r)}" fill="none" stroke="#5C4210" stroke-width="8" stroke-linejoin="round"/>
<polygon points="{hexa(cx, cy, r)}" fill="none" stroke="url(#oroV)" stroke-width="5.5" stroke-linejoin="round"/>
<polygon points="{hexa(cx, cy, r-5.5)}" fill="none" stroke="#5C4210" stroke-opacity="0.8" stroke-width="1"/>
{listón(W/2, 282, 150, 30, 'RECURSO', 17, 2.6)}
</svg>'''


def saguaro(x, base, e=1.0, espejo=False):
    s = -1 if espejo else 1
    t = f'translate({x},{base}) scale({s*e},{e})'
    return (f'<g transform="{t}" fill="#1F0E22" stroke="#1F0E22" stroke-linecap="round" stroke-linejoin="round">'
            f'<rect x="-4" y="-44" width="8" height="46" rx="4"/>'
            f'<path d="M-3,-18 L-12,-18 L-12,-32" fill="none" stroke-width="6"/>'
            f'<path d="M3,-24 L11,-24 L11,-36" fill="none" stroke-width="6"/></g>')


def reverso_desarrollo():
    W, H = 250, 370
    cx, cy, r = 125, 176, 74
    # celosía de rombos para el campo interior
    rom = []
    p = 22
    for fila in range(0, 20):
        for col in range(0, 13):
            x = col * p + (p / 2 if fila % 2 else 0)
            y = fila * p / 2 + 20
            rom.append(f'<path d="M{x},{y-5} L{x+5},{y} L{x},{y+5} L{x-5},{y} Z"/>')
    # rayos de la estrella de fondo (8 puntas) detrás de la misión
    estrella = []
    for i in range(16):
        a = math.radians(i * 22.5 - 90)
        lr = r - 6 if i % 2 == 0 else r - 22
        a1, a2 = a - math.radians(5.5), a + math.radians(5.5)
        estrella.append(f'<path d="M{cx},{cy} L{cx+lr*math.cos(a1):.1f},{cy+lr*math.sin(a1):.1f} L{cx+(lr+4)*math.cos(a):.1f},{cy+(lr+4)*math.sin(a):.1f} L{cx+lr*math.cos(a2):.1f},{cy+lr*math.sin(a2):.1f} Z"/>')
    # misión: espadaña con campana (cuerpo y torre), en crema
    suelo = cy + 40
    m = f'''<g transform="translate({cx},{suelo})" fill="#FBF3DF" stroke="#3A2A12" stroke-width="1.6" stroke-linejoin="round">
<rect x="-40" y="-26" width="80" height="26"/>
<rect x="-44" y="-31" width="88" height="6" fill="#E9D7A8"/>
<path d="M-17,-31 L-17,-58 Q-17,-70 0,-76 Q17,-70 17,-58 L17,-31 Z"/>
<path d="M-7,-46 L-7,-56 Q0,-63 7,-56 L7,-46 Z" fill="#123E66"/>
<path d="M-4,-48 Q-4,-55 0,-55 Q4,-55 4,-48 Z" fill="#C9A227" stroke-width="0.9"/>
<circle cx="0" cy="-79" r="3.2" fill="#C9A227" stroke-width="1"/>
<path d="M-8,0 L-8,-13 Q0,-21 8,-13 L8,0 Z" fill="#3A2A12"/>
<rect x="-31" y="-19" width="7" height="8" rx="3.5" fill="#123E66"/>
<rect x="24" y="-19" width="7" height="8" rx="3.5" fill="#123E66"/>
</g>'''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
<defs>{DEFS_COMUNES}
<radialGradient id="noche" cx="0.5" cy="0.42" r="0.8"><stop offset="0" stop-color="#1B5288"/><stop offset="0.65" stop-color="#0F3558"/><stop offset="1" stop-color="#0A2742"/></radialGradient>
<radialGradient id="disco" cx="0.5" cy="0.4" r="0.65"><stop offset="0" stop-color="#2D6CA8"/><stop offset="1" stop-color="#123E66"/></radialGradient>
<clipPath id="disco-c"><circle cx="{cx}" cy="{cy}" r="{r-3.6}"/></clipPath>
<clipPath id="campoD"><rect x="22" y="22" width="{W-44}" height="{H-44}" rx="5"/></clipPath>
</defs>
<rect x="0.75" y="0.75" width="{W-1.5}" height="{H-1.5}" rx="14" fill="url(#oro)" stroke="#5C4210" stroke-width="1.5"/>
<rect x="8" y="8" width="{W-16}" height="{H-16}" rx="9" fill="#123E66" stroke="#5C4210" stroke-width="1.5"/>
<rect x="22" y="22" width="{W-44}" height="{H-44}" rx="5" fill="url(#noche)" stroke="#C9A227" stroke-width="1.6"/>
<g clip-path="url(#campoD)" fill="#F7E08A" fill-opacity="0.10">{''.join(rom)}</g>
<rect x="27" y="27" width="{W-54}" height="{H-54}" rx="3" fill="none" stroke="#C9A227" stroke-opacity="0.5" stroke-width="0.8"/>
{esquinas(22, 22, W-22, H-22, 6)}
<g fill="url(#oro)" stroke="#5C4210" stroke-width="0.8">
<path d="M{W/2},{46} L{W/2+7},{53} L{W/2},{60} L{W/2-7},{53} Z"/>
<path d="M{W/2-22},{49} L{W/2-18},{53} L{W/2-22},{57} L{W/2-26},{53} Z"/>
<path d="M{W/2+22},{49} L{W/2+26},{53} L{W/2+22},{57} L{W/2+18},{53} Z"/>
</g>
<circle cx="{cx}" cy="{cy}" r="{r+4}" fill="#5C4210"/>
<circle cx="{cx}" cy="{cy}" r="{r+2.5}" fill="url(#oroV)"/>
<circle cx="{cx}" cy="{cy}" r="{r-3}" fill="url(#disco)" stroke="#5C4210" stroke-width="1.2"/>
<g fill="#F7E08A" fill-opacity="0.22">{''.join(estrella)}</g>
<circle cx="{cx}" cy="{cy}" r="{r-9}" fill="none" stroke="#F7E08A" stroke-opacity="0.35" stroke-width="0.8" stroke-dasharray="2 3"/>
<g clip-path="url(#disco-c)"><rect x="{cx-r}" y="{suelo}" width="{2*r}" height="{r}" fill="#0B2F4D"/>
<path d="M{cx-r},{suelo+14} Q{cx},{suelo+4} {cx+r},{suelo+14}" fill="none" stroke="#C9A227" stroke-opacity="0.45" stroke-width="1"/></g>
<line x1="{cx-r}" y1="{suelo}" x2="{cx+r}" y2="{suelo}" stroke="#C9A227" stroke-width="2" clip-path="url(#disco-c)"/>
{m}

{listón(W/2, 296, 156, 30, 'DESARROLLO', 15.5, 1.6)}
</svg>'''


if __name__ == '__main__':
    destino = sys.argv[1]
    open(f'{destino}/reverso-recurso.svg', 'w').write(reverso_recurso())
    open(f'{destino}/reverso-desarrollo.svg', 'w').write(reverso_desarrollo())

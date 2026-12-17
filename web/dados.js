// Dados de la charola: 3D con Three.js (global THREE, cargado en index.html) o planos si no hay WebGL.
// Dado 1 amarillo con puntos rojos, dado 2 rojo con puntos amarillos. El resultado queda en la cara de arriba.

const AMARILLO = '#F2C230', ROJO = '#C62828';
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };

function hayWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(window.THREE && (c.getContext('webgl') || c.getContext('experimental-webgl')));
  } catch { return false; }
}

/** Crea los dados dentro de `contenedor`. Devuelve { mostrar([a,b]), tirar([a,b]) -> Promise }. */
export function crearDados(contenedor, { forzarPlanos = false } = {}) {
  return !forzarPlanos && hayWebGL() ? dados3D(contenedor) : dadosPlanos(contenedor);
}

// ---------------------------------------------------------------- planos (SVG)

function caraSVG(n, cuerpo, punto) {
  const p = PIPS[n].map(([a, b]) => `<circle cx="${50 + a * 24}" cy="${50 + b * 24}" r="9" fill="${punto}"/>`).join('');
  return `<svg viewBox="0 0 100 100"><rect x="4" y="4" width="92" height="92" rx="18" fill="${cuerpo}" stroke="rgba(0,0,0,.35)" stroke-width="3"/>${p}</svg>`;
}

function dadosPlanos(cont) {
  cont.classList.add('dados-planos');
  cont.innerHTML = '<div class="dado-plano"></div><div class="dado-plano"></div>';
  const [d1, d2] = cont.querySelectorAll('.dado-plano');
  const mostrar = ([a, b]) => { d1.innerHTML = caraSVG(a, AMARILLO, ROJO); d2.innerHTML = caraSVG(b, ROJO, AMARILLO); };
  mostrar([3, 4]);
  return {
    mostrar,
    tirar(valores, dura = 900) {
      return new Promise((listo) => {
        const t0 = performance.now();
        cont.classList.add('rodando');
        const paso = () => {
          if (performance.now() - t0 >= dura) { cont.classList.remove('rodando'); mostrar(valores); return listo(); }
          mostrar([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
          setTimeout(paso, 90);
        };
        paso();
      });
    },
  };
}

// ---------------------------------------------------------------- 3D (igual que diseño/Dados 3D.html)

function dados3D(cont) {
  const THREE = window.THREE;
  const lienzo = document.createElement('canvas');
  cont.appendChild(lienzo);
  const render = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
  render.setPixelRatio(Math.min(devicePixelRatio, 2));
  render.shadowMap.enabled = true;
  render.shadowMap.type = THREE.PCFSoftShadowMap;
  render.outputEncoding = THREE.sRGBEncoding;
  const escena = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(30, 2, 0.1, 100);
  camara.position.set(0, 5.2, 3.0);
  camara.lookAt(0, 0, 0.1);

  escena.add(new THREE.HemisphereLight('#ffffff', '#1B4A70', 0.6));
  const sol = new THREE.DirectionalLight('#ffffff', 1.2);
  sol.position.set(-3, 8, 4);
  sol.castShadow = true;
  sol.shadow.mapSize.set(512, 512);
  sol.shadow.radius = 5;
  Object.assign(sol.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
  escena.add(sol);
  const relleno = new THREE.DirectionalLight('#FFE6B0', 0.35);
  relleno.position.set(5, 3, -2);
  escena.add(relleno);

  // reflejos suaves (cielo claro, horizonte dorado)
  const entorno = new THREE.Scene();
  const geoCielo = new THREE.SphereGeometry(20, 32, 16);
  const cols = [];
  const pc = geoCielo.attributes.position;
  for (let i = 0; i < pc.count; i++) {
    const y = pc.getY(i) / 20;
    const c = y > 0.15 ? new THREE.Color('#9CC4E8').lerp(new THREE.Color('#4F7FAA'), 1 - y) : y > -0.1 ? new THREE.Color('#E8C877') : new THREE.Color('#1B3F62');
    cols.push(c.r, c.g, c.b);
  }
  geoCielo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  entorno.add(new THREE.Mesh(geoCielo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pmrem = new THREE.PMREMGenerator(render);
  escena.environment = pmrem.fromScene(entorno, 0.02).texture;

  const piso = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.35 }));
  piso.rotation.x = -Math.PI / 2;
  piso.position.y = -0.5;
  piso.receiveShadow = true;
  escena.add(piso);

  function cuboRedondeado(r = 0.14, seg = 8) {
    const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
    const p = g.attributes.position;
    const v = new THREE.Vector3();
    const interior = 0.5 - r;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const c = new THREE.Vector3(
        Math.max(-interior, Math.min(interior, v.x)),
        Math.max(-interior, Math.min(interior, v.y)),
        Math.max(-interior, Math.min(interior, v.z)),
      );
      const d = v.clone().sub(c);
      if (d.length() > 0) v.copy(c.add(d.normalize().multiplyScalar(r)));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  }

  // caras: +Y=1, -Y=6, +X=2, -X=5, +Z=3, -Z=4 (opuestas suman 7)
  const CARAS = [
    { n: 1, normal: [0, 1, 0], u: [1, 0, 0], w: [0, 0, 1] },
    { n: 6, normal: [0, -1, 0], u: [1, 0, 0], w: [0, 0, 1] },
    { n: 2, normal: [1, 0, 0], u: [0, 0, 1], w: [0, 1, 0] },
    { n: 5, normal: [-1, 0, 0], u: [0, 0, 1], w: [0, 1, 0] },
    { n: 3, normal: [0, 0, 1], u: [1, 0, 0], w: [0, 1, 0] },
    { n: 4, normal: [0, 0, -1], u: [1, 0, 0], w: [0, 1, 0] },
  ];
  const geoCubo = cuboRedondeado();
  const geoPunto = new THREE.CylinderGeometry(0.085, 0.085, 0.03, 24);
  function dado(colorCuerpo, colorPunto) {
    const grupo = new THREE.Group();
    const matCuerpo = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(colorCuerpo).convertSRGBToLinear(), roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.12, envMapIntensity: 0.6 });
    const cuerpo = new THREE.Mesh(geoCubo, matCuerpo);
    cuerpo.castShadow = true;
    grupo.add(cuerpo);
    const matPunto = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(colorPunto).convertSRGBToLinear(), roughness: 0.35, clearcoat: 0.6, envMapIntensity: 0.5 });
    for (const c of CARAS) {
      const nrm = new THREE.Vector3(...c.normal), u = new THREE.Vector3(...c.u), w = new THREE.Vector3(...c.w);
      for (const [a, b] of PIPS[c.n]) {
        const punto = new THREE.Mesh(geoPunto, matPunto);
        punto.position.copy(nrm.clone().multiplyScalar(0.497)).add(u.clone().multiplyScalar(a * 0.25)).add(w.clone().multiplyScalar(b * 0.25));
        punto.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm);
        grupo.add(punto);
      }
    }
    escena.add(grupo);
    return grupo;
  }

  const dados = [dado(AMARILLO, ROJO), dado(ROJO, AMARILLO)];
  dados[0].position.set(-0.8, 0, 0.1);
  dados[1].position.set(0.8, 0, -0.1);

  const eje = (x, y, z, ang) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z), ang);
  const ARRIBA = { 1: eje(1, 0, 0, 0), 6: eje(1, 0, 0, Math.PI), 2: eje(0, 0, 1, Math.PI / 2), 5: eje(0, 0, 1, -Math.PI / 2), 3: eje(1, 0, 0, -Math.PI / 2), 4: eje(1, 0, 0, Math.PI / 2) };
  // un giro chico alrededor del eje vertical para que se vean de refilón otras caras
  const ladeo = (i) => eje(0, 1, 0, i ? -0.35 : 0.3);
  const tiros = dados.map((d, i) => ({ d, final: ARRIBA[i ? 4 : 3].clone().premultiply(ladeo(i)), giroEje: new THREE.Vector3(1, 0, 0), vueltas: 0, x0: d.position.x }));
  tiros.forEach((t) => t.d.quaternion.copy(t.final));

  function ajustar() {
    const ancho = cont.clientWidth, alto = cont.clientHeight;
    if (!ancho || !alto) return;
    const pr = render.getPixelRatio();
    if (lienzo.width !== Math.round(ancho * pr) || lienzo.height !== Math.round(alto * pr)) {
      render.setSize(ancho, alto, false);
      camara.aspect = ancho / alto;
      // que los dos dados quepan a lo ancho aunque la charola sea angosta
      camara.fov = camara.aspect < 1.8 ? 30 * (1.8 / camara.aspect) ** 0.85 : 30;
      camara.updateProjectionMatrix();
    }
  }
  const dibujar = () => { ajustar(); render.render(escena, camara); };
  new ResizeObserver(dibujar).observe(cont);
  dibujar();

  let animando = null;
  return {
    mostrar([a, b]) {
      tiros[0].final = ARRIBA[a].clone().premultiply(ladeo(0));
      tiros[1].final = ARRIBA[b].clone().premultiply(ladeo(1));
      tiros.forEach((t) => { t.d.quaternion.copy(t.final); t.d.position.set(t.x0, 0, t.d.position.z); });
      dibujar();
    },
    tirar(valores, DURA = 1300) {
      if (animando) cancelAnimationFrame(animando);
      tiros.forEach((t, i) => {
        t.final = ARRIBA[valores[i]].clone().premultiply(ladeo(i)).premultiply(eje(0, 1, 0, (Math.random() - 0.5) * 0.4));
        t.giroEje = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        t.vueltas = (3 + Math.random() * 2) * Math.PI;
      });
      return new Promise((listo) => {
        const inicio = performance.now();
        const cuadro = (ahora) => {
          const t = Math.min(1, (ahora - inicio) / DURA);
          const frena = 1 - Math.pow(1 - t, 3);
          tiros.forEach((r, i) => {
            r.d.quaternion.copy(r.final).premultiply(eje(r.giroEje.x, r.giroEje.y, r.giroEje.z, r.vueltas * (1 - frena)));
            r.d.position.y = Math.abs(Math.sin(t * Math.PI * 3)) * 1.1 * (1 - t);
            r.d.position.x = r.x0 + (i ? 1 : -1) * 0.5 * (1 - frena);
          });
          dibujar();
          if (t < 1) animando = requestAnimationFrame(cuadro);
          else { animando = null; listo(); }
        };
        animando = requestAnimationFrame(cuadro);
      });
    },
  };
}

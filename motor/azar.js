// Generador de números aleatorios con semilla (mulberry32).
// La semilla vive dentro del estado de la partida, así el azar lo decide
// quien tiene el estado (el servidor en línea) y se puede repetir una partida.

export function crearAzar(semilla) {
  let s = semilla >>> 0;
  const azar = {
    siguiente() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    entero(min, max) {
      return min + Math.floor(azar.siguiente() * (max - min + 1));
    },
    elegir(lista) {
      return lista[Math.floor(azar.siguiente() * lista.length)];
    },
    barajar(lista) {
      const a = lista.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(azar.siguiente() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
    get semilla() {
      return s;
    },
  };
  return azar;
}

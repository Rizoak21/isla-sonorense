// Datos fijos del juego: cantidades, costos y nombres.
// Base = 3-4 jugadores · Grande = 5-6 jugadores.

export const RECURSOS = ['madera', 'arcilla', 'lana', 'heno', 'mineral'];

export const TABLEROS = {
  base: {
    filas: [3, 4, 5, 4, 3],
    terrenos: { madera: 4, arcilla: 3, lana: 4, heno: 4, mineral: 3, desierto: 1 },
    numeros: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    puertos: ['3:1', '3:1', '3:1', '3:1', 'madera', 'arcilla', 'lana', 'heno', 'mineral'],
    cartasPorRecurso: 19,
    desarrollo: { perroGuardian: 14, monumento: 5, obraPublica: 2, tesoro: 2, embargo: 2 },
  },
  grande: {
    filas: [3, 4, 5, 6, 5, 4, 3],
    terrenos: { madera: 6, arcilla: 5, lana: 6, heno: 6, mineral: 5, desierto: 2 },
    numeros: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12],
    puertos: ['3:1', '3:1', '3:1', '3:1', '3:1', 'madera', 'arcilla', 'lana', 'lana', 'heno', 'mineral'],
    cartasPorRecurso: 24,
    desarrollo: { perroGuardian: 20, monumento: 5, obraPublica: 3, tesoro: 3, embargo: 3 },
  },
};

export const COSTOS = {
  camino: { madera: 1, arcilla: 1 },
  poblado: { madera: 1, arcilla: 1, lana: 1, heno: 1 },
  ciudad: { heno: 2, mineral: 3 },
  desarrollo: { lana: 1, heno: 1, mineral: 1 },
};

export const PIEZAS = { camino: 15, poblado: 5, ciudad: 4 };

export const COLORES = ['azul', 'rojo', 'naranja', 'blanco', 'verde', 'morado', 'rosa', 'turquesa', 'negro', 'amarillo', 'rosaClaro', 'lima'];

// Puntitos de cada número = combinaciones de dos dados que lo dan.
export const PUNTITOS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

export const NOMBRES_POBLADOS = [
  // Cajeme primero
  'Ciudad Obregón', 'Cócorit', 'Esperanza', 'Pueblo Yaqui', 'Providencia', 'Marte R. Gómez', 'Tobarito',
  'Quetchehueca', 'Buenavista', 'Hornos', 'Náinari', 'Oviáchic', 'Río Yaqui', 'Valle del Yaqui', 'Cajeme',
  // Sur de Sonora
  'Navojoa', 'Álamos', 'Bácum', 'Huatabampo', 'Etchojoa', 'Guaymas', 'Empalme', 'San Carlos',
  // Resto de Sonora
  'Hermosillo', 'Bahía de Kino', 'Ures', 'Arizpe', 'Bacanora', 'Magdalena', 'Caborca', 'Puerto Peñasco',
  'Nogales', 'Cananea', 'Moctezuma', 'Yécora',
];
export const GRUPO_CAJEME = 15; // los primeros 15 son de Cajeme

// Opciones de la sala con su valor por defecto (ver plan, "Opciones de la sala").
export const CONFIG_DEFECTO = {
  puntosParaGanar: 10,
  colocaRecursos: 'sistema',      // 'sistema' | id de jugador
  recursosVisibles: false,
  colocaNumeros: 'sistema',
  numerosVisibles: false,
  seisYOchoJuntos: false,          // false = bloqueados
  maxIgualesJuntos: 3,             // anti-grumos
  puertos: 'barajados',            // puertos del sistema: 'barajados' (al azar) | 'fijos' (orden del marco)
  colocaPuertos: 'sistema',        // 'sistema' | id de jugador (los pone a mano, después de los números)
  puertosVisibles: false,
  bancoLimitado: false,            // false = ilimitado
  nombresPersonalizados: true,
  mapacheAmistoso: false,
  repartoDoble: true,             // casa: las 2 casas iniciales reparten (opción de la sala)
  // desarrollo sin límites (opción de la sala, para partidas caóticas):
  mazoIlimitado: false,            // el mazo se baraja de nuevo completo al acabarse (La jauría y Gran camino siguen únicos)
  tiposIlimitados: null,           // null = todas las cartas del mazo; o una lista de tipos
  piezasIlimitadas: false,         // caminos, poblados y ciudades nunca se acaban
  rondasEstancamiento: 10,         // si nadie sube su puntaje en estas rondas, gana quien va arriba (0 = nunca)
  avisoEstancamiento: 5,           // ronda sin avances en que se avisa
  desarrolloPorTurno: 1,           // cartas de desarrollo que se pueden jugar por turno (0 = sin tope)
  desarrolloSinTope: false,        // viejo: true = sin tope (igual que desarrolloPorTurno 0)
  desarrolloRecienComprada: false, // jugar la carta el mismo turno que la compras
  construccionEspecial: false,     // opcional; solo aplica con 5-6 jugadores
  maxOfertasPorTurno: 5,
};

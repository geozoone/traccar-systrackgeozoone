// Cálculo de distancia en metros entre dos puntos (Fórmula de Haversine)
export const haversineDistance = (lat1, lon1, lat2, lon2) => {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return 0;
  const R = 6371000; // Radio de la Tierra en metros
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180)
    * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

// Diferencia angular mínima (0° a 180°) entre dos rumbos
const angularDiff = (c1, c2) => {
  if (c1 == null || c2 == null) return 0;
  return Math.abs(((c1 - c2 + 540) % 360) - 180);
};

/**
 * Algoritmo de Hitos Clave (Keyframe Geocoding)
 * Identifica inteligentemente los puntos críticos en rutas:
 * 1. Partida (Punto inicial) y Llegada (Punto final).
 * 2. Paradas intermedias en calle / detenciones (speed <= 1 o ignición off).
 * 3. Giros o desvíos reales (>= 45° con velocidad >= 8 km/h y distancia >= 120 m).
 * 4. Hitos de progresión continua según el intervalo elegido (por defecto 2 km).
 */
export const identifyRouteKeyframes = (positions = [], options = {}) => {
  if (!positions || positions.length === 0) {
    return { keyframes: [], keyframeMap: new Map() };
  }

  const milestoneStepMeters = options.milestoneStepMeters ?? 2000;
  const detectTurns = options.detectTurns !== false;
  const turnAngleDeg = options.turnAngleDeg ?? 45;
  const minTurnSpeedKmh = options.minTurnSpeedKmh ?? 8;
  const minTurnDistMeters = options.minTurnDistMeters ?? 120;
  const resolveAllLimit = options.resolveAllLimit || 0;

  const keyframes = [];
  const keyframeMap = new Map(); // position.id -> keyframe info

  const n = positions.length;

  // 1. Hito 1: Partida (Punto 0)
  const startPos = positions[0];
  const startKeyframe = {
    id: startPos.id,
    type: 'START',
    label: 'Partida',
    color: '#16a34a',
    position: startPos,
    index: 0,
    distanceKm: 0,
  };
  keyframes.push(startKeyframe);
  keyframeMap.set(startPos.id, startKeyframe);

  let accumulatedDistMeters = 0;
  let distSinceLastKeyframe = 0;
  let inStop = false;
  let lastStableCourse = startPos.course;

  for (let i = 1; i < n - 1; i++) {
    const prev = positions[i - 1];
    const curr = positions[i];

    const segDist = haversineDistance(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
    accumulatedDistMeters += segDist;
    distSinceLastKeyframe += segDist;

    const speedKmh = curr.speed != null ? Math.round(curr.speed * 1.852) : 0;
    const isStopped = speedKmh <= 1 || (curr.attributes && curr.attributes.ignition === false);

    // 2. Hito 2: Parada / Detención en calle
    if (isStopped) {
      if (!inStop) {
        inStop = true;
        const stopKeyframe = {
          id: curr.id,
          type: 'STOP',
          label: 'Parada',
          color: '#dc2626',
          position: curr,
          index: i,
          distanceKm: Math.round(accumulatedDistMeters / 1000),
        };
        keyframes.push(stopKeyframe);
        keyframeMap.set(curr.id, stopKeyframe);
        distSinceLastKeyframe = 0;
      }
      continue;
    }

    inStop = false;

    // 3. Hito 3: Giro / Cambio de calle (con filtros anti-rebote)
    if (
      detectTurns
      && speedKmh >= minTurnSpeedKmh
      && distSinceLastKeyframe >= minTurnDistMeters
      && curr.course != null
      && lastStableCourse != null
      && angularDiff(curr.course, lastStableCourse) >= turnAngleDeg
    ) {
      const turnKeyframe = {
        id: curr.id,
        type: 'TURN',
        label: 'Giro',
        color: '#0284c7',
        position: curr,
        index: i,
        distanceKm: Math.round(accumulatedDistMeters / 1000),
      };
      keyframes.push(turnKeyframe);
      keyframeMap.set(curr.id, turnKeyframe);
      distSinceLastKeyframe = 0;
      lastStableCourse = curr.course;
      continue;
    }

    if (speedKmh >= minTurnSpeedKmh && curr.course != null && lastStableCourse == null) {
      lastStableCourse = curr.course;
    }

    // 4. Hito 4: Hito de avance continuo cada milestoneStepMeters
    if (milestoneStepMeters > 0 && distSinceLastKeyframe >= milestoneStepMeters) {
      const kmVal = (accumulatedDistMeters / 1000).toFixed(milestoneStepMeters < 2000 ? 1 : 0);
      const milestoneKeyframe = {
        id: curr.id,
        type: 'MILESTONE',
        label: `Hito ${kmVal} km`,
        color: '#2563eb',
        position: curr,
        index: i,
        distanceKm: Number(kmVal),
      };
      keyframes.push(milestoneKeyframe);
      keyframeMap.set(curr.id, milestoneKeyframe);
      distSinceLastKeyframe = 0;
      if (curr.course != null) lastStableCourse = curr.course;
    }
  }

  // Modo "Todas visibles": agrega hasta resolveAllLimit puntos que aún no sean hito
  if (resolveAllLimit > 0) {
    const limit = Math.min(n, resolveAllLimit);
    for (let i = 1; i < limit - 1; i++) {
      const p = positions[i];
      if (!keyframeMap.has(p.id)) {
        keyframes.push({
          id: p.id,
          type: 'POINT',
          label: null,
          color: '#64748b',
          position: p,
          index: i,
        });
      }
    }
  }

  // 4. Hito 4: Llegada (Último punto)
  if (n > 1) {
    const endPos = positions[n - 1];
    const endKeyframe = {
      id: endPos.id,
      type: 'END',
      label: 'Llegada',
      color: '#7c3aed',
      position: endPos,
      index: n - 1,
      distanceKm: Math.round(accumulatedDistMeters / 1000),
    };
    keyframes.push(endKeyframe);
    keyframeMap.set(endPos.id, endKeyframe);
  }

  return { keyframes, keyframeMap };
};

/**
 * Resolver direcciones de hitos usando el endpoint en lote (/modulo/geocoding/batch)
 * para obtener todas las calles en ~1-2 segundos, con fallback automático a /api/server/geocode.
 * Devuelve un Map(positionId -> address).
 */
export const resolveKeyframeAddresses = async (keyframes = [], onAddressResolved, onBatchResolved) => {
  const resolvedMap = new Map();
  if (!keyframes || !keyframes.length) return resolvedMap;

  const validKeyframes = keyframes.filter((kf) => kf && kf.position && kf.position.latitude != null && kf.position.longitude != null);
  if (!validKeyframes.length) return resolvedMap;

  // 1. Intento rápido por lotes (1 petición por cada 100 puntos)
  let batchWorked = true;
  const chunkSize = 100;
  for (let i = 0; i < validKeyframes.length; i += chunkSize) {
    const chunk = validKeyframes.slice(i, i + chunkSize);
    try {
      const res = await fetch('/modulo/geocoding/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          points: chunk.map((kf) => ({
            id: kf.id,
            lat: kf.position.latitude,
            lon: kf.position.longitude,
          })),
        }),
      });
      if (!res.ok) {
        batchWorked = false;
        break;
      }
      const payload = await res.json();
      const results = payload?.results || {};
      const chunkMap = new Map();
      Object.entries(results).forEach(([idStr, addr]) => {
        if (addr && typeof addr === 'string') {
          const numId = Number(idStr);
          const finalId = Number.isNaN(numId) ? idStr : numId;
          resolvedMap.set(finalId, addr);
          chunkMap.set(finalId, addr);
        }
      });
      if (onBatchResolved && chunkMap.size > 0) {
        onBatchResolved(chunkMap);
      } else if (onAddressResolved && chunkMap.size > 0) {
        chunkMap.forEach((addr, posId) => onAddressResolved(posId, addr));
      }
    } catch {
      batchWorked = false;
      break;
    }
  }

  if (batchWorked) {
    return resolvedMap;
  }

  // 2. Fallback individual contra /api/server/geocode si el conector aún no tiene /batch
  const cache = new Map();
  const queue = validKeyframes.filter((kf) => !resolvedMap.has(kf.id));
  const maxConcurrency = 4;

  const worker = async () => {
    while (queue.length > 0) {
      const kf = queue.shift();
      if (!kf || !kf.position) continue;

      const lat = kf.position.latitude;
      const lon = kf.position.longitude;
      const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;
      if (cache.has(cacheKey)) {
        const cachedAddr = cache.get(cacheKey);
        resolvedMap.set(kf.id, cachedAddr);
        if (onAddressResolved) onAddressResolved(kf.id, cachedAddr, kf);
        continue;
      }

      try {
        const res = await fetch(`/api/server/geocode?latitude=${lat}&longitude=${lon}`);
        if (res.ok) {
          const text = await res.text();
          if (text && text.trim().length > 0 && !text.toLowerCase().includes('error')) {
            const cleanAddr = text.trim();
            cache.set(cacheKey, cleanAddr);
            resolvedMap.set(kf.id, cleanAddr);
            if (onAddressResolved) onAddressResolved(kf.id, cleanAddr, kf);
          }
        }
      } catch (e) {
        console.warn('Keyframe geocode error:', e);
      }
    }
  };

  const pool = Array.from({ length: Math.min(maxConcurrency, queue.length) }, () => worker());
  await Promise.all(pool);
  return resolvedMap;
};


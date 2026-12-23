// Fonctions pures autour du rapport d'analyse (testées dans report.test.js).

// Ordre d'affichage des signaux : celui du backend (EVENT_LABELS).
export const EVENT_TYPES = ['no_face', 'multiple_faces', 'face_too_close', 'head_turned'];

export const EVENT_LABELS = {
  no_face: 'Aucun visage détecté',
  multiple_faces: 'Plusieurs visages',
  face_too_close: 'Visage très proche de la caméra',
  head_turned: 'Tête tournée',
};

export const SHORT_LABELS = {
  no_face: 'Aucun visage',
  multiple_faces: 'Plusieurs visages',
  face_too_close: 'Visage très proche',
  head_turned: 'Tête tournée',
};

export function formatTime(seconds) {
  const tenths = Math.round(seconds * 10);
  const s = ((tenths % 600) / 10).toFixed(1).padStart(4, '0').replace('.', ',');
  return `${Math.floor(tenths / 600)}:${s}`;
}

// Répartit les passages sur autant de lignes qu'il en faut pour qu'aucun n'en cache un autre.
export function stackEvents(events) {
  const ends = [];
  return events.map((event) => {
    let row = ends.findIndex((end) => end <= event.start_s + 1e-6);
    if (row === -1) row = ends.length;
    ends[row] = event.end_s;
    return { event, row };
  });
}

// Graduations de la frise : un trait chiffré tous les `major`, cinq intervalles entre deux chiffres.
export function rulerTicks(duration, maxLabels = 12) {
  const steps = [...(duration <= 10 ? [1] : []), 5, 10, 15, 30, 60, 120, 300];
  const major = steps.find((s) => duration / s <= maxLabels) ?? 600;
  const minor = major / 5;
  const ticks = [];
  for (let i = 0; i * minor <= duration + 1e-6; i += 1) {
    ticks.push({ t: i * minor, major: i % 5 === 0 });
  }
  return ticks;
}

// Segments [début, fin) qui contiennent l'instant t.
export function isActive(event, t) {
  return t >= event.start_s && t < event.end_s;
}

// Dernière image analysée à l'instant t (images triées par t croissant), ou null avant la première.
export function frameAt(frames, t) {
  let lo = 0;
  let hi = frames.length - 1;
  let found = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t + 1e-6) {
      found = frames[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

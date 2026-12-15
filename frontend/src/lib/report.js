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
  no_face: 'Absent',
  multiple_faces: 'Plusieurs visages',
  face_too_close: 'Trop proche',
  head_turned: 'Tête tournée',
};

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = (seconds % 60).toFixed(1).padStart(4, '0');
  return `${m}:${s}`;
}

// Une ligne de frise par type de signal présent dans le rapport, dans l'ordre de EVENT_TYPES.
export function eventLanes(events) {
  return EVENT_TYPES.map((type) => ({
    type,
    label: SHORT_LABELS[type],
    events: events.filter((ev) => ev.type === type),
  })).filter((lane) => lane.events.length > 0);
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

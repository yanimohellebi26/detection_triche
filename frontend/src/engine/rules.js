// Échantillonnage, règles par image et regroupement en passages.
// Portage de backend/services/video_analysis.py : mêmes seuils, même rapport, sans les libellés.
import { EVENT_TYPES } from '../lib/report';

export const SETTINGS = {
  analysis_fps: 5,
  close_ratio: 0.5,
  yaw_threshold: 0.41,
  min_event_s: 1,
  max_gap_s: 0.5,
  min_coverage: 0.2,
};
export const MAX_DURATION_S = 600; // au-delà, l'analyse dans un onglet devient trop longue
const ROUNDING_S = 0.002;
const DEFAULT_PERIOD_S = 1 / 25;

/** Le message affiché vient de `errors[code](params)` dans lib/texts.js. */
export class AnalysisError extends Error {
  constructor(code, params = {}) {
    super(params.detail ?? code);
    this.code = code;
    this.params = params;
  }

  /** Toute erreur, connue ou non, sous la forme { code, params }. */
  static from(error, code = 'internal') {
    if (error instanceof AnalysisError) return error;
    return new AnalysisError(code, { detail: error.message });
  }
}

const round = (value, digits) => Number(value.toFixed(digits));

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const intervals = (times) => times.slice(1).map((t, i) => t - times[i]);

/** Décalage du nez par rapport au milieu des yeux, en écarts inter-yeux. */
export function yawRatio({ landmarks }) {
  const [[right], [left], [nose]] = landmarks;
  const eyes = Math.abs(left - right);
  return eyes < 1e-6 ? 0 : (nose - (right + left) / 2) / eyes;
}

/** Signaux d'une image, dans l'ordre de EVENT_TYPES. */
export function frameEvents(faces, frameWidth, settings = SETTINGS) {
  if (faces.length === 0) return ['no_face'];
  const events = [];
  if (faces.length > 1) events.push('multiple_faces');
  if (faces.some((face) => face.box[2] / frameWidth > settings.close_ratio)) {
    events.push('face_too_close');
  }
  const area = (face) => face.box[2] * face.box[3];
  const main = faces.reduce((best, face) => (area(face) > area(best) ? face : best));
  if (Math.abs(yawRatio(main)) > settings.yaw_threshold) events.push('head_turned');
  return events;
}

/**
 * Choisit les images les plus proches des instants 0, 1/fps, 2/fps… d'après leur horodatage réel.
 * `next(horodatage)` renvoie le temps depuis la première image et si l'image est à analyser.
 */
export function createSampler(fps = SETTINGS.analysis_fps) {
  const period = 1 / fps;
  const times = [];
  let origin = null;
  let target = 0;
  return {
    times,
    next(timestamp) {
      origin ??= timestamp;
      const previous = times.at(-1);
      let time = timestamp - origin;
      if (previous !== undefined && time <= previous) time = previous + DEFAULT_PERIOD_S;
      const halfStep = previous === undefined ? 0 : (time - previous) / 2;
      times.push(time);
      const selected = time + halfStep > target * period - 1e-6;
      if (selected) target = Math.max(target, Math.round(time / period)) + 1;
      return { time, selected };
    },
  };
}

/** Regroupe les images signalées en passages [début, fin) par type de signal. */
export function buildSegments(frames, samplePeriod, settings = SETTINGS) {
  const segments = [];
  for (const type of EVENT_TYPES) {
    const times = frames.filter((f) => f.events.includes(type)).map((f) => f.t);
    if (times.length === 0) continue;
    let start = times[0];
    let previous = times[0];
    for (const t of [...times.slice(1), null]) {
      if (t !== null && t - previous - samplePeriod <= settings.max_gap_s + ROUNDING_S) {
        previous = t;
        continue;
      }
      const end = previous + samplePeriod;
      if (end - start >= settings.min_event_s - ROUNDING_S) {
        segments.push({
          type,
          start_s: round(start, 2),
          end_s: round(end, 2),
          duration_s: round(end - start, 2),
        });
      }
      if (t !== null) {
        start = t;
        previous = t;
      }
    }
  }
  return segments.sort((a, b) => a.start_s - b.start_s || a.type.localeCompare(b.type));
}

/** Rapport complet, au format de POST /api/video/analyze. `times` : toutes les images lues. */
export function buildReport({ frames, times, width, height, announced = 0, settings = SETTINGS }) {
  if (frames.length === 0) {
    throw new AnalysisError('no_frames');
  }
  const step = times.length > 1 ? median(intervals(times)) : DEFAULT_PERIOD_S;
  const duration = times.at(-1) + step;
  const expected = Math.max(duration, announced);
  if (frames.length < settings.min_coverage * settings.analysis_fps * expected) {
    throw new AnalysisError('too_few_frames', {
      frames: frames.length,
      seconds: Math.round(expected),
    });
  }
  const spacing = frames.length > 1 ? median(intervals(frames.map((f) => f.t))) : 0;
  const segments = buildSegments(frames, Math.max(spacing, 1 / settings.analysis_fps), settings);
  // La dernière image compte pour une période entière, qui peut dépasser la fin de la vidéo.
  const events = segments.map((segment) => {
    const end = Math.min(segment.end_s, round(duration, 2));
    return { ...segment, end_s: end, duration_s: round(end - segment.start_s, 2) };
  });
  return {
    video: {
      frames: times.length,
      fps: round(times.length / duration, 3),
      duration_s: round(duration, 2),
      width,
      height,
    },
    settings,
    analyzed_frames: frames.length,
    frames_with_face: frames.filter((f) => f.faces.length > 0).length,
    frame_counts: Object.fromEntries(
      EVENT_TYPES.map((type) => [type, frames.filter((f) => f.events.includes(type)).length]),
    ),
    events,
    flagged: events.length > 0,
  };
}

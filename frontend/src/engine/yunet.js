// YuNet sans OpenCV : préparation de l'image et décodage des 12 sorties du modèle.
// Portage de FaceDetectorYN (opencv/modules/objdetect/src/face_detect.cpp).

export const INPUT_SIZE = 640; // entrée fixe du modèle : 1 × 3 × 640 × 640
export const MAX_SIDE = 640;
export const FALLBACK_SIDE = 320; // seconde passe, pour les visages qui remplissent l'image
export const SCORE_THRESHOLD = 0.6;
export const NMS_THRESHOLD = 0.3;
const STRIDES = [8, 16, 32];

/** Taille de l'image réduite pour que son plus grand côté ne dépasse pas `maxSide`. */
export function fitSize(width, height, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { scale, width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Pixels RGBA → tenseur BGR 0-255, image en haut à gauche, reste à zéro (comme OpenCV). */
export function toTensorData(rgba, width, height, size = INPUT_SIZE) {
  const plane = size * size;
  const data = new Float32Array(3 * plane);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4;
      const to = y * size + x;
      data[to] = rgba[from + 2];
      data[plane + to] = rgba[from + 1];
      data[2 * plane + to] = rgba[from];
    }
  }
  return data;
}

const clamp01 = (value) => Math.min(1, Math.max(0, value));

/** Recouvrement de deux boîtes, coordonnées tronquées à l'entier comme dans OpenCV. */
export function overlap(a, b) {
  const [ax, ay, aw, ah] = a.map(Math.trunc);
  const [bx, by, bw, bh] = b.map(Math.trunc);
  const width = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
  const height = Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
  const intersection = width * height;
  const union = aw * ah + bw * bh - intersection;
  return union > 0 ? intersection / union : 0;
}

/** Garde le meilleur visage de chaque groupe de boîtes qui se recouvrent. */
export function suppressOverlaps(faces, threshold = NMS_THRESHOLD) {
  const kept = [];
  for (const face of [...faces].sort((a, b) => b.score - a.score)) {
    if (kept.every((other) => overlap(face.box, other.box) <= threshold)) kept.push(face);
  }
  return kept;
}

/**
 * Décode les sorties `cls_*`, `obj_*`, `bbox_*` et `kps_*` (tableaux plats).
 * Les coordonnées sont divisées par `scale` : elles sont dans le repère de l'image d'origine.
 */
export function decode(outputs, scale = 1, size = INPUT_SIZE, scoreThreshold = SCORE_THRESHOLD) {
  const faces = [];
  for (const stride of STRIDES) {
    const cls = outputs[`cls_${stride}`];
    const obj = outputs[`obj_${stride}`];
    const bbox = outputs[`bbox_${stride}`];
    const kps = outputs[`kps_${stride}`];
    const columns = size / stride;
    for (let i = 0; i < columns * columns; i += 1) {
      const score = Math.sqrt(clamp01(cls[i]) * clamp01(obj[i]));
      if (score < scoreThreshold) continue;
      const column = i % columns;
      const row = Math.floor(i / columns);
      const width = Math.exp(bbox[4 * i + 2]) * stride;
      const height = Math.exp(bbox[4 * i + 3]) * stride;
      const x = (column + bbox[4 * i]) * stride - width / 2;
      const y = (row + bbox[4 * i + 1]) * stride - height / 2;
      const landmarks = [];
      for (let k = 0; k < 5; k += 1) {
        landmarks.push([
          (column + kps[10 * i + 2 * k]) * stride,
          (row + kps[10 * i + 2 * k + 1]) * stride,
        ]);
      }
      faces.push({ box: [x, y, width, height], landmarks, score });
    }
  }
  return suppressOverlaps(faces).map((face) => ({
    box: face.box.map((v) => v / scale),
    landmarks: face.landmarks.map(([x, y]) => [x / scale, y / scale]),
    score: face.score,
  }));
}

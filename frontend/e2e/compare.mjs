// Écart entre les visages trouvés par le navigateur et par OpenCV, image par image.

function iou([ax, ay, aw, ah], [bx, by, bw, bh]) {
  const width = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
  const height = Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
  const intersection = width * height;
  return intersection / (aw * ah + bw * bh - intersection);
}

const quantile = (sorted, q) => sorted[Math.round((sorted.length - 1) * q)];
const round = (value, digits = 3) => Number(value.toFixed(digits));

export function compareFrames(found, expected, imageWidth) {
  const ious = [];
  const corners = [];
  let sameCount = 0;
  let sameEvents = 0;
  let images = 0;
  let unmatched = 0;
  for (const reference of expected) {
    const frame = found.find((f) => Math.abs(f.t - reference.t) < 0.02);
    if (!frame) continue;
    images += 1;
    if (frame.faces.length === reference.faces.length) sameCount += 1;
    if (frame.events.join() === reference.events.join()) sameEvents += 1;
    for (const face of reference.faces) {
      const best = frame.faces
        .map((other) => ({ other, value: iou(face.box, other.box) }))
        .sort((a, b) => b.value - a.value)[0];
      if (!best || best.value < 0.5) {
        unmatched += 1;
        continue;
      }
      ious.push(best.value);
      corners.push(Math.max(...face.box.map((v, i) => Math.abs(v - best.other.box[i]))));
    }
  }
  ious.sort((a, b) => a - b);
  corners.sort((a, b) => a - b);
  return {
    images,
    image_width: imageWidth,
    same_face_count: sameCount,
    same_signals: sameEvents,
    faces_compared: ious.length,
    faces_unmatched: unmatched,
    iou: { median: round(quantile(ious, 0.5)), p05: round(quantile(ious, 0.05)), min: round(ious[0]) },
    box_gap_px: {
      median: round(quantile(corners, 0.5), 2),
      p95: round(quantile(corners, 0.95), 2),
      max: round(corners.at(-1), 2),
    },
  };
}

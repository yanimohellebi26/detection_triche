import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import * as ort from 'onnxruntime-web/wasm';
import {
  buildReport,
  buildSegments,
  createSampler,
  frameEvents,
  median,
  yawRatio,
} from './rules';
import { INPUT_SIZE, decode, fitSize, overlap, suppressOverlaps, toTensorData } from './yunet';

// Visage factice : yeux centrés dans la boîte, nez décalé de `nose` px (comme tests/test_video.py).
function makeFace({ x = 100, width = 80, nose = 0, eyes = 30 } = {}) {
  const center = x + width / 2;
  return {
    box: [x, 20, width, width * 1.2],
    landmarks: [
      [center - eyes / 2, 50],
      [center + eyes / 2, 50],
      [center + nose, 65],
      [center - 10, 80],
      [center + 10, 80],
    ],
    score: 0.9,
  };
}

const absent = (flags) =>
  flags.map((flag, i) => ({ t: i * 0.2, faces: [], events: flag ? ['no_face'] : [] }));
const bounds = (segments) => segments.map((s) => [s.start_s, s.end_s]);

describe('règles par image (mêmes cas que le backend)', () => {
  it('mesure le décalage du nez', () => {
    expect(yawRatio(makeFace())).toBeCloseTo(0);
    expect(yawRatio(makeFace({ nose: -15 }))).toBeCloseTo(-0.5);
    expect(yawRatio(makeFace({ eyes: 0 }))).toBe(0);
  });

  it('lève les signaux attendus', () => {
    expect(frameEvents([], 640)).toEqual(['no_face']);
    expect(frameEvents([makeFace()], 640)).toEqual([]);
    expect(frameEvents([makeFace({ x: 50 }), makeFace({ x: 400 })], 640)).toEqual([
      'multiple_faces',
    ]);
    expect(frameEvents([makeFace({ width: 330 })], 640)).toEqual(['face_too_close']);
    expect(frameEvents([makeFace({ width: 310 })], 640)).toEqual([]);
    expect(frameEvents([makeFace({ nose: -13 })], 640)).toEqual(['head_turned']);
    expect(frameEvents([makeFace({ nose: -12 })], 640)).toEqual([]);
  });

  it('ne juge la rotation que sur le plus grand visage', () => {
    const faces = [makeFace({ x: 500, width: 40, nose: 15 }), makeFace({ width: 120 })];
    expect(frameEvents(faces, 640)).toEqual(['multiple_faces']);
  });
});

describe('regroupement en passages', () => {
  it('fusionne les trous courts et sépare les longs', () => {
    expect(bounds(buildSegments(absent([0, 1, 1, 1, 1, 1, 1, 0]), 0.2))).toEqual([[0.2, 1.4]]);
    expect(bounds(buildSegments(absent([1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1]), 0.2))).toEqual([
      [0, 2.4],
    ]);
    expect(
      bounds(buildSegments(absent([1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1]), 0.2)),
    ).toEqual([
      [0, 1],
      [1.8, 2.8],
    ]);
  });

  it('ignore les passages de moins d’une seconde', () => {
    expect(buildSegments(absent([0, 1, 1, 0, 0, 0, 0]), 0.2)).toEqual([]);
  });
});

describe('échantillonnage', () => {
  const pick = (timestamps) => {
    const sampler = createSampler();
    return timestamps.map((t) => sampler.next(t)).filter((s) => s.selected);
  };

  it('retient 5 images par seconde à cadence fixe', () => {
    const times = Array.from({ length: 240 }, (_, i) => i / 10);
    expect(pick(times)).toHaveLength(120);
  });

  it('suit l’horodatage réel à cadence irrégulière', () => {
    const times = Array.from({ length: 240 }, (_, i) => 3 + i / 10 + (i % 2 ? 0.02 : 0));
    const picked = pick(times);
    expect(picked[0].time).toBe(0);
    expect(picked.length).toBeGreaterThanOrEqual(119);
    expect(picked.length).toBeLessThanOrEqual(121);
  });

  it('refuse un rapport fondé sur trop peu d’images', () => {
    const frames = absent([1, 1]);
    const input = { frames, times: [0, 0.2], width: 640, height: 480 };
    expect(() => buildReport({ ...input, announced: 60 })).toThrow(
      expect.objectContaining({ code: 'too_few_frames', params: { frames: 2, seconds: 60 } }),
    );
    expect(() => buildReport({ ...input, frames: [] })).toThrow(
      expect.objectContaining({ code: 'no_frames' }),
    );
  });
});

describe('décodage YuNet', () => {
  it('réduit l’image sans jamais l’agrandir', () => {
    expect(fitSize(1280, 720, 640)).toEqual({ scale: 0.5, width: 640, height: 360 });
    expect(fitSize(480, 360, 640)).toEqual({ scale: 1, width: 480, height: 360 });
  });

  it('range les pixels en BGR, complétés par des zéros', () => {
    const data = toTensorData(new Uint8ClampedArray([10, 20, 30, 255]), 1, 1, 2);
    expect([...data]).toEqual([30, 0, 0, 0, 20, 0, 0, 0, 10, 0, 0, 0]);
  });

  it('supprime les boîtes qui se recouvrent', () => {
    const weak = { box: [2, 2, 100, 100], score: 0.7 };
    const strong = { box: [0, 0, 100, 100], score: 0.9 };
    const apart = { box: [300, 0, 50, 50], score: 0.8 };
    expect(overlap(weak.box, strong.box)).toBeGreaterThan(0.9);
    expect(suppressOverlaps([weak, strong, apart])).toEqual([strong, apart]);
  });

  it('place un visage dans le repère de l’image d’origine', () => {
    const outputs = {};
    for (const stride of [8, 16, 32]) {
      const cells = (INPUT_SIZE / stride) ** 2;
      outputs[`cls_${stride}`] = new Float32Array(cells);
      outputs[`obj_${stride}`] = new Float32Array(cells);
      outputs[`bbox_${stride}`] = new Float32Array(cells * 4);
      outputs[`kps_${stride}`] = new Float32Array(cells * 10);
    }
    const cell = 3 * 20 + 5; // ligne 3, colonne 5 de la grille de pas 32
    outputs.cls_32[cell] = 0.81;
    outputs.obj_32[cell] = 1.2; // borné à 1
    outputs.bbox_32[cell * 4 + 2] = Math.log(2); // 64 px de large
    const [face, ...others] = decode(outputs, 0.5);
    expect(others).toEqual([]);
    expect(face.score).toBeCloseTo(0.9);
    [256, 160, 128, 64].forEach((v, i) => expect(face.box[i]).toBeCloseTo(v, 3));
    expect(face.landmarks[0]).toEqual([320, 192]);
  });

  it('charge le vrai modèle, qui ne voit personne dans une image vide', async () => {
    ort.env.wasm.wasmBinary = readFileSync(
      createRequire(import.meta.url).resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm'),
    );
    ort.env.wasm.numThreads = 1;
    const model = readFileSync(
      new URL('../../public/models/face_detection_yunet_2023mar.onnx', import.meta.url),
    );
    const session = await ort.InferenceSession.create(model);
    const data = new Float32Array(3 * INPUT_SIZE * INPUT_SIZE);
    const input = new ort.Tensor('float32', data, [1, 3, INPUT_SIZE, INPUT_SIZE]);
    const results = await session.run({ [session.inputNames[0]]: input });
    const outputs = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.data]));
    expect(Object.keys(outputs)).toHaveLength(12);
    expect(decode(outputs)).toEqual([]);
  });
});

it('median', () => {
  expect(median([3, 1, 2])).toBe(2);
  expect(median([4, 1, 2, 3])).toBe(2.5);
});

// Analyse hors du fil principal : lecture du fichier (Mediabunny + WebCodecs), détection
// (YuNet dans ONNX Runtime Web), règles. Après l'initialisation, aucune requête réseau.
import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from 'mediabunny';
import * as ort from 'onnxruntime-web/wasm';
import { AnalysisError, MAX_DURATION_S, buildReport, createSampler, frameEvents } from './rules';
import { FALLBACK_SIDE, INPUT_SIZE, MAX_SIDE, decode, fitSize, toTensorData } from './yunet';

const PREVIEW_SIDE = 640;

let session = null;
let cancelled = false;
const canvas = new OffscreenCanvas(INPUT_SIZE, INPUT_SIZE);
const context = canvas.getContext('2d', { willReadFrequently: true });

async function init({ wasmUrl, modelUrl }) {
  const download = async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}, ${url}`);
    return response.arrayBuffer();
  };
  const [wasm, model] = await Promise.all([download(wasmUrl), download(modelUrl)]);
  ort.env.wasm.wasmBinary = wasm;
  ort.env.wasm.numThreads = 1; // plusieurs fils exigeraient des en-têtes COOP/COEP
  session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  // Première exécution à vide : la suivante a sa vitesse normale.
  await run(new Float32Array(3 * INPUT_SIZE * INPUT_SIZE), 1);
}

async function run(data, scale) {
  const tensor = new ort.Tensor('float32', data, [1, 3, INPUT_SIZE, INPUT_SIZE]);
  const results = await session.run({ [session.inputNames[0]]: tensor });
  const outputs = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.data]));
  return decode(outputs, scale);
}

/** `draw(context, largeur, hauteur)` dessine l'image à la taille demandée. */
async function detect(draw, width, height) {
  const at = async (maxSide) => {
    const fit = fitSize(width, height, maxSide);
    context.imageSmoothingQuality = 'high';
    draw(context, fit.width, fit.height);
    const { data } = context.getImageData(0, 0, fit.width, fit.height);
    return run(toTensorData(data, fit.width, fit.height), fit.scale);
  };
  const faces = await at(MAX_SIDE);
  if (faces.length > 0 || Math.max(width, height) <= FALLBACK_SIDE) return faces;
  return at(FALLBACK_SIDE);
}

async function openVideo(blob) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  if (!(await input.canRead())) {
    throw new AnalysisError('not_a_video');
  }
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new AnalysisError('no_video_track');
  if (!(await track.canDecode())) {
    throw new AnalysisError('codec', { codec: await track.getCodec() });
  }
  return { input, track };
}

async function analyze(blob) {
  cancelled = false;
  try {
    return await read(blob);
  } catch (error) {
    if (error instanceof AnalysisError) throw error;
  }
  // Certains pilotes graphiques refusent une vidéo que le navigateur sait décoder sans eux.
  try {
    return await read(blob, { hardwareAcceleration: 'prefer-software' });
  } catch (error) {
    throw AnalysisError.from(error, 'unreadable');
  }
}

async function read(blob, decoding) {
  if (typeof VideoDecoder === 'undefined') {
    throw new AnalysisError('browser');
  }
  const { input, track } = await openVideo(blob);
  try {
    const total = await track.computeDuration();
    const length = total - (await track.getFirstTimestamp());
    if (length > MAX_DURATION_S) {
      throw new AnalysisError('too_long', {
        minutes: Math.round(length / 60),
        limit: MAX_DURATION_S / 60,
      });
    }
    const announced = (await track.getDurationFromMetadata()) ?? 0;
    const sampler = createSampler();
    const frames = [];
    let width = 0;
    let height = 0;
    for await (const sample of new VideoSampleSink(track, decoding).samples()) {
      try {
        if (cancelled) throw new AnalysisError('cancelled');
        const { time, selected } = sampler.next(sample.timestamp);
        if (!selected) continue;
        width = sample.displayWidth;
        height = sample.displayHeight;
        const faces = await detect((ctx, w, h) => sample.draw(ctx, 0, 0, w, h), width, height);
        const frame = { t: time, faces, events: frameEvents(faces, width) };
        frames.push(frame);
        const preview = fitSize(width, height, PREVIEW_SIDE);
        const picture = new OffscreenCanvas(preview.width, preview.height);
        sample.draw(picture.getContext('2d'), 0, 0, preview.width, preview.height);
        const image = picture.transferToImageBitmap();
        self.postMessage(
          { type: 'frame', frame, image, width, height, duration: Math.max(length, time) },
          [image],
        );
      } finally {
        sample.close();
      }
    }
    const report = buildReport({ frames, times: sampler.times, width, height, announced });
    return { report, frames };
  } finally {
    input.dispose();
  }
}

/** Une image de la webcam, pendant l'enregistrement. */
async function look(image) {
  const { width, height } = image;
  try {
    const faces = await detect((ctx, w, h) => ctx.drawImage(image, 0, 0, w, h), width, height);
    return { t: 0, faces, events: frameEvents(faces, width), width, height };
  } finally {
    image.close();
  }
}

const HANDLERS = { init, analyze: ({ blob }) => analyze(blob), look: ({ image }) => look(image) };
let queue = Promise.resolve(); // une seule tâche à la fois : la session n'est pas réentrante

self.onmessage = ({ data: { id, type, ...payload } }) => {
  if (type === 'cancel') {
    cancelled = true;
    return;
  }
  queue = queue.then(async () => {
    try {
      self.postMessage({ type: 'done', id, result: await HANDLERS[type](payload) });
    } catch (error) {
      const { code, params } = AnalysisError.from(error);
      self.postMessage({ type: 'failed', id, code, params });
    }
  });
};

// Accès au moteur d'analyse depuis le fil principal.
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { AnalysisError } from './rules';

const MODEL_URL = `${import.meta.env.BASE_URL}models/face_detection_yunet_2023mar.onnx`;

let worker = null;
let ready = null;
let nextId = 0;
const pending = new Map();

function call(type, payload = {}, transfer = [], onFrame = null) {
  nextId += 1;
  const id = nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onFrame });
    worker.postMessage({ id, type, ...payload }, transfer);
  });
}

function start() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'frame') {
      const listener = [...pending.values()].find((entry) => entry.onFrame);
      if (listener) listener.onFrame(data);
      else data.image.close();
      return;
    }
    const entry = pending.get(data.id);
    pending.delete(data.id);
    if (data.type === 'done') entry?.resolve(data.result);
    else entry?.reject(new AnalysisError(data.code ?? 'engine', data.message));
  };
  worker.onerror = (event) => {
    event.preventDefault();
    for (const { reject } of pending.values()) {
      reject(new AnalysisError('engine', "Le module d'analyse s'est arrêté. Rechargez la page."));
    }
    pending.clear();
    worker.terminate();
    worker = null;
    ready = null;
  };
}

/** Télécharge le détecteur (une seule fois). C'est la seule étape qui utilise le réseau. */
export function prepareEngine() {
  if (!ready) {
    start();
    const absolute = (url) => new URL(url, document.baseURI).href;
    ready = call('init', { wasmUrl: absolute(wasmUrl), modelUrl: absolute(MODEL_URL) }).catch(
      (error) => {
        worker?.terminate();
        worker = null;
        ready = null;
        throw new AnalysisError(
          'engine',
          `Le détecteur n'a pas pu être chargé (${error.message}). Vérifiez la connexion puis réessayez.`,
        );
      },
    );
  }
  return ready;
}

/** Analyse une vidéo locale ; `onFrame` reçoit chaque image analysée. */
export async function analyzeBlob(blob, onFrame) {
  await prepareEngine();
  return call('analyze', { blob }, [], onFrame);
}

export function cancelAnalysis() {
  worker?.postMessage({ type: 'cancel' });
}

/** Détecte les visages sur une image isolée (webcam en cours d'enregistrement). */
export async function lookAt(image) {
  await prepareEngine();
  return call('look', { image }, [image]);
}

// Enregistrement de la webcam, en mémoire seulement.
import { AnalysisError } from './rules';

export const MAX_RECORDING_S = 120;

const CAMERA_ERRORS = {
  NotAllowedError:
    "L'accès à la webcam a été refusé. Autorisez-la dans les réglages du site (icône à gauche de l'adresse), ou choisissez un fichier vidéo.",
  NotFoundError: "Aucune webcam n'a été trouvée. Branchez-en une ou choisissez un fichier vidéo.",
  NotReadableError:
    'La webcam est déjà utilisée par une autre application. Fermez-la puis réessayez.',
};

export async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new AnalysisError('camera', "Ce navigateur ne permet pas d'enregistrer la webcam.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch (error) {
    throw new AnalysisError(
      'camera',
      CAMERA_ERRORS[error.name] ?? `La webcam n'a pas pu être ouverte (${error.message}).`,
    );
  }
}

/** Enregistre `stream` ; `stop()` renvoie la vidéo. */
export function record(stream) {
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = ({ data }) => data.size > 0 && chunks.push(data);
  const finished = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }));
  });
  recorder.start(1000);
  return {
    async stop() {
      if (recorder.state !== 'inactive') recorder.stop();
      return seekable(await finished);
    },
  };
}

export const closeCamera = (stream) => stream?.getTracks().forEach((track) => track.stop());

// Un enregistrement de navigateur n'a ni durée ni index : on ne peut pas s'y déplacer.
// Les images sont recopiées telles quelles dans un fichier complet.
async function seekable(blob) {
  const {
    ALL_FORMATS,
    BlobSource,
    BufferTarget,
    Conversion,
    Input,
    Mp4OutputFormat,
    Output,
    WebMOutputFormat,
  } = await import('mediabunny');
  const isMp4 = blob.type.startsWith('video/mp4');
  const output = new Output({
    format: isMp4 ? new Mp4OutputFormat() : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const conversion = await Conversion.init({ input, output, showWarnings: false });
    if (!conversion.isValid) return blob;
    await conversion.execute();
    return new Blob([output.target.buffer], { type: isMp4 ? 'video/mp4' : 'video/webm' });
  } finally {
    input.dispose();
  }
}

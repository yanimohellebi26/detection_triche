// Télécharge le modèle YuNet (232 Ko, licence MIT, dépôt opencv/opencv_zoo) dans public/models/
// et vérifie son empreinte : le même fichier que celui du backend (services/face_detector.py).
// Le modèle n'est pas versionné ; ce script tourne avant `npm run dev`, `npm run build` et `npm test`.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME = 'face_detection_yunet_2023mar.onnx';
const MODEL_URL = `https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/${NAME}`;
const SHA256 = '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4';
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models', NAME);
// Modèle déjà téléchargé par le backend, s'il existe.
const cached = process.env.FACE_MODEL_PATH || join(homedir(), '.cache', 'detection_triche', NAME);

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const isValid = (path) =>
  readFile(path).then(
    (bytes) => digest(bytes) === SHA256,
    () => false,
  );

if (!(await isValid(target))) {
  await mkdir(dirname(target), { recursive: true });
  if (await isValid(cached)) {
    await copyFile(cached, target);
  } else {
    const response = await fetch(MODEL_URL, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`Modèle YuNet : erreur ${response.status} sur ${MODEL_URL}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (digest(bytes) !== SHA256) throw new Error('Modèle YuNet : empreinte SHA-256 inattendue.');
    await writeFile(target, bytes);
  }
  console.log(`Modèle YuNet prêt : ${target}`);
}

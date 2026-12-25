// Tous les textes de l'interface. Les deux langues ont les mêmes clés (vérifié dans texts.test.js).
import { formatTime } from './report';

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (parts) => parts.filter(Boolean).join(', ');

const fr = {
  pageTitle: "Procès-verbal de surveillance d'examen",
  otherLanguage: 'English',
  time: (seconds) => formatTime(seconds, ','),
  date: (date) => date.toLocaleDateString('fr-FR', { dateStyle: 'long' }),
  range: (start, end) => `${start} à ${end}`,
  position: (time, duration) => `${time} sur ${duration}`,

  title: 'Procès-verbal de surveillance',
  intro:
    "L'outil relève des passages dans une vidéo d'examen, un surveillant les visionne et décide.",
  openVideo: 'Ouvrir une vidéo',
  useWebcam: 'Utiliser la webcam',
  backToExample: "Revenir à l'exemple",
  print: 'Imprimer',
  videoFile: 'Fichier vidéo',
  sendTo: (url) => `Envoyer la vidéo à ${url}`,
  privacy: 'La vidéo est analysée sur cet appareil et ne le quitte pas.',

  exam: 'Épreuve',
  candidate: 'Candidat ou place',
  proctor: 'Surveillant',
  recording: 'Enregistrement',
  sources: { example: 'Exemple généré par IA', webcam: 'Webcam' },
  framesAnalysed: 'Images analysées',
  framesBy: { server: (n) => `${n}, par le serveur`, browser: (n) => `${n}, dans ce navigateur` },

  waiting: {
    loading: "Chargement de l'exemple…",
    engine: 'Chargement du détecteur (environ 4 Mo, une seule fois)…',
    uploading: 'Analyse par le serveur…',
    analysing: 'Analyse en cours…',
    saving: "Préparation de l'enregistrement…",
  },
  noVideo: 'Aucune vidéo à afficher.',
  nothingInFrame: 'Rien à relever',
  stopAndAnalyse: 'Arrêter et analyser',

  passages: 'Passages relevés',
  recordingHint:
    "Quittez le champ, tournez la tête ou approchez-vous pendant au moins une seconde, puis arrêtez l'enregistrement. La vidéo reste dans la mémoire de cet onglet et disparaît quand vous le fermez.",
  nothingFound:
    "Aucun signal n'a duré une seconde. Cela ne garantit pas que l'épreuve s'est bien passée : l'outil ne voit que les visages.",
  events: {
    no_face: 'Aucun visage détecté',
    multiple_faces: 'Plusieurs visages',
    face_too_close: 'Visage très proche de la caméra',
    head_turned: 'Tête tournée',
  },
  shortEvents: {
    no_face: 'Aucun visage',
    multiple_faces: 'Plusieurs visages',
    face_too_close: 'Visage très proche',
    head_turned: 'Tête tournée',
  },
  playPassage: (label, start, end) => `Lire de ${start} à ${end} : ${label}`,
  verdictFor: (label) => `Décision pour ${label}`,
  verdicts: { clear: 'Rien à signaler', review: 'À revoir' },
  note: 'Note',
  noteOn: (label, start) => `Note sur ${label} à ${start}`,
  shortcuts: { clear: 's', review: 'r', note: 'n' },
  keys: {
    intro: "Au clavier, depuis l'heure d'un passage :",
    move: 'pour changer de passage,',
    clear: 'rien à signaler,',
    review: 'à revoir,',
    note: 'note.',
  },

  timeline: "Frise de l'enregistrement",
  progress: "Avancement de l'analyse",
  play: 'Lire',
  pause: 'Pause',
  showFaces: 'Visages détectés',
  exampleBy: {
    server: 'Personnes générées par IA, rapport enregistré par le serveur du projet.',
    browser: 'Personnes générées par IA, analyse faite à l’instant par ce navigateur.',
  },
  analyseHere: "Refaire l'analyse ici",
  seek: 'Position dans la vidéo',

  conclusion: 'Conclusion du surveillant',
  summary({ clear, review, open }) {
    const total = clear + review + open;
    if (total === 0) return 'Aucun passage relevé.';
    const parts = list([
      review && `${review} à revoir`,
      clear && `${clear} sans rien à signaler`,
      open && `${open} sans décision`,
    ]);
    return `${count(total, 'passage relevé', 'passages relevés')} : ${parts}.`;
  },
  notProof: 'Un passage relevé est à vérifier. Il ne prouve pas une triche.',
  notesLost: 'Ces notes disparaissent quand vous fermez l’onglet.',
  notesKept: 'Vos décisions sont gardées dans ce navigateur.',
  eraseAll: 'Tout effacer',
  observations: 'Observations',
  signature: (date) => `Dressé le ${date}. Signature du surveillant :`,

  method: {
    title: 'Comment les passages sont relevés',
    intro:
      "Le détecteur de visages YuNet examine cinq images par seconde. Un signal qui dure au moins une seconde devient un passage. L'outil ne reconnaît personne, n'écoute pas le son et ne voit ni l'écran ni la table du candidat.",
    columns: ['Signal', 'Règle', 'À savoir'],
    rules: {
      no_face: [
        "Aucun visage dans l'image.",
        'Un contre-jour ou une main devant le visage donnent le même signal.',
      ],
      multiple_faces: [
        "Au moins deux visages dans l'image.",
        'Une affiche ou une photo compte comme un visage. En 1280\u00a0×\u00a0720, un visage de moins de 32 pixels de large peut être manqué.',
      ],
      face_too_close: [
        "Visage plus large que la moitié de l'image.",
        'Dépend du cadrage de la caméra.',
      ],
      head_turned: [
        "Nez décalé de plus de 0,41 fois l'écart entre les yeux.",
        'Mesuré sur des photos de laboratoire : 85 % des têtes tournées de 45° sont relevées, 14 % de celles tournées de 30°.',
      ],
    },
    limits:
      "Aucune évaluation n'a été faite sur de vraies vidéos d'examen. Les mesures et les limites sont dans le",
    readme: 'README',
    and: ', avec le',
    source: 'code source',
    licence: ' (licence MIT).',
  },

  errors: {
    example: ({ detail }) => `L'exemple n'a pas pu être chargé (${detail}).`,
    server_unreachable: ({ url }) =>
      `Serveur d'analyse injoignable (${url}). Le backend est-il lancé ?`,
    server: ({ detail }) => `Le serveur d'analyse a refusé la vidéo : ${detail}`,
    stopped: () => "Le module d'analyse s'est arrêté. Rechargez la page.",
    detector: ({ detail }) =>
      `Le détecteur n'a pas pu être chargé (${detail}). Vérifiez la connexion puis réessayez.`,
    no_frames: () => "Aucune image n'a pu être lue dans cette vidéo.",
    too_few_frames: ({ frames, seconds }) =>
      `Seulement ${count(frames, 'image lue', 'images lues')} pour ${seconds} s de vidéo : trop peu pour établir un rapport. Le fichier est peut-être endommagé.`,
    not_a_video: () =>
      "Ce fichier n'est pas une vidéo que le navigateur sait ouvrir. Essayez un fichier MP4, MOV, MKV ou WebM.",
    no_video_track: () => 'Ce fichier ne contient pas de piste vidéo.',
    codec: ({ codec }) =>
      `Ce navigateur ne sait pas décoder cette vidéo (${codec ?? 'codec inconnu'}). Convertissez-la en MP4 (H.264) ou en WebM (VP8, VP9).`,
    unreadable: ({ detail }) =>
      `La lecture de la vidéo a échoué : le fichier est peut-être endommagé (${detail}).`,
    browser: () =>
      "Ce navigateur n'a pas de décodeur vidéo accessible aux pages web (WebCodecs). Utilisez une version récente de Chrome, Edge, Firefox ou Safari.",
    too_long: ({ minutes, limit }) =>
      `Cette vidéo dure ${minutes} min ; la limite est de ${limit} min dans le navigateur. Coupez-la, ou utilisez le serveur d'analyse du dépôt.`,
    camera_unsupported: () => "Ce navigateur ne permet pas d'enregistrer la webcam.",
    camera_denied: () =>
      "L'accès à la webcam a été refusé. Autorisez-la dans les réglages du site (icône à gauche de l'adresse), ou choisissez un fichier vidéo.",
    camera_missing: () =>
      "Aucune webcam n'a été trouvée. Branchez-en une ou choisissez un fichier vidéo.",
    camera_busy: () =>
      'La webcam est déjà utilisée par une autre application. Fermez-la puis réessayez.',
    camera: ({ detail }) => `La webcam n'a pas pu être ouverte (${detail}).`,
    internal: ({ detail }) => `L'analyse a échoué (${detail}).`,
  },
};

const en = {
  pageTitle: 'Exam invigilation report',
  otherLanguage: 'Français',
  time: (seconds) => formatTime(seconds, '.'),
  date: (date) => date.toLocaleDateString('en-GB', { dateStyle: 'long' }),
  range: (start, end) => `${start} to ${end}`,
  position: (time, duration) => `${time} of ${duration}`,

  title: 'Exam invigilation report',
  intro: 'The tool flags moments in an exam video. An invigilator watches them and decides.',
  openVideo: 'Open a video',
  useWebcam: 'Use the webcam',
  backToExample: 'Back to the example',
  print: 'Print',
  videoFile: 'Video file',
  sendTo: (url) => `Send the video to ${url}`,
  privacy: 'The video is analysed on this device and never leaves it.',

  exam: 'Exam',
  candidate: 'Candidate or seat',
  proctor: 'Invigilator',
  recording: 'Recording',
  sources: { example: 'AI-generated example', webcam: 'Webcam' },
  framesAnalysed: 'Frames analysed',
  framesBy: { server: (n) => `${n}, by the server`, browser: (n) => `${n}, in this browser` },

  waiting: {
    loading: 'Loading the example…',
    engine: 'Loading the detector (about 4 MB, only once)…',
    uploading: 'The server is analysing the video…',
    analysing: 'Analysing the video…',
    saving: 'Preparing the recording…',
  },
  noVideo: 'No video to show.',
  nothingInFrame: 'Nothing to flag',
  stopAndAnalyse: 'Stop and analyse',

  passages: 'Flagged moments',
  recordingHint:
    'Leave the frame, turn your head or move closer for at least one second, then stop the recording. The video stays in the memory of this tab and is gone when you close it.',
  nothingFound:
    'No signal lasted a full second. That does not guarantee the exam went well: the tool only sees faces.',
  events: {
    no_face: 'No face detected',
    multiple_faces: 'Several faces',
    face_too_close: 'Face very close to the camera',
    head_turned: 'Head turned',
  },
  shortEvents: {
    no_face: 'No face',
    multiple_faces: 'Several faces',
    face_too_close: 'Face very close',
    head_turned: 'Head turned',
  },
  playPassage: (label, start, end) => `Play from ${start} to ${end}: ${label}`,
  verdictFor: (label) => `Decision on ${label}`,
  verdicts: { clear: 'All clear', review: 'To review' },
  note: 'Note',
  noteOn: (label, start) => `Note on ${label} at ${start}`,
  shortcuts: { clear: 'c', review: 'r', note: 'n' },
  keys: {
    intro: 'With the keyboard, from the time of a moment:',
    move: 'to change moment,',
    clear: 'all clear,',
    review: 'to review,',
    note: 'note.',
  },

  timeline: 'Recording timeline',
  progress: 'Analysis progress',
  play: 'Play',
  pause: 'Pause',
  showFaces: 'Detected faces',
  exampleBy: {
    server: "AI-generated people, report saved from the project's server.",
    browser: 'AI-generated people, analysed just now by this browser.',
  },
  analyseHere: 'Run the analysis here',
  seek: 'Position in the video',

  conclusion: "Invigilator's conclusion",
  summary({ clear, review, open }) {
    const total = clear + review + open;
    if (total === 0) return 'No flagged moments.';
    const parts = list([
      review && `${review} to review`,
      clear && `${clear} all clear`,
      open && `${open} undecided`,
    ]);
    return `${count(total, 'flagged moment', 'flagged moments')}: ${parts}.`;
  },
  notProof: 'A flagged moment needs checking. It does not prove cheating.',
  notesLost: 'These notes are gone when you close the tab.',
  notesKept: 'Your decisions are kept in this browser.',
  eraseAll: 'Erase everything',
  observations: 'Remarks',
  signature: (date) => `Drawn up on ${date}. Invigilator's signature:`,

  method: {
    title: 'How moments are flagged',
    intro:
      "The YuNet face detector looks at five frames per second. A signal that lasts at least one second becomes a flagged moment. The tool does not recognise anyone, does not listen to the sound, and sees neither the candidate's screen nor their desk.",
    columns: ['Signal', 'Rule', 'Keep in mind'],
    rules: {
      no_face: [
        'No face in the frame.',
        'Backlighting or a hand in front of the face gives the same signal.',
      ],
      multiple_faces: [
        'At least two faces in the frame.',
        'A poster or a photo counts as a face. At 1280\u00a0×\u00a0720, a face less than 32 pixels wide can be missed.',
      ],
      face_too_close: [
        'Face wider than half of the frame.',
        'Depends on how the camera is framed.',
      ],
      head_turned: [
        'Nose off-centre by more than 0.41 times the distance between the eyes.',
        'Measured on laboratory photos: 85% of heads turned by 45° are flagged, and 14% of those turned by 30°.',
      ],
    },
    limits:
      'The tool has not been evaluated on real exam videos. The measurements and limits are in the',
    readme: 'README (in French)',
    and: ', with the',
    source: 'source code',
    licence: ' (MIT licence).',
  },

  errors: {
    example: ({ detail }) => `The example could not be loaded (${detail}).`,
    server_unreachable: ({ url }) =>
      `The analysis server cannot be reached (${url}). Is the backend running?`,
    server: ({ detail }) => `The analysis server refused the video: ${detail}`,
    stopped: () => 'The analysis module stopped. Reload the page.',
    detector: ({ detail }) =>
      `The detector could not be loaded (${detail}). Check the connection and try again.`,
    no_frames: () => 'No frame could be read from this video.',
    too_few_frames: ({ frames, seconds }) =>
      `Only ${count(frames, 'frame', 'frames')} could be read from ${seconds} s of video, too few for a report. The file may be damaged.`,
    not_a_video: () =>
      'This file is not a video the browser can open. Try an MP4, MOV, MKV or WebM file.',
    no_video_track: () => 'This file has no video track.',
    codec: ({ codec }) =>
      `This browser cannot decode this video (${codec ?? 'unknown codec'}). Convert it to MP4 (H.264) or WebM (VP8, VP9).`,
    unreadable: ({ detail }) =>
      `The video could not be read. The file may be damaged (${detail}).`,
    browser: () =>
      'This browser gives web pages no access to a video decoder (WebCodecs). Use a recent version of Chrome, Edge, Firefox or Safari.',
    too_long: ({ minutes, limit }) =>
      `This video lasts ${minutes} min and the limit in the browser is ${limit} min. Cut it, or use the analysis server from the repository.`,
    camera_unsupported: () => 'This browser cannot record the webcam.',
    camera_denied: () =>
      'Access to the webcam was refused. Allow it in the site settings (icon to the left of the address), or choose a video file.',
    camera_missing: () => 'No webcam was found. Plug one in or choose a video file.',
    camera_busy: () => 'Another application is using the webcam. Close it and try again.',
    camera: ({ detail }) => `The webcam could not be opened (${detail}).`,
    internal: ({ detail }) => `The analysis failed (${detail}).`,
  },
};

export const TEXTS = { fr, en };

/** Message d'une erreur `{ code, params }` ; un code inconnu reste visible. */
export function errorText(t, { code, params }) {
  return (t.errors[code] ?? t.errors.internal)({ detail: code, ...params });
}

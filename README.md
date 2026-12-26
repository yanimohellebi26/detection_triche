# Détection de triche — aide à la surveillance d'examen

[![CI](https://github.com/yanimohellebi26/detection_triche/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/detection_triche/actions/workflows/ci.yml)

> **In English.** This tool helps a person review an exam video. It flags the moments when a head is turned, when no face is visible or when several faces are, and the invigilator decides. The analysis can run in the browser, so the video stays on the device. On photos of 7 people unseen during tuning, the turned-head rule has 0.96 precision and 0.96 recall. Those are laboratory photos, not exam footage: expect more errors in a real room. [Open the example report in English](https://detection-triche.vercel.app/en/).

**Démo en ligne : [detection-triche.vercel.app](https://detection-triche.vercel.app)** — sans installation ni compte. Ouvrez une vidéo ou votre webcam : l'analyse tourne [dans le navigateur](#analyse-dans-le-navigateur), sans envoyer une seule image. Un exemple généré par IA est déjà chargé. La page existe aussi [en anglais](https://detection-triche.vercel.app/en/) ; changer de langue garde la vidéo ouverte, son analyse et les décisions.

Application web qui analyse la vidéo d'un examen et **liste les passages à faire vérifier par un surveillant** : candidat absent du champ, plusieurs visages, visage très proche de la caméra, tête tournée. Le système ne conclut jamais à une triche : il réduit le temps de visionnage en pointant les moments qui méritent un regard humain.

- **Backend** : Python, FastAPI, OpenCV (détecteur de visages YuNet).
- **Frontend** : React + Vite, avec le même détecteur exécuté par ONNX Runtime Web. L'écran est un procès-verbal à remplir : vidéo, frise graduée en secondes, et pour chaque passage une décision (« rien à signaler » ou « à revoir ») et une note. Il s'imprime sur une page.

![Le procès-verbal : vidéo à gauche, passages relevés et décisions à droite, frise graduée en dessous](docs/proces-verbal.png)

![Analyse image par image de la vidéo d'exemple : visages détectés, repères et signal affiché en bandeau](docs/demo.gif)

*Vidéo générée par IA (ces personnes n'existent pas) analysée à 5 images/s : cadre vert quand rien n'est signalé, orange avec le signal en bandeau sinon. Pour régénérer le GIF : `cd backend && python -m demo.make_gif ../docs/demo.gif`.*

## Démarrage rapide

Prérequis : Python 3.12 ou 3.13, Node.js 20.19+ ou 22.12+.

```bash
# Backend (API sur http://127.0.0.1:8000, documentation sur /docs)
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload

# Frontend (http://localhost:3000), dans un second terminal
cd frontend
npm install
npm run dev
```

Au premier démarrage, le backend télécharge le modèle de détection de visages **YuNet** (`face_detection_yunet_2023mar.onnx`, 227 Ko, licence MIT, dépôt [opencv/opencv_zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet)) dans `~/.cache/detection_triche/` et vérifie son empreinte SHA-256. Le modèle n'est pas versionné ; la variable `FACE_MODEL_PATH` permet d'en imposer l'emplacement.

Variables d'environnement utiles :

| Variable | Rôle | Défaut |
|---|---|---|
| `FACE_MODEL_PATH` | chemin du modèle YuNet | `~/.cache/detection_triche/face_detection_yunet_2023mar.onnx` |
| `CORS_ORIGINS` (backend) | origines autorisées, séparées par des virgules | `http://localhost:3000,http://127.0.0.1:3000` |
| `VITE_API_URL` (frontend) | adresse du serveur d'analyse, par exemple `http://127.0.0.1:8000` ; ajoute une case « Envoyer la vidéo à … » | aucune : l'interface analyse dans le navigateur et n'envoie jamais de vidéo |

### Dépendances Python

| Fichier | Contenu |
|---|---|
| [`backend/requirements.txt`](backend/requirements.txt) | exécution : `fastapi`, `uvicorn`, `python-multipart`, `opencv-python-headless`, `numpy` |
| [`backend/requirements-dev.txt`](backend/requirements-dev.txt) | en plus : `pytest`, `httpx`, `ruff`, `pillow` (tests, lint, GIF de démonstration) |

Aucune dépendance lourde : ni PyTorch, ni TensorFlow, ni GPU. Le modèle ONNX tourne sur le moteur DNN d'OpenCV, sur CPU.

## Utilisation de l'API

```bash
curl -F "file=@examen.mp4" http://127.0.0.1:8000/api/video/analyze
```

Réponse (extrait) :

```json
{
  "video": {"frames": 240, "fps": 10.0, "duration_s": 24.0, "width": 480, "height": 360},
  "analyzed_frames": 120,
  "events": [
    {"type": "no_face", "label": "Aucun visage détecté", "start_s": 4.0, "end_s": 7.0, "duration_s": 3.0},
    {"type": "head_turned", "label": "Tête tournée", "start_s": 10.0, "end_s": 13.0, "duration_s": 3.0}
  ],
  "flagged": true
}
```

Formats acceptés : `.mp4`, `.avi`, `.mov`, `.mkv`, `.webm`, `.m4v` (200 Mo maximum). Si moins d'une image par seconde a pu être analysée en moyenne (fichier endommagé ou cadence trop faible), l'API renvoie une erreur 422 explicite au lieu d'un rapport vide. La vidéo est écrite dans un dossier temporaire puis supprimée dès la fin de l'analyse.

## Fonctionnement

```mermaid
flowchart LR
    A["Vidéo envoyée<br/>POST /api/video/analyze"] --> B["Échantillonnage<br/>5 images/s"]
    B --> C["YuNet (ONNX, CPU)<br/>visages + 5 repères"]
    C --> D["Règles par image<br/>absent, plusieurs visages,<br/>trop proche, tête tournée"]
    D --> E["Segments horodatés<br/>trous ≤ 0,5 s, durée ≥ 1 s"]
    E --> F["Rapport JSON<br/>passages à revoir"]
    F --> G["Surveillant humain<br/>visionne et décide"]
```

1. La vidéo est échantillonnée à 5 images par seconde d'après l'horodatage réel de chaque image, ce qui convient aussi aux vidéos à cadence variable (webcam, navigateur). Si l'horodatage manque, la cadence annoncée par le fichier est utilisée.
2. Chaque image est réduite à 640 px sur son plus grand côté puis passée au détecteur YuNet, qui renvoie les visages et cinq repères (yeux, nez, coins de la bouche). Si aucun visage n'est trouvé, une seconde passe à 320 px rattrape les visages qui remplissent l'image.
3. Des règles simples produisent des signaux par image :

   | Signal | Règle |
   |---|---|
   | Aucun visage détecté | aucun visage dans l'image |
   | Plusieurs visages | au moins deux visages |
   | Visage très proche de la caméra | largeur du visage > 50 % de la largeur de l'image |
   | Tête tournée | décalage horizontal du nez par rapport au milieu des yeux > 0,41 écart inter-yeux |

4. Les images signalées consécutives sont regroupées en segments horodatés (trous de 0,5 s tolérés, segments de moins de 1 s ignorés).

Les seuils sont regroupés dans `Settings` ([`backend/services/video_analysis.py`](backend/services/video_analysis.py)). Celui de la tête tournée et la taille d'analyse sont justifiés par l'[évaluation sur Pointing'04](#images-réelles--base-pointing04) ; les autres ont été fixés à la main.

## Analyse dans le navigateur

La démo est un site statique. Tout le calcul se fait sur l'appareil du visiteur, dans un Web Worker :

1. [Mediabunny](https://mediabunny.dev) lit le fichier et WebCodecs décode les images avec leur horodatage réel.
2. YuNet tourne dans ONNX Runtime Web (WebAssembly, un seul fil). Le décodage des 12 sorties et la suppression des doublons sont réécrits d'après OpenCV ([`yunet.js`](frontend/src/engine/yunet.js)).
3. Les règles et le regroupement en passages reprennent ceux du backend, avec les mêmes seuils ([`rules.js`](frontend/src/engine/rules.js)).

La webcam est enregistrée en mémoire (2 min au plus), puis analysée comme un fichier. La limite est de 10 min de vidéo. Il faut un navigateur avec WebCodecs ; seul Chrome a été testé. Les fichiers AVI ne sont lus que par le backend.

**Rien ne quitte l'appareil.** Une fois le détecteur chargé, l'analyse fonctionne réseau coupé, et un test le vérifie. La démo envoie aussi un en-tête `Content-Security-Policy` qui interdit à la page de contacter un autre domaine que le sien ([`vercel.json`](frontend/vercel.json)). Les décisions et les notes restent dans le `localStorage` ; celles d'un enregistrement de webcam ne sont pas gardées.

**Écart avec OpenCV**, sur deux vidéos de 120 images analysées ([`docs/ecart_navigateur.json`](docs/ecart_navigateur.json)) :

| Vidéo | Images aux signaux identiques | Recouvrement des boîtes (IoU), médiane / minimum | Écart médian d'une boîte |
|---|---|---|---|
| Synthétique, 480×360 | 120 sur 120 | 0,994 / 0,906 | 0,3 px |
| Photos de Pointing'04 agrandies en 1280×960 | 120 sur 120 | 0,994 / 0,915 | 1,6 px |

```bash
cd frontend
npm run build && npm run test:browser        # Chrome doit être installé
```

La seconde vidéo montre de vraies personnes : elle se fabrique en local et n'est pas versionnée.

```bash
cd backend
python -m demo.faces_video demo/output/visages.webm
python -m demo.export_replay --video demo/output/visages.webm --json demo/output/visages.json
cd ../frontend
node e2e/run.mjs --video ../backend/demo/output/visages.webm --reference ../backend/demo/output/visages.json
```

## Vidéo de démonstration synthétique

Pour vérifier le pipeline sans filmer personne, [`backend/demo/synthetic_video.py`](backend/demo/synthetic_video.py) génère une vidéo de 24 s dont le « candidat » est un visage dessiné avec OpenCV, avec un scénario connu (absence, tête tournée, deuxième personne, visage proche).

```bash
cd backend
python -m demo.synthetic_video demo/output/exam_synthetic.mp4   # génère la vidéo
python -m demo.evaluate                                         # compare le résultat au scénario
```

### L'exemple de la démo

À l'ouverture, la démo montre une vidéo de 20 s (WebM, 938 Ko) avec le rapport que le backend a produit pour elle. « Refaire l'analyse ici » relance l'analyse dans le navigateur, sur la même vidéo. L'étudiant et la deuxième personne n'existent pas : les scènes ont été générées avec Kling 3.0 Turbo, à partir d'une image de GPT Image 2.6, puis montées bout à bout.

| Scénario, relevé à l'œil | Passage trouvé |
|---|---|
| Se penche vers l'écran, sans remplir l'image (0 à 5 s) | aucun, le visage reste sous le seuil de 50 % |
| Tête tournée, 7,0 à 10,5 s | 7,2 à 10,6 s |
| Deuxième personne, 12,0 à 15,7 s | 12,2 à 15,8 s |
| Quitte sa chaise, dès 16,7 s | 16,8 à 19,8 s |

C'est une illustration, pas une évaluation : la mesure sur de vraies personnes est celle de Pointing'04, plus bas.

`python -m demo.export_replay ../frontend/public/demo` analyse le fichier `.webm` et écrit `replay.json`. Un test vérifie qu'une nouvelle analyse redonne les mêmes passages. Les coordonnées des visages ne figurent que dans ce fichier de démonstration : l'API, elle, n'en renvoie jamais.

## Résultats mesurés

### Images réelles : base Pointing'04

La détection et la règle « tête tournée » sont évaluées sur la base [Pointing'04](http://crowley-coutaz.fr/Head%20Pose%20Image%20Database.html) : 15 personnes, 2 790 photos dont l'angle de la tête est connu.

```bash
cd backend
python -m demo.evaluate_head_pose --json ../docs/evaluation_pointing04.json
```

La commande télécharge l'archive (28,5 Mo, empreinte SHA-256 vérifiée) dans `~/.cache/detection_triche/` et écrit le rapport versionné [`docs/evaluation_pointing04.json`](docs/evaluation_pointing04.json), d'où viennent les chiffres ci-dessous. Les images ne sont pas redistribuées ici.

**Protocole.** Une tête est « tournée » à partir de 45° d'angle horizontal, « non tournée » jusqu'à 30°. Le seuil est choisi sur les 8 personnes de numéro impair (exactitude équilibrée maximale), puis mesuré sur les 7 autres, pour une inclinaison verticale de 30° au plus.

| Réglage, sur les 7 personnes de test (910 images) | Précision | Rappel | Spécificité |
|---|---|---|---|
| Ancien : 320 px, seuil 0,30 fixé à la main | 0,89 | 0,99 | 0,80 |
| **Retenu : 640 px puis 320 px, seuil 0,41 calibré** | **0,96** | **0,96** | **0,94** |

Part des images de test où le signal se lève, avec le réglage retenu :

| Angle horizontal | 0° | 15° | 30° | 45° | 60° | 75° | 90° |
|---|---|---|---|---|---|---|---|
| Signal « tête tournée » | 0 % | 1 % | 14 % | 85 % | 100 % | 99 % | 99 % |

Si l'on veut signaler dès 30°, le rappel tombe à 0,79 : une tête tournée de 30° passe le plus souvent inaperçue. D'une personne à l'autre, la spécificité va de 0,86 à 1,00.

**Visages détectés.** Sur les 15 personnes, un visage est trouvé dans toutes les images jusqu'à 60° d'inclinaison verticale, et dans 83 % des images à 90° (tête complètement baissée ou levée).

**Taille minimale du visage.** Ces photos cadrent le visage de près. L'effet de la distance est donc mesuré à part, avec les 30 photos de face réduites ou agrandies puis collées dans une image unie de 1280×720 :

| Largeur du visage | 20 px | 28 px | 32 px | 40 px | 48 px | 64 px | 80 à 800 px | 960 px |
|---|---|---|---|---|---|---|---|---|
| Analyse à 320 px | 0 % | 0 % | 0 % | 43 % | 83 % | 97 % | 100 % | 100 % |
| Analyse à 640 px | 53 % | 83 % | 100 % | 100 % | 100 % | 100 % | 100 % | 73 % |
| **640 px puis 320 px (retenu)** | 53 % | 83 % | 100 % | 100 % | 100 % | 100 % | 100 % | 100 % |

Une deuxième personne en arrière-plan dont le visage fait moins de 32 px de large peut donc encore être manquée.

**Ce que ces résultats ne disent pas.** Ce sont des photos de laboratoire : fond neutre, une seule personne, pose tenue, angles répartis uniformément. Ce ne sont pas des images d'examen. La précision dépend de la fréquence des têtes tournées et sera plus basse si elles sont rares. L'éclairage, le flou de mouvement, les webcams et les écarts selon la carnation ou les lunettes ne sont pas mesurés. **Aucune évaluation n'a été faite sur des vidéos d'examen réelles.**

Citation demandée par les auteurs de la base : N. Gourier, D. Hall, J. L. Crowley, *Estimating Face Orientation from Robust Detection of Salient Facial Features*, Proceedings of Pointing 2004, ICPR, International Workshop on Visual Observation of Deictic Gestures, Cambridge, UK.

### Vidéo synthétique : contrôle de la chaîne complète

`python -m demo.evaluate` compare le rapport au scénario de la vidéo dessinée (24 s, 120 images analysées à 5 images/s) :

| Signal | Passage scénarisé | Segment trouvé | Précision (image) | Rappel (image) |
|---|---|---|---|---|
| Aucun visage détecté | 4,0 → 7,0 s | 4,0 → 7,0 s | 1,00 | 1,00 |
| Tête tournée (droite puis gauche) | 10,0 → 13,0 s | 10,0 → 13,0 s | 1,00 | 0,93 |
| Plusieurs visages | 15,0 → 18,0 s | 15,0 → 18,0 s | 1,00 | 1,00 |
| Visage très proche de la caméra | 18,0 → 21,0 s | 18,0 → 21,0 s | 1,00 | 1,00 |

**4 segments sur 4 retrouvés** (recouvrement temporel IoU ≥ 0,5), **0 fausse alerte**. Le visage est dessiné et réglé pour être reconnu par YuNet : c'est un test de non-régression (lecture, détection, règles, segmentation), pas une mesure de performance.

## Limites et éthique

### Limites techniques connues

- **Tête tournée** : indicateur grossier (position du nez par rapport aux yeux), pas une estimation d'angle ; peu sensible en dessous de 45°. Ni la tête baissée, ni le regard (yeux qui bougent sans la tête) ne sont détectés.
- **Perte du visage** : faible éclairage, contre-jour, main devant le visage, masque, webcam de mauvaise qualité ou cadrage décentré peuvent produire « aucun visage détecté » alors que le candidat est présent.
- **Plusieurs visages** : un visage de moins de 32 px de large dans une image 1280×720 peut être manqué ; à l'inverse, une photo, une affiche ou un écran montrant un visage dans le champ déclenche le signal.
- **Visage très proche** : seuil fixe (50 % de la largeur de l'image), qui dépend du cadrage de chaque caméra.
- **Vidéos à cadence variable** : la correction est testée sur un WebM aux horodatages décalés artificiellement, et un enregistrement fait par Chrome avec une caméra simulée est relu correctement ; aucune vraie webcam n'a été testée. Une longue coupure au milieu d'une vidéo par ailleurs normale n'est pas signalée.
- **Périmètre** : image seule. Pas d'audio, pas d'analyse de l'écran, du téléphone ou des objets sur la table : bien des façons de tricher échappent entièrement à l'outil.

### Faux positifs

Un signal n'est pas une preuve. Boire, éternuer, s'étirer, regarder ailleurs pour réfléchir, un proche qui passe dans la pièce ou une coupure de lumière produisent des signaux sans aucune triche. Certains candidats risquent d'être signalés plus souvent que d'autres : personnes avec des mouvements involontaires, un trouble de l'attention ou un handicap moteur, candidats mal équipés ou mal éclairés. Les détecteurs de visages peuvent aussi échouer plus souvent selon la carnation, le port de lunettes ou d'un couvre-chef ; ces écarts **n'ont pas été mesurés** ici.

C'est pourquoi l'outil ne rend aucun verdict : il ne fournit que des passages horodatés **à visionner par un humain**, qui décide seul (l'interface le rappelle sous chaque rapport). Il ne doit pas servir à sanctionner automatiquement, ni à classer des candidats selon leur nombre de signaux.

### Vie privée

- **Pas de reconnaissance faciale** : le système localise des visages, il ne cherche pas à savoir à qui ils appartiennent ; il ne fait pas non plus d'analyse des émotions.
- **Dans le navigateur** : la vidéo ne quitte pas l'appareil.
- **Avec le serveur, aucune conservation** : la vidéo est écrite dans un dossier temporaire du serveur puis supprimée dès la fin de l'analyse ; le rapport ne contient que des horodatages et des compteurs, ni image ni coordonnées de visage.
- **Aucun service tiers** : l'analyse tourne dans le navigateur, ou sur le serveur qui héberge l'API (seul le modèle YuNet est téléchargé, une fois).
- **Cadre légal** : filmer des candidats est un traitement de données personnelles (RGPD : base légale, information des candidats, proportionnalité, droit à une intervention humaine face à une décision automatisée). Dans l'Union européenne, le règlement sur l'IA (AI Act) classe les systèmes destinés à détecter les comportements interdits des étudiants pendant les examens parmi les systèmes **à haut risque** (annexe III). Ce dépôt est un démonstrateur pédagogique ; un déploiement réel exigerait ces garanties, une évaluation sur données réelles et une mesure des biais.

## Tests

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest                              # 39 tests : règles, segments, lecture vidéo, API, démo, évaluation
ruff check . && ruff format --check .         # lint et formatage

cd ../frontend
npm test                                      # 36 tests (Vitest) : décodage YuNet, règles, frise, décisions, textes des deux langues
npm run build && npm run test:browser         # 8 contrôles dans Chrome : analyse hors ligne, webcam, erreurs, clavier, version anglaise
```

Les tests unitaires (règles par image, regroupement en segments, structure du rapport) utilisent un détecteur factice et tournent hors ligne. Les tests de bout en bout (détecteur YuNet réel, vidéo synthétique, API `POST /api/video/analyze`, régénération de la démo) téléchargent le modèle au premier lancement ; sans réseau, ils sont ignorés plutôt qu'en échec (sauf en intégration continue, où l'absence du modèle est une erreur).

L'intégration continue ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) lance le lint et les tests du backend sous Python 3.12 et 3.13, puis les tests, le build et les contrôles dans Chrome du frontend, à chaque push et pull request.

## Structure

```
backend/
├── main.py                    # application FastAPI (CORS, routes, téléchargement du modèle)
├── routes/video.py            # POST /api/video/analyze
├── services/
│   ├── face_detector.py       # YuNet : téléchargement vérifié, détection, repères
│   └── video_analysis.py      # échantillonnage, règles, segments, annotation
├── demo/                      # vidéo synthétique, évaluations, GIF, fichiers de la démo en ligne
└── tests/                     # pytest : règles, segments, pipeline, API, démo
frontend/
├── public/demo/               # vidéo d'exemple générée par IA (WebM) et rapport du backend (replay.json)
├── scripts/fetch-model.mjs    # téléchargement vérifié de YuNet avant le build
├── src/engine/                # analyse dans le navigateur : lecture, YuNet, règles, webcam
├── src/components/            # React : lecteur, frise, passages, méthode
├── src/lib/texts.js           # textes de l'interface, en français et en anglais
├── en/index.html              # page anglaise (titre, description, image de partage)
└── e2e/                       # contrôles dans Chrome et écart avec OpenCV
docs/
├── ecart_navigateur.json      # écart entre le navigateur et OpenCV (npm run test:browser)
├── demo.gif                   # GIF du README (python -m demo.make_gif)
└── evaluation_pointing04.json # rapport de python -m demo.evaluate_head_pose
```

## Technologies

`Python` · `FastAPI` · `OpenCV` (YuNet, ONNX) · `NumPy` · `React` · `Vite` · `ONNX Runtime Web` · `WebCodecs`

## Licence

Code sous licence [MIT](LICENSE). Le modèle YuNet, téléchargé à l'exécution et non redistribué ici, est lui aussi sous licence MIT ([opencv/opencv_zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet)).

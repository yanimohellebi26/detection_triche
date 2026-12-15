import { useState } from 'react';
import ReplayDemo from '../components/ReplayDemo';
import VideoUpload from '../components/VideoUpload';
import { REPO_URL } from '../lib/links';

const TABS = [
  { id: 'demo', label: 'Exemple rejoué', Panel: ReplayDemo },
  { id: 'upload', label: 'Analyser une vidéo', Panel: VideoUpload },
];

export default function Home() {
  const [tab, setTab] = useState('demo');

  return (
    <main className="page">
      <header className="header">
        <h1>Détection de triche — aide à la surveillance</h1>
        <p className="lead">
          L'outil analyse la vidéo d'un examen et liste les passages à faire vérifier par un
          surveillant : candidat absent du champ, plusieurs visages, visage très proche de la
          caméra, tête tournée. Il ne rend aucun verdict : un humain visionne et décide.
        </p>
      </header>

      <div className="tabs" role="tablist" aria-label="Mode">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {TABS.map(({ id, Panel }) => (
        <div
          key={id}
          id={`panel-${id}`}
          role="tabpanel"
          aria-labelledby={`tab-${id}`}
          hidden={tab !== id}
        >
          <Panel />
        </div>
      ))}

      <footer className="footer">
        Python · FastAPI · OpenCV (YuNet) · React —{' '}
        <a href={REPO_URL}>code source</a> ·{' '}
        <a href={`${REPO_URL}#limites-et-éthique`}>limites et éthique</a> · licence MIT
      </footer>
    </main>
  );
}

import { useEffect, useState } from 'react';
import { loadReplay } from '../services/api';
import { EVENT_LABELS, formatTime } from '../lib/report';
import ReportView from './ReportView';

export default function ReplayDemo() {
  const [replay, setReplay] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    loadReplay()
      .then((data) => !cancelled && setReplay(data))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p className="error">Impossible de charger l'exemple : {error}</p>;
  if (!replay) return <p className="muted">Chargement de l'exemple…</p>;

  return (
    <section>
      <p className="intro">
        Vidéo synthétique de 24 s, sans personne réelle : le « candidat » est un visage dessiné,
        avec un scénario connu. Le rapport affiché est celui que le backend a réellement renvoyé
        pour cette vidéo ; il est rejoué ici, sans serveur. Lancez la lecture ou cliquez sur un
        passage.
      </p>
      <ReportView videoUrl={replay.videoUrl} report={replay.report} frames={replay.frames} />
      <details className="truth">
        <summary>Scénario prévu dans la vidéo, pour comparer</summary>
        <ul>
          {replay.ground_truth.map((seg) => (
            <li key={`${seg.type}-${seg.start_s}`}>
              {formatTime(seg.start_s)} → {formatTime(seg.end_s)} : {EVENT_LABELS[seg.type]}
            </li>
          ))}
        </ul>
        <p>
          Résultat parfait parce que la vidéo est dessinée pour le détecteur : c'est un test de
          non-régression de la chaîne, pas une mesure en conditions réelles (aucune n'a été faite).
        </p>
      </details>
    </section>
  );
}

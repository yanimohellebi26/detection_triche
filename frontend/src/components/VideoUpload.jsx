import { useEffect, useState } from 'react';
import { analyzeVideo, hasApi } from '../services/api';
import { REPO_URL } from '../lib/links';
import ReportView from './ReportView';

function NoServer() {
  return (
    <div className="notice">
      <p>
        <strong>Cette démo en ligne n'héberge pas le serveur d'analyse.</strong> Aucune vidéo ne
        peut donc y être envoyée : l'onglet « Exemple rejoué » montre le rapport que le backend a
        réellement produit sur une vidéo synthétique.
      </p>
      <p>
        Pour analyser vos propres vidéos, lancez le backend (FastAPI + OpenCV, sur CPU, sans clé
        d'API) et ce frontend en local : voir le{' '}
        <a href={`${REPO_URL}#démarrage-rapide`}>démarrage rapide du README</a>. La vidéo est
        supprimée du serveur dès la fin de l'analyse.
      </p>
    </div>
  );
}

export default function VideoUpload() {
  const [file, setFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!hasApi) return <NoServer />;

  const handleFile = (e) => {
    setFile(e.target.files[0] ?? null);
    setReport(null);
    setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      setReport(await analyzeVideo(file));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section>
      <form className="upload" onSubmit={handleSubmit}>
        <input type="file" accept="video/*" onChange={handleFile} />
        <button type="submit" disabled={!file || loading}>
          {loading ? 'Analyse en cours…' : 'Analyser'}
        </button>
      </form>

      {error && <p className="error">{error}</p>}

      {videoUrl && report && <ReportView key={videoUrl} videoUrl={videoUrl} report={report} />}
      {videoUrl && !report && (
        <div className="workspace">
          <div className="stage">
            <video src={videoUrl} controls muted playsInline />
          </div>
        </div>
      )}
    </section>
  );
}

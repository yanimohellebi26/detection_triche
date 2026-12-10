import { useEffect, useRef, useState } from 'react';
import { analyzeVideo } from '../services/api';

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = (seconds % 60).toFixed(1).padStart(4, '0');
  return `${m}:${s}`;
}

export default function VideoUpload() {
  const [file, setFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const videoRef = useRef(null);

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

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

  const seek = (seconds) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = seconds;
    videoRef.current.play();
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

      <div className="workspace">
        {videoUrl && <video ref={videoRef} src={videoUrl} controls className="preview" />}

        {report && (
          <div className="report">
            <dl className="stats">
              <div>
                <dt>Durée</dt>
                <dd>{report.video.duration_s} s</dd>
              </div>
              <div>
                <dt>Images analysées</dt>
                <dd>{report.analyzed_frames}</dd>
              </div>
              <div>
                <dt>Passages à revoir</dt>
                <dd>{report.events.length}</dd>
              </div>
            </dl>

            {report.events.length === 0 ? (
              <p>Aucun passage signalé.</p>
            ) : (
              <ol className="events">
                {report.events.map((ev) => (
                  <li key={`${ev.type}-${ev.start_s}`}>
                    <button type="button" onClick={() => seek(ev.start_s)}>
                      {formatTime(ev.start_s)} → {formatTime(ev.end_s)}
                    </button>
                    <span className={`tag tag-${ev.type}`}>{ev.label}</span>
                  </li>
                ))}
              </ol>
            )}
            <p className="note">
              Ces signaux indiquent des passages à vérifier par un surveillant ; ils ne prouvent
              pas une triche.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

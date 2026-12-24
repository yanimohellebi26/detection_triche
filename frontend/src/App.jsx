import { useRef, useState } from 'react';
import Method from './components/Method';
import Passages from './components/Passages';
import Ruler from './components/Ruler';
import { Camera, LiveAnalysis, Player } from './components/Stage';
import { useMinutes, usePlayer, useRecording } from './hooks';
import { EMPTY_MINUTES, setDecision, summarize } from './lib/minutes';
import { formatTime, frameAt } from './lib/report';
import { API_URL, hasApi } from './services/api';

const WAITING = {
  loading: "Chargement de l'exemple…",
  engine: 'Chargement du détecteur (environ 4 Mo, une seule fois)…',
  uploading: 'Analyse par le serveur…',
  analysing: 'Analyse en cours…',
  saving: "Préparation de l'enregistrement…",
};

function Field({ number, label, value, onChange, children }) {
  const Tag = onChange ? 'label' : 'div';
  return (
    <Tag className="field">
      <span className="field-label">
        <b>{number}</b> {label}
      </span>
      {onChange ? (
        <input
          type="text"
          value={value}
          maxLength={80}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <span className="field-value">{children}</span>
      )}
    </Tag>
  );
}

export default function App() {
  const recording = useRecording();
  const { phase, source, report, frames, live, error, stream } = recording;
  const [minutes, setMinutes] = useMinutes(source?.key ?? null);
  const player = usePlayer();
  const fileRef = useRef(null);
  const [showFaces, setShowFaces] = useState(true);
  const [onServer, setOnServer] = useState(false);

  const ready = phase === 'ready';
  const events = report?.events ?? live?.events ?? [];
  const duration = report?.video.duration_s ?? live?.duration ?? 0;
  const time = live ? live.frame.t : player.time;
  const frame = ready && frames && showFaces ? frameAt(frames, player.time) : null;
  const count = report?.analyzed_frames ?? live?.count;
  const setField = (name) => (value) => setMinutes((m) => ({ ...m, [name]: value }));
  const isExample = source?.kind === 'example';

  const pickFile = (e) => {
    const [file] = e.target.files;
    e.target.value = ''; // pour pouvoir rouvrir le même fichier
    if (file) recording.analyseFile(file, { onServer });
  };

  return (
    <main className="sheet" data-phase={phase}>
      <header className="head">
        <div>
          <h1>Procès-verbal de surveillance</h1>
          <p>
            L'outil relève des passages dans une vidéo d'examen, un surveillant les visionne et
            décide.
          </p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="button button-main"
            onClick={() => fileRef.current.click()}
          >
            Ouvrir une vidéo
          </button>
          <button type="button" className="button" onClick={recording.startWebcam}>
            Utiliser la webcam
          </button>
          {!isExample && phase !== 'error' && phase !== 'loading' && (
            <button type="button" className="button" onClick={recording.showExample}>
              Revenir à l'exemple
            </button>
          )}
          <button
            type="button"
            className="button"
            onClick={() => window.print()}
            disabled={!ready}
          >
            Imprimer
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="video/*,.mkv"
            className="hidden"
            tabIndex={-1}
            aria-label="Fichier vidéo"
            onChange={pickFile}
          />
          <p className="privacy">
            {hasApi && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={onServer}
                  onChange={(e) => setOnServer(e.target.checked)}
                />
                Envoyer la vidéo à {API_URL}
              </label>
            )}
            {!onServer && 'La vidéo est analysée sur cet appareil et ne le quitte pas.'}
          </p>
        </div>
      </header>

      <div className="fields">
        <Field number={1} label="Épreuve" value={minutes.exam} onChange={setField('exam')} />
        <Field
          number={2}
          label="Candidat ou place"
          value={minutes.candidate}
          onChange={setField('candidate')}
        />
        <Field
          number={3}
          label="Surveillant"
          value={minutes.proctor}
          onChange={setField('proctor')}
        />
        <Field number={4} label="Enregistrement">
          {source ? source.name : ''}
          {duration > 0 && `, ${formatTime(duration)}`}
        </Field>
        <Field number={5} label="Images analysées">
          {count ? `${count}, ${source.origin === 'server' ? 'par le serveur' : 'dans ce navigateur'}` : ''}
        </Field>
      </div>

      <div className="desk">
        {phase === 'recording' || phase === 'saving' ? (
          <Camera stream={stream} onStop={recording.stopWebcam} stopping={phase === 'saving'} />
        ) : live ? (
          <LiveAnalysis live={live} />
        ) : ready ? (
          <Player
            key={source.url}
            url={source.url}
            playerRef={player.ref}
            frame={frame}
            video={report.video}
            onToggle={player.toggle}
          />
        ) : (
          <div className="stage stage-empty">
            <p>{WAITING[phase] ?? 'Aucune vidéo à afficher.'}</p>
          </div>
        )}

        <section className="found" aria-labelledby="found-title">
          <h2 id="found-title">
            <b>6</b> Passages relevés
          </h2>
          {phase === 'error' && (
            <div className="problem" role="alert">
              <p>{error}</p>
              <button type="button" className="button" onClick={recording.showExample}>
                Revenir à l'exemple
              </button>
            </div>
          )}
          {phase === 'recording' && (
            <p className="hint">
              Quittez le champ, tournez la tête ou approchez-vous pendant au moins une seconde,
              puis arrêtez l'enregistrement. La vidéo reste dans la mémoire de cet onglet et
              disparaît quand vous le fermez.
            </p>
          )}
          {ready && events.length === 0 && (
            <p className="hint">
              Aucun signal n'a duré une seconde. Cela ne garantit pas que l'épreuve s'est bien
              passée : l'outil ne voit que les visages.
            </p>
          )}
          {events.length > 0 && (
            <Passages
              events={events}
              decisions={minutes.decisions}
              time={time}
              disabled={!ready}
              onSeek={player.seek}
              onDecide={(id, change) => setMinutes((m) => setDecision(m, id, change))}
            />
          )}
          {events.length === 0 && WAITING[phase] && <p className="hint">{WAITING[phase]}</p>}
        </section>
      </div>

      <section className="timeline" aria-label="Frise de l'enregistrement">
        <div className="transport">
          {live ? (
            <progress value={time} max={duration} aria-label="Avancement de l'analyse" />
          ) : (
            <button
              type="button"
              className="button button-play"
              onClick={player.toggle}
              disabled={!ready}
            >
              {player.playing ? 'Pause' : 'Lire'}
            </button>
          )}
          {duration > 0 && (
            <span className="position">
              {formatTime(time)} sur {formatTime(duration)}
            </span>
          )}
          {ready && frames && (
            <label className="check">
              <input
                type="checkbox"
                checked={showFaces}
                onChange={(e) => setShowFaces(e.target.checked)}
              />
              Visages détectés
            </label>
          )}
          {ready && isExample && (
            <span className="origin">
              {source.origin === 'server'
                ? 'Personnes générées par IA, rapport enregistré par le serveur du projet.'
                : 'Personnes générées par IA, analyse faite à l’instant par ce navigateur.'}{' '}
              <button
                type="button"
                className="link"
                onClick={() => recording.analyseExample(source)}
              >
                Refaire l'analyse ici
              </button>
            </span>
          )}
        </div>
        {duration > 0 ? (
          <Ruler
            duration={duration}
            events={events}
            decisions={minutes.decisions}
            time={time}
            onSeek={player.seek}
            disabled={!ready}
          />
        ) : (
          <div className="ruler ruler-empty" />
        )}
      </section>

      <section className="conclusion" aria-labelledby="conclusion-title">
        <h2 id="conclusion-title">
          <b>7</b> Conclusion du surveillant
        </h2>
        <div>
          <p className="summary" role="status">
            {ready ? summarize(events, minutes.decisions) : ''}
          </p>
          <p>Un passage relevé est à vérifier. Il ne prouve pas une triche.</p>
          <p className="kept">
            {source?.kind === 'webcam'
              ? 'Ces notes disparaissent quand vous fermez l’onglet.'
              : 'Vos décisions sont gardées dans ce navigateur.'}{' '}
            <button type="button" className="link" onClick={() => setMinutes(EMPTY_MINUTES)}>
              Tout effacer
            </button>
          </p>
        </div>
        <label className="observations">
          Observations
          <textarea
            rows={3}
            value={minutes.observations}
            onChange={(e) => setField('observations')(e.target.value)}
          />
        </label>
        <p className="signature">
          Dressé le {new Date().toLocaleDateString('fr-FR', { dateStyle: 'long' })}. Signature du
          surveillant :
        </p>
      </section>

      <Method />
    </main>
  );
}

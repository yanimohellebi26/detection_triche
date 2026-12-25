import { useRef, useState } from 'react';
import Method from './components/Method';
import Passages from './components/Passages';
import Ruler from './components/Ruler';
import { Camera, LiveAnalysis, Player } from './components/Stage';
import { useMinutes, usePlayer, useRecording } from './hooks';
import { LanguageLink, useLanguage } from './lib/language';
import { EMPTY_MINUTES, countVerdicts, setDecision } from './lib/minutes';
import { frameAt } from './lib/report';
import { errorText } from './lib/texts';
import { API_URL, hasApi } from './services/api';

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
  const { t } = useLanguage();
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
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="button button-main"
            onClick={() => fileRef.current.click()}
          >
            {t.openVideo}
          </button>
          <button type="button" className="button" onClick={recording.startWebcam}>
            {t.useWebcam}
          </button>
          {!isExample && phase !== 'error' && phase !== 'loading' && (
            <button type="button" className="button" onClick={recording.showExample}>
              {t.backToExample}
            </button>
          )}
          <button
            type="button"
            className="button"
            onClick={() => window.print()}
            disabled={!ready}
          >
            {t.print}
          </button>
          <LanguageLink />
          <input
            ref={fileRef}
            type="file"
            accept="video/*,.mkv"
            className="hidden"
            tabIndex={-1}
            aria-label={t.videoFile}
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
                {t.sendTo(API_URL)}
              </label>
            )}
            {!onServer && t.privacy}
          </p>
        </div>
      </header>

      <div className="fields">
        <Field number={1} label={t.exam} value={minutes.exam} onChange={setField('exam')} />
        <Field
          number={2}
          label={t.candidate}
          value={minutes.candidate}
          onChange={setField('candidate')}
        />
        <Field
          number={3}
          label={t.proctor}
          value={minutes.proctor}
          onChange={setField('proctor')}
        />
        <Field number={4} label={t.recording}>
          {source ? (source.name ?? t.sources[source.kind]) : ''}
          {duration > 0 && `, ${t.time(duration)}`}
        </Field>
        <Field number={5} label={t.framesAnalysed}>
          {count ? t.framesBy[source.origin](count) : ''}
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
            <p>{t.waiting[phase] ?? t.noVideo}</p>
          </div>
        )}

        <section className="found" aria-labelledby="found-title">
          <h2 id="found-title">
            <b>6</b> {t.passages}
          </h2>
          {phase === 'error' && (
            <div className="problem" role="alert">
              <p>{errorText(t, error)}</p>
              <button type="button" className="button" onClick={recording.showExample}>
                {t.backToExample}
              </button>
            </div>
          )}
          {phase === 'recording' && <p className="hint">{t.recordingHint}</p>}
          {ready && events.length === 0 && <p className="hint">{t.nothingFound}</p>}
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
          {events.length === 0 && t.waiting[phase] && <p className="hint">{t.waiting[phase]}</p>}
        </section>
      </div>

      <section className="timeline" aria-label={t.timeline}>
        <div className="transport">
          {live ? (
            <progress value={time} max={duration} aria-label={t.progress} />
          ) : (
            <button
              type="button"
              className="button button-play"
              onClick={player.toggle}
              disabled={!ready}
            >
              {player.playing ? t.pause : t.play}
            </button>
          )}
          {duration > 0 && (
            <span className="position">{t.position(t.time(time), t.time(duration))}</span>
          )}
          {ready && frames && (
            <label className="check">
              <input
                type="checkbox"
                checked={showFaces}
                onChange={(e) => setShowFaces(e.target.checked)}
              />
              {t.showFaces}
            </label>
          )}
          {ready && isExample && (
            <span className="origin">
              {t.exampleBy[source.origin]}{' '}
              <button
                type="button"
                className="link"
                onClick={() => recording.analyseExample(source)}
              >
                {t.analyseHere}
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
          <b>7</b> {t.conclusion}
        </h2>
        <div>
          <p className="summary" role="status">
            {ready ? t.summary(countVerdicts(events, minutes.decisions)) : ''}
          </p>
          <p>{t.notProof}</p>
          <p className="kept">
            {source?.kind === 'webcam' ? t.notesLost : t.notesKept}{' '}
            <button type="button" className="link" onClick={() => setMinutes(EMPTY_MINUTES)}>
              {t.eraseAll}
            </button>
          </p>
        </div>
        <label className="observations">
          {t.observations}
          <textarea
            rows={3}
            value={minutes.observations}
            onChange={(e) => setField('observations')(e.target.value)}
          />
        </label>
        <p className="signature">{t.signature(t.date(new Date()))}</p>
      </section>

      <Method />
    </main>
  );
}

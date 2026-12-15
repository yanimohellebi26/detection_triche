import { useEffect, useRef, useState } from 'react';
import { SHORT_LABELS, eventLanes, formatTime, frameAt, isActive } from '../lib/report';

// Position de lecture, rafraîchie à chaque image pendant la lecture.
function useVideoTime(videoRef) {
  const [time, setTime] = useState(0);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    let raf = 0;
    const update = () => setTime(video.currentTime);
    const tick = () => {
      update();
      if (!video.paused && !video.ended) raf = requestAnimationFrame(tick);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const events = ['seeked', 'timeupdate', 'loadedmetadata', 'pause'];
    video.addEventListener('play', start);
    events.forEach((name) => video.addEventListener(name, update));
    return () => {
      cancelAnimationFrame(raf);
      video.removeEventListener('play', start);
      events.forEach((name) => video.removeEventListener(name, update));
    };
  }, [videoRef]);
  return time;
}

function Overlay({ frame, width, height }) {
  const flagged = frame.events.length > 0;
  return (
    <svg className="overlay" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {frame.faces.map((face, i) => {
        const [x, y, w, h] = face.box;
        return (
          <g key={i} className={flagged ? 'face face-flagged' : 'face'}>
            <rect x={x} y={y} width={w} height={h} rx="4" />
            {face.landmarks.map(([lx, ly], j) => (
              <circle key={j} cx={lx} cy={ly} r="2.5" />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function FrameBadge({ frame }) {
  const flagged = frame.events.length > 0;
  const text = flagged ? frame.events.map((e) => SHORT_LABELS[e]).join(' · ') : 'Rien à signaler';
  return (
    <div className={flagged ? 'badge badge-flagged' : 'badge'}>
      <span className="badge-time">{formatTime(frame.t)}</span> {text}
    </div>
  );
}

function Timeline({ duration, events, time, onSeek }) {
  const pct = (seconds) => `${Math.min(100, (seconds / duration) * 100)}%`;
  return (
    <div className="timeline" aria-label="Frise des passages signalés">
      {eventLanes(events).map((lane) => (
        <div className="lane" key={lane.type}>
          <span className="lane-label">{lane.label}</span>
          <div className="track">
            {lane.events.map((ev) => (
              <button
                key={ev.start_s}
                type="button"
                className={`segment segment-${ev.type}`}
                style={{ left: pct(ev.start_s), width: pct(ev.duration_s) }}
                onClick={() => onSeek(ev.start_s)}
                title={`${ev.label} : ${formatTime(ev.start_s)} → ${formatTime(ev.end_s)}`}
                aria-label={`${ev.label}, de ${formatTime(ev.start_s)} à ${formatTime(ev.end_s)}`}
              />
            ))}
            <div className="playhead" style={{ left: pct(time) }} />
          </div>
        </div>
      ))}
      <div className="axis">
        <span>0:00</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  );
}

export default function ReportView({ videoUrl, report, frames = null }) {
  const videoRef = useRef(null);
  const time = useVideoTime(videoRef);
  const [showDetections, setShowDetections] = useState(true);
  const { width, height, duration_s: duration } = report.video;
  const frame = frames ? frameAt(frames, time) : null;

  const seek = (seconds) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = seconds;
    video.play().catch(() => {});
  };

  return (
    <div className="workspace">
      <div className="player">
        <div className="stage">
          <video ref={videoRef} src={videoUrl} controls muted playsInline preload="auto" />
          {frame && showDetections && (
            <>
              <Overlay frame={frame} width={width} height={height} />
              <FrameBadge frame={frame} />
            </>
          )}
        </div>
        {report.events.length > 0 && (
          <Timeline duration={duration} events={report.events} time={time} onSeek={seek} />
        )}
        {frames && (
          <label className="toggle">
            <input
              type="checkbox"
              checked={showDetections}
              onChange={(e) => setShowDetections(e.target.checked)}
            />
            Afficher les visages détectés (YuNet, 5 images/s)
          </label>
        )}
      </div>

      <div className="report">
        <dl className="stats">
          <div>
            <dt>Durée</dt>
            <dd>{duration} s</dd>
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
              <li
                key={`${ev.type}-${ev.start_s}`}
                className={isActive(ev, time) ? 'active' : undefined}
              >
                <button type="button" onClick={() => seek(ev.start_s)}>
                  {formatTime(ev.start_s)} → {formatTime(ev.end_s)}
                </button>
                <span className={`tag tag-${ev.type}`}>{ev.label}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="note">
          Ces signaux indiquent des passages à vérifier par un surveillant ; ils ne prouvent pas
          une triche.
        </p>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { lookAt } from '../engine/client';
import { MAX_RECORDING_S } from '../engine/webcam';
import { useLanguage } from '../lib/language';

function Faces({ frame, width, height }) {
  const flagged = frame.events.length > 0;
  return (
    <svg
      className={flagged ? 'faces faces-flagged' : 'faces'}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      {frame.faces.map((face, i) => {
        const [x, y, w, h] = face.box;
        return (
          <g key={i}>
            <rect className="face-edge" x={x} y={y} width={w} height={h} />
            <rect className="face-line" x={x} y={y} width={w} height={h} />
            {face.landmarks.map(([lx, ly], j) => (
              <circle key={j} cx={lx} cy={ly} r={Math.max(2, width / 220)} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function FrameLabel({ frame }) {
  const { t } = useLanguage();
  const text = frame.events.length
    ? frame.events.map((e) => t.shortEvents[e]).join(', ')
    : t.nothingInFrame;
  return <p className="frame-label">{text}</p>;
}

export function Player({ url, playerRef, frame, video, onToggle }) {
  return (
    <div className="stage">
      <video ref={playerRef} src={url} muted playsInline preload="auto" onClick={onToggle} />
      {frame && <Faces frame={frame} width={video.width} height={video.height} />}
      {frame && <FrameLabel frame={frame} />}
    </div>
  );
}

export function LiveAnalysis({ live }) {
  const canvasRef = useRef(null);
  const { image, frame, width, height } = live;
  useEffect(() => {
    const canvas = canvasRef.current;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
  }, [image]);
  return (
    <div className="stage">
      <canvas ref={canvasRef} />
      <Faces frame={frame} width={width} height={height} />
      <FrameLabel frame={frame} />
    </div>
  );
}

export function Camera({ stream, onStop, stopping }) {
  const { t } = useLanguage();
  const videoRef = useRef(null);
  const [frame, setFrame] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const stopRef = useRef(onStop);
  stopRef.current = onStop;

  useEffect(() => {
    const video = videoRef.current;
    video.srcObject = stream;
    video.play().catch(() => {});
    const startedAt = performance.now();
    let busy = false;
    let over = false;
    const timer = setInterval(async () => {
      const seconds = (performance.now() - startedAt) / 1000;
      setElapsed(seconds);
      if (seconds >= MAX_RECORDING_S) {
        clearInterval(timer);
        stopRef.current();
        return;
      }
      if (busy || !video.videoWidth) return;
      busy = true;
      try {
        const result = await lookAt(await createImageBitmap(video));
        if (!over) setFrame(result);
      } catch {
        // Image perdue : la suivante arrive dans 0,2 s, et l'analyse finale relit tout.
      } finally {
        busy = false;
      }
    }, 200);
    return () => {
      over = true;
      clearInterval(timer);
      video.srcObject = null;
    };
  }, [stream]);

  return (
    <div className="stage">
      <video ref={videoRef} muted playsInline />
      {frame && <Faces frame={frame} width={frame.width} height={frame.height} />}
      {frame && <FrameLabel frame={frame} />}
      <div className="recording">
        <span className="recording-time">
          {t.position(t.time(elapsed), t.time(MAX_RECORDING_S))}
        </span>
        <button type="button" className="button button-main" onClick={onStop} disabled={stopping}>
          {t.stopAndAnalyse}
        </button>
      </div>
    </div>
  );
}

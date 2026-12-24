import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeBlob, cancelAnalysis, prepareEngine } from './engine/client';
import { SETTINGS, buildSegments } from './engine/rules';
import { closeCamera, openCamera, record } from './engine/webcam';
import { EMPTY_MINUTES, fileKey, loadMinutes, saveMinutes } from './lib/minutes';
import { analyzeVideo, loadReplay } from './services/api';

const BLANK = { report: null, frames: null, live: null, error: null, stream: null };

/**
 * L'enregistrement affiché et l'état de son analyse.
 * phase : loading | ready | engine | analysing | uploading | recording | saving | error
 */
export function useRecording() {
  const [state, setState] = useState({ ...BLANK, phase: 'loading', source: null });
  const recorder = useRef(null);
  const ticket = useRef(0); // seule la dernière demande peut modifier l'écran

  const begin = useCallback((next) => {
    ticket.current += 1;
    const mine = ticket.current;
    cancelAnalysis();
    if (recorder.current) {
      closeCamera(recorder.current.stream);
      recorder.current.stop().catch(() => {});
      recorder.current = null;
    }
    setState((previous) => {
      if (previous.source?.owned && previous.source.url !== next.source?.url) {
        URL.revokeObjectURL(previous.source.url);
      }
      return { ...BLANK, ...next };
    });
    return (change) => mine === ticket.current && setState((s) => ({ ...s, ...change }));
  }, []);

  const showExample = useCallback(async () => {
    const update = begin({ phase: 'loading', source: null });
    try {
      const replay = await loadReplay();
      update({
        phase: 'ready',
        report: replay.report,
        frames: replay.frames,
        source: {
          kind: 'example',
          key: 'exemple',
          name: 'Exemple généré par IA',
          url: replay.videoUrl,
          origin: 'server',
        },
      });
    } catch (error) {
      update({ phase: 'error', error: `L'exemple n'a pas pu être chargé (${error.message}).` });
    }
  }, [begin]);

  const analyse = useCallback(
    async (source, getBlob, { onServer = false } = {}) => {
      const update = begin({ phase: onServer ? 'uploading' : 'engine', source });
      const seen = [];
      let scheduled = 0;
      let last = null;
      const flush = () => {
        scheduled = 0;
        const { image, frame, width, height, duration } = last;
        update({
          phase: 'analysing',
          live: {
            image,
            frame,
            width,
            height,
            duration,
            count: seen.length,
            events: buildSegments(seen, 1 / SETTINGS.analysis_fps),
          },
        });
      };
      try {
        if (onServer) {
          update({ phase: 'ready', report: await analyzeVideo(await getBlob()) });
          return;
        }
        await prepareEngine();
        const { report, frames } = await analyzeBlob(await getBlob(), (message) => {
          seen.push(message.frame);
          last = message;
          scheduled ||= requestAnimationFrame(flush);
        });
        cancelAnimationFrame(scheduled);
        update({ phase: 'ready', report, frames, live: null });
      } catch (error) {
        cancelAnimationFrame(scheduled);
        if (error.code !== 'cancelled') {
          update({ phase: 'error', error: error.message, live: null });
        }
      }
    },
    [begin],
  );

  const analyseFile = useCallback(
    (file, options) => {
      const source = {
        kind: 'file',
        key: fileKey(file),
        name: file.name,
        url: URL.createObjectURL(file),
        owned: true,
        origin: options?.onServer ? 'server' : 'browser',
      };
      return analyse(source, async () => file, options);
    },
    [analyse],
  );

  const analyseExample = useCallback(
    (source) =>
      analyse({ ...source, origin: 'browser' }, async () => (await fetch(source.url)).blob()),
    [analyse],
  );

  const startWebcam = useCallback(async () => {
    const update = begin({ phase: 'engine', source: { kind: 'webcam', name: 'Webcam' } });
    const mine = ticket.current;
    try {
      const [stream] = await Promise.all([openCamera(), prepareEngine()]);
      if (mine !== ticket.current) {
        closeCamera(stream);
        return;
      }
      recorder.current = { stream, ...record(stream) };
      update({ phase: 'recording', stream });
    } catch (error) {
      update({ phase: 'error', error: error.message });
    }
  }, [begin]);

  const stopWebcam = useCallback(async () => {
    const current = recorder.current;
    if (!current) return;
    recorder.current = null;
    setState((s) => ({ ...s, phase: 'saving' }));
    const mine = ticket.current;
    const blob = await current.stop();
    closeCamera(current.stream);
    if (mine !== ticket.current) return;
    const url = URL.createObjectURL(blob);
    const source = { kind: 'webcam', name: 'Webcam', url, owned: true, origin: 'browser' };
    analyse({ ...source, key: null }, async () => blob);
  }, [analyse]);

  useEffect(() => {
    showExample();
  }, [showExample]);

  return { ...state, showExample, analyseFile, analyseExample, startWebcam, stopWebcam };
}

/** Procès-verbal lié à un enregistrement, gardé dans le navigateur. */
export function useMinutes(key) {
  const [minutes, setMinutes] = useState(EMPTY_MINUTES);
  useEffect(() => setMinutes(loadMinutes(key)), [key]);
  const change = useCallback(
    (update) =>
      setMinutes((previous) => {
        const next = typeof update === 'function' ? update(previous) : update;
        saveMinutes(key, next);
        return next;
      }),
    [key],
  );
  return [minutes, change];
}

/** Position de lecture, suivie image par image, et commandes du lecteur. */
export function usePlayer() {
  const [video, setVideo] = useState(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setTime(0);
    setPlaying(false);
    if (!video) return undefined;
    let raf = 0;
    const update = () => setTime(video.currentTime);
    const tick = () => {
      update();
      if (!video.paused && !video.ended) raf = requestAnimationFrame(tick);
    };
    const start = () => {
      setPlaying(true);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      setPlaying(false);
      update();
    };
    const listeners = {
      play: start,
      pause: stop,
      ended: stop,
      seeked: update,
      loadedmetadata: update,
    };
    for (const [name, listener] of Object.entries(listeners)) {
      video.addEventListener(name, listener);
    }
    return () => {
      cancelAnimationFrame(raf);
      for (const [name, listener] of Object.entries(listeners)) {
        video.removeEventListener(name, listener);
      }
    };
  }, [video]);

  const seek = (seconds, { play = false } = {}) => {
    if (!video) return;
    video.currentTime = seconds;
    setTime(seconds);
    if (play) video.play().catch(() => {});
  };
  const toggle = () => {
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  };
  return { ref: setVideo, time, playing, seek, toggle };
}

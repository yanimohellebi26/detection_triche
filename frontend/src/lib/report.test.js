import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EVENT_TYPES, eventLanes, formatTime, frameAt, isActive } from './report';

const replay = JSON.parse(
  readFileSync(new URL('../../public/demo/replay.json', import.meta.url), 'utf-8'),
);

describe('formatTime', () => {
  it('affiche minutes et secondes au dixième', () => {
    expect(formatTime(0)).toBe('0:00.0');
    expect(formatTime(4)).toBe('0:04.0');
    expect(formatTime(75.25)).toBe('1:15.3');
  });
});

describe('eventLanes', () => {
  it('regroupe par type, dans l’ordre du backend, sans ligne vide', () => {
    const events = [
      { type: 'head_turned', start_s: 1 },
      { type: 'no_face', start_s: 5 },
      { type: 'head_turned', start_s: 9 },
    ];
    const lanes = eventLanes(events);
    expect(lanes.map((l) => l.type)).toEqual(['no_face', 'head_turned']);
    expect(lanes[1].events.map((e) => e.start_s)).toEqual([1, 9]);
  });
});

describe('isActive', () => {
  it('considère un segment comme [début, fin)', () => {
    const ev = { start_s: 4, end_s: 7 };
    expect(isActive(ev, 3.9)).toBe(false);
    expect(isActive(ev, 4)).toBe(true);
    expect(isActive(ev, 6.99)).toBe(true);
    expect(isActive(ev, 7)).toBe(false);
  });
});

describe('frameAt', () => {
  const frames = [{ t: 0 }, { t: 0.2 }, { t: 0.4 }];

  it('renvoie la dernière image analysée avant l’instant demandé', () => {
    expect(frameAt(frames, 0)).toBe(frames[0]);
    expect(frameAt(frames, 0.19)).toBe(frames[0]);
    expect(frameAt(frames, 0.2)).toBe(frames[1]);
    expect(frameAt(frames, 10)).toBe(frames[2]);
  });

  it('renvoie null avant la première image ou sans image', () => {
    expect(frameAt(frames, -1)).toBeNull();
    expect(frameAt([], 1)).toBeNull();
  });
});

describe('replay.json (exemple rejoué)', () => {
  const { report, frames, ground_truth: truth } = replay;

  it('contient une image par image analysée, dans l’ordre', () => {
    expect(frames).toHaveLength(report.analyzed_frames);
    expect(frames.map((f) => f.t)).toEqual([...frames.map((f) => f.t)].sort((a, b) => a - b));
  });

  it('a des signaux par image cohérents avec les compteurs du rapport', () => {
    for (const type of EVENT_TYPES) {
      const count = frames.filter((f) => f.events.includes(type)).length;
      expect(count).toBe(report.frame_counts[type]);
    }
    expect(frames.filter((f) => f.faces.length > 0)).toHaveLength(report.frames_with_face);
  });

  it('place chaque image signalée dans un passage du rapport', () => {
    for (const frame of frames) {
      for (const type of frame.events) {
        const covering = report.events.some((ev) => ev.type === type && isActive(ev, frame.t));
        expect(covering, `${type} à ${frame.t} s`).toBe(true);
      }
    }
  });

  it('retrouve le scénario prévu', () => {
    const found = report.events.map(({ type, start_s, end_s }) => ({ type, start_s, end_s }));
    expect(found).toEqual(truth);
  });
});

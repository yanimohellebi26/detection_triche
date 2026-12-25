import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EVENT_TYPES, formatTime, frameAt, isActive, rulerTicks, stackEvents } from './report';

const replay = JSON.parse(
  readFileSync(new URL('../../public/demo/replay.json', import.meta.url), 'utf-8'),
);

describe('formatTime', () => {
  it('affiche minutes et secondes au dixième', () => {
    expect(formatTime(0, ',')).toBe('0:00,0');
    expect(formatTime(4, ',')).toBe('0:04,0');
    expect(formatTime(59.96, '.')).toBe('1:00.0');
    expect(formatTime(75.25, ',')).toBe('1:15,3');
  });
});

describe('stackEvents', () => {
  it('ne change de ligne que si deux passages se chevauchent', () => {
    const events = [
      { start_s: 0, end_s: 3 },
      { start_s: 2, end_s: 5 },
      { start_s: 3, end_s: 4 },
    ];
    expect(stackEvents(events).map(({ row }) => row)).toEqual([0, 1, 0]);
  });
});

describe('rulerTicks', () => {
  it('gradue en secondes et chiffre un trait sur cinq', () => {
    const ticks = rulerTicks(24);
    expect(ticks).toHaveLength(25);
    expect(ticks.filter((tick) => tick.major).map((tick) => tick.t)).toEqual([0, 5, 10, 15, 20]);
  });

  it('chiffre chaque seconde d’une vidéo très courte', () => {
    expect(rulerTicks(2.7).filter((tick) => tick.major).map((tick) => tick.t)).toEqual([0, 1, 2]);
  });

  it('espace les chiffres sur une longue vidéo', () => {
    expect(rulerTicks(600).filter((tick) => tick.major)).toHaveLength(11);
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
    expect(report.events.map((e) => e.type)).toEqual(truth.map((e) => e.type));
    report.events.forEach((event, i) => {
      expect(Math.abs(event.start_s - truth[i].start_s)).toBeLessThanOrEqual(0.4);
      expect(Math.abs(event.end_s - truth[i].end_s)).toBeLessThanOrEqual(0.4);
    });
  });
});

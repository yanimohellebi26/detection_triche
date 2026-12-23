import { describe, expect, it } from 'vitest';
import {
  EMPTY_MINUTES,
  countVerdicts,
  loadMinutes,
  passageId,
  saveMinutes,
  setDecision,
  summarize,
} from './minutes';

const events = [
  { type: 'no_face', start_s: 4 },
  { type: 'head_turned', start_s: 10 },
  { type: 'multiple_faces', start_s: 15 },
];

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
    size: () => data.size,
  };
}

describe('décisions du surveillant', () => {
  it('garde la note quand la décision change', () => {
    const id = passageId(events[0]);
    let minutes = setDecision(EMPTY_MINUTES, id, { note: 'sortie autorisée' });
    minutes = setDecision(minutes, id, { verdict: 'clear' });
    expect(minutes.decisions[id]).toEqual({ verdict: 'clear', note: 'sortie autorisée' });
    expect(EMPTY_MINUTES.decisions).toEqual({});
  });

  it('résume le procès-verbal', () => {
    expect(summarize([], {})).toBe('Aucun passage relevé.');
    expect(summarize(events.slice(0, 1), {})).toBe('1 passage relevé : 1 sans décision.');
    let minutes = setDecision(EMPTY_MINUTES, passageId(events[0]), { verdict: 'clear' });
    minutes = setDecision(minutes, passageId(events[1]), { verdict: 'review' });
    expect(countVerdicts(events, minutes.decisions)).toEqual({ clear: 1, review: 1, open: 1 });
    expect(summarize(events, minutes.decisions)).toBe(
      '3 passages relevés : 1 à revoir, 1 sans rien à signaler, 1 sans décision.',
    );
  });
});

describe('conservation dans le navigateur', () => {
  it('retrouve puis efface les décisions d’un enregistrement', () => {
    const storage = memoryStorage();
    const minutes = setDecision(EMPTY_MINUTES, 'no_face@4', { verdict: 'review' });
    saveMinutes('video', minutes, storage);
    expect(loadMinutes('video', storage)).toEqual(minutes);
    expect(loadMinutes('autre', storage)).toEqual(EMPTY_MINUTES);
    saveMinutes('video', EMPTY_MINUTES, storage);
    expect(storage.size()).toBe(0);
  });

  it('ne garde rien pour la webcam et supporte un stockage bloqué', () => {
    const storage = memoryStorage();
    saveMinutes(null, setDecision(EMPTY_MINUTES, 'x', { note: 'a' }), storage);
    expect(storage.size()).toBe(0);
    const blocked = {
      getItem() {
        throw new Error('bloqué');
      },
    };
    expect(loadMinutes('video', blocked)).toEqual(EMPTY_MINUTES);
  });
});

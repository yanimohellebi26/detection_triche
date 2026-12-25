import { describe, expect, it } from 'vitest';
import { EVENT_TYPES } from './report';
import { TEXTS, errorText } from './texts';

/** Chemins et types de toutes les valeurs : 'errors.codec:function', 'title:string'… */
function shape(value, path = '') {
  if (value === null || typeof value !== 'object') return [`${path}:${typeof value}`];
  return Object.entries(value).flatMap(([key, child]) => shape(child, `${path}.${key}`));
}

function strings(value) {
  if (typeof value === 'string') return [value];
  return value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
}

describe('textes des deux langues', () => {
  it('ont les mêmes clés', () => {
    expect(shape(TEXTS.en).sort()).toEqual(shape(TEXTS.fr).sort());
  });

  it('n’ont ni texte vide ni français resté dans l’anglais', () => {
    const { otherLanguage, ...english } = TEXTS.en;
    expect(otherLanguage).toBe('Français');
    expect(strings(english).filter((text) => !text.trim() || /[àâçéèêîôùû«»’]/i.test(text))).toEqual([]);
    expect(strings(TEXTS.fr).filter((text) => !text.trim())).toEqual([]);
  });

  it('nomment chaque signal et décrivent sa règle', () => {
    for (const t of Object.values(TEXTS)) {
      for (const type of EVENT_TYPES) {
        expect(t.events[type]).toBeTruthy();
        expect(t.shortEvents[type]).toBeTruthy();
        expect(t.method.rules[type]).toHaveLength(2);
      }
    }
  });

  it('écrivent les nombres à la manière de la langue', () => {
    expect(TEXTS.fr.time(75.25)).toBe('1:15,3');
    expect(TEXTS.en.time(75.25)).toBe('1:15.3');
  });

  it('résument les décisions', () => {
    const none = { clear: 0, review: 0, open: 0 };
    expect(TEXTS.fr.summary(none)).toBe('Aucun passage relevé.');
    expect(TEXTS.en.summary(none)).toBe('No flagged moments.');
    expect(TEXTS.fr.summary({ ...none, open: 1 })).toBe('1 passage relevé : 1 sans décision.');
    expect(TEXTS.en.summary({ ...none, open: 1 })).toBe('1 flagged moment: 1 undecided.');
    const all = { clear: 1, review: 1, open: 1 };
    expect(TEXTS.fr.summary(all)).toBe(
      '3 passages relevés : 1 à revoir, 1 sans rien à signaler, 1 sans décision.',
    );
    expect(TEXTS.en.summary(all)).toBe('3 flagged moments: 1 to review, 1 all clear, 1 undecided.');
  });

  it('expliquent une erreur, même de code inconnu', () => {
    const error = { code: 'too_long', params: { minutes: 14, limit: 10 } };
    expect(errorText(TEXTS.fr, error)).toMatch(/dure 14 min ; la limite est de 10 min/);
    expect(errorText(TEXTS.en, error)).toMatch(/lasts 14 min and the limit in the browser is 10/);
    expect(errorText(TEXTS.en, { code: 'inconnu' })).toBe('The analysis failed (inconnu).');
  });
});

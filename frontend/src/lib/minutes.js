// Ce que le surveillant écrit sur le procès-verbal. Tout reste dans le navigateur.

export const VERDICTS = ['clear', 'review'];

export const EMPTY_MINUTES = {
  exam: '',
  candidate: '',
  proctor: '',
  observations: '',
  decisions: {},
};

export const passageId = (event) => `${event.type}@${event.start_s}`;

/** Un enregistrement de webcam n'a pas de clé : rien n'est gardé après la fermeture. */
export const fileKey = (file) => `${file.name}|${file.size}|${file.lastModified}`;

export function setDecision(minutes, id, change) {
  const decision = { verdict: null, note: '', ...minutes.decisions[id], ...change };
  return { ...minutes, decisions: { ...minutes.decisions, [id]: decision } };
}

export function countVerdicts(events, decisions) {
  const counts = { clear: 0, review: 0, open: 0 };
  for (const event of events) counts[decisions[passageId(event)]?.verdict ?? 'open'] += 1;
  return counts;
}

const PREFIX = 'pv:';

export function loadMinutes(key, storage = globalThis.localStorage) {
  if (!key) return EMPTY_MINUTES;
  try {
    return { ...EMPTY_MINUTES, ...JSON.parse(storage.getItem(PREFIX + key) ?? '{}') };
  } catch {
    return EMPTY_MINUTES; // stockage bloqué ou contenu illisible
  }
}

export function saveMinutes(key, minutes, storage = globalThis.localStorage) {
  if (!key) return;
  try {
    if (minutes === EMPTY_MINUTES) storage.removeItem(PREFIX + key);
    else storage.setItem(PREFIX + key, JSON.stringify(minutes));
  } catch {
    // Stockage bloqué ou plein : les décisions restent à l'écran jusqu'à la fermeture.
  }
}

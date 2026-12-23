import { useRef } from 'react';
import { formatTime, isActive } from '../lib/report';
import { VERDICTS, passageId } from '../lib/minutes';

function Passage({ event, decision, active, disabled, onSeek, onDecide }) {
  const id = passageId(event);
  const noteRef = useRef(null);
  const choose = (verdict) =>
    onDecide(id, { verdict: decision.verdict === verdict ? null : verdict });

  const handleKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const row = e.currentTarget.closest('li');
    const actions = {
      ArrowDown: () => row.nextElementSibling?.querySelector('.passage-time').focus(),
      ArrowUp: () => row.previousElementSibling?.querySelector('.passage-time').focus(),
      s: () => choose('clear'),
      r: () => choose('review'),
      n: () => noteRef.current.focus(),
    };
    const action = actions[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!action) return;
    e.preventDefault();
    action();
  };

  return (
    <li className="passage" data-verdict={decision.verdict ?? undefined} data-active={active || undefined}>
      <button
        type="button"
        className="passage-time"
        onClick={() => onSeek(event.start_s, { play: true })}
        onKeyDown={handleKey}
        disabled={disabled}
        aria-label={`Lire de ${formatTime(event.start_s)} à ${formatTime(event.end_s)} : ${event.label}`}
      >
        {formatTime(event.start_s)} à {formatTime(event.end_s)}
      </button>
      <span className="passage-label">
        <i className={`swatch hatch hatch-${event.type}`} aria-hidden="true" />
        {event.label}
      </span>
      <fieldset className="verdict" disabled={disabled}>
        <legend className="hidden">Décision pour {event.label}</legend>
        {VERDICTS.map((verdict) => (
          <label key={verdict.id} data-choice={verdict.id}>
            <input
              type="radio"
              name={`verdict-${id}`}
              checked={decision.verdict === verdict.id}
              onChange={() => onDecide(id, { verdict: verdict.id })}
              onClick={() => decision.verdict === verdict.id && onDecide(id, { verdict: null })}
            />
            {verdict.label}
          </label>
        ))}
      </fieldset>
      <input
        ref={noteRef}
        className="passage-note"
        type="text"
        value={decision.note}
        placeholder="Note"
        maxLength={200}
        disabled={disabled}
        onChange={(e) => onDecide(id, { note: e.target.value })}
        onKeyDown={(e) =>
          (e.key === 'Escape' || e.key === 'Enter') &&
          e.currentTarget.closest('li').querySelector('.passage-time').focus()
        }
        aria-label={`Note sur ${event.label} à ${formatTime(event.start_s)}`}
      />
    </li>
  );
}

export default function Passages({ events, decisions, time, disabled, onSeek, onDecide }) {
  return (
    <>
      <ol className="passages">
        {events.map((event) => (
          <Passage
            key={passageId(event)}
            event={event}
            decision={{ verdict: null, note: '', ...decisions[passageId(event)] }}
            active={isActive(event, time)}
            disabled={disabled}
            onSeek={onSeek}
            onDecide={onDecide}
          />
        ))}
      </ol>
      <p className="keys">
        Au clavier, depuis l'heure d'un passage : <kbd>↑</kbd> <kbd>↓</kbd> pour changer de
        passage, <kbd>S</kbd> rien à signaler, <kbd>R</kbd> à revoir, <kbd>N</kbd> note.
      </p>
    </>
  );
}

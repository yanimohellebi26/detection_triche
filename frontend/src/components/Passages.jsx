import { useRef } from 'react';
import { useLanguage } from '../lib/language';
import { VERDICTS, passageId } from '../lib/minutes';
import { isActive } from '../lib/report';

function Passage({ event, decision, active, disabled, onSeek, onDecide }) {
  const { t } = useLanguage();
  const id = passageId(event);
  const label = t.events[event.type];
  const start = t.time(event.start_s);
  const end = t.time(event.end_s);
  const noteRef = useRef(null);
  const choose = (verdict) =>
    onDecide(id, { verdict: decision.verdict === verdict ? null : verdict });

  const handleKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const row = e.currentTarget.closest('li');
    const actions = {
      ArrowDown: () => row.nextElementSibling?.querySelector('.passage-time').focus(),
      ArrowUp: () => row.previousElementSibling?.querySelector('.passage-time').focus(),
      [t.shortcuts.clear]: () => choose('clear'),
      [t.shortcuts.review]: () => choose('review'),
      [t.shortcuts.note]: () => noteRef.current.focus(),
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
        aria-label={t.playPassage(label, start, end)}
      >
        {t.range(start, end)}
      </button>
      <span className="passage-label">
        <i className={`swatch hatch hatch-${event.type}`} aria-hidden="true" />
        {label}
      </span>
      <fieldset className="verdict" disabled={disabled}>
        <legend className="hidden">{t.verdictFor(label)}</legend>
        {VERDICTS.map((verdict) => (
          <label key={verdict} data-choice={verdict}>
            <input
              type="radio"
              name={`verdict-${id}`}
              checked={decision.verdict === verdict}
              onChange={() => onDecide(id, { verdict })}
              onClick={() => decision.verdict === verdict && onDecide(id, { verdict: null })}
            />
            {t.verdicts[verdict]}
          </label>
        ))}
      </fieldset>
      <input
        ref={noteRef}
        className="passage-note"
        type="text"
        value={decision.note}
        placeholder={t.note}
        maxLength={200}
        disabled={disabled}
        onChange={(e) => onDecide(id, { note: e.target.value })}
        onKeyDown={(e) =>
          (e.key === 'Escape' || e.key === 'Enter') &&
          e.currentTarget.closest('li').querySelector('.passage-time').focus()
        }
        aria-label={t.noteOn(label, start)}
      />
    </li>
  );
}

export default function Passages({ events, decisions, time, disabled, onSeek, onDecide }) {
  const { t } = useLanguage();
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
        {t.keys.intro} <kbd>↑</kbd> <kbd>↓</kbd> {t.keys.move}{' '}
        <kbd>{t.shortcuts.clear.toUpperCase()}</kbd> {t.keys.clear}{' '}
        <kbd>{t.shortcuts.review.toUpperCase()}</kbd> {t.keys.review}{' '}
        <kbd>{t.shortcuts.note.toUpperCase()}</kbd> {t.keys.note}
      </p>
    </>
  );
}

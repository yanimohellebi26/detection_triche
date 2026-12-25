import { useEffect, useRef, useState } from 'react';
import { isActive, rulerTicks, stackEvents } from '../lib/report';
import { useLanguage } from '../lib/language';
import { passageId } from '../lib/minutes';

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(1200);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Règle graduée en secondes ; les passages y sont hachurés, le curseur suit la lecture. */
export default function Ruler({ duration, events, decisions, time, onSeek, disabled }) {
  const { t: text } = useLanguage();
  const [ref, width] = useWidth();
  const pct = (seconds) => `${Math.min(100, (seconds / duration) * 100)}%`;
  const stacked = stackEvents(events);
  const rows = Math.max(1, ...stacked.map(({ row }) => row + 1));
  const ticks = rulerTicks(duration, Math.max(3, Math.floor(width / 95)));

  return (
    <div className="ruler" ref={ref} style={{ '--rows': rows }}>
      <div className="ruler-band">
        {stacked.map(({ event, row }) => (
          <button
            key={passageId(event)}
            type="button"
            className={`mark hatch hatch-${event.type}`}
            data-verdict={decisions[passageId(event)]?.verdict ?? undefined}
            data-active={isActive(event, time) || undefined}
            style={{ left: pct(event.start_s), width: pct(Math.min(event.end_s, duration) - event.start_s), '--row': row }}
            onClick={() => onSeek(event.start_s, { play: true })}
            disabled={disabled}
            title={`${text.events[event.type]}, ${text.range(text.time(event.start_s), text.time(event.end_s))}`}
            aria-label={text.playPassage(
              text.events[event.type],
              text.time(event.start_s),
              text.time(event.end_s),
            )}
          />
        ))}
        <div className="cursor" style={{ left: pct(time) }} />
      </div>
      <div className="ruler-scale">
        <svg aria-hidden="true">
          {ticks.map(({ t, major }) => (
            <line key={t} x1={pct(t)} x2={pct(t)} y1="0" y2={major ? 14 : 7} />
          ))}
        </svg>
        {ticks
          .filter(({ major }) => major)
          .map(({ t }) => (
            <span
              key={t}
              className="ruler-number"
              data-edge={t === 0 ? 'start' : duration - t < duration * 0.03 ? 'end' : undefined}
              style={{ left: pct(t) }}
            >
              {clock(t)}
            </span>
          ))}
        <input
          type="range"
          min="0"
          max={duration}
          step="0.1"
          value={Math.min(time, duration)}
          onChange={(e) => onSeek(Number(e.target.value))}
          disabled={disabled}
          aria-label={text.seek}
          aria-valuetext={text.time(time)}
        />
      </div>
    </div>
  );
}

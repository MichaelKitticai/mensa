import { useRef, useState } from 'react';
import SideDrawer from './SideDrawer.jsx';

// Rounds a data max up to a clean axis ceiling (e.g. 2155 -> 2500 over 5
// steps) — the standard "nice numbers" approach for chart axes.
function niceAxis(maxValue, tickCount) {
  if (maxValue <= 0) return { step: 1, niceMax: tickCount };
  const rawStep = maxValue / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const residual = rawStep / magnitude;
  let niceResidual;
  if (residual > 5) niceResidual = 10;
  else if (residual > 2) niceResidual = 5;
  else if (residual > 1) niceResidual = 2;
  else niceResidual = 1;
  const step = niceResidual * magnitude;
  return { step, niceMax: step * tickCount };
}

export function TrendChart({ data, primaryKey, secondaryKey, primaryColor = 'var(--primary)', secondaryColor = 'var(--text-tertiary)', height = 160 }) {
  const width = 100;
  const padding = 3;
  const primaryMax = Math.max(1, ...data.map(d => d[primaryKey]));
  const secondaryMax = Math.max(1, ...data.map(d => d[secondaryKey]));

  const buildPoints = (key, max) =>
    data.map((d, i) => {
      const x = padding + (i / Math.max(1, data.length - 1)) * (width - padding * 2);
      const y = height - padding - (d[key] / max) * (height - padding * 2);
      return `${x},${y}`;
    }).join(' ');

  const primaryPoints = buildPoints(primaryKey, primaryMax);
  const secondaryPoints = buildPoints(secondaryKey, secondaryMax);
  const first = primaryPoints.split(' ')[0];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ width: '100%', height, display: 'block' }}>
      <polyline points={secondaryPoints} fill="none" stroke={secondaryColor} strokeWidth="0.5" strokeDasharray="1.5,1.5" />
      <path
        d={`M${first} L${primaryPoints} L${width - padding},${height - padding} L${padding},${height - padding} Z`}
        fill={primaryColor}
        opacity="0.12"
      />
      <polyline points={primaryPoints} fill="none" stroke={primaryColor} strokeWidth="1" />
    </svg>
  );
}

export function VerticalBars({ data, labelKey, valueKey, height = 160, showEveryNthLabel = 3, formatValue }) {
  const [hoverIndex, setHoverIndex] = useState(null);
  const [tooltipPos, setTooltipPos] = useState({ left: 0, top: 0 });
  const plotRef = useRef(null);
  const barRefs = useRef({});

  if (data.length === 0) return <div className="empty-state">No data yet.</div>;

  const rawMax = Math.max(1, ...data.map(d => d[valueKey]));
  const { step, niceMax } = niceAxis(rawMax, 5);
  const ticks = [];
  for (let v = niceMax; v >= 0; v -= step) ticks.push(v);
  const peakValue = Math.max(...data.map(d => d[valueKey]));

  const handleEnter = i => {
    setHoverIndex(i);
    const barEl = barRefs.current[i];
    const plotEl = plotRef.current;
    if (barEl && plotEl) {
      const barRect = barEl.getBoundingClientRect();
      const plotRect = plotEl.getBoundingClientRect();
      setTooltipPos({
        left: barRect.left - plotRect.left + barRect.width / 2,
        top: barRect.top - plotRect.top
      });
    }
  };

  const hovered = hoverIndex !== null ? data[hoverIndex] : null;
  const hoveredText = hovered
    ? `${hovered[labelKey]}: ${formatValue ? formatValue(hovered[valueKey]) : Number(hovered[valueKey]).toLocaleString('en-KE')}`
    : '';

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, height }}>
        <div style={{ flexShrink: 0, width: 46, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'right' }}>
          {ticks.map((v, i) => (
            <span key={i} style={{ fontSize: '0.68rem', color: 'var(--text-tertiary)', lineHeight: 1 }}>
              {Math.round(v).toLocaleString('en-KE')}
            </span>
          ))}
        </div>
        <div ref={plotRef} style={{ position: 'relative', flex: 1, minWidth: 0 }}>
          {ticks.map((v, i) => (
            <div key={i} style={{
              position: 'absolute', left: 0, right: 0, top: `${(i / (ticks.length - 1)) * 100}%`,
              height: 1, background: 'var(--border-light)'
            }} />
          ))}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 2, height: '100%' }}>
            {data.map((d, i) => {
              const isActive = d[valueKey] === peakValue && peakValue > 0;
              const isHovered = hoverIndex === i;
              const bg = isActive ? 'var(--primary)' : isHovered ? 'var(--bar-hover)' : 'var(--border)';
              return (
                <div
                  key={i}
                  ref={el => { barRefs.current[i] = el; }}
                  onMouseEnter={() => handleEnter(i)}
                  onMouseLeave={() => setHoverIndex(null)}
                  style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'flex-end' }}
                >
                  <div style={{
                    width: '100%',
                    height: `${Math.max(1, (d[valueKey] / (niceMax || 1)) * 100)}%`,
                    background: bg,
                    borderRadius: '3px 3px 1px 1px',
                    transition: 'background 0.15s ease'
                  }} />
                </div>
              );
            })}
          </div>
          <div style={{
            position: 'absolute', left: tooltipPos.left, top: tooltipPos.top,
            transform: 'translate(-50%, -8px)', opacity: hovered ? 1 : 0, pointerEvents: 'none',
            transition: 'opacity 0.15s ease', background: 'var(--text-primary)', color: 'var(--surface)',
            fontSize: '0.72rem', fontWeight: 600, padding: '5px 9px', borderRadius: 8, whiteSpace: 'nowrap'
          }}>
            {hoveredText}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 2, marginTop: 8, marginLeft: 56 }}>
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, textAlign: 'center', fontSize: '0.6rem', color: 'var(--text-tertiary)' }}>
            {i % showEveryNthLabel === 0 ? d[labelKey] : ''}
          </div>
        ))}
      </div>
    </div>
  );
}

function RankedRows({ rows, labelKey, valueKey, formatValue }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {rows.map((d, i) => (
        <div
          key={i}
          style={{
            display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem',
            padding: '10px 0',
            borderBottom: i < rows.length - 1 ? '1px solid var(--border-light)' : 'none'
          }}
        >
          <span>
            <span style={{ color: 'var(--text-tertiary)', marginRight: 8 }}>{i + 1}.</span>
            {d[labelKey]}
          </span>
          <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
            {formatValue
              ? formatValue(d[valueKey])
              : Number.isFinite(d[valueKey]) ? d[valueKey].toLocaleString('en-KE') : d[valueKey]}
          </span>
        </div>
      ))}
    </div>
  );
}

export function RankedList({ data, labelKey, valueKey, valueHeader = 'Total', formatValue, limit = 5, title }) {
  const [open, setOpen] = useState(false);
  if (data.length === 0) return <div className="empty-state">No data yet.</div>;

  const shown = data.slice(0, limit);
  const hasMore = data.length > limit;

  return (
    <div>
      <RankedRows rows={shown} labelKey={labelKey} valueKey={valueKey} formatValue={formatValue} />
      {hasMore && (
        <div style={{ textAlign: 'right', marginTop: 14 }}>
          <button className="small-btn secondary" onClick={() => setOpen(true)}>View more</button>
        </div>
      )}
      {hasMore && (
        <SideDrawer open={open} onClose={() => setOpen(false)} title={title}>
          <div className="ranked-header" style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
            {valueHeader}
          </div>
          <RankedRows rows={data} labelKey={labelKey} valueKey={valueKey} formatValue={formatValue} />
        </SideDrawer>
      )}
    </div>
  );
}

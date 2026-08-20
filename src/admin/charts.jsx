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

export function VerticalBars({ data, labelKey, valueKey, color = 'var(--primary)', height = 100, showEveryNthLabel = 3 }) {
  const max = Math.max(1, ...data.map(d => d[valueKey]));
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height }}>
        {data.map((d, i) => (
          <div key={i} title={`${d[labelKey]}: ${d[valueKey]}`} style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'flex-end' }}>
            <div
              style={{
                width: '100%',
                height: `${Math.max(2, (d[valueKey] / max) * 100)}%`,
                background: d[valueKey] > 0 ? color : 'var(--border)',
                borderRadius: '2px 2px 0 0'
              }}
            />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 2, marginTop: 4 }}>
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, textAlign: 'center', fontSize: '0.6rem', color: 'var(--text-tertiary)' }}>
            {i % showEveryNthLabel === 0 ? d[labelKey] : ''}
          </div>
        ))}
      </div>
    </div>
  );
}

export function HorizontalBars({ data, labelKey, valueKey, color = 'var(--primary)', formatValue }) {
  const max = Math.max(1, ...data.map(d => d[valueKey]));
  if (data.length === 0) return <div className="empty-state">No data yet.</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {data.map((d, i) => (
        <div key={i}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 4 }}>
            <span>{d[labelKey]}</span>
            <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
              {formatValue ? formatValue(d[valueKey]) : d[valueKey]}
            </span>
          </div>
          <div style={{ background: 'var(--border-light)', borderRadius: 6, height: 8 }}>
            <div style={{ width: `${(d[valueKey] / max) * 100}%`, background: color, height: '100%', borderRadius: 6 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

import { useLayoutEffect, useRef, useState } from 'react';

export default function SegmentedTabs({ tabs, active, onChange }) {
  const tabRefs = useRef({});
  const [indicator, setIndicator] = useState({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      const el = tabRefs.current[active];
      if (el) setIndicator({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [active, tabs]);

  return (
    <div className="analytics-tabs">
      <div
        className="analytics-tab-indicator"
        style={{ transform: `translateX(${indicator.left}px)`, width: indicator.width }}
      />
      {tabs.map(t => (
        <button
          key={t.key}
          ref={el => { tabRefs.current[t.key] = el; }}
          className={active === t.key ? 'analytics-tab active' : 'analytics-tab'}
          onClick={() => onChange(t.key)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

import { useLayoutEffect, useRef, useState } from 'react';

const VARIANT_CLASSES = {
  pill: { group: 'analytics-tabs', indicator: 'analytics-tab-indicator', tab: 'analytics-tab' },
  range: { group: 'range-group', indicator: 'range-indicator', tab: 'range-btn' }
};

export default function SegmentedTabs({ tabs, active, onChange, variant = 'pill' }) {
  const tabRefs = useRef({});
  const [indicator, setIndicator] = useState({ left: 0, width: 0 });
  const classes = VARIANT_CLASSES[variant];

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
    <div className={classes.group}>
      <div
        className={classes.indicator}
        style={{ transform: `translateX(${indicator.left}px)`, width: indicator.width }}
      />
      {tabs.map(t => (
        <button
          key={t.key}
          ref={el => { tabRefs.current[t.key] = el; }}
          className={active === t.key ? `${classes.tab} active` : classes.tab}
          onClick={() => onChange(t.key)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { type AnimatedCounterProps } from '../../types/WidgetTypes';
import { formatCurrency } from '../../utils/currencyUtils';

/**
 * Smoothly animates from the previous displayed value to the next one.
 *
 * Previous implementation always started the count from 0, which meant every
 * navigation/data-refresh produced a visible "X → 0 → Y" flash on every KPI
 * card. We now:
 *   - Initialize state to `value` so the first render paints the real number.
 *   - On subsequent `value` changes, tween from the LAST displayed number to
 *     the new one using `requestAnimationFrame` with an ease-out curve so
 *     bumps feel natural and large jumps don't look mechanical.
 *   - Skip the tween entirely for tiny deltas (rounding noise) or unchanged
 *     values to avoid pointless redraws.
 */
const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value,
  duration = 700,
  decimals = 0,
  suffix = '',
  prefix = '',
  isCurrency = false,
  format,
}) => {
  const [count, setCount] = useState<number>(() => (Number.isFinite(value) ? value : 0));
  // Latest displayed number — used as the START of the next tween.
  const displayedRef = useRef<number>(Number.isFinite(value) ? value : 0);
  // Animation frame handle so we can cancel an in-flight tween when `value`
  // changes mid-flight (otherwise two animations race and the number jitters).
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!Number.isFinite(value)) return;

    const from = displayedRef.current;
    const to = value;

    // Skip the tween for no-op updates and sub-rounding noise so widgets do
    // not constantly micro-jitter when upstream data refreshes with the same
    // numbers (a very common case with our 30-second analytics cache).
    const epsilon = decimals > 0 ? Math.pow(10, -decimals) / 2 : 0.5;
    if (Math.abs(to - from) <= epsilon) {
      displayedRef.current = to;
      setCount(to);
      return;
    }

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const start = performance.now();
    const delta = to - from;
    // Ease-out cubic — fast at the start, gently settles on the final value.
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);

    const step = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / Math.max(1, duration));
      const current = from + delta * ease(progress);
      displayedRef.current = current;
      setCount(current);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        // Snap to the exact target so formatted output never drifts by a
        // floating-point hair (e.g. "£1,999.99" instead of "£2,000.00").
        displayedRef.current = to;
        setCount(to);
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [value, duration, decimals]);

  const formatValue = () => {
    if (format) {
      return format(count);
    }

    if (isCurrency) {
      return formatCurrency(count);
    }

    return `${prefix}${count.toFixed(decimals)}${suffix}`;
  };

  return <span>{formatValue()}</span>;
};

export default AnimatedCounter;

import { useEffect, useRef, useState } from 'react';

/**
 * Infinite list helper: returns how many items to render and a ref for a
 * sentinel element; when the sentinel approaches the viewport, more items
 * are revealed. Uses IntersectionObserver (no scroll listeners).
 */
export function useInfinite(total, pageSize, resetKey) {
  const [count, setCount] = useState(pageSize);
  const ref = useRef(null);

  useEffect(() => setCount(pageSize), [resetKey, pageSize]);

  useEffect(() => {
    const el = ref.current;
    if (!el || count >= total) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setCount((c) => Math.min(c + pageSize, total));
      },
      { rootMargin: '1200px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [count, total, pageSize]);

  return [Math.min(count, total), ref];
}

import { useEffect, useMemo, useState } from 'react';
import { LayoutModeChoice } from '../types';

export interface DeviceProfile {
  width: number;
  isTouch: boolean;
  detectedType: 'mobile' | 'tablet' | 'desktop';
  effectiveLayout: 'compact' | 'wide';
  label: string;
}

export function useDeviceProfile(layoutPreference: LayoutModeChoice): DeviceProfile {
  const [width, setWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [isTouch, setIsTouch] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false
  );

  useEffect(() => {
    let rafId = 0;
    const handleResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const nextWidth = window.innerWidth;
        setWidth((prev) => (prev === nextWidth ? prev : nextWidth));
      });
    };
    window.addEventListener('resize', handleResize, { passive: true });

    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    const handlePointer = (e: MediaQueryListEvent) => setIsTouch(e.matches);
    if (mq && typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handlePointer);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      if (mq && typeof mq.removeEventListener === 'function') {
        mq.removeEventListener('change', handlePointer);
      }
    };
  }, []);

  return useMemo(() => {
    const detectedType: 'mobile' | 'tablet' | 'desktop' =
      width < 768 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';

    const effectiveLayout: 'compact' | 'wide' =
      layoutPreference === 'compact'
        ? 'compact'
        : layoutPreference === 'wide'
        ? 'wide'
        : detectedType === 'mobile'
        ? 'compact'
        : 'wide';

    const label =
      detectedType === 'mobile'
        ? 'موبایل (لمسی · تک‌ستونه)'
        : detectedType === 'tablet'
        ? 'تبلت (میانه)'
        : 'لپ‌تاپ / دسکتاپ (نمایش گسترده)';

    return {
      width,
      isTouch,
      detectedType,
      effectiveLayout,
      label,
    };
  }, [width, isTouch, layoutPreference]);
}

import { useEffect } from 'react';
import { useTheme } from 'next-themes';

/** Keeps browser chrome in sync with the same theme used by the app. */
export function BrowserTheme() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (!resolvedTheme) return;

    // next-themes applies the root class in an effect; read tokens afterwards.
    const frame = requestAnimationFrame(() => {
      const color = getComputedStyle(document.documentElement)
        .getPropertyValue('--system-bar-color')
        .trim();
      if (!color) return;

      let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'theme-color';
        document.head.appendChild(meta);
      }
      meta.content = color;
    });

    return () => cancelAnimationFrame(frame);
  }, [resolvedTheme]);

  return null;
}
import { useEffect } from 'react';

type Mark = {
  tile: string;
  ink: string;
  radius: number;
  stroke: number;
  paths: string[];
  badge?: string;
};

export type SiteId = 'shop' | 'merchant' | 'bank';

export const SITES: Record<SiteId, { name: string; area: string; title: string; theme: string; mark: Mark }> = {
  shop: {
    name: 'brainrot.store',
    area: 'Shop',
    title: 'brainrot.store',
    theme: '#f6f0e6',
    mark: {
      tile: '#d1145a',
      ink: '#ffffff',
      radius: 7,
      stroke: 2.25,
      paths: ['M10 13a2 2 0 0 1 4 0a4 4 0 0 1-8 0a6 6 0 0 1 12 0'],
    },
  },
  merchant: {
    name: 'brainrot.store',
    area: 'Seller console',
    title: 'Seller console · brainrot.store',
    theme: '#1c1210',
    mark: {
      tile: '#d1145a',
      ink: '#ffffff',
      radius: 7,
      stroke: 2.25,
      paths: ['M10 13a2 2 0 0 1 4 0a4 4 0 0 1-8 0a6 6 0 0 1 12 0'],
      badge: '#1c1210',
    },
  },
  bank: {
    name: 'Dystopia Bank',
    area: 'Treasury',
    title: 'Dystopia Bank · Treasury',
    theme: '#0b2545',
    mark: {
      tile: '#0b2545',
      ink: '#d9b45f',
      radius: 3,
      stroke: 1.6,
      paths: ['M5 9.25L12 5l7 4.25z', 'M7.5 11.5v5M12 11.5v5M16.5 11.5v5', 'M5 19h14'],
    },
  },
};

const markSvg = (mark: Mark) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="${mark.radius}" fill="${mark.tile}"/>` +
  `<g fill="none" stroke="${mark.ink}" stroke-width="${mark.stroke}" stroke-linecap="round" stroke-linejoin="round">` +
  mark.paths.map((d) => `<path d="${d}"/>`).join('') +
  '</g>' +
  (mark.badge ? `<circle cx="19" cy="19" r="4.5" fill="${mark.badge}" stroke="#ffffff" stroke-width="1.5"/>` : '') +
  '</svg>';

export function BrandMark({ site, size = 28 }: { site: SiteId; size?: number }) {
  const { mark } = SITES[site];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
      <rect width="24" height="24" rx={mark.radius} fill={mark.tile} />
      <g fill="none" stroke={mark.ink} strokeWidth={mark.stroke} strokeLinecap="round" strokeLinejoin="round">
        {mark.paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      {mark.badge && <circle cx="19" cy="19" r="4.5" fill={mark.badge} stroke="#ffffff" strokeWidth={1.5} />}
    </svg>
  );
}

function setHead(selector: string, create: () => HTMLElement, attr: string, value: string) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  const previous = el.getAttribute(attr);
  el.setAttribute(attr, value);
  return () => {
    if (previous !== null) el.setAttribute(attr, previous);
  };
}

export function useSiteIdentity(site: SiteId) {
  useEffect(() => {
    const { title, theme, mark } = SITES[site];
    const previousTitle = document.title;
    document.title = title;
    const restoreIcon = setHead(
      'link[rel="icon"]',
      () => Object.assign(document.createElement('link'), { rel: 'icon' }),
      'href',
      `data:image/svg+xml,${encodeURIComponent(markSvg(mark))}`,
    );
    const restoreTheme = setHead(
      'meta[name="theme-color"]',
      () => Object.assign(document.createElement('meta'), { name: 'theme-color' }),
      'content',
      theme,
    );
    return () => {
      document.title = previousTitle;
      restoreIcon();
      restoreTheme();
    };
  }, [site]);
}

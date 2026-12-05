import type { ReactNode } from 'react';
import type { AvatarIcon } from '../client';

/** Player icons, drawn for this game: simple strokes on a 24-unit grid. */
export const ICON_ART: Record<AvatarIcon, ReactNode> = {
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </>
  ),
  moon: <path d="M15.5 3.5a8.5 8.5 0 1 0 5 13.6 7 7 0 0 1-5-13.6z" />,
  star: <path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6l-5.4 2.9 1.2-6-4.5-4.2 6.1-.7z" />,
  crown: <path d="M4.5 18.5h15M4.5 18.5L3 8l5.2 4L12 5.5l3.8 6.5L21 8l-1.5 10.5" />,
  anchor: (
    <>
      <circle cx="12" cy="5" r="2" />
      <path d="M12 7v13.5M8 10.5h8M4.5 13.5a7.5 7.5 0 0 0 15 0" />
    </>
  ),
  boat: <path d="M3 16.5h18l-2.5 4h-13zM12 3v13.5M12 4.5l6.5 10H12" />,
  fish: (
    <>
      <path d="M2.5 12c3.2-5 9.5-6 14.5-2l4-3v10l-4-3c-5 4-11.3 3-14.5-2z" />
      <circle cx="8" cy="11" r="0.6" />
    </>
  ),
  gull: <path d="M2.5 13c2.7-3.2 6-3.2 9.5 0 3.5-3.2 6.8-3.2 9.5 0" />,
  tree: <path d="M12 2.5l6 8.5h-3l4 6.5H5l4-6.5H6zM12 17.5v4" />,
  wheat: (
    <path d="M12 21.5V7M12 7c-2-1-3-3-3-5 2 1 3 3 3 5zM12 7c2-1 3-3 3-5-2 1-3 3-3 5zM12 12c-2-.8-3.5-2.3-4-4.5 2 .5 3.5 2 4 4.5zM12 12c2-.8 3.5-2.3 4-4.5-2 .5-3.5 2-4 4.5zM12 17c-2-.8-3.5-2.3-4-4.5 2 .5 3.5 2 4 4.5zM12 17c2-.8 3.5-2.3 4-4.5-2 .5-3.5 2-4 4.5z" />
  ),
  mountain: <path d="M2 20l7-12.5 4 6.5 3-4.5 6 10.5zM6.8 11.6l2.2 1.4 2-1.3" />,
  flower: (
    <>
      <circle cx="12" cy="9" r="2" />
      <path d="M12 7a2.5 2.5 0 1 1 0-5 2.5 2.5 0 1 1 0 5zM14 9a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0zM12 11a2.5 2.5 0 1 1 0 5 2.5 2.5 0 1 1 0-5zM10 9a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0zM12 16v5.5M12 19.5c1.8 0 3.2-.8 4-2.5" />
    </>
  ),
};

export const ICON_NAME: Record<AvatarIcon, string> = {
  sun: 'Sun',
  moon: 'Moon',
  star: 'Star',
  crown: 'Crown',
  anchor: 'Anchor',
  boat: 'Boat',
  fish: 'Fish',
  gull: 'Gull',
  tree: 'Tree',
  wheat: 'Wheat',
  mountain: 'Mountain',
  flower: 'Flower',
};

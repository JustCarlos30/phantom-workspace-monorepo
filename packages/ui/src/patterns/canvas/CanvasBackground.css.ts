import { globalStyle, style } from '@vanilla-extract/css';

export const root = style({
  position: 'absolute',
  inset: '0',
  pointerEvents: 'none',
});

export const layer = style({
  vars: { '--tile': 'calc(var(--ph-canvas-grid-size) * var(--m, 1))', '--dots': 'radial-gradient(circle, var(--ph-canvas-grid-color) var(--ph-canvas-grid-dot), transparent 0)', '--lines': 'linear-gradient(to right, var(--ph-canvas-grid-color) var(--ph-canvas-grid-line), transparent 0), linear-gradient(to bottom, var(--ph-canvas-grid-color) var(--ph-canvas-grid-line), transparent 0)', '--size': 'var(--tile) var(--tile)', '--pos-dots': 'calc(var(--x) - var(--tile) / 2) calc(var(--y) - var(--tile) / 2)', '--pos-lines': 'var(--x) var(--y)' },
  position: 'absolute',
  inset: '0',
  backgroundSize: 'var(--size)',
});

globalStyle(`${root}[data-variant="dots"] ${layer}`, {
  backgroundImage: 'var(--dots)',
  backgroundPosition: 'var(--pos-dots)',
});

globalStyle(`${root}[data-variant="lines"] ${layer}`, {
  backgroundImage: 'var(--lines)',
  backgroundPosition: 'var(--pos-lines)',
});

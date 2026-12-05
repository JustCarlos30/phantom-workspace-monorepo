import { withThemeByDataAttribute } from '@storybook/addon-themes';
import { createElement } from 'react';
import type { Preview } from '@storybook/react-vite';
import theme from './theme';
import '../src/styles/global.css';
import '../src/foundations/fonts.css';
import '../src/theme/tokens.css';

// Oscuro por defecto también en páginas sin stories: lo que flota se pinta en un portal
// sobre <body> y toma el tema del documento, no el de la columna que lo abre.
if (!document.documentElement.hasAttribute('data-theme')) {
  document.documentElement.setAttribute('data-theme', 'dark');
}

const preview: Preview = {
  tags: ['autodocs'],
  decorators: [
    // Cada story se pinta sobre el lienzo del tema activo, no sobre el blanco de Storybook.
    (Story, context) =>
      createElement(
        'div',
        {
          style: {
            padding: context.parameters.layout === 'fullscreen' ? 0 : 'var(--ph-inset-window)',
            background: 'var(--ph-canvas)',
            color: 'var(--ph-ink)',
            font: 'var(--ph-type-body)',
          },
        },
        createElement(Story),
      ),
    withThemeByDataAttribute({
      themes: { dark: 'dark', light: 'light' },
      defaultTheme: 'dark',
      attributeName: 'data-theme',
    }),
  ],
  parameters: {
    a11y: { test: 'error' },
    docs: { toc: true, theme },
    options: {
      storySort: {
        order: [
          'Foundations',
          [
            'Introducción',
            'Tokens',
            'Temas',
            'Color',
            ['Principios', 'Contrato de uso', 'Neutros y fondos', 'Colores de sistema', 'Ambiente', 'Estados', 'Alertas', 'Terminal'],
            'Material',
            ['Vidrio y profundidad'],
            'Tipografía',
            'Forma',
            ['Radios', 'Concéntrico', 'Bordes'],
            'Elevación',
            ['Planos', 'Flotantes'],
            'Espaciado',
            ['Escala', 'Separación', 'Alturas'],
            'Foco y selección',
            ['Foco', 'Selección', 'Panel activo'],
            'Movimiento',
            ['Duraciones y curvas', 'Presión', 'Flotantes', 'Actividad'],
            'Iconografía',
            ['Familia', 'En contexto'],
          ],
          'Components',
          'Patterns',
          'Examples',
        ],
      },
    },
    viewport: {
      options: {
        panelNarrow: { name: 'Panel narrow', styles: { width: '360px', height: '720px' } },
        panel: { name: 'Panel', styles: { width: '960px', height: '720px' } },
        window: { name: 'Window', styles: { width: '1440px', height: '900px' } },
      },
    },
  },
};

export default preview;

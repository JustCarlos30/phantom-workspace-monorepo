import { withThemeByDataAttribute } from '@storybook/addon-themes';
import type { Preview } from '@storybook/react-vite';
import '../src/styles/global.css';
import '../src/foundations/fonts.css';
import '../src/foundations/tokens.css';

const preview: Preview = {
  tags: ['autodocs'],
  decorators: [
    withThemeByDataAttribute({
      themes: { dark: 'dark' },
      defaultTheme: 'dark',
      attributeName: 'data-theme',
    }),
  ],
  parameters: {
    a11y: { test: 'error' },
    docs: { toc: true },
    options: {
      storySort: {
        order: [
          'Foundations',
          [
            'Introducción',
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
            ['Comparativa', 'En contexto'],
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

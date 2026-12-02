import type { Preview } from '@storybook/react-vite';
import '../src/foundations/fonts.css';
import '../src/foundations/tokens.css';

const preview: Preview = {
  parameters: {
    a11y: { test: 'error' },
    options: {
      storySort: {
        order: [
          'Foundations',
          [
            'Introducción',
            'Color',
            ['Principios', 'Contrato de uso','Neutros y fondos', 'Colores de sistema', 'Ambiente', 'Estados', 'Alertas', 'Terminal'],
            'Material',
            ['Vidrio y profundidad'],
            'Tipografía',
          ],
        ],
      },
    },
  },
};

export default preview;

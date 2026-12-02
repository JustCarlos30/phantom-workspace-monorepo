import type { Preview } from '@storybook/react-vite';
import '../src/foundations/fonts.css';
import '../src/foundations/tokens.css';

const preview: Preview = {
  parameters: {
    a11y: { test: 'error' },
  },
};

export default preview;

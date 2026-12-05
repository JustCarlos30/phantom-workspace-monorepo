import { addons } from 'storybook/manager-api';
import '@fontsource-variable/onest/index.css';
import '@fontsource/commit-mono/index.css';
import theme from './theme';

addons.setConfig({ theme });

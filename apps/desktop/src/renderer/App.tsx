import { Canvas } from '@ds/patterns/canvas/Canvas';
// Provisional: datos de ejemplo del Storybook hasta conectar el harness (tareas reales) por el preload.
import { defaultWorkspace } from '@ds/patterns/canvas/fixtures';
import { ThemeBar } from './shell/ThemeBar';
import * as css from './App.css';

export function App() {
  return (
    <div className={css.root}>
      <Canvas workspace={defaultWorkspace} background="dots" />
      <ThemeBar />
    </div>
  );
}

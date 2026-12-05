import { Canvas } from '@ds/patterns/canvas/Canvas';
// Provisional: datos de ejemplo del Storybook hasta conectar el harness (tareas reales) por el preload.
import { defaultWorkspace } from '@ds/patterns/canvas/fixtures';

export function App() {
  return <Canvas workspace={defaultWorkspace} background="dots" />;
}

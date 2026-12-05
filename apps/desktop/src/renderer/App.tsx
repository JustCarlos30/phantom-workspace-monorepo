import { Canvas, type CanvasWorkspace } from '@ds/patterns/canvas';
import { ThemeBar } from './shell/ThemeBar';
import * as css from './App.css';

/* Lienzo vacío: los datos reales (tareas del harness) llegarán por el preload. Las fixtures son de Storybook
   y no se cargan aquí (generaban diez workspaces al arrancar). */
const workspace: CanvasWorkspace = { name: 'Phantom', branch: '', tasks: [] };

export function App() {
  return (
    <div className={css.root}>
      <Canvas workspace={workspace} background="dots" />
      <ThemeBar />
    </div>
  );
}

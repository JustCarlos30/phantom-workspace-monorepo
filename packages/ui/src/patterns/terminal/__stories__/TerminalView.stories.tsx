import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { fn } from 'storybook/test';
import { Button } from '../../../components/Button/Button';
import { TerminalClosed, TerminalView, type TerminalViewHandle, type TerminalViewProps } from '../TerminalView';
import { LONG, PALETTE, SAMPLE_PROMPT, SHELL, TRUST } from './sample';

/* Sin PTY: la salida es de muestra y lo que tecleas lo devuelve la propia story, como haría el eco de una shell. */

const frame: CSSProperties = { display: 'flex', width: '36rem', height: '24rem', background: 'var(--ph-surface)', borderRadius: 'var(--ph-radius-panel)', overflow: 'hidden' };

interface DemoProps extends Omit<TerminalViewProps, 'handleRef' | 'label'> {
  /** Lo que ya hay en pantalla al montar. */
  output: string;
}

function Demo({ output, fontSize: initial = 13, onInput, ...props }: DemoProps) {
  const handle = useRef<TerminalViewHandle>(null);
  const [fontSize, setFontSize] = useState(initial);
  useEffect(() => setFontSize(initial), [initial]);
  useEffect(() => {
    void handle.current?.replace(output);
  }, [output]);
  return (
    <div style={frame}>
      <TerminalView
        {...props}
        label="Terminal de muestra"
        handleRef={handle}
        fontSize={fontSize}
        onFontSizeChange={setFontSize}
        onInput={(data) => {
          onInput?.(data);
          /* Eco local: Enter abre otra línea con el indicador y Retroceso borra un carácter. */
          void handle.current?.write(data === '\r' ? `\r\n${SAMPLE_PROMPT}` : data === '\x7f' ? '\b \b' : data);
        }}
      />
    </div>
  );
}

const meta = {
  title: 'Patterns/Terminal',
  component: Demo,
  tags: ['!autodocs'],
  parameters: { layout: 'centered' },
  args: {
    output: SHELL,
    process: 'running',
    place: { branch: 'phantom/terminal-7c1e', cwd: '/home/carlos/.local/state/phantom-workspace/worktrees/taller/7c1e' },
    fontSize: 13,
    onInput: fn(),
    onResize: fn(),
    onStop: fn(),
  },
  argTypes: {
    process: { control: 'inline-radio', options: ['connecting', 'running', 'exited', 'lost', 'offline'] },
    fontSize: { control: { type: 'range', min: 11, max: 24, step: 1 } },
  },
} satisfies Meta<typeof Demo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** En marcha, en su worktree: la rama va en el chip y lo que tecleas aparece. */
export const Default: Story = {};

export const Playground: Story = {};

/** Aún no llegó la pantalla del host. */
export const Connecting: Story = { args: { process: 'connecting', output: '' } };

/** Sin worktree propio: trabaja en la carpeta del proyecto y el chip lo dice. */
export const Folder: Story = {
  args: { place: { cwd: '/home/carlos/notas', note: 'Carpeta sin repositorio Git' } },
};

/** El proceso terminó: queda el historial y la forma de seguir. */
export const Exited: Story = {
  args: {
    process: 'exited',
    notice: { text: 'El proceso terminó (código 0). El historial se conserva.', actions: <Button size="sm">Nueva sesión</Button> },
  },
};

/** El host se reinició y el proceso murió con él. */
export const Lost: Story = {
  args: {
    process: 'lost',
    notice: { tone: 'danger', text: 'El proceso se perdió al reiniciarse el host. El historial se conserva.', actions: <Button size="sm">Nueva sesión</Button> },
  },
};

/** Sin enlace con el host: lo visible se queda y no se puede teclear. */
export const Offline: Story = {
  args: { process: 'offline', notice: { text: 'Host desconectado. La terminal se recupera sola cuando vuelva.' } },
};

/** Un agente pide confiar en la carpeta: es lo que la mesa enseña como «Te necesita». */
export const AgentAsksTrust: Story = { args: { output: TRUST } };

/** Los dieciséis colores ANSI con los tokens del tema. */
export const Palette: Story = { args: { output: PALETTE } };

/** Con historial: la rueda lo recorre y «Ir al final» vuelve a lo último. */
export const History: Story = { args: { output: LONG } };

/** Vista cerrada: el proceso sigue y aquí no se monta xterm. */
export const Closed: Story = {
  render: () => (
    <div style={frame}>
      <TerminalClosed text="Vista cerrada. El proceso sigue en marcha en el host." action={<Button size="sm">Abrir la vista</Button>} />
    </div>
  ),
};

/** Tamaños de texto y estados, lado a lado. */
export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: 'var(--ph-space-16)' }}>
      <Demo {...args} fontSize={11} />
      <Demo {...args} fontSize={16} />
      <Demo {...args} process="exited" notice={{ text: 'El proceso terminó (código 0).' }} />
      <Demo {...args} process="lost" notice={{ tone: 'danger', text: 'El proceso se perdió.' }} />
    </div>
  ),
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { send } from '../../session/__stories__/demo';
import * as sessions from '../../session/__stories__/fixtures';
import type { Session } from '../../session/model';
import { SESSION_NODE_SIZE, SessionNode } from '../../session/SessionNode';
import type { DiffMode } from '../DiffFile';
import { codexReview, conflictReview, revisitReview, typographyReview } from './fixtures';
import { reviewTotals, type Review } from '../model';
import { ReviewSheet } from '../ReviewSheet';

const REVIEWS = {
  tipografia: typographyReview,
  conflicto: conflictReview,
  revisita: revisitReview,
  codex: codexReview,
} satisfies Record<string, Review>;

type ReviewKey = keyof typeof REVIEWS;

/** El nodo de la sesión que se revisa, con las cuentas de su revisión y lo que se le pidió. */
const sessionOf = (review: Review): Session => ({
  ...sessions.review,
  id: review.sessionId,
  title: review.title,
  provider: review.provider,
  changes: reviewTotals(review),
  messages: sessions.review.messages.map((message) =>
    message.role === 'user' && review.goal ? { ...message, parts: [{ type: 'text', text: review.goal }] } : message,
  ),
});

interface FrameProps {
  review: ReviewKey;
  mode: DiffMode;
  /** Abierta al cargar. Cerrada, pulsa «Revisar cambios» en el nodo para verla nacer. */
  open: boolean;
}

/** La mesa reducida a lo que importa: el nodo de la sesión y la hoja que nace de él. */
function Frame({ review: key, mode, open }: FrameProps) {
  const review = REVIEWS[key];
  const node = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<Session>(() => sessionOf(review));
  const [sheet, setSheet] = useState<{ open: boolean; origin: DOMRect | null; openAt?: string }>({ open: false, origin: null });

  useLayoutEffect(() => {
    setSession(sessionOf(review));
    setSheet({ open, origin: open ? (node.current?.getBoundingClientRect() ?? null) : null });
  }, [review, open]);

  const frame: CSSProperties = { display: 'flex', alignItems: 'center', minHeight: '100vh', padding: 48, boxSizing: 'border-box' };
  return (
    <div style={frame}>
      <div ref={node} style={{ ...SESSION_NODE_SIZE, flex: 'none' }}>
        <SessionNode
          session={session}
          detail="near"
          onAction={(action) => {
            if (action === 'review') setSheet({ open: true, origin: node.current?.getBoundingClientRect() ?? null });
          }}
          onOpenChanges={(path) => setSheet({ open: true, origin: node.current?.getBoundingClientRect() ?? null, openAt: path })}
        />
      </div>
      <ReviewSheet
        key={`${key}-${mode}`}
        review={review}
        defaultMode={mode}
        isOpen={sheet.open}
        origin={sheet.origin}
        openAt={sheet.openAt}
        onClose={() => setSheet({ open: false, origin: null })}
        onRequestChanges={(_comments, message) => setSession((current) => send(current, message))}
        onAskToResolve={() => setSession((current) => send(current, `Resuelve el conflicto con ${review.base} y vuelve a pasar los checks.`))}
        onIntegrate={() => setSession((current) => ({ ...current, declared: undefined, integration: 'queued' }))}
      />
    </div>
  );
}

const meta = {
  title: 'Patterns/Session/Review',
  component: Frame,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { review: 'tipografia', mode: 'unified', open: true },
  argTypes: {
    review: { control: 'select', options: Object.keys(REVIEWS) },
    mode: { control: 'inline-radio', options: ['unified', 'split'] },
    open: { control: 'boolean' },
  },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Claude terminó con plan y contrato: lo arriesgado arriba, después las fases y al final lo generado. */
export const Default: Story = {};

export const Playground: Story = {};

/** La misma revisión con antes y después lado a lado. */
export const Dividido: Story = { args: { mode: 'split' } };

/** Codex no da plan ni pasos: el índice va por carpetas y los trozos no dicen quién los hizo. */
export const SinHistoria: Story = { args: { review: 'codex' } };

/** Al integrar, `tokens.css` choca con main: el verbo pasa a ser pedir que lo resuelva. */
export const Conflicto: Story = { args: { review: 'conflicto' } };

/** Volvió tras pedirle cambios: lo que ya habías visto sigue visto, salvo lo que tocó otra vez. */
export const Revisita: Story = { args: { review: 'revisita' } };

/** Cerrada: pulsa «Revisar cambios» en el nodo para ver cómo nace de él, y Esc para devolverla. */
export const DesdeElNodo: Story = { args: { open: false } };

import { Case, Cases, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Skeleton } from './Skeleton';

const fila = { display: 'flex', alignItems: 'center', gap: 'var(--ph-gap-inline)', height: 'var(--ph-size-row)', padding: '0 var(--ph-inset-row)' } as const;
const lista = { display: 'flex', flexDirection: 'column', gap: 'var(--ph-gap-stack)' } as const;
const tarjeta = {
  display: 'flex', flexDirection: 'column', gap: 'var(--ph-gap-related)', padding: 'var(--ph-inset-group)',
  border: '1px solid var(--ph-border)', borderRadius: 'var(--ph-radius-group)', background: 'var(--ph-surface)',
} as const;
const cabecera = { display: 'flex', alignItems: 'center', gap: 'var(--ph-gap-related)' } as const;
const ancho = { width: '14rem' } as const;

const ANCHOS = ['72%', '54%', '80%', '46%'];

export function SkeletonSpecimen() {
  return (
    <Specimen>
      <Section id="skeleton-formas" title="Formas" lede="Línea para texto, bloque para una caja, círculo para un avatar o un icono. El brillo cruza despacio; con movimiento reducido se detiene.">
        <ThemePair>
          <Cases label="Formas de hueso">
            <Case name="line"><div style={ancho}><Skeleton /></div></Case>
            <Case name="lines={3}"><div style={ancho}><Skeleton lines={3} /></div></Case>
            <Case name="block"><div style={ancho}><Skeleton shape="block" /></div></Case>
            <Case name="circle"><Skeleton shape="circle" /></Case>
          </Cases>
        </ThemePair>
      </Section>

      <Section id="skeleton-contexto" title="En contexto" lede="El hueso copia la forma de lo que viene, con sus mismas medidas: así nada salta al llegar el contenido.">
        <ThemePair>
          <div style={{ display: 'grid', gap: 'var(--ph-gap-group)', maxWidth: '22rem' }} aria-busy="true">
            <div style={tarjeta}>
              <div style={lista} aria-label="Sesiones, cargando">
                {ANCHOS.map((w) => (
                  <div key={w} style={fila}>
                    <Skeleton shape="circle" height="var(--ph-size-icon)" />
                    <Skeleton width={w} />
                  </div>
                ))}
              </div>
            </div>
            <div style={tarjeta}>
              <div style={cabecera}>
                <Skeleton shape="circle" />
                <Skeleton lines={2} width="60%" />
              </div>
              <Skeleton shape="block" height="5rem" />
              <Skeleton lines={2} />
            </div>
          </div>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function SkeletonUso() {
  return (
    <Uso
      si={[
        { ejemplo: <div style={ancho}><div style={fila}><Skeleton shape="circle" height="var(--ph-size-icon)" /><Skeleton width="70%" /></div></div>, texto: 'Misma altura y hueco que la fila real: al cargar no se mueve nada.' },
        { ejemplo: <div style={ancho}><Skeleton lines={3} /></div>, texto: 'Texto que tarda (resumen de un agente): varias líneas, la última más corta.' },
      ]}
      no={[
        { ejemplo: <div style={ancho}><Skeleton shape="block" height="6rem" /></div>, texto: 'Un bloque gris que tapa todo el panel sin parecerse a nada de lo que viene.' },
        { ejemplo: <div style={{ ...ancho, display: 'flex', gap: 'var(--ph-gap-inline)' }}><Skeleton shape="block" height="var(--ph-size-control)" width="6rem" /><Skeleton shape="block" height="var(--ph-size-control)" width="6rem" /></div>, texto: 'Huesos en lugar de botones: una acción se deshabilita o se pone pendiente.' },
      ]}
    />
  );
}

export function SkeletonTokens() {
  return (
    <TablaTokens
      label="Tokens de Skeleton"
      filas={[
        ['fill', '.925', '.26', 'Hueso.'],
        ['fill-hover', '.90', '.30', 'Brillo que lo cruza.'],
        ['space-12 · space-8', '0,75 · 0,5 rem', 'igual', 'Alto de línea y separación entre líneas.'],
        ['space-48 · size-control', '3 · 2,25 rem', 'igual', 'Alto por defecto del bloque y diámetro del círculo.'],
        ['radius-mark · radius-control · radius-pill', '0,375 · 0,625 rem · cápsula', 'igual', 'Línea, bloque y círculo.'],
        ['duration-sweep · ease-in-out', '1960 ms', 'igual', 'Ciclo del brillo; quieto con movimiento reducido.'],
      ]}
    />
  );
}

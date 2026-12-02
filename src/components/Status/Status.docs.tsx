import { Case, Cases, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Status } from './Status';

export function StatusSpecimen() {
  return (
    <Specimen>
      <Section id="status-estados" title="Los cinco estados" lede="Verde vivo solo para «Trabajando». «Listo» es un check neutro; «En pausa», un punto gris.">
        <ThemePair>
          <Cases label="Estados de proceso">
            <Case name="working · live"><Status status="working" live /></Case>
            <Case name="attention"><Status status="attention" /></Case>
            <Case name="error"><Status status="error" /></Case>
            <Case name="done"><Status status="done" /></Case>
            <Case name="paused"><Status status="paused" /></Case>
          </Cases>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function StatusUso() {
  return (
    <Uso
      si={[
        { ejemplo: <Status status="attention" />, texto: 'Sesión que espera respuesta: punto vivo y la palabra.' },
        { ejemplo: <Status status="working" live>Compilando</Status>, texto: 'Otra palabra para el mismo estado, cuando dice mejor qué pasa.' },
      ]}
      no={[
        { ejemplo: <Status status="done" style={{ color: 'var(--ph-success)' }} />, texto: '«Listo» en verde: se confunde con «Trabajando».' },
        { ejemplo: <Status status="error" style={{ color: 'var(--ph-danger)' }}>La compilación falló por un error de tipos</Status>, texto: 'Una frase entera en color: el color es para el punto.' },
      ]}
    />
  );
}

export function StatusTokens() {
  return (
    <TablaTokens
      label="Tokens de Status"
      filas={[
        ['working', '= sys-green', '= sys-green', 'Punto de «Trabajando».'],
        ['attention', '= sys-yellow', '= sys-yellow', 'Punto de «Necesita atención».'],
        ['sys-red', 'vivo', 'vivo', 'Punto de «Error».'],
        ['ink-3 · ink-2', '.56 · .45', '.60 · .74', 'Punto de «En pausa»; check de «Listo».'],
        ['type-support', '400 13/18', 'igual', 'Palabra.'],
        ['space-8 · gap-inline', '0,5 · 0,5 rem', 'igual', 'Tamaño del punto y separación.'],
        ['duration-pulse · ease-in-out', '2240 ms', 'igual', 'Pulso del punto vivo; quieto con movimiento reducido.'],
      ]}
    />
  );
}

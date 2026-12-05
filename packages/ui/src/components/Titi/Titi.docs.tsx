import { Status } from '../Status/Status';
import { Case, Cases, Rows, Section, Specimen, TablaTokens, ThemePair, Uso } from '../docs/Specimen';
import { Titi } from './Titi';

const fila = { display: 'inline-flex', alignItems: 'center', gap: 'var(--ph-gap-inline)', font: 'var(--ph-type-control)', color: 'var(--ph-ink)' } as const;

export function TitiSpecimen() {
  return (
    <Specimen>
      <Section id="titi-animo" title="Ánimo" lede="La cara sigue al estado del agente. Trabajando flota y parpadea; en pausa se aparta. El punto acompaña; la palabra la pone quien lo contiene.">
        <ThemePair>
          <Cases label="Ánimos de Titi">
            <Case name="Reposo"><Titi size="lg" mood="idle" /></Case>
            <Case name="Trabajando"><Titi size="lg" mood="working" live /></Case>
            <Case name="Atención"><Titi size="lg" mood="attention" /></Case>
            <Case name="Error"><Titi size="lg" mood="error" /></Case>
            <Case name="Listo"><Titi size="lg" mood="done" /></Case>
            <Case name="En pausa"><Titi size="lg" mood="paused" /></Case>
          </Cases>
        </ThemePair>
      </Section>

      <Section id="titi-tamanos" title="Tamaños" lede="sm en filas, md en barras, lg en paneles y xl solo en la primera pantalla, donde no lleva punto.">
        <ThemePair>
          <Rows>
            <Cases label="Tamaños de Titi">
              <Case name="sm"><Titi size="sm" mood="working" live /></Case>
              <Case name="md"><Titi size="md" mood="working" live /></Case>
              <Case name="lg"><Titi size="lg" mood="working" live /></Case>
              <Case name="xl"><Titi size="xl" /></Case>
            </Cases>
          </Rows>
        </ThemePair>
      </Section>
    </Specimen>
  );
}

export function TitiUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <span style={fila}><Titi size="sm" mood="attention" /> Migrar tokens <Status status="attention">Permiso</Status></span>,
          texto: 'Un Titi por agente, con su estado también en palabras.',
        },
        {
          ejemplo: <Titi size="lg" mood="idle" label="Phantom" />,
          texto: 'Solo, con nombre accesible, cuando representa a Phantom.',
        },
      ]}
      no={[
        {
          ejemplo: <span style={fila}><Titi size="sm" /><Titi size="sm" /> Configuración</span>,
          texto: 'Como icono decorativo de algo que no es un agente.',
        },
        {
          ejemplo: <Titi size="lg" mood="error" />,
          texto: 'Solo la cara para decir «error»: falta la palabra.',
        },
      ]}
    />
  );
}

export function TitiTokens() {
  return (
    <TablaTokens
      label="Tokens de Titi"
      filas={[
        ['titi-body · titi-eyes', 'lavanda claro · casi negro', 'igual', 'Cuerpo y ojos de la base canónica de V3: los mismos en los dos temas.'],
        ['titi-shadow', 'sombra de contacto', 'igual', 'Separa el cuerpo claro del fondo.'],
        ['titi-edge', 'contorno tenue', 'sin contorno', 'Solo en claro.'],
        ['size-titi-sm · md · lg · xl', '1,25 · 2 · 4 · 7,5 rem', 'igual', 'Lado de la caja cuadrada (9u de V3).'],
        ['duration-drift · duration-blink · titi-drift', '3,2 s · 5,6 s · 6 %', 'igual', 'Flotar, parpadeo y recorrido. Quieto con movimiento reducido.'],
        ['press-dim', '0,6', 'igual', 'Opacidad en pausa.'],
      ]}
    />
  );
}

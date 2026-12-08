import { useMemo, useRef, useState, type ComponentPropsWithoutRef, type KeyboardEvent, type Ref } from 'react';
import { ComboBox, InputContext, ListBox, ListBoxItem, useContextProps } from 'react-aria-components';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { IconButton } from '../../components/IconButton/IconButton';
import { Kbd } from '../../components/Kbd/Kbd';
import { PopoverPanel } from '../../components/Popover/Popover';
import { cx } from '../../internal/cx';
import { commandOf, commandsFor, type Command, type CommandId } from './commands';
import { useCommands, useRunCommand } from './CommandProvider';
import * as styles from './Composer.css';
import { PALETTE_KIND_WORD, paletteMatches, type PaletteItem } from './palette';
import { useDictationField } from './useVoice';

export interface ComposerTarget {
  /** A quién va lo que escribes: «Phantom» o la sesión elegida. */
  label: string;
  icon?: IconName;
}

export interface ComposerProps {
  /** Destino del prompt. Por defecto, Phantom. */
  target?: ComposerTarget;
  /** Vuelve el destino a Phantom. Sin él, el destino no se puede quitar. */
  onClearTarget?: () => void;
  /** Texto libre enviado con Enter. */
  onSend?: (text: string) => void;
  /** Comando elegido con `/`. Sin él, dentro de un `CommandProvider` se ejecuta en el registro. */
  onCommand?: (id: CommandId) => void;
  /** Phantom te escucha (se le habla a Titi, no al campo): el campo enseña lo que se va oyendo. */
  listening?: boolean;
  /** Lo que se va oyendo: se escribe en el campo mientras hablas y queda ahí para corregir o enviar. */
  transcript?: string;
  /** Phantom está respondiendo: el envío espera. */
  busy?: boolean;
  /** Detiene la respuesta en curso. Con él, mientras responde el botón de enviar pasa a ser «Detener». */
  onStop?: () => void;
  /**
   * A dónde se puede ir desde el campo (sesiones, objetos, tareas, proyectos). Al escribir texto libre se sugieren
   * las que coinciden; elegir una llama a `onGo` y no envía nada. Sin elegir ninguna, Enter sigue enviando el texto.
   */
  places?: readonly PaletteItem[];
  onGo?: (place: PaletteItem) => void;
  /** El campo, para enfocarlo desde fuera (Ctrl K). */
  inputRef?: Ref<HTMLTextAreaElement>;
  className?: string;
}

/** Phantom va sin icono: su presencia es Titi, a su lado en la isla. */
export const PHANTOM_TARGET: ComposerTarget = { label: 'Phantom' };

/** Una fila de la lista: un comando (`/`) o un sitio al que ir (texto libre). */
interface Entry { id: string; command?: Command; place?: PaletteItem }
const GO = 'go:';

/**
 * El campo es un `<textarea>` que crece con lo escrito (hasta un tope, con scroll fino dentro): el ComboBox le da
 * sus atributos por `InputContext`, como a un `Input`, y las sugerencias siguen igual.
 */
function GrowingInput({ ref, ...props }: ComponentPropsWithoutRef<'textarea'> & { ref?: Ref<HTMLTextAreaElement> }) {
  const [merged, mergedRef] = useContextProps(props as never, (ref ?? null) as never, InputContext) as unknown as [ComponentPropsWithoutRef<'textarea'>, Ref<HTMLTextAreaElement>];
  return <textarea {...merged} ref={mergedRef} rows={1} />;
}

const slashQuery = (text: string) => (text.startsWith('/') ? text.slice(1).trim().toLowerCase() : null);

/**
 * El campo de Phantom: «Pide o busca…». Texto libre es un prompt para su destino; `/` abre los comandos del
 * registro que valen ahora (los mismos que Phantom puede ejecutar en la mesa).
 *
 * @status alpha
 */
export function Composer({
  target = PHANTOM_TARGET,
  onClearTarget,
  onSend,
  onCommand,
  listening = false,
  transcript,
  busy = false,
  onStop,
  places,
  onGo,
  inputRef,
  className,
}: ComposerProps) {
  const [text, setText] = useState('');
  const root = useRef<HTMLDivElement>(null);

  /* Lo que se oye se suma a lo ya escrito: al callar, queda ahí para corregir o enviar con Enter. */
  useDictationField(listening, transcript, text, setText);
  const commands = useCommands();
  const run = useRunCommand(onCommand);
  const query = slashQuery(text);

  /* Solo lo que se puede hacer: con callback propio todo el registro; si no, lo que tiene manejador. */
  const available = useMemo(
    () => commandsFor('composer').filter((command) => onCommand != null || commands?.can(command.id)),
    [commands, onCommand],
  );
  /* El atajo de hablar se enseña en el propio campo, si la mesa sabe escuchar. */
  const talk = commands?.can('voice.toggle') ? commandOf('voice.toggle').shortcut : undefined;
  const matches = query == null ? [] : available.filter((command) => command.label.toLowerCase().includes(query));
  /* Texto libre: a dónde ir. Mientras se dicta no se sugiere: lo oído cambia a cada momento. */
  const going = useMemo(() => (query == null && places && onGo && !listening ? paletteMatches(text, places) : []), [query, places, onGo, listening, text]);
  const entries = useMemo<Entry[]>(
    () => (query != null ? matches.map((command) => ({ id: command.id, command })) : going.map((place) => ({ id: `${GO}${place.id}`, place }))),
    // `matches` se recalcula en cada pintado: lo que lo define es la consulta y lo disponible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, available, going],
  );

  const send = () => {
    const prompt = text.trim();
    if (!prompt || busy || query != null) return;
    onSend?.(prompt);
    setText('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    /* Con una sugerencia resaltada, Enter va a ella (lo resuelve la lista); sin ninguna, envía el texto. */
    if (event.key === 'Enter' && !event.shiftKey && query == null && !event.currentTarget.getAttribute('aria-activedescendant')) {
      event.preventDefault();
      send();
    } else if (event.key === 'Escape' && !text) {
      event.currentTarget.blur();
    }
  };

  return (
    <div ref={root} className={cx(styles.root, className)} data-listening={listening ? '' : undefined}>
      <span className={styles.target} title={`Para ${target.label}`}>
        {target.icon && <Icon name={target.icon} size="sm" />}
        <span className={styles.targetLabel}>{target.label}</span>
        {onClearTarget && (
          <IconButton icon="x" size="sm" shape="pill" aria-label={`Quitar ${target.label}: pedir a Phantom`} onPress={onClearTarget} />
        )}
      </span>
      <ComboBox<Entry>
        aria-label={`Pide a ${target.label} o escribe / para un comando`}
        className={styles.combo}
        items={entries}
        inputValue={text}
        onInputChange={setText}
        selectedKey={null}
        onSelectionChange={(key) => {
          if (key == null) return;
          const entry = entries.find((item) => item.id === key);
          if (entry?.place) onGo?.(entry.place);
          else run?.(key as CommandId);
          setText('');
        }}
        defaultFilter={() => true}
        allowsCustomValue
        menuTrigger="input"
      >
        <GrowingInput ref={inputRef} className={styles.input} placeholder={listening ? 'Te escucho…' : `Pide o busca…  / comandos${talk ? `  ${talk} hablar` : ''}`} onKeyDown={onKeyDown} />
        <PopoverPanel placement="top start" triggerRef={root} className={styles.popover}>
          <ListBox<Entry> className={styles.list} aria-label={query != null ? 'Comandos' : 'Ir a'}>
            {({ id, command, place }) =>
              command ? (
                <ListBoxItem id={id} textValue={command.label} className={styles.item}>
                  {command.icon && <Icon name={command.icon} size="sm" />}
                  <span className={styles.itemLabel}>{command.label}</span>
                  {command.shortcut && <Kbd size="sm" variant="plain">{command.shortcut}</Kbd>}
                </ListBoxItem>
              ) : (
                <ListBoxItem id={id} textValue={place!.label} aria-label={['Ir a ' + place!.label, place!.detail, PALETTE_KIND_WORD[place!.kind]].filter(Boolean).join(', ')} className={styles.item}>
                  {place!.icon && <Icon name={place!.icon} size="sm" />}
                  <span className={styles.itemLabel}>
                    {place!.label}
                    {place!.detail && <span className={styles.itemDetail}> · {place!.detail}</span>}
                  </span>
                  <span className={styles.itemDetail}>{PALETTE_KIND_WORD[place!.kind]}</span>
                </ListBoxItem>
              )
            }
          </ListBox>
        </PopoverPanel>
      </ComboBox>
      {/* Enviar va un tamaño por debajo del campo: su canto y el del campo no se tocan. */}
      <span className={styles.send}>
        {commands?.can('voice.toggle') && (
          <IconButton
            icon="mic"
            variant={listening ? 'secondary' : 'ghost'}
            shape="pill"
            size="sm"
            aria-label={commandOf('voice.toggle').label}
            aria-pressed={listening}
            onPress={() => run?.('voice.toggle')}
          />
        )}
        <IconButton
          icon={busy ? 'stop' : 'arrow-up'}
          variant={(busy && onStop) || (text.trim() && query == null) ? 'secondary' : 'ghost'}
          shape="pill"
          size="sm"
          aria-label={busy ? (onStop ? `Detener a ${target.label}` : `${target.label} está respondiendo`) : `Enviar a ${target.label}`}
          isDisabled={busy ? !onStop : !text.trim() || query != null}
          onPress={busy ? onStop : send}
        />
      </span>
    </div>
  );
}

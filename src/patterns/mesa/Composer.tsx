import { useEffect, useMemo, useState, type KeyboardEvent, type Ref } from 'react';
import { ComboBox, Input, ListBox, ListBoxItem } from 'react-aria-components';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { IconButton } from '../../components/IconButton/IconButton';
import { Kbd } from '../../components/Kbd/Kbd';
import { PopoverPanel } from '../../components/Popover/Popover';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../components/cx';
import { commandOf, commandsFor, type Command, type CommandId } from './commands';
import { useCommands, useRunCommand } from './CommandProvider';
import styles from './Composer.module.css';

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
  /**
   * Dictado: enciende o apaga el micrófono. Sin él, no hay botón de voz. Quien monta el campo pone el
   * reconocimiento; el campo solo enseña lo que se va oyendo.
   */
  onVoice?: () => void;
  /** El micrófono está abierto. */
  listening?: boolean;
  /** Lo que se va oyendo: se escribe en el campo mientras hablas y queda ahí para corregir o enviar. */
  transcript?: string;
  /** Phantom está respondiendo: el envío espera. */
  busy?: boolean;
  /** El campo, para enfocarlo desde fuera (Ctrl K). */
  inputRef?: Ref<HTMLInputElement>;
  className?: string;
}

/** Phantom va sin icono: su presencia es Titi, en el dock. */
export const PHANTOM_TARGET: ComposerTarget = { label: 'Phantom' };

const slashQuery = (text: string) => (text.startsWith('/') ? text.slice(1).trim().toLowerCase() : null);

/**
 * El campo del dock: «Pide o busca…». Texto libre es un prompt para su destino; `/` abre los comandos del
 * registro que valen ahora (los mismos que Phantom puede ejecutar en la mesa).
 *
 * @status alpha
 */
export function Composer({
  target = PHANTOM_TARGET,
  onClearTarget,
  onSend,
  onCommand,
  onVoice,
  listening = false,
  transcript,
  busy = false,
  inputRef,
  className,
}: ComposerProps) {
  const [text, setText] = useState('');
  const voice = commandOf('voice.toggle');

  /* Lo que se oye va al campo: al callar, queda ahí para corregir o enviar con Enter. */
  useEffect(() => {
    if (listening && transcript != null) setText(transcript);
  }, [listening, transcript]);
  const commands = useCommands();
  const run = useRunCommand(onCommand);
  const query = slashQuery(text);

  /* Solo lo que se puede hacer: con callback propio todo el registro; si no, lo que tiene manejador. */
  const available = useMemo(
    () => commandsFor('composer').filter((command) => onCommand != null || commands?.can(command.id)),
    [commands, onCommand],
  );
  const matches = query == null ? [] : available.filter((command) => command.label.toLowerCase().includes(query));

  const send = () => {
    const prompt = text.trim();
    if (!prompt || busy || query != null) return;
    onSend?.(prompt);
    setText('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && query == null) {
      event.preventDefault();
      send();
    } else if (event.key === 'Escape' && !text) {
      event.currentTarget.blur();
    }
  };

  return (
    <div className={cx(styles.root, className)} data-listening={listening ? '' : undefined}>
      <span className={styles.target} title={`Para ${target.label}`}>
        {target.icon && <Icon name={target.icon} size="sm" />}
        <span className={styles['target-label']}>{target.label}</span>
        {onClearTarget && (
          <IconButton icon="x" size="sm" shape="pill" aria-label={`Quitar ${target.label}: pedir a Phantom`} onPress={onClearTarget} />
        )}
      </span>
      <ComboBox<Command>
        aria-label={`Pide a ${target.label} o escribe / para un comando`}
        className={styles.combo}
        items={matches}
        inputValue={text}
        onInputChange={setText}
        selectedKey={null}
        onSelectionChange={(key) => {
          if (key == null) return;
          run?.(key as CommandId);
          setText('');
        }}
        defaultFilter={() => true}
        allowsCustomValue
        menuTrigger="input"
      >
        <Input ref={inputRef} className={styles.input} placeholder={listening ? 'Te escucho…' : 'Pide o busca…  / comandos'} onKeyDown={onKeyDown} />
        <PopoverPanel placement="top start" className={styles.popover}>
          <ListBox<Command> className={styles.list}>
            {(command) => (
              <ListBoxItem id={command.id} textValue={command.label} className={styles.item}>
                {command.icon && <Icon name={command.icon} size="sm" />}
                <span className={styles['item-label']}>{command.label}</span>
                {command.shortcut && <Kbd size="sm" variant="plain">{command.shortcut}</Kbd>}
              </ListBoxItem>
            )}
          </ListBox>
        </PopoverPanel>
      </ComboBox>
      {onVoice && (
        <Tooltip content={listening ? 'Dejar de dictar' : voice.label} shortcut={voice.shortcut}>
          <IconButton
            icon={voice.icon!}
            variant={listening ? 'secondary' : 'ghost'}
            shape="pill"
            size="sm"
            aria-label={voice.label}
            aria-pressed={listening}
            onPress={onVoice}
          />
        </Tooltip>
      )}
      <IconButton
        icon={busy ? 'stop' : 'chevron-up'}
        variant={text.trim() && query == null ? 'secondary' : 'ghost'}
        shape="pill"
        size="sm"
        aria-label={busy ? `${target.label} está respondiendo` : `Enviar a ${target.label}`}
        isDisabled={busy || !text.trim() || query != null}
        onPress={send}
      />
    </div>
  );
}

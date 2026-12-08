/**
 * El selector de modelo de una sesión. Con pocos modelos es un menú; con muchos (OpenCode lista cientos), un
 * buscador. Siempre ofrece volver al predeterminado del proveedor (`chat.configure` con `model: null`).
 */
import { useState } from 'react';
import { ListBox as AriaListBox, ListBoxItem as AriaListBoxItem } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { Menu } from '../../components/Menu/Menu';
import { Popover } from '../../components/Popover/Popover';
import { SearchField } from '../../components/SearchField/SearchField';
import { SESSION_PROVIDER_ICON, type SessionProvider } from './model';
import * as picker from './ModelPicker.css';
import * as styles from './SessionNode.css';

/** A partir de cuántos modelos el menú pasa a buscador. */
export const MODEL_SEARCH_FROM = 12;
/** Cuántos resultados se pintan a la vez: el resto se alcanza afinando la búsqueda. */
const SHOWN = 40;
const DEFAULT_ID = '\u0000default';
export const MODEL_DEFAULT_LABEL = 'Predeterminado del proveedor';

/** Los modelos que encajan con lo escrito: todas las palabras, en cualquier orden, sin distinguir mayúsculas. */
export function filterModels(models: readonly string[], query: string): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? models.filter((id) => words.every((word) => id.toLowerCase().includes(word))) : [...models];
}

export interface ModelPickerProps {
  provider: SessionProvider;
  models: readonly string[];
  /** Lo que elegiste (`requestedModel`). Sin él, la sesión usa el predeterminado. */
  requested?: string;
  /** Lo que el proveedor dijo usar. */
  observed?: string;
  isDisabled?: boolean;
  /** `null`: volver al predeterminado. */
  onPick: (model: string | null) => void;
}

export function ModelPicker({ provider, models, requested, observed, isDisabled, onPick }: ModelPickerProps) {
  const [query, setQuery] = useState('');
  const model = requested ?? observed;
  const trigger = (
    <Button
      variant="ghost"
      size="sm"
      icon={SESSION_PROVIDER_ICON[provider]}
      iconEnd="chevron-down"
      isDisabled={isDisabled}
      aria-label={`Modelo: ${model ?? 'por defecto'}${observed && observed !== model ? ` (el proveedor usa ${observed})` : ''}`}
    >
      {model ?? 'Modelo por defecto'}
    </Button>
  );
  const pick = (key: string) => onPick(key === DEFAULT_ID ? null : key);

  if (models.length <= MODEL_SEARCH_FROM) {
    return (
      <Menu
        placement="top start"
        aria-label="Modelo"
        selectionMode="single"
        selectedKeys={[requested ?? DEFAULT_ID]}
        items={[{ id: DEFAULT_ID, label: MODEL_DEFAULT_LABEL }, ...models.map((id) => ({ id, label: id }))]}
        onAction={(key) => pick(String(key))}
        trigger={trigger}
      />
    );
  }

  const found = filterModels(models, query);
  return (
    <Popover placement="top start" aria-label="Modelo" trigger={trigger} onOpenChange={(open) => { if (!open) setQuery(''); }}>
      {(close) => (
        <div className={picker.panel}>
          <SearchField aria-label="Buscar modelo" placeholder={`Buscar entre ${models.length} modelos`} size="sm" value={query} onChange={setQuery} autoFocus />
          <AriaListBox
            className={picker.list}
            aria-label="Modelos"
            selectionMode="none"
            onAction={(key) => { pick(String(key)); close(); }}
            renderEmptyState={() => <p className={picker.more}>Ningún modelo encaja con «{query}».</p>}
          >
            {query ? null : (
              <AriaListBoxItem id={DEFAULT_ID} className={styles.mention} textValue={MODEL_DEFAULT_LABEL}>
                <Icon name={requested ? 'refresh' : 'check'} size="sm" className={styles.stepicon} />
                {MODEL_DEFAULT_LABEL}
              </AriaListBoxItem>
            )}
            {found.slice(0, SHOWN).map((id) => (
              <AriaListBoxItem key={id} id={id} className={styles.mention} textValue={id}>
                {id === requested ? <Icon name="check" size="sm" className={styles.stepicon} /> : null}
                {id}
              </AriaListBoxItem>
            ))}
          </AriaListBox>
          {found.length > SHOWN ? <p className={picker.more}>{found.length - SHOWN} más: afina la búsqueda.</p> : null}
        </div>
      )}
    </Popover>
  );
}

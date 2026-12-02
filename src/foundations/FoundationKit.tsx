import { useState } from 'react';
import type { HTMLAttributes, ReactNode, SVGProps } from 'react';
import {
  Button,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
  TextField,
  ToggleButton,
} from 'react-aria-components';
import type { ButtonProps, Key, TextFieldProps, ToggleButtonProps } from 'react-aria-components';
import './foundation-kit.css';

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

/** Distancia del menú a su control: debe coincidir con --ph-float-offset (6px). */
const FLOAT_OFFSET = 6;

/* ---------- Icon ---------- */

const ICONS = {
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
  terminal: 'M5 8l4 4-4 4M12 16h7',
  branch: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
  play: 'M7 4.5v15l12-7.5z',
  stop: 'M6 6h12v12H6z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M18 6L6 18',
  'chevron-down': 'M6 9l6 6 6-6',
  'chevron-right': 'M9 6l6 6-6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  warning: 'M12 4L2.5 20h19zM12 10v4.5M12 17.5v.01',
  bot: 'M5 9h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM12 9V5M12 4v.01M9 14v.01M15 14v.01',
  sparkles: 'M12 3c.6 4.5 1.5 5.4 6 6-4.5.6-5.4 1.5-6 6-.6-4.5-1.5-5.4-6-6 4.5-.6 5.4-1.5 6-6zM19 16v4M17 18h4',
  sidebar: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 4v16',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4',
  more: 'M5 12v.01M12 12v.01M19 12v.01',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8v.01',
} as const;

export type IconName = keyof typeof ICONS;

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: 'sm' | 'md' | 'lg';
}

export function Icon({ name, size = 'md', className, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
      className={cx('demo-icon', className)}
      data-size={size}
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/* ---------- Estado ---------- */

export type DemoStatusKey = 'working' | 'attention' | 'done' | 'paused';

const STATUS_LABEL: Record<DemoStatusKey, string> = {
  working: 'Trabajando',
  attention: 'Atención',
  done: 'Listo',
  paused: 'En pausa',
};

/** Contrato de color: punto + palabra; «Listo» es un check neutro. */
export function DemoStatus({ status, className, ...rest }: { status: DemoStatusKey } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span {...rest} className={cx('demo-status', className)}>
      {status === 'done'
        ? <Icon name="check" size="sm" className="demo-status-check" />
        : <span className="demo-dot" data-status={status} aria-hidden="true" />}
      {STATUS_LABEL[status]}
    </span>
  );
}

/* ---------- Botones ---------- */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

export interface DemoButtonProps extends Omit<ButtonProps, 'className' | 'children'> {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  className?: string;
  children?: ReactNode;
}

export function DemoButton({ variant = 'secondary', size = 'md', icon, className, children, ...rest }: DemoButtonProps) {
  return (
    <Button {...rest} className={cx('demo-btn', className)} data-variant={variant} data-size={size}>
      {icon && <Icon name={icon} />}
      {children}
    </Button>
  );
}

export interface DemoIconButtonProps extends Omit<ButtonProps, 'className' | 'children'> {
  icon: IconName;
  'aria-label': string;
  variant?: Variant;
  size?: Size;
  className?: string;
}

export function DemoIconButton({ icon, variant = 'ghost', size = 'md', className, ...rest }: DemoIconButtonProps) {
  return (
    <Button {...rest} className={cx('demo-btn', className)} data-variant={variant} data-size={size} data-icon-only="">
      <Icon name={icon} />
    </Button>
  );
}

/* ---------- Campo ---------- */

export interface DemoFieldProps extends Omit<TextFieldProps, 'className' | 'children'> {
  label: ReactNode;
  placeholder?: string;
  className?: string;
}

export function DemoField({ label, placeholder, className, ...rest }: DemoFieldProps) {
  return (
    <TextField {...rest} className={cx('demo-field', className)}>
      <Label className="demo-label">{label}</Label>
      <Input className="demo-input" placeholder={placeholder} />
    </TextField>
  );
}

/* ---------- Chip ---------- */

export interface DemoChipProps extends HTMLAttributes<HTMLSpanElement> {
  dot?: 'working' | 'attention' | 'paused';
}

export function DemoChip({ dot, className, children, ...rest }: DemoChipProps) {
  return (
    <span {...rest} className={cx('demo-chip', className)}>
      {dot && <span className="demo-dot" data-status={dot} aria-hidden="true" />}
      {children}
    </span>
  );
}

/* ---------- Fila ---------- */

export interface DemoRowProps extends Omit<ToggleButtonProps, 'className' | 'children'> {
  icon?: IconName;
  meta?: ReactNode;
  className?: string;
  children?: ReactNode;
}

export function DemoRow({ icon, meta, className, children, ...rest }: DemoRowProps) {
  return (
    <ToggleButton {...rest} className={cx('demo-row', className)}>
      {icon && <Icon name={icon} />}
      <span className="demo-text">{children}</span>
      {meta != null && <span className="demo-meta">{meta}</span>}
    </ToggleButton>
  );
}

/* ---------- Select y menú ---------- */

export interface DemoOption {
  id: string;
  label: string;
  icon?: IconName;
}

export interface DemoSelectProps {
  label?: ReactNode;
  'aria-label'?: string;
  options: DemoOption[];
  placeholder?: string;
  selectedKey?: Key | null;
  defaultSelectedKey?: Key;
  onSelectionChange?: (key: Key | null) => void;
  isDisabled?: boolean;
  className?: string;
}

export function DemoSelect({ label, options, className, ...rest }: DemoSelectProps) {
  return (
    <Select {...rest} className={cx('demo-field', className)}>
      {label != null && <Label className="demo-label">{label}</Label>}
      <Button className="demo-select-trigger">
        <SelectValue className="demo-text" />
        <Icon name="chevron-down" />
      </Button>
      <Popover className="demo-popover" placement="bottom start" offset={FLOAT_OFFSET}>
        <ListBox className="demo-listbox">
          {options.map((o) => (
            <ListBoxItem key={o.id} id={o.id} textValue={o.label} className="demo-item">
              {({ isSelected }) => (
                <>
                  {o.icon && <Icon name={o.icon} />}
                  <span className="demo-text">{o.label}</span>
                  {isSelected && <Icon name="check" />}
                </>
              )}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}

export interface DemoMenuItem extends DemoOption {
  selected?: boolean;
  disabled?: boolean;
}

/** Lista estática con el aspecto del menú desplegable. */
export function DemoMenu({ items, className, ...rest }: { items: DemoMenuItem[] } & HTMLAttributes<HTMLUListElement>) {
  return (
    <ul {...rest} className={cx('demo-menu', className)}>
      {items.map((o) => (
        <li
          key={o.id}
          className="demo-item"
          data-selected={o.selected ? '' : undefined}
          data-disabled={o.disabled ? '' : undefined}
        >
          {o.icon && <Icon name={o.icon} />}
          <span className="demo-text">{o.label}</span>
          {o.selected && <Icon name="check" />}
        </li>
      ))}
    </ul>
  );
}

/* ---------- Panel y toast ---------- */

export interface DemoPanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  plane?: 'well' | 'flat' | 'raised' | 'float';
  title?: ReactNode;
}

export function DemoPanel({ plane = 'flat', title, className, children, ...rest }: DemoPanelProps) {
  return (
    <section {...rest} className={cx('demo-panel', className)} data-plane={plane}>
      {title != null && <header className="demo-panel-head">{title}</header>}
      {children}
    </section>
  );
}

const TONE_ICON: Record<'info' | 'success' | 'warning' | 'danger', IconName> = {
  info: 'info',
  success: 'check',
  warning: 'warning',
  danger: 'warning',
};

export interface DemoToastProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: keyof typeof TONE_ICON;
  title: ReactNode;
}

export function DemoToast({ tone = 'info', title, className, children, ...rest }: DemoToastProps) {
  return (
    <div role="status" {...rest} className={cx('demo-toast', className)} data-tone={tone}>
      <Icon name={TONE_ICON[tone]} />
      <div className="demo-toast-body">
        <div className="demo-toast-title">{title}</div>
        {children != null && <div className="demo-toast-text">{children}</div>}
      </div>
    </div>
  );
}

/* ---------- Barra lateral ---------- */

export interface DemoSidebarItem {
  id: string;
  label: string;
  icon?: IconName;
  meta?: string;
  status?: DemoStatusKey;
}

export interface DemoSidebarSection {
  title: string;
  items: DemoSidebarItem[];
}

export interface DemoSidebarProps extends Omit<HTMLAttributes<HTMLElement>, 'onSelect'> {
  sections: DemoSidebarSection[];
  selectedId?: string;
  onSelect?: (id: string) => void;
}

export function DemoSidebar({ sections, selectedId, onSelect, className, ...rest }: DemoSidebarProps) {
  const [inner, setInner] = useState(selectedId);
  const current = selectedId ?? inner;
  return (
    <nav aria-label="Proyectos y sesiones" {...rest} className={cx('demo-sidebar', className)}>
      {sections.map((s) => (
        <div key={s.title} className="demo-sidebar-section">
          <h3 className="demo-sidebar-title">{s.title}</h3>
          {s.items.map((it) => (
            <DemoRow
              key={it.id}
              icon={it.icon ?? (it.status ? 'bot' : 'folder')}
              isSelected={it.id === current}
              onChange={() => {
                setInner(it.id);
                onSelect?.(it.id);
              }}
              meta={it.status ? <DemoStatus status={it.status} /> : it.meta}
            >
              {it.label}
            </DemoRow>
          ))}
        </div>
      ))}
    </nav>
  );
}

import { useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Add01Icon,
  Alert02Icon,
  ArrowDown01Icon,
  ArrowRight01Icon,
  BotIcon,
  Cancel01Icon,
  ComputerTerminal01Icon,
  Copy01Icon,
  Delete02Icon,
  Download01Icon,
  File01Icon,
  Folder01Icon,
  GitBranchIcon,
  InformationCircleIcon,
  LockIcon,
  MoreHorizontalIcon,
  Notification01Icon,
  PauseIcon,
  PlayIcon,
  Search01Icon,
  Settings01Icon,
  SidebarLeftIcon,
  SparklesIcon,
  StopIcon,
  Tick02Icon,
  UserIcon,
} from '@hugeicons/core-free-icons';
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
  folder: Folder01Icon,
  file: File01Icon,
  terminal: ComputerTerminal01Icon,
  branch: GitBranchIcon,
  play: PlayIcon,
  stop: StopIcon,
  pause: PauseIcon,
  search: Search01Icon,
  settings: Settings01Icon,
  plus: Add01Icon,
  x: Cancel01Icon,
  'chevron-down': ArrowDown01Icon,
  'chevron-right': ArrowRight01Icon,
  check: Tick02Icon,
  warning: Alert02Icon,
  bot: BotIcon,
  sparkles: SparklesIcon,
  sidebar: SidebarLeftIcon,
  bell: Notification01Icon,
  more: MoreHorizontalIcon,
  info: InformationCircleIcon,
  copy: Copy01Icon,
  trash: Delete02Icon,
  user: UserIcon,
  lock: LockIcon,
  download: Download01Icon,
} as const;

export type IconName = keyof typeof ICONS;

export interface IconProps {
  name: IconName;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const ICON_PX = { sm: 14, md: 16, lg: 20 } as const;

export function Icon({ name, size = 'md', className }: IconProps) {
  return (
    <HugeiconsIcon
      icon={ICONS[name]}
      size={ICON_PX[size]}
      strokeWidth={1.5}
      color="currentColor"
      aria-hidden
      className={cx('demo-icon', className)}
      data-size={size}
    />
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
  state?: 'entering' | 'visible' | 'exiting';
}

export function DemoToast({ tone = 'info', state, title, className, children, ...rest }: DemoToastProps) {
  return (
    <div role="status" {...rest} className={cx('demo-toast', className)} data-tone={tone} data-state={state}>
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

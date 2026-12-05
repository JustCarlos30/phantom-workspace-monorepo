import { SegmentedControl } from '@ds/components/SegmentedControl/SegmentedControl';
import { Select } from '@ds/components/Select/Select';
import { listThemes, useTheme, type Ambient, type Density } from '@ds/theme';
import * as css from './ThemeBar.css';

const AMBIENTS: Ambient[] = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'cyan', 'none'];

/** Selector de tema provisional: tema, ambiente y densidad. Se irá a Ajustes. */
export function ThemeBar() {
  const { theme, ambient, density, setTheme } = useTheme();
  const themeOptions = [
    { id: 'system', label: 'Sistema' },
    ...listThemes().map((t) => ({ id: t.id, label: t.label })),
  ];
  return (
    <div className={css.bar} data-sheet="">
      <Select
        aria-label="Tema"
        size="sm"
        options={themeOptions}
        selectedKey={theme}
        onSelectionChange={(key) => setTheme({ theme: String(key) })}
      />
      <Select
        aria-label="Ambiente"
        size="sm"
        options={AMBIENTS.map((a) => ({ id: a, label: a }))}
        selectedKey={ambient}
        onSelectionChange={(key) => setTheme({ ambient: key as Ambient })}
      />
      <SegmentedControl<Density>
        aria-label="Densidad"
        size="sm"
        options={[
          { id: 'comfortable', label: 'Holgada' },
          { id: 'compact', label: 'Compacta' },
        ]}
        value={density}
        onChange={(value) => setTheme({ density: value })}
      />
    </div>
  );
}

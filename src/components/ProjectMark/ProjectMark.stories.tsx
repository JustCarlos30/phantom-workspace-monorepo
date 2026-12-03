import type { Meta, StoryObj } from '@storybook/react-vite';
import { ProjectMark, type ProjectMarkTone } from './ProjectMark';

const TONES: ProjectMarkTone[] = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'cyan'];
const VARIANTS = ['monogram', 'folder', 'avatar'] as const;

/** Avatar local de ejemplo (sin red). */
const AVATAR = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#2b3a8f"/><path d="M12 30V16a8 8 0 0 1 16 0v14l-4-3-4 3-4-3z" fill="#fff"/></svg>',
)}`;

const meta = {
  title: 'Components/ProjectMark',
  component: ProjectMark,
  tags: ['!autodocs'],
  args: { name: 'phantom-workspace', tone: 'blue', variant: 'monogram', size: 'md' },
  argTypes: {
    tone: { control: 'select', options: TONES },
    variant: { control: 'inline-radio', options: VARIANTS },
    size: { control: 'inline-radio', options: ['sm', 'md'] },
  },
} satisfies Meta<typeof ProjectMark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { name: 'pixel empires', tone: 'orange' } };
export const Folder: Story = { args: { variant: 'folder' } };
export const Avatar: Story = { args: { variant: 'avatar', src: AVATAR } };
/** Sin imagen (o si falla), el avatar cae al monograma. */
export const AvatarFallback: Story = { args: { variant: 'avatar', src: undefined, tone: 'green', name: 'phantom-mobile' } };
export const Small: Story = { args: { size: 'sm' } };

/** Variante × tono, en los dos tamaños. */
export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${TONES.length}, max-content)`, gap: 'var(--ph-gap-related)', alignItems: 'center' }}>
      {VARIANTS.flatMap((variant) =>
        (['md', 'sm'] as const).flatMap((size) =>
          TONES.map((tone) => (
            <ProjectMark key={`${variant}-${size}-${tone}`} {...args} name={`${tone} proyecto`} tone={tone} variant={variant} size={size} src={AVATAR} />
          )),
        ),
      )}
    </div>
  ),
};

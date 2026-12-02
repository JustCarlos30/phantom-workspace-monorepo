import { create } from 'storybook/theming';

/*
  Tema del marco de Storybook (barra lateral, cabeceras y páginas de docs).
  El marco vive fuera del CSS del sistema y solo admite colores literales, así que
  estos valores son la traducción a hex del tema oscuro de src/foundations/tokens.css.
  Si cambia un neutro o el tinte allí, se actualiza aquí.
*/
const SANS = "'Onest Variable', system-ui, sans-serif";
const MONO = "'Commit Mono', ui-monospace, monospace";

export default create({
  base: 'dark',
  brandTitle: 'Phantom Workspace · Sistema de diseño',

  fontBase: SANS,
  fontCode: MONO,

  colorPrimary: '#f1f2f4', // --ph-ink
  colorSecondary: '#459fff', // --ph-sys-blue

  appBg: '#050607', // --ph-canvas
  appContentBg: '#050607',
  appPreviewBg: '#050607',
  appBorderColor: 'rgba(255, 255, 255, 0.1)', // --ph-border
  appBorderRadius: 10, // --ph-radius-control

  textColor: '#f1f2f4', // --ph-ink
  textInverseColor: '#050607',
  textMutedColor: '#a9abaf', // --ph-ink-2

  barBg: '#121315', // --ph-surface
  barTextColor: '#a9abaf',
  barHoverColor: '#f1f2f4',
  barSelectedColor: '#88c1ff', // --ph-tint

  buttonBg: '#232427', // --ph-fill
  buttonBorder: 'rgba(255, 255, 255, 0.1)',
  booleanBg: '#090a0c', // --ph-well
  booleanSelectedBg: '#232427',

  inputBg: '#090a0c', // --ph-well
  inputBorder: 'rgba(255, 255, 255, 0.1)',
  inputTextColor: '#f1f2f4',
  inputBorderRadius: 10,
});

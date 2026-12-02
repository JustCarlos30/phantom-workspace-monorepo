# Product
<!-- impeccable:product-schema 1 -->

## Platform

web

App de escritorio Linux con interfaz web en Electron.

## Users

Carlos organiza su trabajo por carpeta y misión. Quiere recuperar sesiones, contexto, pendientes y herramientas en un lienzo espacial.

## Product Purpose

Espacio local que reúne terminales reales, navegador interno, sesiones de agentes, tareas/cards y contexto por proyecto sobre un lienzo. Este repositorio es el sistema de diseño de su rediseño.

## Capabilities and Constraints

- Terminales reales, lienzo por carpeta, navegador interno.
- Cards, decisiones y skills Phantom; radar Git; servicios Docker; dictado por voz.
- Storybook 10 + React 19 + Vite 7, ejecutado en Docker.
- Datos reales, sin simular procesos.

## Brand Commitments

- Titi (el fantasma) es la identidad.
- Referencias vinculantes de Carlos (2026-12-02): Figma, Miro, Deska.dev, One UI, iOS y macOS recientes.
- Rechazo explícito de la estética genérica «AI slop» de la v3: negro puro, gris sin tinte, Geist, un solo acento.
- Claro primero, con oscuro par.
- Familia tipográfica libre y empaquetada.
- Color: «ANSI como sistema» (decisión de Carlos, 2026-12-02). Interfaz DX para developers: neutros sin tinte, acción en tinta, y todo el color de la interfaz sale de los 16 ANSI afinados (terminal, diff, sintaxis, estados y objetos del lienzo). El verde bright de la paleta ANSI marca «Trabajando».

## Accessibility & Inclusion

WCAG 2.2 AA. El addon a11y de Storybook corre con `test: 'error'`.

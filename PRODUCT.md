# Product
<!-- impeccable:product-schema 1 -->

## Platform

web

App de escritorio Linux con interfaz web en Electron.

## Users

Carlos organiza su trabajo por carpeta y misión. Quiere recuperar sesiones, contexto, pendientes y herramientas en un lienzo espacial.

## Product Purpose

Phantom Workspace es un ADE (*Agentic Development Environment*, entorno de desarrollo agéntico). Es un espacio local que reúne terminales reales, navegador interno, sesiones de agentes, tareas/cards y contexto por proyecto sobre un lienzo. Lo aprendido se propaga a los agentes como skills y se mide (`docs/INVENTARIO.md` §12 y §13). Este repositorio es el sistema de diseño de su rediseño.

## Capabilities and Constraints

- Terminales reales, lienzo por carpeta, navegador interno.
- Cards, decisiones y skills Phantom; radar Git; servicios Docker; dictado por voz.
- Storybook 11 + React 19 + Vite 8, ejecutado en Docker.
- Datos reales, sin simular procesos.

## Brand Commitments

- Titi (el fantasma) es la identidad.
- Referencias vinculantes de Carlos (2026-12-02): Figma, Miro, Deska.dev, One UI, iOS y macOS recientes.
- Rechazo explícito de la estética genérica «AI slop» de la v3: negro puro, gris sin tinte, Geist, un solo acento.
- Oscuro por defecto, con claro como par completo.
- Familia tipográfica libre y empaquetada.
- Color: «Profundidad y vidrio» (decisión de Carlos, 2026-12-02, tras ver iOS 27, macOS 27 y One UI 9), en lugar del patrón plano de las herramientas dev. Tres capas: neutros casi acromáticos con sesgo frío mínimo, oscuro sobre casi negro; ocho colores de sistema fuertes, sin pasteles ni lavados, extensibles por regla (vivo y texto accesible por tono); y ambiente por proyecto: el color del proyecto tiñe muy sutilmente el lienzo y lo recoge el vidrio de lo que flota (barras, dock, menús). Terminales y contenido siguen opacos. La acción va en tinta; el verde vivo marca «Trabajando».

## Accessibility & Inclusion

WCAG 2.2 AA. El addon a11y de Storybook corre con `test: 'error'`.

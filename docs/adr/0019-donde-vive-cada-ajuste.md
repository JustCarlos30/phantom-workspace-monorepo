# ADR 0019: Cada ajuste vive con quien lo consume (host o perfil de Electron)

- **Fecha:** 2026-12-07
- **Estado:** Propuesta, pendiente del sí de Carlos. Lo implementado en la rama `feat/ajustes-reales` sigue esta propuesta.
- **Relacionados:** ADR 0009 (opción A: la app habla con el host actual), ADR 0015 (harness por MCP HTTP), ADR 0016 (coordinador en el host)

## Contexto

La ventana de Ajustes de la app nueva solo funcionaba en la demo. Al conectarla hay que decidir dónde se guarda cada valor. El host ya guarda los suyos (`settings.update`, `providers.configure`, `merge.configure`) y la app anterior guardaba ahí también cosas que eran de su ventana. La app nueva tiene piezas propias que el host no conoce: el zoom de la ventana, el teclado de la mesa, el motor de voz local (`main/voice.ts`) y, pronto, los avisos del sistema.

## Decisión propuesta

1. **Un ajuste se guarda con el proceso que lo consume.** Lo que usa el host (proveedores, motor por área, relevo, shell, integración por proyecto, datos) se guarda en el host con sus RPC. Lo que usa la app (tamaño de la interfaz, atajos, avisos, idioma y vocabulario de voz) se guarda en `<userData>/preferences.json`, cuyo único dueño es el main. Tema y densidad siguen en `themeStore`.
2. **El main no reenvía parches libres al host.** El IPC acepta un `SettingsChange` cerrado y validado; cada parte va al RPC que le toca.
3. **Guardado por partes y honesto.** Cada dueño se intenta por separado y la ventana recibe la foto real más los errores. Lo no conectado se dice en su fila.
4. **Teléfono y Conexiones** quedan fuera hasta que se decida su destino.

## Consecuencias

- Las preferencias del perfil valen aunque el host esté caído, y no viajan con la exportación del host.
- Dos equipos con el mismo host no comparten atajos ni voz (hoy solo hay uno).
- Si la voz o los avisos pasan algún día al host, basta mover su parte de `Preferences` al controlador: la ventana no cambia.

## Alternativas

- **Todo en el host.** Un solo sitio y respaldo único, pero obliga a ampliar el host (que hoy es de solo lectura para este trabajo) con valores que no usa, y deja la app sin atajos ni zoom cuando el host no está.
- **Todo en el perfil.** No sirve: el host necesita su política para lanzar agentes.

Detalle del reparto: `docs/arquitectura/ajustes.md`.

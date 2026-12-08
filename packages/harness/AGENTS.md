# Harness: lo que hay que saber antes de tocarlo

- **Pruebas.** Primero las del área, con `node --test test/<archivo>.test.mjs`. Al final, la suite completa con `npm test` desde este paquete, una vez.
- **Juez obligatorio.** Los archivos de `judgeRequired` en `phantom.policy.json` (runtime, store, checks, gate, coordination…) exigen `--risk high` en el harness. Cámbialos con prueba que cubra el caso.
- **Compatibilidad de datos.** El harness global y el que la app trae en vendor (0.5.0) comparten `~/.local/state/phantom`.
  - `store.sqlite` sigue en `user_version` 1 y `knowledge.sqlite` en 2.
  - Cambios de esquema solo aditivos: tablas nuevas, y las viejas quedan legibles.
- **Instalar lo nuevo** en el global: `npm pack`, `npm i -g phantom-harness-<versión>.tgz` y `systemctl --user restart phantom-mcp-9e9c9168`. Antes de reemplazarlo, guarda una copia del instalado.
- **Integrar una rama que toca el harness:** resuelve la skill `harness.integrate`. `branches integrate` no comprueba el juez ni corre estas pruebas si el proyecto no tiene checks configurados, e integrar en `main` no cambia el harness instalado.
- **Procesos.** Todo proceso hijo va por `spawnOwned`, con su scope de systemd y la marca `PHANTOM_OWNER`. Nunca uses `spawn` suelto para checks ni agentes.
- **Medir antes de suponer.** `phantom usage --since 7d` dice cuántas sesiones consultan memoria, usan el índice y escriben memoria (ledger en `usage.sqlite`). `phantom index-gc --dry-run` dice cuánto índice sobra.

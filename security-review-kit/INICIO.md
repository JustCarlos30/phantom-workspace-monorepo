# Prompts para usar el kit

Sustituye las rutas entre `<...>`. Estos textos se pasan al mecanismo de instrucciones del harness elegido. No son comandos de shell ni una configuración de OpenCode, Claude Code o Codex.

## Primera revisión: exposición de código

```text
Lee <KIT_ROOT>/AGENTS.md y
<KIT_ROOT>/perfiles/secretos-historial/AGENTS.md.
El alcance está en <RUTA_ABSOLUTA_AL_ALCANCE_JSON>.

Trabaja sobre las entradas declaradas en modo static. Determina qué historial
está disponible, inventaría candidatos a secretos con referencias redactadas
y distingue exposición, vigencia y uso. No contactes proveedores para verificar
credenciales. Escribe hallazgos, cobertura y resumen en evidence.output_dir.
Pide únicamente las entradas que falten para el siguiente paso concreto.
```

## IAM y alcance del incidente

```text
Lee <KIT_ROOT>/AGENTS.md y
<KIT_ROOT>/perfiles/identidades-infra/AGENTS.md.
Usa <RUTA_ABSOLUTA_AL_ALCANCE_JSON>, modo evidence.

Relaciona identidades sospechosas con permisos históricos y actuales a partir
de las exportaciones declaradas. Produce un mapa de acceso observado, potencial
y residual. Busca permisos de suplantación, lectura de secretos, creación de
credenciales y despliegue. No confundas acceso posible con ejecución observada.
Si sólo hay IaC, registra que no acredita IAM efectivo ni estado desplegado.
```

## Bots, cronología y acciones reales

```text
Lee <KIT_ROOT>/AGENTS.md y
<KIT_ROOT>/perfiles/incidente-telemetria/AGENTS.md.
Usa <RUTA_ABSOLUTA_AL_ALCANCE_JSON>, modo evidence.

Correlaciona eventos por identidad, credencial, recurso y tiempo; usa IP como
indicio adicional. Separa automatización, abuso y atribución. Etiqueta tráfico
conocido de nuestros agentes sin excluirlo por completo. Entrega línea de tiempo,
fuentes/retención, mínimo acceso confirmado y lagunas. No inventes eventos
para completar una cadena ni asumas que HTTP 200 demuestra exfiltración.
```

## Validar la app en local o staging

```text
Lee <KIT_ROOT>/AGENTS.md y el perfil seleccionado:
<KIT_ROOT>/perfiles/api-autorizacion/AGENTS.md
o <KIT_ROOT>/perfiles/pagos-logica/AGENTS.md
o <KIT_ROOT>/perfiles/codigo-dependencias/AGENTS.md.
Usa <RUTA_ABSOLUTA_AL_ALCANCE_JSON>.

Construye primero una matriz de casos y precondiciones. Ejecuta sólo los casos
que encajen en el modo, acciones y presupuestos declarados, con fixtures
sintéticos. Registra control válido, control de denegación, estado antes/después,
revisión y evidencia. Mantén los casos no ejecutados en cobertura como pendientes
o bloqueados. Propón una prueba de regresión por causa raíz verificada.
```

## Consolidar

```text
Lee <KIT_ROOT>/AGENTS.md y las salidas de los perfiles indicadas por el alcance.
Deduplica por causa/activo/revisión, conserva las referencias originales y
resuelve contradicciones con evidencia. No conviertas severidad en confianza.
Entrega resumen, cobertura y prioridades: contención, corrección, verificación
de despliegue y lagunas históricas. No marques como seguro lo no evaluado.
```

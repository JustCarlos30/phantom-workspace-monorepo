# Kit de agentes para revisión de seguridad fintech

Instrucciones portables para revisar una aplicación propia y reconstruir el alcance de una exposición de código. Incluye un contrato común y seis perfiles de `AGENTS.md`, referencias verificadas y plantillas de evidencia.

**Estado:** preparado el 10 de noviembre de 2026. Es un kit documental; no instala herramientas, no configura un harness, no ejecuta un pentest y no certifica la aplicación. La identidad del proyecto «Carliyos» sigue pendiente de un enlace del usuario.

## Empezar

1. Mantén este directorio completo en una ubicación de confianza. Trabaja sobre una copia del repositorio o de las evidencias, identificada por revisión; conserva los originales del incidente.
2. Crea una copia de [manifest/alcance.example.json](manifest/alcance.example.json) fuera del árbol de evidencias. Completa las rutas de entrada y salida, revisión y fuentes disponibles. Los campos desconocidos permanecen como `null` o `unknown`; no se inventan.
3. Carga explícitamente [AGENTS.md](AGENTS.md), el alcance y **un perfil**. Usa los [prompts de inicio](INICIO.md).
4. Empieza por análisis estático o evidencias exportadas. Para reproducir, prepara una copia local desechable o staging con datos sintéticos y declara sus límites en el alcance.
5. Exige hallazgos con evidencia y una matriz de cobertura; revisa los bloqueos antes de añadir herramientas.

Si ya existe un `AGENTS.md` en la aplicación, integra las instrucciones pertinentes o referencia este kit desde el encargo; conserva las reglas existentes. El directorio `perfiles/` organiza documentos: no hace que el harness cree seis agentes automáticamente.

## Perfiles

| Perfil | Pregunta que responde | Documento |
|---|---|---|
| Secretos e historial | ¿Qué credenciales pudieron exponerse y qué evidencia hay de su vigencia o revocación? | [AGENTS.md](perfiles/secretos-historial/AGENTS.md) |
| Código y dependencias | ¿Qué flujos vulnerables o componentes afectados existen y llegan al despliegue? | [AGENTS.md](perfiles/codigo-dependencias/AGENTS.md) |
| API y autorización | ¿Qué sujeto puede actuar sobre qué tenant, objeto, función y campo? | [AGENTS.md](perfiles/api-autorizacion/AGENTS.md) |
| Pagos y lógica | ¿Se mantienen las invariantes financieras con reintentos, duplicados y concurrencia? | [AGENTS.md](perfiles/pagos-logica/AGENTS.md) |
| Identidades e infraestructura | ¿Qué acceso existía, qué se observó y qué podría seguir vigente? | [AGENTS.md](perfiles/identidades-infra/AGENTS.md) |
| Incidente y telemetría | ¿Qué pasó, desde cuándo y con qué confianza podemos atribuir automatización y alcance? | [AGENTS.md](perfiles/incidente-telemetria/AGENTS.md) |

En este incidente conviene empezar por **secretos/historial + identidades/infra + telemetría**. Código, API y pagos permiten validar exposición y correcciones. Los perfiles pueden ejecutarse secuencialmente; si se distribuyen, comparten identificadores de evidencia y presupuestos de tráfico globales.

## Carga en el harness

`AGENTS.md` es una convención de instrucciones, no una API universal. Algunos runtimes descubren archivos por directorio; otros requieren adjuntarlos o traducirlos a su mecanismo de prompts. Un perfil fuera del árbol de la app no se carga por existir.

Para el runtime elegido registra versión, directorio de trabajo, mecanismo de carga y rutas realmente incluidas. El encargo debe proporcionar las rutas absolutas al contrato común, perfil y alcance. Verifica en la configuración o trazas disponibles que se incorporaron. Una síntesis del agente ayuda a detectar errores de carga, pero no garantiza que todas las instrucciones permanezcan en contexto.

Los controles operativos se aplican también fuera del prompt: copia de entrada de solo lectura, directorio de salida separado, credenciales de lectura cuando corresponda, aislamiento y red limitada a los destinos de la prueba. Un contenedor con el socket Docker del host no representa una frontera de aislamiento suficiente. Autoalojar el harness no implica que un modelo remoto procese el código localmente.

## Modos y alcance

- `static`: lectura de código, historial y configuración. Los analizadores locales deben estar preparados y sus comandos declarados; un build o script de instalación también ejecuta código.
- `evidence`: análisis de exportaciones autorizadas de logs, IAM, despliegues y runtime, sin modificar los originales ni probar credenciales.
- `local-test`: ejecución de pruebas revisadas en una copia desechable. Red externa deshabilitada salvo destinos declarados.
- `staging-test`: peticiones únicamente a los orígenes, acciones, identidades sintéticas y presupuestos del alcance.

El manifiesto es un contrato para el operador y el agente, **no un fichero ejecutable ni un sandbox**. Los permisos reales del runtime deben hacerlo efectivo. Este kit no trae un modo de explotación de producción; la contención del incidente corresponde al equipo operativo con su procedimiento propio.

## Salidas esperadas

Se escriben en `evidence.output_dir`, fuera de las entradas forenses:

- `hallazgos/`: una ficha por hallazgo usando [report/hallazgo.template.md](report/hallazgo.template.md).
- `cobertura.md`: copia completada de [coverage/cobertura.template.md](coverage/cobertura.template.md).
- `resumen.md`: [report/resumen.template.md](report/resumen.template.md), con resultados, acceso observado/potencial/residual y próximos pasos.
- `evidencias/`: referencias o copias redactadas mínimas; originales sensibles en el almacenamiento de evidencias de la organización.

Un hallazgo reproducido en laboratorio y un acceso observado en auditoría son evidencias distintas. Cada informe debe explicitar su relación con el artefacto desplegado y las ventanas sin datos. «Cero hallazgos» no equivale a cobertura completa.

## Herramientas y fuentes

[RECURSOS.md](RECURSOS.md) reúne los repositorios de metodología, scanners, advisories, exploits y laboratorios. Usa lo que responda a una pregunta concreta. Fija versiones, reglas y plantillas antes de medir resultados; registra fallos de ejecución y pérdida de autenticación como cobertura incompleta.

El [informe de investigación de esta entrega](../../reports/Harnesses%20y%20agentes%20para%20pentesting.md) está en `/home/carlosj/Carlos_World/reports/`. El enlace es relativo a este directorio y puede dejar de resolver al transportar el kit; el informe no es un requisito de ejecución.

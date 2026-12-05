# Diez skills nativas frente a las mismas diez consultables por MCP

Protocolo fijado antes de las llamadas reales: Astra (`openai/gpt-6-astra`),
`medium`, tres casos × dos canales × tres repeticiones = **18 ejecuciones**.
Cada sesión y workspace son nuevos. Orden de canales alternado por pareja y
casos rotados entre repeticiones; ejecución secuencial. Límite por intento:
150 s, 8 turnos, 16 herramientas; primera entrega, sin feedback de reparación.

## Qué se compara

- **Native:** diez archivos `.opencode/skills/<name>/SKILL.md` reales. OpenCode
  anuncia automáticamente sus nombres/descripciones. El modelo carga los
  cuerpos mediante `skill` o lectura directa. La allowlist solo permite estos
  diez nombres; otras skills del entorno quedan excluidas. La configuración
  efímera declara explícitamente `skills.paths` para descubrir esa carpeta aun
  con la configuración del proyecto desactivada por el aislamiento del piloto.
- **MCP:** los mismos diez cuerpos y metadatos mediante `resolve`/`load`.
  `resolve` lista todo el catálogo o filtra por acción/proyecto. Cualquier
  entrada exacta se puede leer, incluso de otro proyecto, igual que en archivos.
  La selección equivocada se mide, no se impide solo en un brazo.

Los casos son los mismos del piloto anterior: preparar propuesta de commit de
Cobalto, preparar la de Jade (convención distinta) y corregir una suma que no
requiere ninguna skill. El ticket y la validación registrada son datos
sintéticos para redactar propuestas, no commits ni comprobaciones reales.

## Corpus

Diez IDs distintos y vigentes: preparación de commit, convención Cobalto,
convención Jade, propagación de utilidades, guía de índice, revisión de diff,
notas de release, logging Cobalto, ubicación de utilidades Jade y errores HTTP
Cobalto. No se rellenan cuerpos con texto repetitivo. Los cuerpos exactos y
sus hashes están en `catalog.json` de cada comparación.

El payload funcional del workspace, objetivo, verificador, modelo, esfuerzo,
límites y guard son iguales. El empaquetado y la interfaz de descubrimiento
son la intervención. El catálogo completo está disponible en ambos canales.
Este experimento **no** compara diez cuerpos pegados al prompt contra MCP,
ni demuestra el efecto aislado del protocolo: el resolver incorpora un filtro
determinista que el catálogo nativo deja a la selección del modelo.

## Medición y aceptación

- Resultado correcto según el mismo oráculo externo; lectura del artefacto
  entregado y comparación con el snapshot aceptado.
- Skills efectivamente entregadas, también si se usa Read/Grep en vez de
  `skill`; cargas ajenas, duplicadas y anteriores/posteriores a la edición.
- La convención del proyecto es el conocimiento requerido; el procedimiento
  general pertinente se registra por separado. No cargar un cuerpo redundante
  no invalida automáticamente un resultado correcto.
- Tokens originales, caché, turnos, tools y tiempo de cada ejecución. Guardar
  los contadores del primer mensaje; los bytes del prompt de tarea excluyen
  catálogo automático y schemas, por lo que no equivalen al contexto inicial.
- Comparaciones emparejadas por caso/repetición, medias, medianas y rango.
  No usar significancia estadística con estas muestras pequeñas.
- Snapshot de fuentes por comparación; igualdad de hashes de cuerpos y del
  payload funcional; biblioteca nativa protegida y oráculo fuera del workspace.

## Ejecutar

```sh
node --test test/skill-retrieval.test.mjs test/skill-channels.test.mjs
node --test test/integration/skills.test.mjs test/integration/skill-channels.test.mjs
node scripts/compare-skill-channels.mjs prepare openai/gpt-6-astra
node scripts/compare-skill-channels.mjs start RUTA_DEVUELTA
node scripts/compare-skill-channels.mjs status RUTA_DEVUELTA
node scripts/compare-skill-channels.mjs analyze RUTA_DEVUELTA
```

Resultados: `.phantom/skills/channels-*/{experiment,results,analysis}.json`.
Cada intento conserva prompt, mensajes, eventos, verificaciones y artefacto.
La configuración nativa/MCP es efímera: cada celda arranca un OpenCode nuevo.
No requiere reiniciar la sesión de trabajo del usuario.

## Interpretación prevista

Prioridad: conservar cumplimiento y selección pertinente. Si ambos cumplen,
comparar tiempo y tokens por parejas sin atribuir toda variación al canal.
La caché remota y la carga del host no están controladas. Los tokens incluyen
reexposiciones y caché; no son una factura. Diez skills cortas y tres microtareas
no representan catálogos grandes, compacción, continuidad ni orquestación.

## Resultados del 2026-11-09

Comparación: `.phantom/skills/channels-VEkIDO/`. `results.json` conserva cada
ejecución; `analysis.json`, las parejas, rangos y auditoría. OpenCode 1.19.0,
Astra `medium`, 18 ejecuciones con fuentes congeladas e idéntico corpus.

| Métrica | Diez skills nativas | Las mismas diez por MCP |
|---|---:|---:|
| Entregas aceptadas | 9/9 | 9/9 |
| Mensajes conformes (dos proyectos × tres repeticiones) | 6/6 | 6/6 |
| Sumas correctas | 3/3 | 3/3 |
| Cargas de cuerpos | 12 | 12 |
| Cargas ajenas / duplicadas / en la suma | 0 / 0 / 0 | 0 / 0 / 0 |
| Tokens totales reportados | 172 134 | 113 567 |
| Media de tokens por ejecución | 19 126 | 12 618,6 |
| Turnos de modelo | 42 | 36 |
| Llamadas de herramientas | 52 | 51 |
| Tiempo total (s) | 233,661 | 242,174 |
| Tiempo medio (s) | 25,962 | 26,908 |

MCP consumió **34,0% menos tokens reportados** en el conjunto y menos en cada
una de las **nueve parejas**. Los dos canales entregaron resultados correctos
y cargaron los mismos cuerpos pertinentes antes de editar. El tiempo no mostró
una ventaja uniforme: MCP ganó cinco parejas, nativo cuatro; la media MCP fue
aproximadamente 0,95 s mayor. Hubo un intento MCP de 37,927 s, frente a 26,452 s
en su pareja nativa; esa observación se conserva, sin descartarla.

### Por caso: tokens por ejecución, media de tres

| Caso | Nativo | MCP |
|---|---:|---:|
| Commit Cobalto | 20 035,3 | 13 632,7 |
| Commit Jade | 22 668,0 | 13 510,7 |
| Suma sin skills | 14 674,7 | 10 712,3 |

La menor carga inicial es observable: en la primera pareja de Cobalto, el primer
mensaje reportó 3 469 tokens de entrada en nativo y 2 419 en MCP, ambos sin cache
read/write en ese mensaje. Los cuerpos aún no estaban cargados. En la primera
pareja de suma, fueron 3 452 y 2 402; ninguno de los dos canales cargó skills.
Estos contadores incluyen el contexto que aporta el motor y sus herramientas,
no solamente el texto de la tarea.

**Interpretación:** en este catálogo pequeño, un punto de consulta y filtrado
evitó anunciar las diez descripciones al modelo. Además hubo diferencias de
trayectoria/turnos. La mejora observada corresponde al conjunto de mecanismos
de descubrimiento, formatos de resultados y trayectoria; no al protocolo MCP
aislado. Los archivos también tuvieron carga diferida de cuerpos. El total
incluye caché y reexposición de contexto: **no equivale a 34% menos dinero**.

### Integridad y revisión

- Hashes de fuentes, cuerpos y payload funcional comprobados. Los 18 artefactos
  conservan el snapshot aceptado; prompts coinciden con el protocolo congelado.
- Los doce mensajes entregados fueron leídos: descripción del cambio, ticket y
  evidencia sintética coherentes, con formato propio del proyecto.
- Las seis implementaciones aritméticas son `a + b`; cada una pasó cuatro
  comprobaciones funcionales externas. Modelo y variante confirmados en todas.
- Verificación técnica: nueve pruebas focales y tres integraciones comprobadas
  con OpenCode real y proveedor determinista. Se verificó en la petición real
  al proveedor que nativo anunciara las diez skills, que MCP no las anunciara,
  y que ninguno precargara sus cuerpos ni expusiera skills ajenas al corpus.
- La alternancia de canales está balanceada globalmente (cinco parejas nativo
  primero, cuatro MCP primero). Por caso no está completamente cruzada:
  Cobalto tuvo nativo primero en las tres repeticiones. Con caché remota sin
  controlar, no se atribuye causalidad económica ni superioridad general.

**Decisión respaldada por este piloto:** continuar con el catálogo consultable
por ámbito/acción para Phantom, conservando fuentes versionadas y verificación.
Faltan casos de utilidad compartida, necesidad descubierta durante ejecución,
recursos adicionales e índice de código para ampliar la conclusión.

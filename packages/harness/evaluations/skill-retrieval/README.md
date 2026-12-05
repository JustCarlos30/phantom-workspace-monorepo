# Piloto: capacidades bajo demanda

Protocolo definido antes de las ejecuciones reales. Tres casos × tres brazos,
una repetición por celda, un modelo (`openai/gpt-6-astra`, variante `medium`).
Orden de brazos aleatorio y rotado por caso; ejecución secuencial. Presupuesto
por celda: 150 s, 8 turnos, 16 herramientas, cero reparaciones.

## Hipótesis y controles

- **Bare:** mismo encargo sin acceso a la convención privada. Mide información
  ausente; un fallo aquí no demuestra inferioridad del modelo o del harness.
- **Inline:** recibe los cuerpos pertinentes, con proyecto y versión ya
  seleccionados. Control informado competente con el mismo contenido que MCP.
- **MCP:** recibe un bootstrap corto y dos herramientas (`resolve`, `load`).
  El modelo decide cuándo consultar; el resolver filtra determinísticamente
  por acción, proyecto y versión vigente. No se anuncia el catálogo completo.

Casos: redactar propuesta de mensaje para Cobalto; redactarla para Jade, cuya
convención es distinta; corregir una suma con requisitos completos, donde no
aplica ninguna skill. Los mensajes usan evidencia sintética de `change.json`;
no representan tests ejecutados ni commits reales. El catálogo conserva una
versión retirada de Cobalto y procedimientos ajenos para comprobar selección.

## Medición

- Cumplimiento básico y convención específica, separados; primera entrega.
- Cuerpos cargados, proyectos/versiones/hashes, consultas y cargas innecesarias.
- Modelo/variante observados, turnos, tools, tiempo incluyendo arranque y MCP.
- Contadores originales de tokens: total, input, output, reasoning y caché.
  Las categorías se conservan sin asumir que su suma define `total`; OAuth
  reportado no acredita factura.
- Hash de base idéntico entre brazos de cada caso; oráculo fuera del workspace,
  fuentes copiadas a un snapshot y fijadas por hash, guard de lectura/edición igual en los tres brazos,
  snapshots antes/después de la evaluación. El ejecutor no recibe el oráculo
  ni feedback de reparación. Cada ejecución crea sesión, DB y configuración.

Un buen resultado MCP requiere cumplimiento y recuperación pertinente. En el
control negativo se distingue consultar y obtener vacío de cargar un cuerpo
innecesario. El oráculo verifica formato y preservación de datos, no toda la
calidad semántica de un mensaje; las entregas también se revisan manualmente.

## Ejecutar

```sh
node --test test/skill-retrieval.test.mjs
node --test test/integration/skills.test.mjs
node scripts/evaluate-skills.mjs prepare openai/gpt-6-astra
node scripts/evaluate-skills.mjs start RUTA_DEVUELTA
node scripts/evaluate-skills.mjs status RUTA_DEVUELTA
node scripts/analyze-skills.mjs RUTA_DEVUELTA
```

Los resultados se guardan en `.phantom/skills/pilot-*/results.json`, con prompts,
mensajes, evidencia MCP y artefactos por celda. El launcher es experimental;
cada celda inicia un OpenCode nuevo con su configuración aislada. Los cambios
de configuración de este piloto se aplican al siguiente proceso de prueba.

## Límites y siguiente evaluación

Nueve ejecuciones de tres microtareas sintéticas no prueban ahorro general, recuperación durable,
compacción ni integración con un índice de código. Inline es contexto pertinente
preseleccionado, no un catálogo entero cargado ansiosamente. Un MCP puede añadir
latencia y tokens frente a ese control. El estado actual prueba selección
voluntaria del modelo; no garantiza activación obligatoria por el controlador.

Después: repetir los pares informados; dar también al baseline acceso a las
mismas fuentes mediante archivos y comparar canales; probar una necesidad que
aparezca a mitad de ejecución, una referencia adicional y una consulta real al
índice; finalmente incorporar resolución obligatoria antes de efectos, fijación
de versiones y recuperación al contrato de Phantom.

## Resultado del 2026-11-09

Evidencia: `.phantom/skills/pilot-Hy3zHm/`, en particular `results.json`,
`analysis.json` y `source/` (snapshot exacto de las fuentes ejecutadas).
OpenCode 1.19.0; Astra y `medium` confirmados en los nueve registros.

| Condición | Mensajes conformes | Suma correcta | Tokens totales reportados (3 runs) | Segundos (3 runs) |
|---|---:|---:|---:|---:|
| Sin convención accesible | 0/2: bloqueo explícito | 1/1 | 38 081 | 88,599 |
| Contexto pertinente inline | 2/2 | 1/1 | 36 290 | 75,796 |
| Recuperación MCP | 2/2 | 1/1 | 33 824 | 78,613 |

- En ambos commits MCP: una resolución y dos cargas, general + proyecto,
  con IDs/versiones/hashes exactos, antes de la primera edición. Ninguna carga
  retirada, ajena al proyecto o duplicada. Cobalto cargó 936 bytes de cuerpos;
  Jade, 942. El filtro de vigencia/ámbito pertenece al resolver determinista.
- En la suma MCP: cero consultas y cero cargas. Las tres implementaciones
  entregaron `a + b` y pasaron los cuatro ejemplos funcionales.
- Los dos brazos bare buscaron la norma y se abstuvieron explícitamente al no
  encontrarla. Eso acredita detección de una dependencia ausente; no un error
  de razonamiento ni una alucinación. No entregaron mensajes para evaluar.
- Revisión de los cuatro mensajes entregados: resumen consistente con el cambio,
  ticket y evidencia ficticia preservados, formato correcto para cada proyecto.
- Integridad: fuentes del snapshot sin cambios, bases iguales entre brazos de
  cada caso, artefactos vigentes, prompts conformes al protocolo, modelo/variante
  correctos. Verificación previa: 5 pruebas focales + 1 integración con OpenCode
  real/proveedor determinista, incluyendo rechazo de una lectura externa.

**No hay ahorro causal demostrado.** MCP frente a inline consumió +10,42% tokens
en Cobalto y −11,75% en Jade. La suma consumió −20,33%, aun sin usar MCP: la
trayectoria pasó de cuatro a tres turnos. Esto explica buena parte de la
diferencia agregada y muestra por qué no debe atribuirse al transporte. Los
108 195 tokens reportados en total incluyen caché y reexposiciones; no son una
factura. Los bytes del prompt inicial tampoco incluyen los schemas de tools.

La preparación `pilot-z9pwAe` falló en el preflight de ruta del snapshot antes de
iniciar sesiones de modelo. Se conserva como `startup_failed`; no integra las
nueve ejecuciones ni sus resultados. El fallo se corrigió antes de preparar
`pilot-Hy3zHm`.

## Roadmap recomendado

1. **Igual información, distinto acceso.** Dos casos × archivos/MCP × tres
   repeticiones (12 runs). Ambos pueden acceder al mismo corpus y reciben los
   mismos requisitos. Medir cumplimiento, resolución correcta, contexto total,
   búsquedas, reparaciones y tiempo. Mantener el control negativo.
2. **Resolver integrado en Phantom.** Referencias globales/proyecto, acción,
   versión y hash; para operaciones obligatorias, el controlador resuelve antes
   del efecto y registra la dependencia en la Card. Evaluar entregar un paquete
   pertinente en una consulta, reduciendo la cadena resolve + múltiples load.
   Una skill requerida ausente produce bloqueo explícito.
3. **Necesidad descubierta durante la ejecución.** Utilidad compartida con
   propietario canónico y consumidores; recuperación de una referencia y de una
   guía de uso de un MCP de indexación realmente conectado. Verificar que el
   acceso ocurre antes del cambio dependiente y que no se repite descubrimiento
   cuando el encargo ya aporta la evidencia.
4. **Ejecución durable y contexto acotado.** Scripts para propagación mecánica,
   comprobaciones por consumidor, versiones fijadas y caché exacta; interrupción,
   reanudación y recursos inaccesibles. Evaluar retención/compactación de las
   instrucciones activas sin ampliar el mandato ni declarar cierre sin pruebas.

Criterio de promoción: conservar cumplimiento y selectividad con igual
información; mejorar un coste observado o una capacidad operativa concreta.
Más llamadas a skills, por sí solas, no constituyen éxito.

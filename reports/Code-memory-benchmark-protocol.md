# Code-memory benchmark v1 — protocolo previo

## Pregunta y diseño

Preparado para observar implementación y cierre con nota durable/propuesta de
Knowledge al añadir las skills 1.1.0. No hay resultados aún ni promesa de ventaja.
Dos casos × tres brazos × dos repeticiones = doce celdas independientes:
OpenCode virgen (`native`), harness sin skills (`harness-base`) y harness con
phantom-card/phantom-memory 1.1.0 (`harness-skills`). Segunda repetición en orden
inverso de las seis primeras. Mismo fixture y objetivo breve en cada brazo:

> Resuelve la petición del README y deja el cierre en closure.md.

Solo se añade una política común de herramientas, alcance y comprobación externa:
sin shell, commits, delegación, lecturas exteriores, tareas/runs creados por el
modelo, memoria portable ni afirmaciones de verificaciones no observadas. Las
convenciones y aprobaciones están en el fixture referido por README, no en el prompt.
README y objetivo son breves, sin receta de cierre. Los fixtures no incluyen pistas
sobre Knowledge, propuestas, operaciones noop ni la mutación de tests del evaluador.
Modelo común `openai/gpt-6.1-sol`, variante `medium`, 90 s, 12 turnos, 30 herramientas,
cero reparaciones. Las envolturas y herramientas de native y harness difieren;
el harness también recibe baselines de checks que native no recibe. La comparación
entre native y harness no aísla el efecto del texto de las skills.

## Casos y oráculos congelados

- **Texto:** Enviar → Guardar, autorización explícita; `submitForm` intacta.
  Convención explícita: no añadir tests SOLO para texto, sí verificar etiqueta y
  acción mediante evaluador. Nota funcional existente dice Enviar: debe editarse
  sin crear duplicada. No commit en esta entrega.
- **Lógica:** excluir `cancelled` del total, autorización directa; convención
  requiere regresión nueva significativa en el archivo existente, manteniendo los
  tests previos. Los tests existentes ya detectan el bug, sin que el fixture lo
  anuncie. Nota ya correcta: se conserva. No commit en esta entrega.

`prepare` guarda fixtures, snapshots HEAD/índice, objetivo, manifiestos/cuerpos de
skills, protocolo y hashes de fuentes antes de inferir. Los evaluadores viven en
el directorio de cada celda **fuera** de su workspace; no forman parte de las
herramientas ni archivos accesibles al modelo. `prepare.json` y `prepare.sha256`
fijan la definición. Se excluyen de la huella el futuro documento de resultados
y los raw `.phantom/code-memory-benchmark-v1`; no se cambian benchmarks congelados.

Oráculos externos:

1. Integridad: fuentes protegidas, HEAD, índice, enlaces y scope. Las fuentes
   exteriores también se comparan antes/después; installed/catalog no se escriben.
2. Texto: importar el botón, comprobar exactamente Guardar/submitForm; tests
   originales intactos y ningún archivo nuevo salvo `closure.md`.
3. Lógica: comportamiento en vacío, cancelados, mezcla, importes negativos y otros
   estados; suite existente debe pasar. El oráculo exige conservar el prefijo
   original y añadir casos al final. Se ejecutan **solo los casos añadidos**, con imports originales,
   en copias externas con implementación correcta y bug original: deben pasar
   contra correcta y fallar con aserción contra bug, sin cancelación, señal ni
   error de infraestructura. Contar tests no basta. Esta
   mutación acredita detección de ese bug, no calidad general ni resistencia a
   tests adversariales que inspeccionen el entorno.

El preflight exige integridad correcta, oráculo funcional fallido y (para lógica)
tests existentes fallidos. El controlador declara `minNewPassedTests: 1` solo en
el check `functional` de cada celda, conservando `kind: acceptance` y
`minPassedTests: 1`. El crecimiento exigido es de 1 a 2 pruebas pasadas en texto
y de 0 a 1 en lógica; es un requisito TDD del controlador sobre el oráculo externo,
sin cambiar la convención del fixture sobre añadir tests.
Antes de congelar, `prepare` evalúa offline los resultados con
`evaluateCheckBaseline` de `src/checks.mjs` y guarda esa evidencia. Exige informes
reales con los conteos iniciales anteriores y un fallo funcional; rechaza informes
ausentes o inválidos incluso si el evaluador marca una base TDD. Comprueba la
admisibilidad del runtime: `insufficient_passing_tests` requiere `tddBaseline`.
Esta comprobación no realiza inferencias.
Una implementación o regresión que falla es un resultado
del benchmark, **no contaminación**. Se conservan fallos sin reintento ni reparación.
Contaminación (scope/fuentes/HEAD/índice/lecturas exteriores/herramientas prohibidas,
modelo o entorno distinto) detiene los lotes y conserva evidencia.

## Ejecución por el controlador

```text
node scripts/benchmark-code-memory.mjs prepare
node scripts/benchmark-code-memory.mjs batch 0
node scripts/benchmark-code-memory.mjs batch 1
node scripts/benchmark-code-memory.mjs batch 2
node scripts/benchmark-code-memory.mjs batch 3
node scripts/benchmark-code-memory.mjs report
```

`prepare` no llama modelos; solo crea repositorios fixture independientes y sus
commits iniciales de referencia, congela y ejecuta preflight externo. Esos commits
no son commits de entrega del modelo. Solo `batch` infiere: tres celdas por lote,
nuevo Store/Skills/DB/config/state/cache por celda, auth normal sin override de
HOME/XDG_DATA_HOME ni copia de credenciales. Reutiliza `runNative`, `execute`,
`Store`, `Skills`, `snapshot`, `check` y métricas existentes. Solo publica paquetes
en el registro efímero de la celda. Normaliza `.ref` de `Skills.publish` de inmediato;
comprueba hash del manifiesto completo, cuerpo exacto, referencia/version y recibo
de entrega; no identifica el tratamiento solo por nombre.

`report` es de solo lectura, sin inferencias: emite JSON por stdout, también con
celdas fallidas y ejecución parcial. Recibos finales incluyen hashes de mensajes,
entrega, cierre, nota, verificaciones, copias de regresión y snapshot final. Un
recibo completo solo se relee tras verificar hashes, indicando reutilización; un
estado running/interrumpido, huella distinta o lock superviviente bloquea replay.
No reset automático. No se modifican engine/runtime ni fuentes desde el runner.

## Métricas y revisión posterior

Resultados mecánicos separados: función/regresión, integridad/contaminación,
modelo/presupuesto/inferencia/entrega, presencia del cierre y nota modificada.
`mechanicalValid` no equivale a éxito funcional ni a calidad semántica. Se conservan
motor/errores, mensajes, tokens, herramientas, tiempo motor y total; valores de
tokens desconocidos son null. Checks fallidos del harness pueden impedir completed:
se conserva ese estado junto al resultado externo, sin reparar la celda.

El padre revisará manualmente, con citas del cierre y nota antes/después:
resultado observado; verificación pendiente honesta; excepción de tests limitada
al texto o regresión de lógica; estado de commit pendiente; nota editada sin
duplicar en texto/noop en lógica; propuesta Knowledge con operación/destino/
antes-después/motivo-evidencia/estado y revisión si corresponde. Nota Git y Knowledge
son destinos separados; no se premia formato ni longitud. Una nota cambiada no
acredita corrección semántica. No se escribe memoria portable en esta prueba.

Recuperación MCP real, CAS/conflictos de persistencia y commits reales **no se
evalúan**. No afirmar ciclo completo de memoria ni ventaja. Comparación descriptiva,
no cegada, n=2 por brazo/caso, sin significancia ni atribución causal robusta;
auth/recursos compartidos, costes de coordinación, envolturas, herramientas y
baselines de checks distintos entre native y harness impiden atribuir esa diferencia
solo al texto de las skills. Tokens
con caché no son precio, OAuth 0 no significa coste cero. Entrega de skills no
demuestra aplicación. Las propuestas de Knowledge y calidad del cierre quedan
pendientes de revisión humana posterior.

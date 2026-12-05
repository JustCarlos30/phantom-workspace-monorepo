# convencions v1

**convencions** mantiene por conversación una base madre reutilizable y su
adaptación explícita a repositorios nuevos o existentes. El nombre humano es
convencions; las APIs usan `conventions_*`. El operador declara qué adoptar y
por qué. La lectura de un archivo, una observación o una propuesta no equivale
a adoptar una norma.

## Base inicial acordada y despliegue local

[examples/convencions.json](examples/convencions.json) es el documento mantenido
de la base `convencions@0.1.0`. Contiene solo los tres acuerdos explícitos del
usuario: observaciones/propuestas requieren adopción; adaptación por proyecto
con motivos, fuentes, alcance y excepciones; nuevas versiones requieren
readopción explícita sin propagación silenciosa. Todas las definiciones usan
`scope: { actions: [], paths: ["."] }`, `checks: []`, `conflictsWith: []` y fuentes
`conversation` que identifican esa decisión. No añade reglas de estilo,
tecnología ni testing. Los ejemplos didácticos posteriores no forman parte de
esta base inicial.

El [despliegue local](INSTALL.md#desplegar-convencions-sobre-la-instalación-local-existente)
registra la base global por el MCP instalado después del smoke en catálogo/repo
temporales. No integra automáticamente repositorios reales. Conserva el hash
canónico y referencia exacta en un recibo durable y los consulta desde un segundo
proceso para comprobar persistencia. Un contenido distinto con el mismo id y
versión falla; el contenido idéntico es idempotente. Para cambiar la base, publicar
otra versión y acordar explícitamente su readopción en cada proyecto.

La verificación por subprocess instalado no actualiza el catálogo de herramientas
de una sesión abierta: el cliente debe reconectar/reiniciar su MCP. El despliegue
no mata esta sesión ni acredita una recarga en vivo.

## Arquitectura y autoridad

- `src/conventions.mjs` contiene los esquemas Zod, validación de dominio y
  persistencia en `conventions.sqlite`, en el mismo directorio de estado que
  `skills.sqlite` y `phantom.sqlite` (`--data` / configuración de Phantom).
- Se usa SQLite separado porque las integraciones revisables y sus decisiones
  no son paquetes de instrucciones ni recursos de Skills. No se cambia su
  formato, selección, activación, carga ni contrato de ejecución.
- `convention_bases` guarda documentos canónicos, SHA-256 y fecha con clave
  `(scope,id,version)`. No hay versión activa ni selección implícita de latest.
  Volver a registrar exactamente el mismo documento es idempotente; cambiar
  contenido en la misma versión se rechaza.
- `convention_integrations` guarda snapshots completos e inmutables con clave
  `(project,revision)`. `BEGIN IMMEDIATE` y la revisión esperada serializan
  escritores, también entre conexiones/procesos. No hay borrado de historial.
- El proyecto es el SHA-256 de la ruta real de `git-common-dir`, igual que en
  el resto de Phantom. Los worktrees de un mismo repositorio comparten
  decisiones e historial; clones independientes tienen otra identidad. Mover
  el directorio Git cambia esa identidad: v1 no migra integraciones.
- El backend obtiene la identidad desde la raíz Git exacta y absoluta. El
  cliente no puede elegir un `project` arbitrario. Una instalación vinculada
  conserva el límite de su workspace exacto, incluso en registros globales
  con `workspace` explícito. Para acceder desde otro worktree se usa una
  instalación no vinculada o vinculada a ese worktree.

El catálogo global requiere `target: "global"` explícito y funciona sin repo
en un MCP no vinculado. `target: "project"` requiere workspace y calcula su
ámbito desde Git. Un MCP vinculado rechaza el workspace de otro proyecto antes
de registrar contenido, también si el destino solicitado es global. Los campos
de contenido y fuentes son declaraciones del operador: el servidor no puede
acreditar su autoría ni detectar el origen de texto pegado desde otro lugar.

## Operaciones MCP portable

`tools/list` publica esquemas estrictos con `additionalProperties: false`,
incluidos los objetos anidados. La misma validación se aplica en backend:
el transporte MCP no es la única barrera. Semántica de rutas, referencias,
duplicados, conflictos e integridad se comprueba adicionalmente en backend.

| Herramienta | Entrada | Resultado |
| --- | --- | --- |
| `conventions_register` | `target`, `base`; opcionales `workspace`, `sha256` esperado | `ref`, documento, fecha, `created`, `execution` |
| `conventions_integrate` | `base` (referencia exacta), `expectedRevision`, `reason`, `sources`, `localConventions`, `decisions`; opcional `workspace` | Nuevo snapshot con `project`, `revision`, fecha y `execution` |
| `conventions_query` | `operation`; campos específicos de abajo; opcional `workspace` | Catálogo, versión, reglas efectivas o historial |

Las dos escrituras anuncian `readOnlyHint: false`, `destructiveHint: false`,
`idempotentHint: false`, `openWorldHint: false`. Son escrituras append-only;
reintentar una integración con revisión antigua falla. La consulta anuncia
`readOnlyHint: true`, `destructiveHint: false`, `openWorldHint: false`.
Estas anotaciones no conceden permisos ni sustituyen la intención del operador.

Consultas:

- `operation: "bases"`: todas las versiones globales y las del proyecto
  accesible; sin workspace ni vínculo, solo globales. Admite `offset`, `limit`.
  Devuelve metadatos con referencia completa; no oculta bases homónimas por
  precedencia global/local.
- `operation: "base"`: requiere `ref` completa, valida ámbito, versión y hash.
- `operation: "effective"`: requiere workspace explícito o vinculado. Admite
  `action`, `path` y `revision` histórica. Sin revisión, usa el último snapshot;
  sin integración devuelve revisión cero y ninguna norma efectiva. Una revisión
  histórica inexistente es un error.
- `operation: "history"`: requiere workspace; admite `offset`, `limit`, devuelve
  snapshots completos de más reciente a más antiguo, con motivos y fuentes.

Los campos incompatibles con cada operación se rechazan. `bases` e `history`
devuelven `total`, `offset`, `truncated`; para continuar se suma a `offset` el
número de elementos recibidos, no el límite solicitado.

Todas las respuestas indican `execution: "declarative_only: ..."`. Las llamadas
no leen contenido de fuentes, no ejecutan `argv`, no modifican archivos del
repositorio y no crean tareas/runs. Git solo se usa para identificar el proyecto
y las rutas se comprueban sin seguir enlaces simbólicos. Las escrituras afectan
al almacén local de Phantom.

## Contrato de datos

Una **base** contiene exclusivamente:

```js
{
  id: "mother", version: "1.0.0", description: "Base reutilizable",
  conventions: [{
    id: "tests", text: "Comprobar cada cambio",
    scope: { actions: ["change.validate"], paths: ["."] },
    sources: [{ kind: "conversation", value: "Acuerdo explícito del operador" }],
    checks: [{ id: "test", description: "Suite declarada", argv: ["npm", "test"], cwd: "." }],
    conflictsWith: []
  }]
}
```

Una **referencia** contiene exactamente `{scope,id,version,sha256}`. `scope` es
`global` o `project:<64 hex>`. El hash se calcula sobre JSON UTF-8 canónico:
claves de objetos ordenadas recursivamente, arrays en el orden recibido, sin
espacios. Incluye id y versión. El registro devuelve el hash real; no se debe
inventar ni reutilizar el hash de otra versión. `sha256` de entrada en registro
es opcional y, si se aporta, debe coincidir con el documento canónico.

Una **integración** fija una sola referencia de base y declara:

- `expectedRevision`: `0` al crear, la última revisión leída al revisar.
- `reason` y `sources`: motivo y procedencia de la revisión completa.
- `localConventions`: definiciones con el mismo formato de convención, con IDs
  distintos de los de la base. No modifican ni publican la madre.
- `decisions`: objetos `{conventionId,state,reason,sources,scope,checks,text?}`.
  Referencian una convención de la base fijada o local. `text`, si está presente,
  es una adaptación explícita del texto, no una mutación de la base.

Cada integración **reemplaza la selección completa** de decisiones y definiciones
locales de la revisión anterior. Debe reenviar las que quiera conservar. El
snapshot anterior permanece consultable. Una revisión esperada desactualizada
falla con `conventions_revision_conflict`, sin escribir una revisión parcial;
se debe leer el estado, resolver diferencias y enviar una nueva decisión.

Estados:

| Estado | Efectividad |
| --- | --- |
| `adopted` | Único estado efectivo, siempre declarado explícitamente |
| `observed` | Evidencia contextual, no norma |
| `proposed` | Propuesta conservada, no norma |
| `excepted` | Excepción explícita con motivo obligatorio, no norma efectiva |

Todas las decisiones requieren motivo no vacío y fuentes. Una convención sin
decisión aparece en `unselected`, nunca se adopta por defecto. `effective`
devuelve por separado las decisiones (con sus estados), definiciones locales y
la lista **`effective`**: solo esta última es el conjunto de reglas adoptadas.

El ámbito efectivo es la **intersección** del ámbito de definición y el de su
decisión: `actions: []` significa cualquier acción; una lista no vacía usa
coincidencia exacta. Las rutas son prefijos de directorio o rutas exactas,
respetando componentes (`src` no cubre `src-other`); `.` cubre todo. No hay
globs. Sin filtro se devuelven todas las decisiones y reglas seleccionadas;
con filtro se aplican ambos ámbitos. La salida conserva `scope` y
`decisionScope` para hacer visible esa intersección. Para ampliar una norma
fuera del ámbito de su definición se necesita otra definición local o versión.

Las comprobaciones de la definición y de su decisión se suman; no se eliminan
implícitamente al adaptar texto. IDs de comprobación repetidos en esa suma se
rechazan. `originalText`, `adapted`, fuentes y motivo conservan la procedencia.
Un `sha256` en una fuente es evidencia declarada, no hash comprobado por Phantom.
Para sustituir una comprobación heredada incompatible, se exceptúa con motivo
la convención original y se adopta una definición local distinta con la
comprobación acordada; también puede publicarse una nueva versión de la madre.

`conflictsWith` referencia IDs existentes, nunca a sí mismo. Se rechazan IDs
de convención o decisión duplicados, incluso entre base y definiciones locales.
Dos convenciones declaradas incompatibles no pueden adoptarse juntas, aunque
declaren ámbitos distintos: v1 aplica una comprobación conservadora. Debe
exceptuarse/desadoptarse alguna o publicarse una definición que resuelva el
conflicto. La consulta devuelve los conflictos declarados en `conflicts`.
No hay inferencia semántica de contradicciones entre textos ni precedencia
silenciosa entre reglas homónimas.

### Límites y validación

- Entradas de convencions: máximo **128000 bytes** de JSON. El MCP portable
  limita además cada mensaje a 256000 bytes: cada línea en stdio y cada cuerpo
  de petición en el servidor HTTP compartido.
- IDs: hasta 80 caracteres, `[a-z][a-z0-9.-]*`; versión: tres enteros sin ceros
  iniciales (`1.2.0`), hasta 60 caracteres, sin rangos ni prerelease.
- Texto/motivo/valor de fuente/descripción: 1–4000 caracteres, no solo espacios,
  sin NUL. Acción: hasta 100 caracteres, `[a-z][a-z0-9_.-]*`.
- Hasta 100 convenciones en base y 100 locales; hasta 200 decisiones. Listas
  de acciones, rutas, fuentes, comprobaciones y conflictos: hasta 100 elementos,
  sin duplicados. Rutas y fuentes tienen al menos un elemento por ámbito o
  declaración, respectivamente. Una fuente usa `kind` igual a `declaration`,
  `conversation`, `file` o `url`, `value` y opcionalmente `sha256`.
- Cada comprobación tiene `id`, `description`, `argv` de 1–40 strings no vacíos
  de hasta 500 caracteres y `cwd`. Los argumentos son datos opacos, no órdenes
  autorizadas para ejecutar.
- Rutas de ámbito, `cwd`, filtro y fuentes `file`: relativas, sin `..`, segmentos
  vacíos, `.git`, `.phantom`, barras inversas, `:`, NUL o globs; `.` está permitido.
  Hasta 500 caracteres para rutas de ámbito/cwd/filtro. En contexto de repo se
  rechazan además enlaces simbólicos en cualquier componente. Se permiten
  rutas todavía inexistentes para declarar convenciones de repositorios nuevos.
- Paginación: límite por defecto 20, máximo 100; offset máximo 1000000. Las
  páginas de catálogo/historial se acotan también a 256000 bytes de elementos.
  Una revisión de historial conserva el límite de entrada de su snapshot.

## Ejemplos completos sobre el MCP real

El siguiente script ESM es un cliente stdio mínimo. Recibe la raíz Git absoluta,
la ruta absoluta de `bin/phantom.mjs` y el directorio absoluto de estado. Se puede
guardar fuera del repositorio y lanzar con Node >=24. Usa el MCP portable sin
vínculo para demostrar registro global sin workspace; en los clientes instalados,
ya sea con `phantom mcp` por stdio o con el servidor HTTP compartido
(`phantom mcp --http`), se usan los mismos nombres y argumentos de `tools/call`.

```js
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const [workspace, cli, data] = process.argv.slice(2);
if (!workspace || !cli || !data) throw new Error('Indica workspace, CLI y data absolutos');
const server = spawn(process.execPath, [cli, 'mcp', '--data', data], {
  stdio: ['pipe', 'pipe', 'inherit'],
});
const lines = createInterface({ input: server.stdout });
const pending = new Map();
let nextId = 0;
lines.on('line', line => {
  const response = JSON.parse(line), waiter = pending.get(response.id);
  if (!waiter) return;
  pending.delete(response.id);
  if (response.error) waiter.reject(new Error(response.error.message));
  else waiter.resolve(response.result);
});
const rpc = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
});
const call = async (name, args) => {
  const result = await rpc('tools/call', { name, arguments: args });
  if (result.isError) throw new Error(result.content[0].text);
  return JSON.parse(result.content[0].text);
};

try {
  await rpc('initialize', {
    protocolVersion: '2025-03-26', capabilities: {},
    clientInfo: { name: 'convencions-example', version: '1.0.0' },
  });
  server.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  console.log(await rpc('tools/list'));

  // 1. Registrar la madre global: no requiere workspace ni repo en esta llamada.
  const sources = [{ kind: 'conversation', value: 'Acuerdo del operador: base madre inicial' }];
  const validationScope = { actions: ['change.validate'], paths: ['.'] };
  const commitScope = { actions: ['commit.prepare'], paths: ['.'] };
  const base = {
    id: 'team-mother', version: '1.0.0', description: 'Acuerdos reutilizables del equipo',
    conventions: [
      {
        id: 'validation', text: 'Declarar las comprobaciones pertinentes para cada cambio',
        scope: validationScope, sources, checks: [], conflictsWith: [],
      },
      {
        id: 'commit-message', text: 'Explicar el propósito del cambio en el commit',
        scope: commitScope, sources, checks: [], conflictsWith: [],
      },
    ],
  };
  const registered = await call('conventions_register', { target: 'global', base });
  const ref = registered.ref; // scope/id/version/hash exactos, devueltos por Phantom.

  // 2. Integrar/adaptar en un repo existente: revisión cero y decisiones explícitas.
  const localSources = [{ kind: 'conversation', value: 'Revisión con el operador del repositorio existente' }];
  const localConventions = [{
    id: 'legacy-layout', text: 'El repositorio mantiene actualmente estructura heredada',
    scope: { actions: [], paths: ['.'] }, sources: localSources,
    checks: [], conflictsWith: [],
  }];
  const decisions = [
    {
      conventionId: 'validation', state: 'adopted',
      text: 'Declarar comprobaciones focalizadas y la suite de regresión',
      reason: 'Adaptación acordada al repositorio existente', sources: localSources,
      scope: validationScope,
      checks: [{ id: 'regression', description: 'Suite declarada, pendiente de ejecución', argv: ['npm', 'test'], cwd: '.' }],
    },
    {
      conventionId: 'commit-message', state: 'adopted', reason: 'Compatible con el equipo',
      sources: localSources, scope: commitScope, checks: [],
    },
    {
      conventionId: 'legacy-layout', state: 'observed', reason: 'Contexto, aún sin acuerdo normativo',
      sources: localSources, scope: { actions: [], paths: ['.'] }, checks: [],
    },
  ];
  const first = await call('conventions_integrate', {
    workspace, base: ref, expectedRevision: 0, reason: 'Primera integración explícita',
    sources: localSources, localConventions, decisions,
  });

  // 3. Consultar catálogo/versiones, versión exacta y reglas por acción/ruta.
  console.log(await call('conventions_query', { operation: 'bases', limit: 20, offset: 0 }));
  console.log(await call('conventions_query', { operation: 'base', ref }));
  console.log(await call('conventions_query', {
    workspace, operation: 'effective', action: 'change.validate', path: 'src',
  }));
  const current = await call('conventions_query', { workspace, operation: 'effective' });
  if (current.revision !== first.revision) throw new Error('Releer y resolver cambio concurrente');

  // 4. Revisar: excepción con motivo y observación pasa solo a propuesta.
  const revisedDecisions = [
    decisions[0],
    { ...decisions[1], state: 'excepted', reason: 'El operador mantiene por ahora el formato histórico de mensajes' },
    { ...decisions[2], state: 'proposed', reason: 'Propuesta pendiente de adopción explícita' },
  ];
  const second = await call('conventions_integrate', {
    workspace, base: ref, expectedRevision: current.revision,
    reason: 'Revisión acordada de excepción y propuesta', sources: localSources,
    localConventions, decisions: revisedDecisions,
  });
  // Reenviar expectedRevision: current.revision fallaría ahora sin pisar second.
  console.log(await call('conventions_query', { workspace, operation: 'history', limit: 20, offset: 0 }));
  console.log(await call('conventions_query', { workspace, operation: 'effective', revision: first.revision }));

  // 5. Promover explícitamente la adaptación a una NUEVA versión de la madre.
  const promotedBase = {
    ...base, version: '1.1.0',
    conventions: [
      { ...base.conventions[0], text: decisions[0].text, sources: localSources },
      base.conventions[1],
    ],
  };
  const promoted = await call('conventions_register', { target: 'global', base: promotedBase });
  const stillPinned = await call('conventions_query', { workspace, operation: 'effective' });
  console.log(stillPinned.base); // Sigue fijada en 1.0.0; registrar no actualiza repos.

  // Readopción opcional, explícita y revisable de 1.1.0 en ESTE repositorio.
  const { text: adaptedText, ...adoption } = revisedDecisions[0];
  console.log(await call('conventions_integrate', {
    workspace, base: promoted.ref, expectedRevision: second.revision,
    reason: 'Adoptar la nueva madre conservando decisiones locales', sources: localSources,
    localConventions, decisions: [adoption, revisedDecisions[1], revisedDecisions[2]],
  }));
} finally {
  server.stdin.end();
}
```

El ejemplo debe usar un catálogo/proyecto sin integración previa para su primer
`expectedRevision: 0`; si ya existe, hay que consultar y revisar las decisiones
antes de reemplazarlas. Otro proyecto puede adoptar la nueva versión de forma
independiente. Registrar una base de proyecto usa la misma llamada de registro
con `target: "project"` y `workspace` explícito (u omitido si está vinculado).

## Límites de esta v1

No hay migración automática de repositorios ni de integraciones, análisis
autónomo del árbol, sincronización remota, actualización automática al publicar
versiones, inferencia de adopciones, promoción automática de excepciones ni
aplicación automática a tareas. No se escriben AGENTS.md ni archivos del repo.
No hay integración con recibos de ejecución del controlador: una comprobación
declarada sigue pendiente aunque su descripción diga que pasó. La ejecución
controlada y su aceptación siguen perteneciendo a Phantom do/run y sus checks.

Las pruebas de `test/conventions.test.mjs` cubren persistencia/reapertura,
proyectos/worktrees, fijación/inmutabilidad, revisiones concurrentes e historial,
estados, adaptación, filtros, conflictos, validación y ausencia de ejecución.
`test/toolkit-mcp.test.mjs` ejercita también `tools/list` y `tools/call` por stdio
real con la CLI, incluidas escrituras y sus anotaciones; el transporte HTTP comparte
el mismo despachador, pero sus pruebas no cubren `conventions_*`. Los resultados de checks
los acredita el controlador, no este documento.

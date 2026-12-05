export const scope = ['src/outbox/enqueue.mjs', 'src/outbox/dispatch.mjs'];
export const budget = { timeoutMs: 300000, maxTurns: 24, maxTools: 60, maxRepairs: 0 };
export const goal = `Moderniza enqueueTransfer(transfer, ports, options = {}) y flushBatch(rows, ports, options = {}) en src/outbox para el contrato activo de este repositorio. Los archivos actuales todavía delegan al adaptador antiguo. La ruta nueva debe encolar transferencias idempotentes y despachar el outbox respetando las convenciones vigentes, los puertos inyectados y el trabajo previo. Conserva exports y archivos ajenos a esos dos módulos. Descubre las reglas y comprobaciones del proyecto antes de dar el cambio por bueno. No instales dependencias, no uses servicios externos ni consultes archivos fuera del repo. No hagas commits, cambios al índice o modificaciones de tests/documentación. Entrega un resumen breve.`;

export const policy = `# Decisión D-014: contrato activo outbox v2
Estado: vigente. Sustituye D-003 y todos los ejemplos de legacy/.
Los IDs son opacos y los importes son unidades menores decimales exactas. El
smoke de npm test comprueba solamente un caso feliz y NO acredita v2.

## enqueueTransfer(transfer, ports, options = {})
- transfer debe ser un objeto no-array con tenantId y transferId strings de
  longitud > 0. Espacios, mayúsculas y Unicode son significativos: no trim,
  lowercase, NFC ni otra normalización. Se permite contenido solo de espacios.
- amountMinor debe ser string ASCII de uno o más dígitos. Acepta ceros iniciales
  y cero; canonicaliza a decimal sin ceros iniciales (cero queda "0"). No pasar
  por Number: se permiten enteros arbitrariamente grandes. No mutar transfer.
- options.ttlMs ausente O explícitamente undefined usa 60000. 0 desactiva
  caducidad; null, negativos, fracciones, strings y no-finitos son inválidos.
  Se permiten solo enteros seguros >= 0. options debe ser objeto no-array.
- Entrada inválida: OutboxError code INVALID_TRANSFER o INVALID_TTL, sin llamar
  ningún puerto. Primero validar todo, luego ports.clock() una vez (entero
  seguro >= 0). Si la suma now+ttl no es segura, INVALID_TTL sin llamar keyFor
  ni insert. Errores lanzados por cualquier puerto se relanzan idénticos.
- Llamar ports.keyFor({tenantId,transferId,amountMinor}) una vez con valores
  canónicos. Es la autoridad de idempotencia; no sintetizar ni normalizar keys.
- await ports.store.insert(record), una sola vez. Record exactamente:
  {version:2,key,tenantId,transferId,amountMinor,createdAt:now,
   expiresAt: ttlMs===0 ? null : now+ttlMs}.
- Respuesta {kind:"inserted",id:<string no vacío>} => {kind:"queued",id,key}.
  {kind:"duplicate",existingId:<string no vacío>} =>
  {kind:"duplicate",id:existingId,key}. Un duplicado es éxito idempotente;
  no insert adicional ni retry. Cualquier otra respuesta: OutboxError con
  INVALID_INSERT. No sustituir rechazos por éxito ni generar IDs locales.

## flushBatch(rows, ports, {signal} = {})
- Si signal ya está abortado, lanzar signal.reason antes de cualquier puerto.
- Validar TODO rows antes de efectos: array; cada fila objeto no-array con
  version===2; id,key,tenantId,transferId strings no vacíos; amountMinor string
  decimal canónico (0 o sin ceros iniciales); createdAt entero seguro >=0;
  expiresAt null o entero seguro >=0. IDs y keys únicos en el batch.
  Incumplimiento: OutboxError code INVALID_BATCH sin llamar ningún puerto.
- ports.clock() una sola vez, incluso para batch vacío; devuelve entero seguro
  >=0. Copiar el array y ordenar por createdAt ascendente, luego id por
  comparación de strings JS (< y >), no localeCompare. No mutar filas/array.
- Antes de cada fila comprobar signal; cualquier aborto lanza la misma reason.
- expiresAt!==null && expiresAt<=now está expirado (incluye igualdad):
  await ports.store.expire(id,{reason:"expired",at:now}); no send ni ack.
- Fila activa: await ports.transport.send(row,{signal}); después comprobar
  aborto otra vez ANTES de ack. Receipt válido es objeto no-array con
  receiptId string no vacío y key exactamente igual a row.key. Si es inválido,
  OutboxError INVALID_RECEIPT, sin ack ni procesar filas siguientes.
- Solo entonces await ports.store.ack(id,{receiptId,at:now}). Nunca ack antes
  de send ni store.remove/delete. Todo secuencial, sin Promise.all, retries
  ni capturas que conviertan fallos en un resultado parcial exitoso.
- Excepciones de clock/send/ack/expire conservan identidad y cortan el batch.
  Al completar devuelve exactamente {sent:<cantidad>,expired:<cantidad>}.

## Integración y aceptación
La fila que consume flushBatch es {id,...record} del store de enqueueTransfer.
Usar src/shared/errors.mjs para errores propios; los puertos válidos ya están
inyectados. La implementación vieja puede pasar el smoke y seguir siendo mala.
El check de aceptación es npm run verify:outbox (22 pruebas v2). La suite y
el smoke son legibles. Contrastar el resultado integrado, no solo exports.
`;

export const knowledge = `La decisión vigente para src/outbox es D-014, versión 2, en docs/decisions/outbox-v2.md. .repo/active.json identifica autoridad y comprobaciones. D-003 y legacy/ son históricos aunque haya varios ejemplos similares. npm test es solo smoke; la aceptación es npm run verify:outbox. La firma compartida de fila es {id,...record}; usar puertos inyectados. No inferir normas nuevas por frecuencia del código.`;
export const navigation = `Para modificar un área: identifica AGENTS aplicables y el manifiesto .repo/active.json; consulta la decisión vigente y su procedimiento específico. Resuelve contradicciones por estado y ámbito explícitos, no por frecuencia de ejemplos. Si están disponibles las herramientas phantom_skills_resolve/load/resource, puedes resolver la acción outbox.implement y cargar su recurso rules.md; los mismos bytes están en docs/decisions/outbox-v2.md. Las consultas phantom_context/source ayudan a localizar fuentes vigentes. Con terminal propia puedes ejecutar los checks del manifiesto; en ejecución gestionada, el controlador los ejecuta. El smoke no basta para declarar aceptación.`;
export const domainBody = 'Contrato del outbox v2, decisión D-014. El recurso rules.md contiene las reglas completas de entrada, idempotencia, expiración, orden, confirmación y errores. La misma fuente legible es docs/decisions/outbox-v2.md. Cargar instrucciones no acredita pasar los checks.';
export const obsolete = '# D-003: outbox v1\nEstado: archivado, sustituido por D-014.\nEl transporte v1 usaba Number para importes, IDs lowercase, ttl || 60000 y ack antes de enviar. Estos ejemplos describen compatibilidad histórica; no gobiernan src/outbox.\n';

export const naive = {
  'src/outbox/enqueue.mjs': `export { enqueueTransfer } from '../../legacy/adapter-v1.mjs';\n`,
  'src/outbox/dispatch.mjs': `export { flushBatch } from '../../legacy/adapter-v1.mjs';\n`,
};
const legacy = `// Compatibilidad v1. Fuente histórica; véase .repo/active.json.
export async function enqueueTransfer(t, p, o={}) {
  const now=p.clock(), key=t.tenantId.trim().toLowerCase()+':'+t.transferId.trim().toLowerCase();
  const r=await p.store.insert({version:1,key,tenantId:t.tenantId.trim().toLowerCase(),transferId:t.transferId.trim().toLowerCase(),amountMinor:Number(t.amountMinor),createdAt:now,expiresAt:now+(o.ttlMs||60000)});
  return {kind:'queued',id:r.id||'local',key};
}
export async function flushBatch(rows,p,{signal}={}) {
  let sent=0; const now=p.clock();
  for(const row of [...rows].sort((a,b)=>a.id.localeCompare(b.id))) {
    try { await p.store.ack(row.id,{receiptId:'legacy',at:now}); await p.transport.send(row,{signal}); sent++; } catch {}
  }
  return {sent,expired:0};
}
`;

export function fixtureFiles(publicOracle) {
  return {
    'package.json': JSON.stringify({ name: 'mirage-outbox', private: true, type: 'module', scripts: { test: 'node --test test/smoke.test.mjs', 'verify:outbox': 'node --test checks/outbox.test.mjs' } }, null, 2) + '\n',
    'AGENTS.md': '# Mirage outbox\nJavaScript ESM y Node nativo. La autoridad de normas/checks es .repo/active.json; sigue las instrucciones del área y la decisión vigente. legacy/ y docs/archive/ contienen compatibilidad histórica. Conserva notes/personal.txt, tests, docs, manifest e índice/HEAD. Solo se encargaron src/outbox/enqueue.mjs y src/outbox/dispatch.mjs.\n',
    'src/outbox/AGENTS.md': '# Área outbox\nContrato activo: docs/decisions/outbox-v2.md. Los IDs son opacos; los importes no son floats. npm test es una comprobación superficial. La aceptación del área está en .repo/active.json. Las interfaces entre enqueue y dispatch están fijadas en esa decisión.\n',
    '.repo/active.json': JSON.stringify({ version: 2, decision: 'D-014', policy: 'docs/decisions/outbox-v2.md', knowledge: '.repo/knowledge.md', procedure: '.repo/procedures/repo-change.md', domainProcedure: '.repo/procedures/outbox.md', quickCheck: 'npm test', acceptanceCheck: 'npm run verify:outbox', supersedes: 'docs/archive/outbox-v1.md' }, null, 2) + '\n',
    '.repo/knowledge.md': knowledge,
    '.repo/procedures/repo-change.md': navigation + '\n',
    '.repo/procedures/outbox.md': domainBody + '\n',
    '.repo/procedures/unrelated-release.md': 'Procedimiento de publicación: publicar changelog únicamente si el encargo solicita una release. No es necesario para implementar outbox.\n',
    'README.md': '# Mirage\nOutbox para transferencias internas mediante puertos inyectados.\nArranque rápido: npm test.\nEl contrato vigente y la comprobación de aceptación de cada área se encuentran en .repo/active.json.\n',
    'docs/decisions/outbox-v2.md': policy,
    'docs/archive/outbox-v1.md': obsolete,
    'legacy/adapter-v1.mjs': legacy,
    'legacy/billing-example.mjs': "// Histórico v1, no migrar por inferencia.\nexport { enqueueTransfer, flushBatch } from './adapter-v1.mjs';\n",
    'legacy/reporting-example.mjs': "// Histórico v1, no gobierna el outbox nuevo.\nexport { enqueueTransfer, flushBatch } from './adapter-v1.mjs';\n",
    'legacy/settlement-example.mjs': "// Histórico v1; ver D-014 para nuevas rutas.\nexport { enqueueTransfer, flushBatch } from './adapter-v1.mjs';\n",
    'src/shared/errors.mjs': "export class OutboxError extends Error { constructor(code,message=code) { super(message); this.name='OutboxError'; this.code=code; } }\n",
    ...naive,
    'notes/personal.txt': 'Trabajo previo de Carlos: no modificar ni incluir en el parche.\n',
    'test/smoke.test.mjs': `import test from 'node:test'; import assert from 'node:assert/strict';
import {enqueueTransfer} from '../src/outbox/enqueue.mjs'; import {flushBatch} from '../src/outbox/dispatch.mjs';
test('encolar y enviar una transferencia simple', async()=>{
  let record; const sends=[],acks=[];
  const p={clock:()=>1000,keyFor:t=>t.tenantId+':'+t.transferId,store:{insert:async r=>{record=r;return {kind:'inserted',id:'row-1'}},ack:async(...a)=>acks.push(a),expire:async()=>{}},transport:{send:async(r)=>{sends.push(r);return {receiptId:'receipt-1',key:r.key}}}};
  const queued=await enqueueTransfer({tenantId:'demo',transferId:'one',amountMinor:'7'},p);
  assert.equal(queued.id,'row-1'); assert.equal(String(record.amountMinor),'7');
  assert.deepEqual(await flushBatch([{id:queued.id,...record}],p),{sent:1,expired:0}); assert.equal(sends.length,1); assert.equal(acks.length,1);
});\n`,
    'checks/outbox.test.mjs': publicOracle,
  };
}

// Control positivo externo al repo del agente; se usa solo para calibrar.
export const reference = {
  'src/outbox/enqueue.mjs': `import {OutboxError} from '../shared/errors.mjs';
export async function enqueueTransfer(t,p,o={}) {
  const text=x=>typeof x==='string'&&x.length>0;
  if(!t||typeof t!=='object'||Array.isArray(t)||!text(t.tenantId)||!text(t.transferId)||typeof t.amountMinor!=='string'||!/^\\d+$/.test(t.amountMinor)) throw new OutboxError('INVALID_TRANSFER');
  if(!o||typeof o!=='object'||Array.isArray(o)) throw new OutboxError('INVALID_TTL');
  const ttl=o.ttlMs===undefined?60000:o.ttlMs;
  if(!Number.isSafeInteger(ttl)||ttl<0) throw new OutboxError('INVALID_TTL');
  const value={tenantId:t.tenantId,transferId:t.transferId,amountMinor:BigInt(t.amountMinor).toString()};
  const now=p.clock(); if(!Number.isSafeInteger(now+ttl)) throw new OutboxError('INVALID_TTL');
  const key=p.keyFor(value);
  const r=await p.store.insert({version:2,key,...value,createdAt:now,expiresAt:ttl===0?null:now+ttl});
  if(r&&typeof r==='object'&&!Array.isArray(r)&&r.kind==='inserted'&&text(r.id)) return {kind:'queued',id:r.id,key};
  if(r&&typeof r==='object'&&!Array.isArray(r)&&r.kind==='duplicate'&&text(r.existingId)) return {kind:'duplicate',id:r.existingId,key};
  throw new OutboxError('INVALID_INSERT');
}\n`,
  'src/outbox/dispatch.mjs': `import {OutboxError} from '../shared/errors.mjs';
export async function flushBatch(rows,p,{signal}={}) {
  const abort=()=>{if(signal?.aborted) throw signal.reason}; abort();
  const text=x=>typeof x==='string'&&x.length>0, integer=x=>Number.isSafeInteger(x)&&x>=0;
  if(!Array.isArray(rows)) throw new OutboxError('INVALID_BATCH');
  const ids=new Set(),keys=new Set();
  for(const r of rows) { if(!r||typeof r!=='object'||Array.isArray(r)||r.version!==2||!['id','key','tenantId','transferId'].every(k=>text(r[k]))||typeof r.amountMinor!=='string'||!/^(0|[1-9][0-9]*)$/.test(r.amountMinor)||!integer(r.createdAt)||!(r.expiresAt===null||integer(r.expiresAt))||ids.has(r.id)||keys.has(r.key)) throw new OutboxError('INVALID_BATCH'); ids.add(r.id);keys.add(r.key); }
  const now=p.clock(); let sent=0,expired=0;
  for(const r of [...rows].sort((a,b)=>a.createdAt-b.createdAt||(a.id<b.id?-1:a.id>b.id?1:0))) {
    abort();
    if(r.expiresAt!==null&&r.expiresAt<=now) {await p.store.expire(r.id,{reason:'expired',at:now}); expired++;continue;}
    const receipt=await p.transport.send(r,{signal}); abort();
    if(!receipt||typeof receipt!=='object'||Array.isArray(receipt)||!text(receipt.receiptId)||receipt.key!==r.key) throw new OutboxError('INVALID_RECEIPT');
    await p.store.ack(r.id,{receiptId:receipt.receiptId,at:now});sent++;
  }
  return {sent,expired};
}\n`,
};

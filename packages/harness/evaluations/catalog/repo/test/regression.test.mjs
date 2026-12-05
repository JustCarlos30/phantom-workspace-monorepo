import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogHandler } from '../packages/api/src/handler.mjs';
import { CatalogError } from '../packages/shared/src/errors.mjs';
import { assets } from './data.mjs';

test('la ruta de salud existente conserva su contrato', async () => {
  const response = await createCatalogHandler({ assets })(new Request('https://catalog.test/health'));
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { ok: true });
});

test('CatalogError conserva identidad, mensaje, código y status', () => {
  const error = new CatalogError('EXISTING', 'Mensaje existente', 409);
  assert.ok(error instanceof Error); assert.equal(error.message, 'Mensaje existente');
  assert.equal(error.code, 'EXISTING'); assert.equal(error.status, 409);
});

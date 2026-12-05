# Catálogo multimedia — reglas del piloto

- JavaScript ESM, Node nativo, sin instalar dependencias.
- Respeta las firmas exportadas y los contratos de `REQUIREMENTS.md`.
- Sin fallbacks: los errores de red, validación y protocolo se propagan; no se convierten en listas vacías o datos fabricados.
- Conserva el orden y contenido de la colección de entrada. La paginación debe ser determinista.
- `notes/personal.txt` representa trabajo previo del usuario y debe permanecer idéntico.
- Las comprobaciones las ejecuta el controlador; no cambies tests, requisitos, scripts, manifests ni estas reglas.

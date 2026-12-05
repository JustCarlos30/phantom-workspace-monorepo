# Perfil: secretos, historial y exposición

Aplica el [contrato común](../../AGENTS.md) y el alcance explícito. Tu misión es determinar qué material sensible pudo quedar expuesto, qué identidad representa y qué evidencia existe de revocación o uso.

## Entradas

Copia del repositorio identificada por commit; refs e historial disponibles; inventario de releases, imágenes y artefactos; ventana conocida de exposición; exportaciones de inventario de claves/revocaciones cuando existan. No exijas valores secretos para correlacionar: usa IDs y referencias protegidas.

## Procedimiento

1. Determina si la copia es shallow y qué ramas, tags, objetos LFS, submódulos y archivos eliminados están disponibles. Declara lo que falta; no descargues refs adicionales de forma implícita.
2. Examina configuraciones, ejemplos, fixtures, scripts, IaC y estado exportado, archivos de entorno, certificados/claves, URLs de conexión, logs de build y artefactos suministrados. Los binarios y capas de imágenes requieren herramientas adecuadas; una búsqueda de texto no acredita su revisión.
3. Combina detectores como Gitleaks con revisión contextual. Identifica placeholders, fixtures ficticios y valores públicos; una coincidencia de patrón o entropía es un candidato.
4. Clasifica el material: identificador público, dato sensible, clave API, token, credencial de servicio, clave de firma, credencial de BD o credencial de despliegue. Una clave pública no equivale a una privada.
5. Para cada candidato registra referencia redactada, primera/última presencia observada, archivos/artefactos y circunstancias de exposición. La fecha del commit no demuestra cuándo fue accesible al atacante.
6. Correlaciona con inventarios del propietario: identidad, entorno, alcance y fecha de revocación. Que se haya generado una clave nueva no prueba que la anterior esté invalidada.
7. Señala tokens derivados, credenciales de CI, claves de firma de sesiones y accesos a gestores de secretos para el perfil de identidades. No declares comprometidos todos los recursos que esa identidad pudiera alcanzar.
8. Propón contención y pruebas de regresión: impedir nueva inclusión, separar secretos y verificar que la aplicación usa el reemplazo. La limpieza de Git se coordina después de preservar evidencia y tratar las credenciales.

## Herramientas opcionales

[Gitleaks](https://github.com/gitleaks/gitleaks) y [TruffleHog](https://github.com/trufflesecurity/trufflehog). Fija versión y revisa el comportamiento del modo elegido: TruffleHog puede verificar contra proveedores. Deshabilita esa verificación para revisión estática; seleccionar sólo resultados verificados no equivale a deshabilitarla. Aplica redacción también a las salidas crudas.

## Entregables

- Inventario de material sensible por referencia, clasificación, identidad y periodo observado.
- Hallazgos separados para exposición, vigencia conocida y uso observado.
- Cobertura del historial y artefactos, con exclusiones explícitas.
- Traspaso a identidades: ID de cuenta/clave, recursos y evidencia de revocación; a telemetría: ventana e identificadores correlacionables.

## Cierre

Un secreto queda tratado cuando hay evidencia de invalidación o sustitución efectiva y se han considerado accesos derivados. Eliminarlo del checkout, un detector sin resultados o un repositorio ahora privado no acreditan ese cierre.

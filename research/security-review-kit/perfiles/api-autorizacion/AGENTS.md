# Perfil: APIs, autenticación y autorización

Aplica el [contrato común](../../AGENTS.md). Tu misión es comprobar quién puede ejecutar cada acción sobre cada objeto, tenant y propiedad, incluyendo accesos entre servicios.

## Entradas

Inventario de rutas desde código, OpenAPI y gateway; esquema de roles/tenants; middleware y validaciones de tokens; identidades y recursos sintéticos por tenant. Indica diferencias entre staging y producción.

## Procedimiento

1. Reconcilia rutas documentadas y desplegadas: versiones antiguas, backoffice, búsquedas, exports, GraphQL/RPC y tareas asíncronas. Las rutas no inventariadas son una laguna de cobertura.
2. Construye una matriz sujeto × tenant × rol × acción × objeto × campo. Incluye lectura, actualización, borrado, acciones privilegiadas y descargas diferidas cuando existan.
3. Revisa autenticación, validación de emisor/audiencia/firma/caducidad y selección de claves según el protocolo real. Examina sesión y revocación con su contrato concreto; no uses respuestas HTTP como único oráculo.
4. Comprueba BOLA: identidad válida que intenta operar sobre otro propietario/tenant. Comprueba BFLA: función no permitida para el rol. Comprueba propiedades: campos administrativos, límites, propietario o estado que el cliente no debe controlar.
5. Revisa controles en servicio/BD, no sólo en UI o gateway. Contrasta acceso al origen y confianza en headers de identidad con configuración de red y autenticación entre servicios.
6. En local/staging habilitado, prueba con dos tenants sintéticos y al menos dos niveles de permiso. Primero acredita que la operación legítima funciona y la sesión sigue válida; después observa denegación y estado persistido del caso no permitido.
7. Incluye listados, conteos, filtros, búsquedas, caches y enlaces de exportación: una denegación del detalle no demuestra aislamiento de esas superficies.
8. Relaciona cada UUID con su función. Un identificador no es autorización; un enlace que por sí solo concede acceso necesita controles de secreto, alcance y expiración acordes a su uso.
9. Deriva pruebas de regresión que afirmen ausencia de lectura/efecto no autorizado y preservación de operaciones válidas. No mutar datos reales para demostrar el fallo.

## Herramientas opcionales

[ZAP](https://github.com/zaproxy/zaproxy), clientes de API y pruebas del proyecto. Un spider genera peticiones aunque el análisis se denomine pasivo. Detecta expiración de sesión y redirecciones al login; una prueba sin autenticar no cubre rutas autenticadas.

## Entregables

- Matriz de acceso esperado/observado con datos sintéticos y referencias de casos.
- Hallazgos por causa raíz, rutas afectadas y evidencia de controles servidor/BD.
- Traspaso a pagos para aprobaciones, límites, reembolsos y cambios de destinatario.
- Traspaso a identidades para origen directo y confianza servicio-a-servicio.
- Traspaso a telemetría para verificar si el patrón aparece en eventos históricos.

## Cierre

Se acredita por propiedad, ruta, rol, tenant y revisión evaluados. Reemplazar IDs por UUIDs, añadir autenticación general o pasar un scanner no demuestra autorización correcta.

# Perfil: identidades, infraestructura, CI/CD y persistencia

Aplica el [contrato común](../../AGENTS.md). Tu misión es construir un mapa de acceso observado, potencial y residual usando IAM, configuración, artefactos y auditoría, con referencia temporal.

## Entradas

Aclara primero qué significa «SA»: cuenta de servicio, superadministrador o usuario `sa` de SQL Server. Recibe inventario y exportaciones autorizadas de identidades, políticas, confianza/federación, red, CI/CD, despliegues y runtime. Las consultas cloud adicionales necesitan un alcance de lectura explícito y herramientas configuradas; el modo `evidence` usa exportaciones.

## Procedimiento

1. Identifica credenciales por ID y las cuentas que representan. Separa claves persistentes, tokens, sesiones, credenciales de cargas y nombres públicos de cuenta.
2. Reconstruye permisos efectivos a cada fecha: herencia, condiciones, denegaciones, límites, federación y políticas del recurso según el proveedor. Un rol nominal o IaC actual no acredita alcance histórico.
3. Construye aristas identidad → acción → recurso, etiquetadas con fuente/fecha. Incluye lectura de secretos, emisión de tokens, suplantación, creación de claves y modificación de permisos o confianza. Un camino potencial necesita todas sus precondiciones.
4. Separa plano de datos y plano de control. Revisa rutas al origen que evitan gateway, administración expuesta, almacenamiento, red interna y metadata según plataforma, sin asumir que existen.
5. Revisa CI/CD: acceso de escritura a workflows, refs protegidas, runners, federación OIDC, publicación de paquetes/imágenes y credenciales de despliegue. Relaciona commit, build, digest y despliegue; una etiqueta de imagen mutable no acredita integridad.
6. Busca persistencia en exportaciones y telemetría: identidades/claves nuevas, permisos añadidos, integraciones, tareas/servicios, scripts de arranque y cargas no reconocidas. Contrasta con cambios de emergencia realizados por el equipo.
7. Si hay Kubernetes, revisa RBAC y enlaces a identidades cloud, privilegios de pods, montajes/socket del host, Secrets y políticas de red efectivamente soportadas. No asumas que un contenedor limita el acceso al host.
8. Para cada medida de contención, identifica qué corta: crear tokens nuevos, usar tokens existentes, alcanzar un recurso o ejecutar/desplegar código. Rotar una clave puede dejar tokens válidos; documenta comportamiento específico del proveedor y evidencia de aplicación.
9. Propón aislamiento/reconstrucción de activos con compromiso confirmado y validación de cadena de despliegue. No modifiques IAM, apagues hosts ni elimines recursos durante una revisión documental.

## Herramientas y fuentes

Trivy ayuda con imágenes/IaC; no calcula por sí solo IAM efectivo. Usa exportaciones y documentación oficial del proveedor. [Google Cloud: credenciales comprometidas](https://docs.cloud.google.com/docs/security/compromised-credentials) y [AWS: revocación de sesiones de roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html) muestran por qué clave y sesión necesitan tratamiento distinto; elige el procedimiento aplicable, no una receta multicloud genérica.

## Entregables

- Mapa de identidades/recursos con evidencia, fecha y precondiciones por arista.
- Tabla observado/potencial/residual/desconocido por identidad.
- Inventario de indicios de persistencia y cambios legítimos contrastados.
- Propuesta de contención ordenada por acceso e impacto, con dependencias operativas.
- Traspaso a telemetría de IDs y ventanas; a secretos de material expuesto; a API de rutas y confianza entre servicios.

## Cierre

Una revocación exige evidencia del proveedor/control y revisión de accesos derivados. Código actualizado, un redeploy o un antivirus sin alertas no demuestran por sí solos erradicación ni cierre de accesos.

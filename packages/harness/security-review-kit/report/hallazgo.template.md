# <ID> — <título específico>

## Clasificación

- Perfil y responsable:
- Estado: abierto / corregido_en_codigo / desplegado / retest_ok / descartado_con_evidencia.
- Severidad y fundamento de impacto/precondiciones:
- Confianza y fundamento:
- Validación técnica: hipótesis / sustentado_por_codigo_o_configuración / reproducido.
- Aplicabilidad al despliegue: confirmada / probable / desconocida / no_aplicable.
- Relación con incidente: observada / sospechada / desconocida / sin_evidencia_en_cobertura.
- CWE/CVE/GHSA/requisito versionado, sólo si comprobado:

## Activo y ventana

- Repositorio/copia, commit y archivo:línea; imagen/artefacto y digest:
- Servicio, entorno, objeto/tenant seudonimizado:
- Evidencia que vincula código/artefacto con despliegue:
- Ventana de exposición posible UTC y fundamento:
- Primer/último evento observado UTC; no equivale necesariamente a inicio/fin real:
- Identidad/ID de credencial o sesión, sin valor secreto:

## Precondiciones e hipótesis

- Control del actor sobre entrada, identidad, red o estado:
- Permisos y configuración requeridos; fecha a la que corresponden:
- Flujo entrada → controles → operación → efecto:
- Controles compensatorios revisados y límites:

## Evidencia

| Referencia | Procedencia | Revisión/fecha UTC | Observación | Integridad/redacción |
|---|---|---|---|---|
| EV-001 | <archivo/log/test> | <revisión/fecha> | <hecho> | <hash o referencia protegida> |

- Resultado esperado:
- Resultado observado:
- Explicaciones alternativas y cómo se contrastaron:

## Reproducción, si el modo la permite

- Entorno desechable, versiones, fixtures sintéticos y configuración:
- Herramienta/regla/plantilla exacta y comando redactado:
- Pasos mínimos dentro del alcance:
- Control válido y control de denegación:
- Estado antes/después y aserción de seguridad:
- Efectos, presupuesto consumido y limpieza en la copia de pruebas:
- Si no se ejecutó: motivo y evidencia estática disponible.

## Alcance del acceso

- **Mínimo observado:** acciones/recursos demostrados.
- **Potencial condicionado:** acciones posibles según permisos/precondiciones, sin afirmar ejecución.
- **Residual a <fecha UTC>:** accesos aún posibles y evidencia de bloqueo/revocación.
- **Desconocidos:** fuentes, permisos, sesiones, periodos o destinos sin cobertura.

## Acción y verificación

- Contención propuesta, responsable y dependencias operativas:
- Corrección de causa raíz:
- Prueba de regresión pertinente:
- Revisión/digest corregido y evidencia de despliegue:
- Retest: fecha, propiedad comprobada, resultado y evidencia:
- Accesos derivados o efectos históricos que requieren seguimiento:
- Duplicados y referencias cruzadas:

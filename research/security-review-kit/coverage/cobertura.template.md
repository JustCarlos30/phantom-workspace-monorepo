# Cobertura — <assessment_id>

## Universo y procedencia

- Repositorios/copias, commit y refs disponibles:
- Historial faltante, shallow clone, LFS, submódulos y artefactos excluidos:
- Entornos y correspondencia commit → artefacto/digest → despliegue:
- Fuentes de rutas: código / OpenAPI / gateway / inventario; discrepancias:
- Identidades, roles, tenants y estados de negocio sintéticos:
- Fuentes de eventos, retención, zonas horarias y errores de adquisición:
- Herramientas, versiones, reglas/plantillas exactas y fechas de bases:

## Casos

Estados: `pendiente`, `evaluado`, `bloqueado`, `no_aplicable`.
Resultados: `hallazgo`, `sin_hallazgo_en_caso`, `inconcluso`, `no_ejecutado`.
Una revisión estática no cuenta como reproducción dinámica.

| ID | Perfil | Activo/revisión | Propiedad o hipótesis | Método | Estado | Resultado | Evidencia/hallazgo | Exclusión o bloqueo |
|---|---|---|---|---|---|---|---|---|
| CASO-001 | <perfil> | <activo> | <propiedad> | <estático/logs/prueba> | pendiente | no_ejecutado | — | <dato pendiente> |

## Cobertura temporal de logs

| Fuente y tipo de evento | Desde UTC | Hasta UTC | ¿Se registraba la acción buscada? | Integridad/retención | Lagunas |
|---|---|---|---|---|---|
| <fuente> | <fecha> | <fecha> | <sí/no/desconocido> | <evidencia> | <periodos> |

## Contabilidad

- Casos inventariados / evaluados / bloqueados / no aplicables:
- Denominador conocido y cómo se obtuvo:
- Casos nuevos descubiertos durante la revisión:
- Identidades y estados sin cobertura:
- Rutas inaccesibles o sesión de prueba perdida:
- Errores de herramientas y peticiones rechazadas antes de llegar a la app:
- Presupuesto consumido / restante, agregado entre perfiles:

Si el universo es desconocido, reporta cantidades y la laguna; no inventes un porcentaje global. Terminar un scanner no convierte todos sus objetivos en casos evaluados.

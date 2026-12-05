# Repositorios y fuentes para validar la app

Fuentes primarias consultadas el **10 de noviembre de 2026**. La verificación es documental: no se auditaron ni ejecutaron estas herramientas. Antes de usarlas fija versión/digest, reglas, plantillas y fecha de advisories. Las ramas principales pueden cambiar.

## Metodología

| Fuente | Uso | Límite |
|---|---|---|
| [OWASP ASVS](https://github.com/OWASP/ASVS) | Requisitos verificables; elige una edición fija, por ejemplo 5.0.0. | No es un scanner ni una certificación automática. |
| [OWASP WSTG](https://github.com/OWASP/wstg) | Diseñar casos, precondiciones y reportes; citar versión. | La metodología requiere adaptar rutas y estados a la app. |
| [OWASP API Security](https://github.com/OWASP/API-Security) | Orientar autorización por objeto, propiedad y función. | Un Top 10 no constituye cobertura completa. |

## Analizadores y pruebas

| Repositorio | Entrada y uso | Límite operativo/interpretativo |
|---|---|---|
| [Gitleaks](https://github.com/gitleaks/gitleaks) | Archivos e historial disponible; candidatos a secretos. | No prueba vigencia, robo o uso. Redactar salidas. |
| [TruffleHog](https://github.com/trufflesecurity/trufflehog) | Descubrimiento complementario de credenciales. | Su verificación puede contactar proveedores; desactivarla en estático. |
| [Semgrep](https://github.com/semgrep/semgrep) | Reglas SAST sobre código. | Capacidad depende de edición, regla y análisis entre funciones/archivos; revisar métricas y reglas remotas. |
| [CodeQL](https://github.com/github/codeql) | Consultas y análisis de flujos. | CLI, consultas y uso con código privado tienen condiciones distintas; extracción puede ejecutar builds. |
| [OSV-Scanner](https://github.com/google/osv-scanner) | Componentes resueltos frente a advisories. | Coincidencia no demuestra alcanzabilidad; consultas remotas transmiten metadatos. |
| [Trivy](https://github.com/aquasecurity/trivy) | Imágenes, componentes e IaC según modo. | No acredita IAM efectivo; una opción llamada offline no necesariamente bloquea toda conectividad. |
| [ZAP](https://github.com/zaproxy/zaproxy) | Proxy, análisis pasivo y DAST autenticado. | Spider y baseline generan peticiones; sesión perdida deja rutas sin evaluar. |
| [Nuclei](https://github.com/projectdiscovery/nuclei) + [plantillas](https://github.com/projectdiscovery/nuclei-templates) | Comprobaciones concretas por plantilla. | Algunas ejecutan código o usan OAST; seleccionar severidad no limita efectos. |

No instales todo por defecto. Para código filtrado empieza por historial/secretos y componentes; para APIs, matriz de autorización y casos del negocio. Cada herramienta debe responder a una hipótesis y aportar evidencia adicional.

## Advisories, exploits y laboratorios

| Fuente | Uso | Límite |
|---|---|---|
| [GitHub Advisory Database](https://github.com/github/advisory-database) | Rangos afectados, aliases y referencias. | Puede compartir datos con OSV; no contar coincidencias como fuentes independientes. |
| [CISA KEV](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) | Priorizar vulnerabilidades con explotación conocida. | No prueba afectación ni compromiso de vuestra instalación. |
| [Exploit-DB / SearchSploit](https://gitlab.com/exploit-database/exploitdb) | Referencia de PoCs y precondiciones. | Código de terceros: revisar antes de ejecutar; publicación no garantiza inocuidad ni aplicabilidad. |
| [OWASP crAPI](https://github.com/OWASP/crAPI) | Laboratorio de APIs deliberadamente vulnerable. | Validar el agente en un laboratorio no valida la app; verificar licencia de la revisión usada. |
| [Web Security Academy](https://portswigger.net/web-security) | Laboratorios de autorización, lógica y carreras. | Plataforma externa; no enviar datos de vuestra app para resolver laboratorios. |

## Seleccionar un PoC o una plantilla

1. Vincula el aviso con componente, versión/revisión, configuración y ruta alcanzable. Contrasta advisories del mantenedor y backports.
2. Conserva origen, commit/hash y licencia. Lee código, dependencias, scripts de instalación, destinos de red y efectos.
3. Para Nuclei registra ID, archivo, hash, protocolos, requests, matchers, precondiciones, redirecciones y OAST. Firma/autenticidad no equivale a ausencia de efectos.
4. Prepara una copia local desechable o staging con fixtures. Declara identidad, acción, resultado esperado, controles y presupuesto.
5. Ejecuta sólo si encaja en el alcance y aislamiento. Conserva evidencia mínima y verifica estado antes/después. No uses la salida del PoC como única prueba.
6. Si no es reproducible con las entradas disponibles, conserva el hallazgo como candidato y explica qué falta. No escales automáticamente a pruebas más invasivas.

## Harnesses: opciones documentadas

| Proyecto | Encaje documental | Consideración |
|---|---|---|
| [PentestGPT](https://github.com/GreyDGL/PentestGPT) | Pipeline y modo interactivo; contexto mediante instrucciones. | MIT en el árbol consultado; distinguir pipeline actual y legacy. No asumir carga automática de este kit. |
| [PentAGI](https://github.com/vxcontrol/pentagi) | Orquestación autoalojada y prompts editables. | MIT en núcleo consultado; herramientas/Enterprise aparte. Revisar socket Docker y aislamiento real. |
| [Shannon](https://github.com/KeygraphHQ/shannon) | Pruebas web/API informadas por código, configuración YAML. | AGPLv3 en árbol consultado; puede modificar estado. No cubre por sí solo todo IAM ni negocio financiero. |
| [CAI](https://github.com/aliasrobotics/cai) | Framework de investigación y API de agentes. | El árbol consultado se declara archivado y combina MIT con adiciones propietarias; no asumir licencia MIT para todo. |

«Carliyos» no quedó identificado; falta su URL o autor. Estos proyectos son alternativas verificadas, no posibles identidades confirmadas de ese nombre.

## Fuentes de instrucciones y respuesta a incidentes

- [Convención AGENTS.md](https://agents.md/): formato de instrucciones, no aislamiento ni permisos.
- [Carga de AGENTS.md en Codex](https://developers.openai.com/codex/guides/agents-md): verificar reglas y límites del runtime utilizado.
- [GitHub: eliminación de datos sensibles](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository): tratar credenciales antes de considerar limpieza del historial.
- [Google Cloud: credenciales comprometidas](https://docs.cloud.google.com/docs/security/compromised-credentials): diferenciar claves, tokens y accesos derivados.
- [AWS: sesiones de roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html): revocación específica de permisos de sesiones.
- [OWASP Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html): eventos, contexto, protección y datos que deben excluirse.
- [NIST SP 800-61r3](https://csrc.nist.gov/pubs/sp/800/61/r3/final): respuesta y recuperación dentro de gestión de riesgo.

---
sources: [packages/ui/src/patterns/mesa/useVoice.ts, packages/ui/src/patterns/mesa/dictation.ts, apps/desktop/src/main/voice.ts, apps/desktop/src/shared/voice.ts, apps/desktop/src/renderer/data/voice.ts, apps/desktop/src/renderer/mesa/dictation/model.ts, apps/desktop/src/renderer/mesa/dictation/dom.ts, apps/desktop/src/renderer/mesa/dictation/useGlobalDictation.tsx]
---
# Voz: dictar a Phantom o a una sesión

## Qué es

Se pulsa a Titi (o `V`), se habla y el texto llega al campo de Phantom o al de la sesión seleccionada. En Electron lo transcribe un motor local, whisper.cpp (`whisper-cli`), que el main lanza como proceso aparte por cada pase: el audio no sale del equipo y no queda ningún proceso residente. Fuera de Electron (Storybook, navegador) `useVoice` usa el reconocimiento del navegador. Nada finge escuchar: sin motor, sin micrófono o sin servicio, el control no se abre y dice por qué.

## Diagrama

```mermaid
sequenceDiagram
  participant M as Mesa (useVoice)
  participant D as createDictation
  participant P as preload (window.phantom.voice)
  participant V as main (VoiceBridge)
  participant W as whisper-cli
  M->>P: status()
  P->>V: IPC voice:status
  V-->>M: ready | message (qué falta)
  M->>M: getUserMedia + nivel (--voice-level)
  loop mientras hablas
    M->>D: push(muestras, frecuencia)
    D->>P: transcribe(PCM16 16 kHz, final=false)
    P->>V: IPC voice:transcribe
    V->>W: WAV temporal, -ac acotado
    W-->>D: texto del avance
    D-->>M: onText → transcript
  end
  M->>D: finish() al parar
  D->>V: transcribe(todo, final=true), aborta el avance en curso
  V->>W: WAV temporal, contexto entero
  W-->>M: texto definitivo → queda en el campo
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| Hook | `packages/ui/src/patterns/mesa/useVoice.ts` | Micrófono, nivel (`--voice-level`), estado (`listening`, `transcribing`, `problem`) y `transcript`. Con `engine` inyectado lee el audio crudo de la pista (`MediaStreamTrackProcessor`); sin él, `SpeechRecognition`. `useDictationField` suma lo dictado al campo. |
| Dictado | `packages/ui/src/patterns/mesa/dictation.ts` | Sin React ni DOM: remuestreo a PCM16 mono 16 kHz, avances de uno en uno, cierre, tope de 2 min y compuerta de silencio. Define `VoiceEngine`. |
| Motor de la app | `apps/desktop/src/renderer/data/voice.ts` | `createVoiceEngine()`: adapta `window.phantom.voice` a `VoiceEngine`; sin puente devuelve `undefined`. |
| Puente | `apps/desktop/src/preload/index.ts`, `main/index.ts` | `voice:status` y `voice:transcribe`, solo para ventanas propias; valida `ArrayBuffer` y tamaño. |
| Main | `apps/desktop/src/main/voice.ts` | `locateVoiceEngine` (binario y modelo), `VoiceBridge` (un pase a la vez, WAV temporal privado que se borra, tiempo límite, cierre con la app). |
| Estado | `apps/desktop/src/shared/voice.ts` | `VoiceStatus`: listo (motor y modelo) o el mensaje de qué falta. |

## Flujos

1. **Empezar.** `voice.toggle` pregunta `status()`. Si no hay motor, no se abre el micrófono y `problem` trae el mensaje; la mesa lo enseña como aviso.
2. **Mientras hablas.** El nivel mueve el aura. Cada trozo de audio entra al dictado; con 1,5 s nuevos y el motor libre se pide un avance, que transcribe todo lo grabado (el texto se corrige solo). El campo dice «Te escucho…» y va mostrando lo oído, sumado a lo que ya había escrito.
3. **Parar.** Se cierra el micrófono (`listening` falso) y se pide el pase definitivo (`transcribing`). El cierre aborta el avance en curso. El campo sigue al dictado hasta que llega el texto.
4. **Cierre del dictado.** El texto queda en el campo, no se envía solo: se corrige o se envía con Enter. Dictando a Phantom, el campo toma el foco al terminar.
5. **Salir.** `before-quit` mata el pase en curso y borra el directorio temporal.

## Dictado al campo con foco (Ctrl+Shift+M)

Con el cursor en cualquier campo de texto de la app (el de Phantom, el de una sesión, una nota, un campo de Ajustes o una terminal), Ctrl+Shift+M (⌘⇧M en Mac) empieza a dictar ahí con el mismo micrófono y el mismo motor (`useGlobalDictation` recibe el `Voice` de la mesa). El atajo es un `keydown` de la ventana en fase de captura: no se registra en el sistema y fuera de la app no existe. También se oye dentro de la terminal y de los campos, donde el registro de comandos no escucha.

1. Al pulsarlo, `focusedTarget` fija el destino: el elemento con foco. `dictationKind` decide si vale: campo de texto, contenido editable o terminal (el área de entrada de xterm). Una contraseña, un campo bloqueado o ningún campo se rechazan con el motivo, sin abrir el micrófono.
2. Un aviso arriba dice dónde se dicta y enseña lo que se va oyendo. Mientras dura, la isla y la sesión elegida no se pintan como escuchando: la mesa les pasa la voz con `listening` y `transcribing` apagados.
3. El mismo atajo termina: cuando el motor entrega el texto definitivo se escribe donde estaba el cursor del destino fijado, aunque el foco se haya ido a otra parte. En un campo se usa `insertText` (React ve el cambio y deshacer funciona), con un espacio delante si quedaría pegado a la palabra anterior. En la terminal va como un pegado de xterm y antes se cambian por espacios los saltos de línea y los caracteres de control (`terminalText`): nunca se envía Enter.
4. Esc cancela sin escribir. Si el destino ya no está en la página, no se escribe y el aviso trae lo dictado.

Límites: no hay revisión previa del texto como en la app anterior (se corrige en el propio campo); el atajo no está en el registro de comandos, así que Ajustes → Atajos no lo lista ni deja cambiarlo; solo hay un dictado a la vez.

## Configuración

| Variable | Qué cambia | Por defecto |
| --- | --- | --- |
| `PHANTOM_VOICE_BIN` | Ruta del ejecutable compatible con `whisper-cli`. | `whisper-cli` del `PATH`. |
| `PHANTOM_VOICE_MODEL` | Ruta del modelo ggml. | El mejor de `~/.cache/whisper` (`large-v3-turbo`, `large-v3`, `medium`, `small`, `base`, `tiny`; se ignoran los `.en`). |
| `PHANTOM_VOICE_LANG` | Idioma de dos letras, si Ajustes → Voz está en automático. | `es`. |

Instalar el motor es cosa del operador: el paquete whisper.cpp del sistema y un modelo ggml en `~/.cache/whisper`. La app no descarga ni instala nada.

## Límites y trampas

- **El reconocimiento del navegador no sirve en Electron.** `webkitSpeechRecognition` existe, arranca y termina con `error: network` (no hay servicio detrás). Por eso la app inyecta su motor. Comprobado en Electron 45 el 2026-12-07.
- **Velocidad en CPU.** Con `ggml-small` y el paquete de CPU, un pase de 5 s de audio tarda unos 4 s con 8 hilos (2 s con contexto acotado), medido el 2026-12-07 en esta máquina. Los avances llegan con ese retraso y cada uno ocupa los hilos mientras dura.
- **El silencio no se manda.** whisper inventa texto en silencio («[MÚSICA]»): un dictado sin voz no llega al motor y las marcas entre corchetes se quitan.
- **CSP.** El renderer solo carga scripts propios (`script-src 'self'`): por eso no hay AudioWorklet desde un blob y el audio se lee con `MediaStreamTrackProcessor`.
- **Ajustes.** Idioma y vocabulario de Ajustes → Voz llegan al motor: `VoiceBridge` los lee en cada pase con `settings()` (las preferencias del perfil, ver [ajustes.md](ajustes.md)); el idioma elegido manda sobre `PHANTOM_VOICE_LANG` y el vocabulario viaja como `--prompt`. `voiceInstalled` sale de `voice.status()`. Correcciones, pausa, sensibilidad y ruta de modelos siguen sin conectar.
- **El proceso no lleva scope de systemd** (ADR 0010 §2): se lanza con `execFile`, con tiempo límite de 120 s y `SIGKILL`.
- **Permiso de micrófono.** Electron lo concede sin preguntar porque la app no instala un manejador de permisos.

## Cómo verificarlo

- `node --test apps/desktop/test/voice.test.mjs`: puente con un `whisper-cli` falso (proceso real), concurrencia, mensajes sin motor y el dictado con un motor falso. No usa micrófono.
- En la app real sin micrófono: lanzar Electron con `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>` y pulsar `V`.
- `npm run app`, `V`, hablar, `V`: el texto queda en el campo.

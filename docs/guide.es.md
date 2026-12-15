# MarcType: guía completa (Español)

[English](guide.en.md) · [Português](guide.pt-BR.md) · [Volver al README](../README.es.md)

Esta guía te lleva de cero a tu primera frase dictada. El camino A no requiere saber programar.

**Leyenda:** ✅ lo ejecuté yo · 📖 comprobado en la documentación oficial o en el código, no ejecutado · ⚠️ no probado.

## 1. Qué necesitas

- Un PC con Windows 10 u 11, de 64 bits, con micrófono.
- Internet (el audio se envía a un servicio de voz a texto para transcribirlo).
- Una cuenta y una clave de API de **ElevenLabs** (obligatoria, se usa para dictar).
- Opcional: una cuenta y una clave de API de **Deepgram** (solo para la pestaña "Aulas", grabar clases).

MarcType es gratuito (licencia MIT). Los dos servicios cobran por lo que uses; mira la sección 3.

## 2. Crear tu clave de ElevenLabs (obligatoria)

1. Entra en <https://elevenlabs.io> y crea la cuenta o inicia sesión. 📖
2. Crea una clave de API. La página oficial que explica dónde: <https://elevenlabs.io/docs/overview/administration/workspaces/api-keys>. 📖
3. Al crearla puedes restringirla (limitar a qué funciones accede y fijar una **cuota de créditos**). 📖 Mira la sección 3.
4. Copia la clave y mantenla en secreto. Quien la tenga gasta tu crédito.

## 3. Costes y cómo limitar el gasto

- Los precios cambian. Lee siempre las tablas oficiales actuales: ElevenLabs <https://elevenlabs.io/pricing> y Deepgram <https://deepgram.com/pricing>. Consultadas el 15/12/2026 solo para enlazarlas; aquí no se copia ningún precio.
- ElevenLabs permite fijar una **cuota de créditos en cada clave de API** (documentado en <https://elevenlabs.io/docs/api-reference/authentication>). 📖 Fija una cuota baja al crear la clave.
- Deepgram permite fijar una **fecha de caducidad** en cada clave (<https://developers.deepgram.com/docs/create-additional-api-keys>). 📖 Mira en la consola de Deepgram si hay alertas o límites de facturación.
- Activar el diccionario personal en MarcType aumenta el coste de la transcripción un 20% (la app lo avisa). Viene vacío.
- Revisa el consumo en el panel de cada servicio después del primer día.

## 4. Camino A: instalar el instalador ya hecho (sin programar)

1. Abre la página de Releases del proyecto: <https://github.com/KevinMarcs/marctype/releases>.
2. En la versión más reciente, descarga `MarcType Setup <versión>.exe`.
3. Haz doble clic. El instalador **no está firmado digitalmente**, así que Windows SmartScreen puede mostrar "Windows protegió su PC". Haz clic en **Más información** y luego en **Ejecutar de todas formas**. ⚠️ (No lo observé: mi prueba ejecutó el instalador en modo silencioso.)
4. Se instala solo para tu usuario, sin pedir contraseña de administrador, y crea un acceso directo en el menú Inicio. ✅
5. Indica tu clave por variable de entorno (sección 6) o pégala en la app (sección 6, opción 2).
6. Abre MarcType desde el menú Inicio. Queda en la bandeja del sistema, cerca del reloj. ✅
7. Haz clic en cualquier cuadro de texto (el Bloc de notas sirve), **mantén `Alt+1`**, di una frase y suelta. El texto aparece en el cursor. ⚠️ (Requiere micrófono real y tu clave; el autor no pudo probar esta parte de madrugada.)

## 5. Camino B: compilar desde el código fuente

Necesita [Node.js](https://nodejs.org) 22.12 o superior. ✅ (compilado con Node 26)

```powershell
git clone https://github.com/KevinMarcs/marctype.git
cd marctype
npm run instalar     # instala las dependencias y Electron (las cachés quedan en .cache)
npm test             # opcional: pruebas unitarias, sin internet
npm start            # abre la app
npm run dist         # genera el instalador en dist\
```

Todos se ejecutaron: `npm run instalar`, `npm test` (pasaron 66 pruebas) y `npm run dist` (genera `dist\MarcType Setup <versión>.exe`). `npm start` abre la app en la bandeja.

## 6. Darle la clave a la app

**Opción 1: variable de entorno (recomendada).** En PowerShell (sustituye el texto entre `<>` por tu clave):

```powershell
[Environment]::SetEnvironmentVariable('ELEVENLABS_API_KEY', '<tu-clave-elevenlabs>', 'User')
[Environment]::SetEnvironmentVariable('DEEPGRAM_API_KEY', '<tu-clave-deepgram>', 'User')   # opcional, solo clases
```

Después cierra MarcType (icono de la bandeja, clic derecho, **Sair**) y ábrelo de nuevo. ✅ (La app lee la variable al abrir y también la lee del registro de Windows si se creó después de abrir la app.)

**Opción 2: pegarla en la app (solo ElevenLabs).** Abre la ventana desde la bandeja, pestaña **Configurações**, pega la clave y haz clic en **Guardar**. Se guarda cifrada para tu usuario de Windows. **Remover** la borra. 📖

La clave de Deepgram solo funciona como variable de entorno.

Nunca pongas una clave en un archivo, una captura de pantalla o un mensaje.

## 7. Uso diario

- **Mantener y hablar:** mantén `Alt+1` al menos medio segundo, habla, suelta.
- **Manos libres:** pulsa `Alt+1` dos veces rápido; habla; pulsa una vez más (pasado medio segundo) para terminar y pegar.
- **Cancelar:** una pulsación corta, o `Esc` durante la grabación. Si duraba más de medio segundo, el audio queda guardado como "Cancelado" y el botón **Desfazer** aparece en la barrita durante 5 segundos.
- **Pegar de nuevo el último texto:** `Alt+Shift+1`.
- **Permiso del micrófono:** si Windows bloquea el micrófono, abre Configuración de Windows, Privacidad y seguridad, Micrófono, y permite que las aplicaciones de escritorio lo usen. ⚠️ (No probado aquí.)
- **Historial:** abre la ventana desde la bandeja para escuchar, copiar, volver a transcribir, borrar y buscar. Sin internet, la grabación queda "Pendente", con un botón para reintentar.
- Cada grabación puede durar hasta 20 minutos.

## 8. Cambiar un atajo o un ajuste

Pestaña **Configurações**: junto a cada atajo haz clic en **Mudar** y pulsa la nueva combinación (Alt, Ctrl, Shift o Win más una letra, número, F1 a F12 o espacio). También puedes cambiar el micrófono, los idiomas, el modelo de voz, el "habla limpia", el sonido de inicio, abrir con Windows y a los cuántos días se borra el audio (el texto se conserva).

Si tienes dos distribuciones de teclado, comprueba que `Alt+Shift+1` no cambie el idioma del teclado; si lo cambia, modifica ese atajo.

## 9. Grabar una clase (pestaña "Aulas")

Necesita la clave de Deepgram (sección 6).

1. Abre la ventana desde la bandeja, pestaña **Aulas**.
2. Opcional: escribe un título y elige el idioma (portugués, inglés o español).
3. Empieza el vídeo o la clase y haz clic en **Gravar aula**. La app graba el sonido de salida del ordenador en segundo plano.
4. Al terminar, haz clic en **Parar e transcrever**. Se guarda una nota Markdown `Aula - <título>.md` en la carpeta de notas (por defecto: Documentos; la carpeta debe existir; se cambia en la pestaña).

Si cierras la app a mitad de la clase, el audio se conserva y la clase aparece como "Pendente" (usa **Tentar de novo**). El silencio durante 20 minutos o 5 horas de clase la detienen sola. ⚠️ La grabación de clases solo la probó el autor con audio simulado, no con auriculares reales ni con una sesión de 5 horas.

## 10. Dónde están tus datos

- Ajustes, historial, audios y lista de clases: `%APPDATA%\MarcType` (pégalo en la barra de direcciones del Explorador de archivos). ✅
- Notas de clase: la carpeta de notas que elegiste (por defecto Documentos).
- Tus claves no están en esos archivos, salvo una clave opcional que pegaste en la app, guardada cifrada.

## 11. Desinstalar

Configuración de Windows, Aplicaciones, Aplicaciones instaladas, **MarcType**, Desinstalar. ✅ (El desinstalador se ejecuta en modo silencioso con `/S`.) Tus datos en `%APPDATA%\MarcType` se conservan; borra esa carpeta si quieres eliminar todo. Borra también tus claves en los sitios de los servicios si ya no los usas.

## 12. Problemas comunes

| Qué ves | Qué hacer |
|---|---|
| `Falta a chave da ElevenLabs. Veja Configurações.` | No se encontró ninguna clave. Define `ELEVENLABS_API_KEY` (sección 6) y reinicia la app. |
| `A chave da ElevenLabs foi recusada.` | La clave es incorrecta o se borró. Crea otra y vuelve a indicarla. |
| `Falta a chave da Deepgram (variável DEEPGRAM_API_KEY).` | Solo importa para clases. Define la variable y reinicia. La clase queda Pendente hasta entonces. |
| `Limite de uso da ElevenLabs atingido. Tente mais tarde.` | Se agotó tu cuota o el límite del plan. Mira el panel. |
| `A conta da Deepgram está sem crédito.` | Añade crédito en Deepgram. |
| `Sem conexão com a internet.` | La grabación queda "Pendente"; usa **Tentar de novo** cuando vuelva la red. |
| `Não consegui colar. O texto está na área de transferência.` | Pega con `Ctrl+V` o pulsa `Alt+Shift+1`. Los programas abiertos como administrador pueden no aceptar el pegado. |
| `Fala muito curta` / `Não ouvi nenhuma fala` | Mantén el atajo más tiempo y revisa el micrófono elegido en Configurações. |
| `Ainda transcrevendo. Espere terminar para gravar de novo.` | Una grabación a la vez; espera un momento. |
| Se corta la primera palabra | El micrófono tarda en abrirse tras 15 s de inactividad. Empieza a hablar medio segundo después de pulsar. |
| No pasa nada con `Alt+1` | Comprueba que MarcType esté en la bandeja (y no dos copias). Ciérralo y ábrelo de nuevo. |
| Aviso de SmartScreen al instalar | Es lo esperado en un instalador sin firma. Mira la sección 4, paso 3. |
| `npm test` falla con un error de Node | Usa Node 22.12 o superior. |

¿Sigues atascado? Abre un issue: <https://github.com/KevinMarcs/marctype/issues>. Nunca pegues tu clave en él.

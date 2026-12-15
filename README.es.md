<p align="center"><img src="assets/logo.svg" alt="MarcType logo" width="96" height="96"></p>

<h1 align="center">MarcType</h1>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Platform: Windows" src="https://img.shields.io/badge/platform-Windows-0078D6.svg">
  <a href="https://github.com/KevinMarcs/marctype/actions/workflows/build.yml"><img alt="build" src="https://github.com/KevinMarcs/marctype/actions/workflows/build.yml/badge.svg"></a>
</p>

[English](README.md) · [Português](README.pt-BR.md) · **Español**

Dictado por voz para Windows. Mantén pulsado `Alt+1`, habla y suelta: el texto transcrito se pega donde esté el cursor, en cualquier programa.

Hecho con Electron. La transcripción usa la API de voz a texto de ElevenLabs (dictado) y, de forma opcional, Deepgram (grabación de clases). Usas tus propias claves de API.

> Estado: inicial. La interfaz de la app está en portugués de Brasil; el dictado funciona en portugués, inglés y español, incluso mezclados en la misma frase.

## Primeros pasos

**Guía completa paso a paso para quien nunca ha programado: [docs/guide.es.md](docs/guide.es.md).**

1. Descarga `MarcType Setup <versión>.exe` desde [Releases](https://github.com/KevinMarcs/marctype/releases). No está firmado digitalmente, así que Windows SmartScreen avisará: **Más información**, luego **Ejecutar de todas formas**.
2. Crea una clave de API de [ElevenLabs](https://elevenlabs.io) e indícala en la variable de entorno `ELEVENLABS_API_KEY` (mira [`.env.example`](.env.example)), o pégala en la pestaña **Configurações** de la app.
3. Abre MarcType, haz clic en cualquier cuadro de texto, mantén `Alt+1`, habla y suelta.

O compílalo tú mismo (Node.js 22.12+):

```powershell
git clone https://github.com/KevinMarcs/marctype.git
cd marctype
npm run instalar
npm start          # or: npm run dist
```

## Plataformas

Windows 10/11 (64 bits).

## Documentación

Guías (instalación, claves y costes, atajos, grabar clases, dónde están los datos, desinstalar, problemas comunes):

- [English](docs/guide.en.md)
- [Português](docs/guide.pt-BR.md)
- [Español](docs/guide.es.md)

## Licencia

[MIT](LICENSE)

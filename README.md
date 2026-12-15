<p align="center"><img src="assets/logo.svg" alt="MarcType logo" width="96" height="96"></p>

<h1 align="center">MarcType</h1>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Platform: Windows" src="https://img.shields.io/badge/platform-Windows-0078D6.svg">
  <a href="https://github.com/KevinMarcs/marctype/actions/workflows/build.yml"><img alt="build" src="https://github.com/KevinMarcs/marctype/actions/workflows/build.yml/badge.svg"></a>
</p>

**English** · [Português](README.pt-BR.md) · [Español](README.es.md)

Voice dictation for Windows. Hold `Alt+1`, speak, release: the transcribed text is pasted wherever your cursor is, in any program.

Built with Electron. Transcription uses the ElevenLabs speech-to-text API for dictation and, optionally, Deepgram for lecture recording. You bring your own API keys.

> Status: early. The app's interface is in Brazilian Portuguese; dictation works in Portuguese, English and Spanish, even mixed in one sentence.

## Get started

**Full step-by-step guide for beginners: [docs/guide.en.md](docs/guide.en.md).**

1. Download `MarcType Setup <version>.exe` from [Releases](https://github.com/KevinMarcs/marctype/releases). It is unsigned, so Windows SmartScreen will warn you: **More info**, then **Run anyway**.
2. Create an [ElevenLabs](https://elevenlabs.io) API key and set it as the `ELEVENLABS_API_KEY` environment variable (see [`.env.example`](.env.example)), or paste it in the app's **Configurações** tab.
3. Open MarcType, click in any text box, hold `Alt+1`, speak, release.

Or build it yourself (Node.js 22.12+):

```powershell
git clone https://github.com/KevinMarcs/marctype.git
cd marctype
npm run instalar
npm start          # or: npm run dist
```

## Platforms

Windows 10/11 (64-bit).

## Documentation

Guides (install, keys and costs, shortcuts, lecture recording, data location, uninstall, troubleshooting):

- [English](docs/guide.en.md)
- [Português](docs/guide.pt-BR.md)
- [Español](docs/guide.es.md)

## License

[MIT](LICENSE)

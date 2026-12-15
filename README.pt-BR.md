<p align="center"><img src="assets/logo.svg" alt="MarcType logo" width="96" height="96"></p>

<h1 align="center">MarcType</h1>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Platform: Windows" src="https://img.shields.io/badge/platform-Windows-0078D6.svg">
  <a href="https://github.com/KevinMarcs/marctype/actions/workflows/build.yml"><img alt="build" src="https://github.com/KevinMarcs/marctype/actions/workflows/build.yml/badge.svg"></a>
</p>

[English](README.md) · **Português** · [Español](README.es.md)

Ditado por voz para Windows. Segure `Alt+1`, fale, solte: o texto transcrito é colado onde o cursor estiver, em qualquer programa.

Feito com Electron. A transcrição usa a API de fala para texto da ElevenLabs (ditado) e, opcionalmente, a Deepgram (gravação de aulas). Você usa as suas próprias chaves de API.

> Estado: início. A interface do app está em português do Brasil; o ditado funciona em português, inglês e espanhol, até misturados na mesma frase.

## Primeiros passos

**Guia completo passo a passo para quem nunca programou: [docs/guide.pt-BR.md](docs/guide.pt-BR.md).**

1. Baixe `MarcType Setup <versão>.exe` em [Releases](https://github.com/KevinMarcs/marctype/releases). Ele não tem assinatura digital, então o Windows SmartScreen vai avisar: **Mais informações**, depois **Executar assim mesmo**.
2. Crie uma chave de API da [ElevenLabs](https://elevenlabs.io) e informe-a na variável de ambiente `ELEVENLABS_API_KEY` (veja [`.env.example`](.env.example)), ou cole na aba **Configurações** do app.
3. Abra o MarcType, clique em qualquer caixa de texto, segure `Alt+1`, fale e solte.

Ou compile você mesmo (Node.js 22.12+):

```powershell
git clone https://github.com/KevinMarcs/marctype.git
cd marctype
npm run instalar
npm start          # or: npm run dist
```

## Plataformas

Windows 10/11 (64 bits).

## Documentação

Guias (instalação, chaves e custos, atalhos, gravar aula, onde ficam os dados, desinstalar, problemas comuns):

- [English](docs/guide.en.md)
- [Português](docs/guide.pt-BR.md)
- [Español](docs/guide.es.md)

## Licença

[MIT](LICENSE)

# MarcType: full guide (English)

[Português](guide.pt-BR.md) · [Español](guide.es.md) · [Back to README](../README.md)

This guide takes you from zero to your first dictated sentence, with no programming needed for path A.

**Legend:** ✅ I ran this myself · 📖 checked against the official documentation or the code, not run · ⚠️ not tested.

## 1. What you need

- A Windows 10 or 11 PC, 64-bit, with a microphone.
- An internet connection (the audio is sent to a speech-to-text service to be transcribed).
- An **ElevenLabs** account and API key (required, used for dictation).
- Optional: a **Deepgram** account and API key (only for the "Aulas" lecture-recording tab).

MarcType itself is free (MIT license). The two services charge for what you use, see section 3.

## 2. Create your ElevenLabs key (required)

1. Go to <https://elevenlabs.io> and sign up or log in. 📖
2. Create an API key. The official page that explains where: <https://elevenlabs.io/docs/overview/administration/workspaces/api-keys>. 📖
3. When you create it, you can restrict the key (limit which features it can use and set a **credit quota**). 📖 See section 3.
4. Copy the key and keep it secret. Anyone who has it can spend your credit.

## 3. Costs and how to cap your spending

- Prices change. Always read the current official tables: ElevenLabs <https://elevenlabs.io/pricing> and Deepgram <https://deepgram.com/pricing>. Consulted on 2026-12-15 only to link them; no prices are copied here.
- ElevenLabs lets you set a **credit quota on each API key** (documented here: <https://elevenlabs.io/docs/api-reference/authentication>). 📖 Set a low quota when you create the key.
- Deepgram lets you set an **expiration date** on each key (<https://developers.deepgram.com/docs/create-additional-api-keys>). 📖 Check the Deepgram console for billing alerts or limits.
- Turning on the personal dictionary in MarcType raises the transcription cost by 20% (the app warns about this). It is empty by default.
- Check your usage in each provider's dashboard after your first day.

## 4. Path A: install the ready-made installer (no programming)

1. Open the project's Releases page: <https://github.com/KevinMarcs/marctype/releases>.
2. Under the latest release, download `MarcType Setup <version>.exe`.
3. Double-click the file. The installer is **not code-signed**, so Windows SmartScreen may show "Windows protected your PC". Click **More info**, then **Run anyway**. ⚠️ (Not observed here: my test ran the installer silently.)
4. It installs for your user only, without asking for an administrator password, and adds a Start menu shortcut. ✅
5. Set your key as an environment variable (section 6) or paste it in the app (section 6, option 2).
6. Open MarcType from the Start menu. It sits in the system tray near the clock. ✅
7. Click in any text box (Notepad is fine), **hold `Alt+1`**, say a sentence, and release. The text appears at the cursor. ⚠️ (Needs a real microphone and your key; the author could not test this part overnight.)

## 5. Path B: build it from the source code

Needs [Node.js](https://nodejs.org) 22.12 or newer. ✅ (built with Node 26)

```powershell
git clone https://github.com/KevinMarcs/marctype.git
cd marctype
npm run instalar     # installs dependencies and the Electron binary (caches go to .cache)
npm test             # optional: unit tests, no internet needed
npm start            # runs the app
npm run dist         # creates the installer in dist\
```

All of these were run: `npm run instalar`, `npm test` (66 tests passed), `npm run dist` (creates `dist\MarcType Setup <version>.exe`). `npm start` opens the app in the tray.

## 6. Give the app your key

**Option 1: environment variable (recommended).** In PowerShell (replace the placeholder with your key):

```powershell
[Environment]::SetEnvironmentVariable('ELEVENLABS_API_KEY', '<your-elevenlabs-key>', 'User')
[Environment]::SetEnvironmentVariable('DEEPGRAM_API_KEY', '<your-deepgram-key>', 'User')   # optional, lectures only
```

Then close MarcType (tray icon, right-click, **Sair**) and open it again. ✅ (The app reads the variable at start, and also reads it from the Windows registry if it was created after the app started.)

**Option 2: paste it in the app (ElevenLabs only).** Open the window from the tray, tab **Configurações**, paste the key, click **Guardar**. It is stored encrypted for your Windows user. Use **Remover** to delete it. 📖

The Deepgram key only works as an environment variable.

Never put a key in a file, a screenshot or a chat message.

## 7. Everyday use

- **Hold and talk:** hold `Alt+1` for at least half a second, speak, release.
- **Hands-free:** tap `Alt+1` twice quickly; speak; tap once more (after half a second) to stop and paste.
- **Cancel:** a single quick tap, or press `Esc` while recording. If it had more than half a second, the audio is kept as "Cancelado" and a **Desfazer** button appears on the little bar for 5 seconds.
- **Paste the last text again:** `Alt+Shift+1`.
- **Microphone permission:** if Windows blocks the microphone, open Windows Settings, Privacy & security, Microphone, and allow desktop apps to use it. ⚠️ (Not tested here.)
- **History:** open the window from the tray to listen, copy, re-transcribe, delete and search. If you are offline, the recording stays "Pendente" with a retry button.
- Each recording can last up to 20 minutes.

## 8. Change a shortcut or a setting

Tab **Configurações**: next to each shortcut click **Mudar**, then press the new combination (Alt, Ctrl, Shift or Win plus a letter, number, F1-F12 or space). You can also change the microphone, the languages, the speech model, "clean speech", the sound at start, opening with Windows, and after how many days audio is deleted (the text stays).

If you have two keyboard layouts, check that `Alt+Shift+1` does not switch your layout; if it does, change that shortcut.

## 9. Recording a lecture ("Aulas" tab)

Needs the Deepgram key (section 6).

1. Open the window from the tray, tab **Aulas**.
2. Optional: type a title and choose the language (Portuguese, English or Spanish).
3. Start your video or lecture, then click **Gravar aula**. The app records the computer's output sound in the background.
4. When done, click **Parar e transcrever**. A Markdown note named `Aula - <title>.md` is saved in the notes folder (default: your Documents folder; the folder must exist; change it in the tab).

If you close the app mid-lecture, the audio is kept and the lecture shows as "Pendente" (use **Tentar de novo**). Silence for 20 minutes or 5 hours of lecture stops it automatically. ⚠️ Lecture recording was tested by the author with simulated audio only, not with a real headset or a 5-hour session.

## 10. Where your data is

- Settings, history, audio and lecture list: `%APPDATA%\MarcType` (type that in the File Explorer address bar). ✅
- Lecture notes: the notes folder you chose (default Documents).
- Your keys are not in these files, except an optional key you pasted in the app, which is stored encrypted.

## 11. Uninstall

Windows Settings, Apps, Installed apps, **MarcType**, Uninstall. ✅ (The uninstaller runs silently with `/S`.) Your data in `%APPDATA%\MarcType` is kept; delete that folder yourself if you want everything gone. Also delete your API keys on the providers' sites if you no longer use them.

## 12. Common problems

| What you see | What to do |
|---|---|
| `Falta a chave da ElevenLabs. Veja Configurações.` | No key found. Set `ELEVENLABS_API_KEY` (section 6) and restart the app. |
| `A chave da ElevenLabs foi recusada.` | The key is wrong or was deleted. Create a new one and set it again. |
| `Falta a chave da Deepgram (variável DEEPGRAM_API_KEY).` | Only matters for lectures. Set the variable and restart. The lecture stays Pendente until then. |
| `Limite de uso da ElevenLabs atingido. Tente mais tarde.` | Your quota or plan limit was reached. Check the dashboard. |
| `A conta da Deepgram está sem crédito.` | Add credit on Deepgram. |
| `Sem conexão com a internet.` | The recording stays "Pendente"; use **Tentar de novo** when online. |
| `Não consegui colar. O texto está na área de transferência.` | Paste with `Ctrl+V`, or press `Alt+Shift+1`. Programs running as administrator may not accept the paste. |
| `Fala muito curta` / `Não ouvi nenhuma fala` | Hold the shortcut longer, check the microphone selected in Settings. |
| `Ainda transcrevendo. Espere terminar para gravar de novo.` | One recording at a time; wait a moment. |
| First word is cut | The microphone needs a moment to open after 15 s of idleness. Start speaking half a second after pressing. |
| Nothing happens on `Alt+1` | Make sure MarcType is running in the tray (and not two copies). Close and reopen it. |
| SmartScreen warning on install | Expected for an unsigned installer. See section 4, step 3. |
| `npm test` fails with a Node error | Use Node 22.12 or newer. |

Still stuck? Open an issue: <https://github.com/KevinMarcs/marctype/issues>. Never paste your key in it.

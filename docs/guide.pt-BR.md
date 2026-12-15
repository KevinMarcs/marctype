# MarcType: guia completo (Português)

[English](guide.en.md) · [Español](guide.es.md) · [Voltar ao README](../README.pt-BR.md)

Este guia leva você do zero até a sua primeira frase ditada. O caminho A não exige saber programar.

**Legenda:** ✅ eu executei · 📖 conferido na documentação oficial ou no código, não executado · ⚠️ não testado.

## 1. O que você precisa

- Um PC com Windows 10 ou 11, 64 bits, com microfone.
- Internet (o áudio é enviado a um serviço de fala para texto para ser transcrito).
- Uma conta e uma chave de API da **ElevenLabs** (obrigatória, usada no ditado).
- Opcional: uma conta e uma chave de API da **Deepgram** (só para a aba "Aulas", de gravar aula).

O MarcType em si é grátis (licença MIT). Os dois serviços cobram pelo que você usa; veja a seção 3.

## 2. Criar a chave da ElevenLabs (obrigatória)

1. Acesse <https://elevenlabs.io> e crie a conta ou entre. 📖
2. Crie uma chave de API. A página oficial que explica onde: <https://elevenlabs.io/docs/overview/administration/workspaces/api-keys>. 📖
3. Ao criar, dá para restringir a chave (limitar quais recursos ela acessa e definir uma **cota de créditos**). 📖 Veja a seção 3.
4. Copie a chave e mantenha em segredo. Quem tem a chave gasta o seu crédito.

## 3. Custos e como limitar o gasto

- Os preços mudam. Leia sempre as tabelas oficiais atuais: ElevenLabs <https://elevenlabs.io/pricing> e Deepgram <https://deepgram.com/pricing>. Consultadas em 15/12/2026 só para linkar; nenhum preço foi copiado para cá.
- A ElevenLabs permite definir uma **cota de créditos em cada chave de API** (documentado em <https://elevenlabs.io/docs/api-reference/authentication>). 📖 Defina uma cota baixa ao criar a chave.
- A Deepgram permite definir uma **data de expiração** em cada chave (<https://developers.deepgram.com/docs/create-additional-api-keys>). 📖 Veja no console da Deepgram se há alertas ou limites de cobrança.
- Ligar o dicionário pessoal no MarcType aumenta o custo da transcrição em 20% (o app avisa). Ele vem vazio.
- Confira o consumo no painel de cada serviço depois do primeiro dia.

## 4. Caminho A: instalar o instalador pronto (sem programar)

1. Abra a página de Releases do projeto: <https://github.com/KevinMarcs/marctype/releases>.
2. Na versão mais recente, baixe `MarcType Setup <versão>.exe`.
3. Dê dois cliques. O instalador **não tem assinatura digital**, então o Windows SmartScreen pode mostrar "O Windows protegeu o computador". Clique em **Mais informações** e depois em **Executar assim mesmo**. ⚠️ (Não observei isso: meu teste rodou o instalador em modo silencioso.)
4. Ele instala só para o seu usuário, sem pedir senha de administrador, e cria um atalho no menu Iniciar. ✅
5. Informe a sua chave por variável de ambiente (seção 6) ou cole no app (seção 6, opção 2).
6. Abra o MarcType pelo menu Iniciar. Ele fica na bandeja do sistema, perto do relógio. ✅
7. Clique em qualquer caixa de texto (o Bloco de Notas serve), **segure `Alt+1`**, diga uma frase e solte. O texto aparece no cursor. ⚠️ (Exige microfone real e a sua chave; o autor não conseguiu testar esta parte durante a madrugada.)

## 5. Caminho B: compilar pelo código-fonte

Precisa do [Node.js](https://nodejs.org) 22.12 ou mais novo. ✅ (compilado com Node 26)

```powershell
git clone https://github.com/KevinMarcs/marctype.git
cd marctype
npm run instalar     # instala as dependências e o Electron (os caches ficam em .cache)
npm test             # opcional: testes unitários, sem internet
npm start            # abre o app
npm run dist         # gera o instalador em dist\
```

Todos foram executados: `npm run instalar`, `npm test` (66 testes passaram) e `npm run dist` (gera `dist\MarcType Setup <versão>.exe`). `npm start` abre o app na bandeja.

## 6. Dar a chave ao app

**Opção 1: variável de ambiente (recomendada).** No PowerShell (troque o texto entre `<>` pela sua chave):

```powershell
[Environment]::SetEnvironmentVariable('ELEVENLABS_API_KEY', '<sua-chave-elevenlabs>', 'User')
[Environment]::SetEnvironmentVariable('DEEPGRAM_API_KEY', '<sua-chave-deepgram>', 'User')   # opcional, só para aulas
```

Depois feche o MarcType (ícone da bandeja, botão direito, **Sair**) e abra de novo. ✅ (O app lê a variável ao abrir e também a lê do registro do Windows se ela foi criada depois que o app abriu.)

**Opção 2: colar no app (só ElevenLabs).** Abra a janela pela bandeja, aba **Configurações**, cole a chave e clique em **Guardar**. Ela fica cifrada para o seu usuário do Windows. **Remover** apaga. 📖

A chave da Deepgram só funciona como variável de ambiente.

Nunca ponha uma chave em arquivo, em captura de tela ou em mensagem.

## 7. Uso no dia a dia

- **Segurar e falar:** segure `Alt+1` por pelo menos meio segundo, fale, solte.
- **Mãos livres:** dê dois toques rápidos em `Alt+1`; fale; dê mais um toque (depois de meio segundo) para encerrar e colar.
- **Cancelar:** um toque curto, ou `Esc` durante a gravação. Se tinha mais de meio segundo, o áudio fica guardado como "Cancelado" e o botão **Desfazer** aparece na barrinha por 5 segundos.
- **Colar de novo o último texto:** `Alt+Shift+1`.
- **Permissão do microfone:** se o Windows bloquear o microfone, abra Configurações do Windows, Privacidade e segurança, Microfone, e permita que aplicativos da área de trabalho o usem. ⚠️ (Não testado aqui.)
- **Histórico:** abra a janela pela bandeja para ouvir, copiar, transcrever de novo, apagar e buscar. Sem internet, a gravação fica "Pendente", com botão para tentar de novo.
- Cada gravação pode durar até 20 minutos.

## 8. Trocar um atalho ou uma configuração

Aba **Configurações**: ao lado de cada atalho clique em **Mudar** e aperte a nova combinação (Alt, Ctrl, Shift ou Win mais uma letra, número, F1 a F12 ou espaço). Também dá para trocar o microfone, os idiomas, o modelo de fala, a "fala limpa", o som de início, abrir junto com o Windows e depois de quantos dias o áudio é apagado (o texto fica).

Se você tem dois teclados instalados, confira se `Alt+Shift+1` não troca o idioma do teclado; se trocar, mude esse atalho.

## 9. Gravar uma aula (aba "Aulas")

Precisa da chave da Deepgram (seção 6).

1. Abra a janela pela bandeja, aba **Aulas**.
2. Opcional: digite um título e escolha o idioma (Português, Inglês ou Espanhol).
3. Comece o vídeo ou a aula e clique em **Gravar aula**. O app grava o som de saída do computador em segundo plano.
4. Quando terminar, clique em **Parar e transcrever**. Uma nota Markdown `Aula - <título>.md` é salva na pasta de notas (padrão: a pasta Documentos; a pasta precisa existir; troque na aba).

Se você fechar o app no meio da aula, o áudio fica guardado e a aula aparece como "Pendente" (use **Tentar de novo**). Silêncio por 20 minutos ou 5 horas de aula encerram sozinhos. ⚠️ A gravação de aula foi testada pelo autor só com áudio simulado, não com fone real nem com uma sessão de 5 horas.

## 10. Onde ficam os seus dados

- Configurações, histórico, áudios e lista de aulas: `%APPDATA%\MarcType` (cole isso na barra de endereço do Explorador de Arquivos). ✅
- Notas de aula: a pasta de notas que você escolheu (padrão Documentos).
- Suas chaves não ficam nesses arquivos, exceto uma chave opcional que você colou no app, guardada cifrada.

## 11. Desinstalar

Configurações do Windows, Aplicativos, Aplicativos instalados, **MarcType**, Desinstalar. ✅ (O desinstalador roda em modo silencioso com `/S`.) Seus dados em `%APPDATA%\MarcType` ficam; apague essa pasta se quiser remover tudo. Apague também as chaves nos sites dos serviços se não for mais usá-los.

## 12. Problemas comuns

| O que aparece | O que fazer |
|---|---|
| `Falta a chave da ElevenLabs. Veja Configurações.` | Nenhuma chave encontrada. Defina `ELEVENLABS_API_KEY` (seção 6) e reinicie o app. |
| `A chave da ElevenLabs foi recusada.` | A chave está errada ou foi apagada. Crie outra e informe de novo. |
| `Falta a chave da Deepgram (variável DEEPGRAM_API_KEY).` | Só importa para aulas. Defina a variável e reinicie. A aula fica Pendente até lá. |
| `Limite de uso da ElevenLabs atingido. Tente mais tarde.` | Sua cota ou o limite do plano acabou. Veja o painel. |
| `A conta da Deepgram está sem crédito.` | Adicione crédito na Deepgram. |
| `Sem conexão com a internet.` | A gravação fica "Pendente"; use **Tentar de novo** quando voltar a rede. |
| `Não consegui colar. O texto está na área de transferência.` | Cole com `Ctrl+V` ou aperte `Alt+Shift+1`. Programas abertos como administrador podem não aceitar a colagem. |
| `Fala muito curta` / `Não ouvi nenhuma fala` | Segure o atalho por mais tempo e confira o microfone escolhido em Configurações. |
| `Ainda transcrevendo. Espere terminar para gravar de novo.` | Uma gravação por vez; espere um instante. |
| A primeira palavra é cortada | O microfone demora a abrir depois de 15 s parado. Comece a falar meio segundo depois de apertar. |
| Nada acontece no `Alt+1` | Confira se o MarcType está rodando na bandeja (e não duas cópias). Feche e abra de novo. |
| Aviso do SmartScreen ao instalar | Esperado para instalador sem assinatura. Veja a seção 4, passo 3. |
| `npm test` falha com erro do Node | Use o Node 22.12 ou mais novo. |

Ainda travado? Abra uma issue: <https://github.com/KevinMarcs/marctype/issues>. Nunca cole a sua chave nela.

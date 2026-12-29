# Lume: manual

O agente entrega, você olha e comenta. Uma entrega é uma página web inteira (HTML, CSS, JS, 3D, som) ou um programa para
abrir. A conversa continua no chat do Claude Code, e o app não precisa estar aberto: uma entrega o liga ao lado do relógio, a não ser que
você tenha escolhido **Sair**.

- **Desde a última vez que você olhou:** o que é novo ou mudou vem primeiro, grande, e a parede toma a cor dele. As setas ← e → passam para o próximo.
- **Já vistas:** o que você já viu fica embaixo, separado pelo dia em que chegou a última versão: **Hoje**, **Ontem** e **Últimos 3 dias**.
  O que é mais antigo fica dobrado numa linha, **Mais antigas**, com a conta; ao abrir, vem separado em **Esta semana** e depois por mês.
  Se não há nada dos últimos dias, a parte mais nova das antigas já fica aberta. O que é novo ou espera resposta nunca é dobrado, e as
  setas passam só pelo que está à vista. No celular é igual.
- **Três visões de cada projeto:** em **Páginas**, as entregas avulsas, para olhar uma vez. Em **Agora**, o resumo de em que ponto o
  produto está: o que está sendo feito, o que a próxima versão já tem e o que vem depois. Ela é só para ler, muda várias vezes por dia sem
  som nem número, e um ponto ao lado do nome diz que mudou desde que você olhou. A hora, no alto dela, abre como ela estava antes. Em
  **Principal**, a página que fica e cresce: os capítulos, cada peça com as versões de antes e o motivo de terem saído, as perguntas que esperam você e as decisões
  com as suas palavras. Só o que mudou desde a sua última visita aparece marcado.
- **Avisos:** quando algo chega, o Lume toca um som, põe o número de novidades no ícone, na barra de tarefas (no Ubuntu, no dock) e muda o
  que fica ao lado do relógio. Com a janela à vista e nenhuma página aberta, um cartão no canto mostra o que chegou e sai sozinho.
  O sino, no alto da janela, abre os **Avisos**: o que chegou, separado por dia, em **Não lidos** e **Todos**, com os recados que o agente
  manda. Um clique num aviso de página a abre; o botão de marcar, em cada linha, dá o aviso por lido sem abrir nada, o que é o mesmo que
  marcar a página como vista (uma pergunta sem resposta continua esperando). Os recados que apareceram inteiros contam como lidos quando
  você fecha o painel; um recado longo, depois de **Ler tudo**. No painel dá para silenciar tudo por 1 hora ou até amanhã às 8h, e no menu
  de cada aviso, silenciar só o projeto dele; o ícone ao lado do relógio também silencia por 1 hora. Silenciado, nada toca nem mostra
  cartão, mas tudo entra na lista e no número. O som é do próprio app e não depende das notificações do sistema; ele se desliga em **Configurações** > **Avisos** ou no menu do
  ícone ao lado do relógio. No celular, os avisos têm a mesma lista, sem o silêncio, porque o celular não toca. Fechar a janela não desliga
  o app: para isso, botão direito no ícone ao lado do relógio, **Sair**.
- **Versões:** cada entrega é uma cópia congelada. As antigas continuam abrindo.
- **Escolhas na página:** o que você escolhe fica marcado, e uma barra no canto conta o que falta salvar. **Salvar** ou Ctrl+S manda tudo
  para o agente. **Descartar** desfaz. O que espera aparece também nos comentários, ao lado, e na própria barra quando eles estão
  escondidos. Se a página muda uma resposta sozinha, a barra mostra qual antes de você salvar. Uma opção como “bom, mas mude algo” abre
  um balão ao lado dela, para você escrever o quê: o texto é salvo junto, e Ctrl+Enter no balão salva dali. Enter fecha o balão, que vira
  uma etiqueta com o começo do texto; clique nela para mudar o que escreveu. Se a página troca a pergunta depois que você escreveu, o seu
  texto não vai junto: ele fica guardado nos comentários até você voltar àquela opção ou descartar.
- **O que você começou não se perde:** resposta ou comentário pela metade fica com a entrega e a versão em que foi escrito, também depois
  de fechar a janela. Se o Lume não consegue abrir o que estava guardado, ele avisa, guarda o que você escrever num arquivo ao lado e junta
  os dois quando abre de novo. Se chega uma versão nova, a lista e a página dizem o que ficou na antiga, com um botão que leva até lá. Se a versão
  nova faz outra pergunta no lugar da que você respondeu, ela volta a esperar por você e mostra a resposta de antes.
- **Esperando a sua resposta:** página que você viu e tem pergunta sem resposta fica numa seção própria, com quantas faltam. Ela sai dali
  quando você responde tudo ou clica em “Marcar como visto”.
- **Comentário no ponto:** clique num lugar da página e escreva. O agente recebe o texto, o lugar e a imagem. Na Principal, o
  comentário fica na peça, e a resposta a uma pergunta é um clique.

## Usar

1. Baixe e rode o [`Lume-Setup.exe`](https://github.com/Casadororo/lume/releases/latest/download/Lume-Setup.exe). Ele instala só para o
   seu usuário e põe um atalho na área de trabalho. O instalador não tem assinatura digital, então o Windows pode dizer que não o
   conhece: clique em **Mais informações** e em **Executar assim mesmo**. No Ubuntu 24.04, baixe o
   [`lume-amd64.deb`](https://github.com/Casadororo/lume/releases/latest/download/lume-amd64.deb) e rode `sudo apt install ./lume-amd64.deb`.
   A senha é para o perfil do AppArmor que vem no pacote: sem ele, o Ubuntu não deixa o app isolar as páginas.
2. Na primeira vez, escolha a pasta das entregas. Pode ser qualquer lugar, e uma só serve para todos os projetos.
3. Abra as **Configurações** (a engrenagem no alto da janela, ou Ctrl+,) e, em **Agente**, clique em **Copiar instruções**. Cole no
   `CLAUDE.md` do projeto.

O comando `lume`, que o agente usa, aparece quando o app abre pela primeira vez (no Ubuntu, já na instalação). `lume --help` mostra tudo. Desinstalar
não apaga a pasta das entregas.

Quando sai uma versão nova, o Lume a baixa sozinho, confere se o arquivo é o que foi publicado e mostra um botão no alto da janela, que
leva a **Configurações** > **Atualizações**. Ali **Atualizar agora** instala: o Lume fecha e abre de novo sozinho, e as entregas e os
comentários ficam. O Ubuntu pede a sua senha; no Windows, a versão nova também entra quando você sai do Lume. Na mesma seção você
desliga o download automático (**Atualizar sozinho**) e procura na hora (**Procurar versão nova**).

O app se chamava Vitrine: onde o comando `vitrine` já existia ele continua, e uma pasta daquela época abre como está (nela, `.lume` se
chama `.vitrine`).

## Configurações

A engrenagem no alto da janela, Ctrl+, de qualquer lugar do app, ou **Configurações** no menu do ícone ao lado do relógio. O que você
muda vale na hora, sem **Salvar**. Se o disco não aceitar gravar, o controle volta como estava e diz.

- **Geral:** aparência (a do sistema, clara ou escura), abrir junto com o sistema e **Sair do Lume**.
- **Avisos:** o som, com **Ouvir**; silenciar por uma hora ou até amanhã às 8h; e o som de cada projeto.
- **Entregas:** a pasta, o que há nela, **Abrir a pasta** e **Trocar de pasta**. Nada é movido ao trocar.
- **Agente:** **Copiar instruções** para o `CLAUDE.md` do projeto.
- **Acesso de fora:** como ele está, e **Gerenciar**.
- **Atualizações:** a versão em uso, a nova e o que mudou nela.
- **Sobre:** versão, licença, o manual, o GitHub e a pasta de registros, onde fica o `erros.log`.

## Acesso de fora

Em **Configurações** > **Acesso de fora**, **Gerenciar** abre o painel que deixa os seus aparelhos olharem, comentarem e responderem pela sua rede do Tailscale. De
fora não dá para executar, apagar nem mudar configurações.

No aparelho, o que você marca espera embaixo da tela, com **Descartar** e **Salvar**, também nas perguntas da página principal. Numa opção
que pede texto, o campo abre junto dela, e um toque em **Salvar** manda a resposta e o texto. Se chegou uma versão nova ou outra resposta
enquanto isso, nada é salvo, o Lume diz o que mudou, e o seu texto fica.

O que você ainda não enviou fica guardado no navegador do aparelho por até sete dias, também se o celular fechar a página, e volta depois
que você entra de novo. Nada é salvo sozinho: espera pelo seu **Salvar** como antes. Some dali quando você envia ou descarta, e ao
conectar de novo. Em **Sair** você escolhe entre deixar guardado e jogar fora. O ponto apontado num comentário não fica, só o texto. Quem abrir
os dados do navegador, com o aparelho desbloqueado, consegue ler esses textos. Se você perdeu ou removeu um aparelho, o PC não consegue
apagá-los de lá. Se o navegador não puder guardar, a tela diz que o texto vive só até ela fechar.

1. No PC, escolha até quando e o que o celular pode, e clique em **Conectar um celular**. **Só hoje** acaba à meia-noite, ou antes, se o
   Lume fechar ou o PC reiniciar. Com uma data ele volta sozinho depois de reiniciar, sem ninguém no PC. A última data que
   você escolheu já vem marcada enquanto não passar.
2. Aponte a câmera do celular para o quadrado, toque em **Instalar** e abra o Lume pelo ícone. Num iPhone, use **Adicionar à Tela de
   Início** antes de digitar o código: ele vale só onde foi digitado, e o Safari e o ícone são dois lugares.
3. Digite o código que está ao lado do quadrado. O PC pergunta se é este aparelho: diga sim só se os seis números forem os mesmos nos dois.

O Lume acha o nome do PC e liga o Tailscale Serve sozinho, só nas suas duas portas e só depois do seu clique; se faltar algo, ele diz o quê.
Uma ligação de outro programa nessas portas não é tocada, e com o Funnel aberto nelas o acesso não liga. Para um notebook, ou com outro nome,
o endereço e os comandos estão em **Fazer à mão**.

No alto da janela, e ao lado do título de uma página aberta, há uma luz pequena: cinza com o acesso desligado, verde com ele ligado, e um
triângulo âmbar quando o celular não chega, quando o acesso está fechado por enquanto ou quando o Lume o desligou. Um clique nela não muda
nada: abre um quadro que diz há quanto tempo está ligado, até quando fica e quais aparelhos o usam, os abertos agora primeiro. Dali saem
**Desligar o acesso**, que encerra todos na hora, e **Gerenciar aparelhos**, que abre o painel. Desligado o acesso, o quadro continua ali,
com **Ligar de novo** até o mesmo dia de antes; se o Tailscale pedir algo, o painel abre no que falta. Com uma página aberta, ela fica parada
por baixo do quadro e volta como estava quando ele fecha. O menu do ícone ao lado do relógio também avisa, com **Desligar agora**.
Um aparelho que só olha também pode marcar coisas como vistas.
O aparelho pede a digital uma vez e volta sozinho depois de apagar a tela, perder a rede, fechar o Lume no celular ou o PC reiniciar (com uma
data). Pede de novo depois de uma hora sem uso, a cada doze horas, se você desligar e ligar o acesso, ou depois de tocar em **Sair**. A digital
basta, de onde você estiver: ninguém precisa mexer no PC. **Sair** vale para todas as abas do aparelho (sem rede, o PC só fica sabendo quando o aparelho falar com ele de novo). Dentro dessa hora, quem estiver com o aparelho
desbloqueado na mão entra no Lume e pode comentar, se ele tiver essa permissão: se perder o celular, remova-o no PC ou desligue o acesso.

Ao desligar, no fim do prazo, ou ao sair com **Só hoje**, o Lume desfaz no Tailscale as ligações que levavam até ele. Com uma
data elas ficam, mesmo com o Lume fechado, para ele poder voltar depois de reiniciar. Se outro programa estiver com a porta do Lume, ele as tira
e as põe de volta quando a porta ficar livre. Se alguém abrir uma das portas para a internet (o Funnel), o Lume desliga o acesso em até um
minuto e diz por quê. Se as ligações sumirem com o acesso ligado, ele as refaz em até
um minuto, e até lá a janela diz que o celular não chega. O que ele não conseguir tirar, a tela avisa. Perdeu um aparelho? Tire-o da sua conta no site do Tailscale e, no PC, clique em **Remover**. O **Registro** mostra
quem fez o quê.

## A pasta

```
Lume/
  <projeto>/
    now/v1/  v2/           a página Agora: now.json, com as imagens dela
    main/v1/  v2/          a página principal: main.json, com as imagens e as páginas dela
    <entrega>/v1/  v2/     a página inteira de cada versão
    comentarios.md         o que você disse, para ler sem o app
    .comentarios/          o mesmo para o agente, com as imagens
    .avisos.jsonl          os recados do agente
  .lume/                   o que você já viu, o que ainda não enviou e as capas
```

São arquivos comuns: copie a pasta para outro lugar e abra lá. O mesmo arquivo em várias versões ocupa espaço uma vez só (por
isso eles são somente leitura), mas uma cópia da pasta ou a nuvem guardam cada um inteiro. Arquivos com ponto na frente
(`.env`, `.git`) e `node_modules` não entram na entrega. Para apagar uma entrega, apague a pasta dela.

## O que uma página pode fazer

Cada versão roda isolada: sem acesso aos seus arquivos, ao app ou a outra entrega. Enquanto está aberta ela pode usar a internet, mas
não este computador, a rede em volta dele nem os seus aparelhos no Tailscale (se o seu acesso à internet passa por um proxy com endereço local, ela fica sem internet). Antes de você abrir, ela roda uma vez, escondida, só para tirar a foto da lista: sem
conexão, sem som e sem avisos. Link e download só com um clique ou uma tecla sua. O que você escreve fica fora da página, onde ela não alcança. No que o agente lê, o que veio da página fica entre aspas, e só as
suas palavras ficam sem elas.

O botão **Executar** abre um programa de verdade, sem isolamento. Na primeira vez de cada programa o Lume mostra o caminho inteiro e
pergunta. O programa não é copiado: roda o que estiver naquele caminho na hora do clique.

Ao abrir e uma vez por dia, o Lume pergunta ao GitHub qual é a versão mais recente. Fora isso, não manda nada a ninguém.

## Desenvolver

`npm install`, `npm start` abre o app do código, `npm test` e `npm run smoke` (o app de verdade, numa janela fora da
tela) e `npm run guard` (o mesmo, com uma página de má-fé) e `npm run again` (fechado e aberto de novo) e `npm run far` (o caminho inteiro de fora, com um navegador no papel do celular; `BROWSER` diz qual) e `npm run connect` (do botão **Conectar um celular** à primeira lista, e o que pode faltar) e `npm run edges` (o acesso de fora quando duas coisas acontecem ao mesmo tempo) testam, e `npm run strip` confere que só se salva o que você conferiu, `npm run dist` faz o instalador em `dist/` e `npm run dist:linux` o pacote do Ubuntu. No Ubuntu, os testes do app pedem dois comandos antes, que estão no [README](../README.md#development). `npm run icon` refaz o ícone e os números dele a partir dos dois desenhos em `assets/`. `LUME_DATA` muda onde o app guarda qual pasta está aberta, e `LUME_HOME` a pasta.

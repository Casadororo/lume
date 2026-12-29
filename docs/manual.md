# Lume: manual

O agente entrega, você olha e comenta. Uma entrega é uma página web inteira (HTML, CSS, JS, 3D, som) ou um programa para
abrir. A conversa continua no chat do Claude Code, e o app não precisa estar aberto: uma entrega o liga ao lado do relógio, a não ser que
você tenha escolhido **Sair**.

- **Desde a última vez que você olhou:** o que é novo ou mudou vem primeiro, grande, e a parede toma a cor dele. As setas ← e → passam para o próximo.
- **Duas visões de cada projeto:** em **Páginas**, as entregas avulsas, para olhar uma vez. Em **Principal**, a página que fica e
  cresce: os capítulos, cada peça com as versões de antes e o motivo de terem saído, as perguntas que esperam você e as decisões
  com as suas palavras. Só o que mudou desde a sua última visita aparece marcado.
- **Avisos:** quando algo chega, o Lume toca um som e põe o número de novidades no ícone, na barra de tarefas (no Ubuntu, no dock) e muda o que fica ao lado do relógio.
  O agente também manda recados, que ficam em **Avisos**, no alto da janela. O som é do próprio app e não depende das notificações do
  sistema; ele se desliga em **Avisos**. Fechar a janela não desliga o app: para isso, botão direito no ícone ao lado do relógio, **Sair**.
- **Versões:** cada entrega é uma cópia congelada. As antigas continuam abrindo.
- **Escolhas na página:** o que você escolhe fica marcado e uma barra no canto pergunta se salva ou descarta. O que falta salvar aparece
  também ao lado, nos comentários. Só o que você salva vai para o agente, com a pergunta e a resposta escritas
  como estavam na página. Uma opção como “bom, mas mude algo” abre um balão ao lado dela, para você escrever o quê. Enter fecha o
  balão, que vira uma etiqueta com o começo do texto; clique nela para mudar o que escreveu.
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
3. Em **Pasta e agente**, no alto da janela, clique em **Copiar instruções do agente** e cole no `CLAUDE.md` do projeto.

O comando `lume`, que o agente usa, aparece quando o app abre pela primeira vez (no Ubuntu, já na instalação). `lume --help` mostra tudo. Desinstalar
não apaga a pasta das entregas.

Quando sai uma versão nova, o Lume a baixa sozinho, confere se o arquivo é o que foi publicado e mostra um botão no alto da janela. Nele,
**Atualizar agora** instala: o Lume fecha e abre de novo sozinho, e as entregas e os comentários ficam. O Ubuntu pede a sua senha; no
Windows, a versão nova também entra quando você sai do Lume. Na mesma janelinha você desliga o download automático, e em **Pasta e
agente** > **Procurar versão nova** você procura na hora.

O app se chamava Vitrine: onde o comando `vitrine` já existia ele continua, e uma pasta daquela época abre como está (nela, `.lume` se
chama `.vitrine`).

## A pasta

```
Lume/
  <projeto>/
    main/v1/  v2/          a página principal: main.json, com as imagens e as páginas dela
    <entrega>/v1/  v2/     a página inteira de cada versão
    comentarios.md         o que você disse, para ler sem o app
    .comentarios/          o mesmo para o agente, com as imagens
    .avisos.jsonl          os recados do agente
  .lume/                   o que você já viu e as capas
```

São arquivos comuns: copie a pasta para outro lugar e abra lá. O mesmo arquivo em várias versões ocupa espaço uma vez só (por
isso eles são somente leitura), mas uma cópia da pasta ou a nuvem guardam cada um inteiro. Arquivos com ponto na frente
(`.env`, `.git`) e `node_modules` não entram na entrega. Para apagar uma entrega, apague a pasta dela.

## O que uma página pode fazer

Cada versão roda isolada: sem acesso aos seus arquivos, ao app ou a outra entrega. Enquanto está aberta ela pode usar a internet, mas
não este computador nem a rede em volta dele (se o seu acesso à internet passa por um proxy com endereço local, ela fica sem internet). Antes de você abrir, ela roda uma vez, escondida, só para tirar a foto da lista: sem
conexão, sem som e sem avisos. Link e download só com um clique ou uma tecla sua. O que você escreve fica fora da página, onde ela não alcança. No que o agente lê, o que veio da página fica entre aspas, e só as
suas palavras ficam sem elas.

O botão **Executar** abre um programa de verdade, sem isolamento. Na primeira vez de cada programa o Lume mostra o caminho inteiro e
pergunta. O programa não é copiado: roda o que estiver naquele caminho na hora do clique.

Ao abrir e uma vez por dia, o Lume pergunta ao GitHub qual é a versão mais recente. Fora isso, não manda nada a ninguém.

## Desenvolver

`npm install`, `npm start` abre o app do código, `npm test` e `npm run smoke` (o app de verdade, numa janela fora da
tela) e `npm run guard` (o mesmo, com uma página de má-fé) testam, `npm run dist` faz o instalador em `dist/` e `npm run dist:linux` o pacote do Ubuntu. No Ubuntu, os testes do app pedem dois comandos antes, que estão no [README](../README.md#development). `npm run icon` refaz o ícone e os números dele a partir dos dois desenhos em `assets/`. `LUME_DATA` muda onde o app guarda qual pasta está aberta, e `LUME_HOME` a pasta.

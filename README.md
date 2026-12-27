# Lume

O agente entrega, você olha e comenta. Uma entrega é uma página web inteira (HTML, CSS, JS, 3D, som) ou um programa para
abrir. A conversa continua no chat do Claude Code, e o app não precisa estar aberto: uma entrega o liga ao lado do relógio.

- **Desde a última vez que você olhou:** o que é novo ou mudou vem primeiro, grande, e a parede toma a cor dele. As setas ← e → passam para o próximo.
- **Duas visões de cada projeto:** em **Páginas**, as entregas avulsas, para olhar uma vez. Em **Principal**, a página que fica e
  cresce: os capítulos, cada peça com as versões de antes e o motivo de terem saído, as perguntas que esperam você e as decisões
  com as suas palavras. Só o que mudou desde a sua última visita aparece marcado.
- **Avisos:** o que chega aparece num aviso do Windows, com som, e o número de novidades fica no ícone, na barra de tarefas e ao
  lado do relógio. O agente também manda recados. Clicar no aviso abre a página. Se as
  notificações do Windows estiverem desligadas, o app toca o som ele mesmo. Fechar a janela não desliga o app: ele fica ao
  lado do relógio. Para desligar, botão direito no ícone, **Sair**. O som e o resto se escolhem em **Avisos**, no alto da janela.
- **Versões:** cada entrega é uma cópia congelada. As antigas continuam abrindo.
- **Escolhas na página:** o que você escolhe fica marcado e uma barra no canto pergunta se salva ou descarta. Só o que você salva vai
  para o agente, com a pergunta e a resposta escritas como estavam na página. Uma opção como “bom, mas mude algo” abre um campo
  para você escrever o quê.
- **Esperando a sua resposta:** página que você viu e tem pergunta sem resposta fica numa seção própria, com quantas faltam. Ela sai dali
  quando você responde tudo ou clica em “Não vou responder”.
- **Comentário no ponto:** clique num lugar da página e escreva. O agente recebe o texto, o lugar e a imagem. Na Principal, o
  comentário fica na peça, e a resposta a uma pergunta é um clique.

## Usar

1. Rode `Lume-Setup-<versão>.exe`. Ele instala só para o seu usuário e põe um atalho na área de trabalho.
2. Na primeira vez, escolha a pasta das entregas. Pode ser qualquer lugar, e uma só serve para todos os projetos.
3. Em **Pasta e agente**, no alto da janela, clique em **Copiar instruções do agente** e cole no `CLAUDE.md` do projeto.

O comando `lume`, que o agente usa, aparece quando o app abre pela primeira vez. `lume --help` mostra tudo. O app se chamava
Vitrine: o comando `vitrine` ainda funciona, e uma pasta daquela época abre como está (nela, `.lume` se chama `.vitrine`).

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

Cada versão roda isolada: sem acesso aos seus arquivos, ao app ou a outra entrega. Ela pode usar a internet. O botão
**Executar** abre um programa de verdade, sem isolamento: é o que o agente mandou abrir, e o caminho aparece ao passar o mouse.

## Desenvolver

`npm install`, `npm start` abre o app do código, `npm test` e `npm run smoke` (o app de verdade, numa janela fora da tela) testam,
`npm run dist` faz o instalador em `dist/`. `npm run icon` refaz o ícone e os números dele a partir dos dois desenhos em `assets/`. `LUME_DATA` muda onde o app guarda qual pasta está aberta, e `LUME_HOME` a pasta.

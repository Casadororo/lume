// What a project's CLAUDE.md needs to say about Lume. The app copies it, and `lume rules` prints it.
export const RULES = `## Entregas no Lume

Quando houver algo que valha a atenção do dono (uma página, um protótipo, uma comparação, uma versão do jogo), entregue no
Lume: \`lume deliver <pasta ou pagina.html> --title "..." --text "o que é e o que olhar"\`. A página é livre (HTML, CSS, JS,
3D, som), e a pasta leva tudo o que ela usa. O mesmo \`--id\` faz uma versão nova. Um programa vai com \`--run <arquivo>\`.
Quando o dono disser que comentou, leia com \`lume feedback\`: \`comment\` é palavra do dono; \`answer\` é um dado que a página
gravou com \`window.lume?.answer("chave", valor)\`; \`the person answered\` é a escolha do dono numa pergunta. O resto está em
\`lume --help\`.

O que é permanente vai na página principal do projeto, com \`lume main <pasta>\`: os capítulos, o estado de cada peça com as
versões de antes, as perguntas que esperam o dono e as decisões com as palavras dele. Uma entrega avulsa é para olhar uma vez; a
principal, para voltar. Entregue-a de novo quando algo nela mudar. \`lume main --help\` mostra o formato.

Cada entrega já avisa o dono no Windows, com som, então entregue quando estiver pronto para olhar, e não a cada passo; um conserto
pequeno vai com \`--quiet\`. Quando precisar do dono sem ter o que entregar (uma decisão que trava o trabalho, o fim de algo
demorado), mande \`lume notify "o que você precisa dele"\`, com \`--id <entrega>\` se houver uma página para abrir.
`;

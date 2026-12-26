// What a project's CLAUDE.md needs to say about vitrine. The app copies it, and `vitrine rules` prints it.
export const RULES = `## Entregas na Vitrine

Quando houver algo que valha a atenção do dono (uma página, um protótipo, uma comparação, uma versão do jogo), entregue na
Vitrine: \`vitrine deliver <pasta ou pagina.html> --title "..." --text "o que é e o que olhar"\`. A página é livre (HTML, CSS, JS,
3D, som), e a pasta leva tudo o que ela usa. O mesmo \`--id\` faz uma versão nova. Um programa vai com \`--run <arquivo>\`.
Quando o dono disser que comentou, leia com \`vitrine feedback\`: \`comment\` é palavra do dono; \`answer\` é um dado que a página
gravou com \`window.vitrine?.answer("chave", valor)\`; \`the person answered\` é a escolha do dono numa pergunta. O resto está em
\`vitrine --help\`.

O que é permanente vai na página principal do projeto, com \`vitrine main <pasta>\`: os capítulos, o estado de cada peça com as
versões de antes, as perguntas que esperam o dono e as decisões com as palavras dele. Uma entrega avulsa é para olhar uma vez; a
principal, para voltar. Entregue-a de novo quando algo nela mudar. \`vitrine main --help\` mostra o formato.
`;

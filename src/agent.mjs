// What a project's CLAUDE.md needs to say about vitrine. The app copies it, and `vitrine rules` prints it.
export const RULES = `## Entregas na Vitrine

Quando houver algo que valha a atenção do dono (uma página, um protótipo, uma comparação, uma versão do jogo), entregue na
Vitrine: \`vitrine deliver <pasta ou pagina.html> --title "..." --text "o que é e o que olhar"\`. A página é livre (HTML, CSS, JS,
3D, som), e a pasta leva tudo o que ela usa. O mesmo \`--id\` faz uma versão nova. Um programa vai com \`--run <arquivo>\`.
Quando o dono disser que comentou, leia com \`vitrine feedback\`: \`comment\` é palavra do dono; \`answer\` é um dado que a página
gravou com \`window.vitrine?.answer("chave", valor)\`. O resto está em \`vitrine --help\`.
`;

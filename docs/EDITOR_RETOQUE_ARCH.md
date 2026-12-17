# Editor de fotos e retoque de pele: arquitetura

Rota: `/dashboard/retoque`. Tudo acontece no aparelho da profissional. O servidor só confere a sessão e
entrega a logo e o nome do Kit da marca. Custo de API: zero.

## 1. O que a pesquisa definiu

| Ponto | O que se sabe | Decisão |
|---|---|---|
| Textura de 16 bits | O iOS renderiza em RGBA16F, não em 32 bits ([WebKit 216010](https://bugs.webkit.org/show_bug.cgi?id=216010), [247240](https://bugs.webkit.org/show_bug.cgi?id=247240)) | Detectar a extensão **e** conferir o framebuffer; sem ela, RGBA8 (o resultado é quase igual, porque só as bases desfocadas passam por textura intermediária) |
| Tamanho do canvas | 16.777.216 px (4096 × 4096) é o limite clássico do Safari, além de um teto somado entre canvas ([pqina](https://pqina.nl/blog/canvas-area-exceeds-the-maximum-limit/), [WebKit 190280](https://bugs.webkit.org/show_bug.cgi?id=190280)) | Edição em 1600 px; exportação até 3200 px, nunca acima de `MAX_TEXTURE_SIZE` nem de 16 MP. Canvas descartado é zerado na hora |
| Contexto perdido | O iOS pode derrubar o WebGL com o app em segundo plano ([WebKit 261331](https://bugs.webkit.org/show_bug.cgi?id=261331)) | `webglcontextlost` com `preventDefault`; ao voltar, recria tudo. O Safari nem sempre devolve o contexto ou avisa: `Sessao` confere com `motor.vivo()` e troca o canvas (`resumo.tela`) ao voltar de outro app ou quando a GPU não responde. Foto, máscara e ajustes ficam fora da GPU, então nada se perde |
| `navigator.share` | Exige um toque recente; trabalho assíncrono antes dele pode perder o gesto ([WebKit 225559](https://bugs.webkit.org/show_bug.cgi?id=225559)); `title`/`text` junto com `files` pode falhar ([244408](https://bugs.webkit.org/show_bug.cgi?id=244408)) | "Salvar" abre uma folha que já gera o arquivo; o segundo toque compartilha na mesma hora, só com `files` |
| Delegate do MediaPipe | Com GPU há categorias embaralhadas no Safari do iOS ([mediapipe 6142](https://github.com/google-ai-edge/mediapipe/issues/6142), ImageSegmenter) e queda do processo de GPU ([WebKit 321693](https://bugs.webkit.org/show_bug.cgi?id=321693), PoseLandmarker). Não há relato específico do Face Landmarker | CPU. É uma foto parada: a segurança vale mais que os milissegundos |
| Cor | `unpackColorSpace` ainda é irregular ([WebKit 272015](https://bugs.webkit.org/show_bug.cgi?id=272015)) | sRGB de ponta a ponta |

Não encontramos fonte para o `MAX_TEXTURE_SIZE` típico de cada iPhone nem para `<a download>` em PWA
instalado. O primeiro é lido no aparelho; o segundo é só o plano B do compartilhamento.

## 2. Princípio: foto original + estado

A foto nunca é alterada. A imagem é sempre calculada a partir de três coisas: a foto, a máscara do
corretivo e um objeto de estado pequeno (ajustes, corretivo, geometria, marca d'água). Por isso comparar,
desfazer e exportar em outra resolução são exatos.

```
foto (≤1600 px) ─┬─ bases desfocadas ─┐
                 └────────────────────┤
máscara (≤1024 px, 1 byte/ponto) ─────┼─► shader final ─► tela (zoom, recorte)
estado ───────────────────────────────┘        └───────► arquivo (≤3200 px)
```

Só a troca de foto ou do raio do corretivo refaz as bases. Mexer num controle roda **um** passe, do tamanho
da tela; é isso que sustenta os 60 fps. Os raios são frações do lado da foto, então a prévia e o arquivo
final recebem o mesmo tratamento.

## 3. Módulos (`lib/photo-editor/`)

| Arquivo | Papel | Testável em Node |
|---|---|---|
| `tipos.ts` | Estado, limites, padrões | sim |
| `presets.ts` | Os 5 presets | sim |
| `geometria.ts` | Recorte, giro, inclinação, zoom (matriz única para tela, dedo e arquivo) | sim |
| `mascara.ts` | Pincel, borracha, polígonos, borda suave, compactação | sim |
| `limpeza.ts` | Ferramenta Limpar: escolha do trecho limpo, cópia com acerto de cor, borracha | sim |
| `historico.ts` | Desfazer/refazer (20 passos, 12 MB) | sim |
| `rosto.ts` | Pontos do rosto → máscara de pele | sim |
| `shaders.ts`, `motor.ts` | WebGL2 | não (validado no navegador) |
| `uniforms.ts` | Força de cada controle (-100..100 para o shader); único lugar que divide por 100 | sim |
| `auto-skin-mask.ts` | Carrega o MediaPipe e chama `rosto.ts` | parcial |
| `foto.ts`, `exportar.ts` | Abrir foto e gerar/compartilhar o arquivo | parcial |
| `sessao.ts` | Uma foto aberta: estado, histórico, zoom e traço, fora do React | não |

## 4. Corretivo de pele

1. **Base**: bilateral separável em resolução reduzida. O peso por luminosidade é estreito (preserva o
   contorno do nariz e do olho) e o de cor é largo (vermelhidão e manchas se dissolvem).
2. **Textura**: original menos um desfoque curto. Volta somada à base, na dose do controle "Textura".
3. **Brilho**: o que está bem acima da base é comprimido (oleosidade, reflexo do ring light).
4. Mistura pela máscara × intensidade. Onde não há máscara, o pixel é o original.

A máscara é um vetor de bytes na memória comum, e não um canvas 2D como no pedido inicial. Motivos: o
pincel não precisa ler pixels de volta, a opacidade não se acumula onde o dedo passa duas vezes, o desfazer
guarda só bytes e a conta inteira é testável. A GPU recebe apenas o retângulo que mudou.

### Limpar

O bilateral preserva contornos fortes, então não remove um pontinho preto. A ferramenta Limpar copia um trecho
vizinho. Para cada toque:

1. **Busca**: 60 trechos em volta (3 distâncias, 20 ângulos) e um ajuste fino. A nota soma contraste interno,
   ponto isolado e diferença em relação à borda do círculo. Fundo liso: ganha o mais liso. Sobre um contorno:
   ganha o trecho com o mesmo contorno no mesmo lugar.
2. **Cópia**: pixel a pixel, para manter trama e poros, somando a diferença de cor medida na borda, com mais
   peso da parte mais próxima, e borda suave. Amostras que discordam muito (outro fio, contorno) são
   descartadas; sem isso a cor do contorno escorria para dentro.
3. **Estado**: `limpezas` guarda posição, raio e de onde veio o trecho, em fração da foto. Os pixels são refeitos
   do original, na ordem. Por isso desfazer é exato e o arquivo em alta repete as escolhas da tela. A borracha é
   um item da mesma lista que devolve o original.

### Logo

`x` e `y` são frações do espaço livre no recorte (0 = esquerda/topo, 1 = direita/embaixo, já com a margem). A logo
não sai do quadro em nenhum recorte ou tamanho, e os cantos são só os extremos. A margem transparente do arquivo
é aparada ao carregar. A moldura guia é HTML sobre o canvas: não tem como sair no arquivo.

## 5. Automático

`@mediapipe/tasks-vision` (já usado pelo Simulador) entra por `import()` só no toque em "Automático". O
motor e o modelo vêm dos mesmos endereços públicos do Simulador, portanto ficam em cache para os dois. A foto
não sai do aparelho.

Contorno do rosto, estendido na testa, menos olhos + cílios, sobrancelhas, narinas e lábios, cada um com
margem proporcional ao tamanho do rosto. Os índices foram extraídos do próprio pacote instalado; narinas não
têm lista oficial e usam os pontos da base do nariz. Pontos muito mais escuros que a pele (franja, óculos)
saem da máscara. Sem rosto, a tela explica e o pincel continua disponível: é o caso de close de um olho só.

## 6. Tela

Mobile-first (375/390 px), tela cheia sobre o painel. Barra no topo, foto no meio, controles embaixo na zona
do polegar. Um dedo pinta (aba Corretivo) ou arrasta a foto; dois dedos dão zoom. Se o segundo dedo chega logo
depois do primeiro, a pincelada acidental é desfeita.

## 7. Peso, segurança e limites

- A rota usa `dynamic(..., { ssr: false })`; nenhuma outra tela do painel importa `lib/photo-editor`.
- Autenticação: `proxy.ts` + `requireStudio()`, como as demais telas.
- "Salvar na galeria do estúdio" reaproveita `POST /api/brand/fotos-estudio`; nada muda no banco.
- Nenhuma dependência nova.
- Estilos em `retoque.css` com prefixo: a regra `*.css` do Turbopack em `next.config.ts` impede CSS Modules.

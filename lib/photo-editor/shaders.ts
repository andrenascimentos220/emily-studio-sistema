// Shaders do editor (GLSL ES 3.00). As bases desfocadas são calculadas uma vez por foto; a imagem final
// sai de um passe só. Todo raio é fração do maior lado da foto: prévia e arquivo final ficam iguais.

/** Passes intermediários: a linha 0 da textura é sempre o topo da foto. */
export const VERT_PASSE = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const CABECALHO = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

/**
 * Bilateral separável. O peso de luminosidade é estreito (segura contornos) e o de cor é largo
 * (vermelhidão e manchas se dissolvem na pele em volta).
 */
export const FRAG_BILATERAL = `${CABECALHO}
in vec2 v_uv;
out vec4 cor;
uniform sampler2D u_tex;
uniform vec2 u_passo; // 1 sigma, em uv, na direção do passe
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
void main() {
  vec3 c0 = texture(u_tex, v_uv).rgb;
  float l0 = dot(c0, LUMA);
  vec3 k0 = c0 - l0;
  vec3 soma = c0;
  float peso = 1.0;
  for (int i = 1; i <= 12; i++) {
    float t = float(i) / 6.0; // até 2 sigmas
    float espacial = exp(-0.5 * t * t);
    for (int s = -1; s <= 1; s += 2) {
      vec3 c = texture(u_tex, v_uv + u_passo * t * float(s)).rgb;
      float l = dot(c, LUMA);
      vec3 dk = (c - l) - k0;
      float dl = l - l0;
      float w = espacial * exp(-(dl * dl) / 0.0130 - dot(dk, dk) / 0.0500);
      soma += c * w;
      peso += w;
    }
  }
  cor = vec4(soma / peso, 1.0);
}`;

export const FRAG_GAUSS = `${CABECALHO}
in vec2 v_uv;
out vec4 cor;
uniform sampler2D u_tex;
uniform vec2 u_passo;
void main() {
  vec3 soma = texture(u_tex, v_uv).rgb;
  float peso = 1.0;
  for (int i = 1; i <= 10; i++) {
    float t = float(i) / 4.0; // até 2,5 sigmas
    float w = exp(-0.5 * t * t);
    soma += (texture(u_tex, v_uv + u_passo * t).rgb + texture(u_tex, v_uv - u_passo * t).rgb) * w;
    peso += 2.0 * w;
  }
  cor = vec4(soma / peso, 1.0);
}`;

/** Tela cheia: converte o pixel de destino em posição na foto (e no recorte) com matrizes afins. */
export const VERT_FINAL = `#version 300 es
uniform vec2 u_destino;   // px do canvas
uniform mat3 u_paraFoto;  // px do canvas -> uv da foto
uniform mat3 u_paraSaida; // px do canvas -> 0..1 no recorte
out vec2 v_uv;
out vec2 v_saida;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vec2 px = vec2(p.x, 1.0 - p.y) * u_destino;
  v_uv = (u_paraFoto * vec3(px, 1.0)).xy;
  v_saida = (u_paraSaida * vec3(px, 1.0)).xy;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FRAG_FINAL = `${CABECALHO}
in vec2 v_uv;
in vec2 v_saida;
out vec4 cor;

uniform sampler2D u_foto;
uniform sampler2D u_pele;    // bilateral
uniform sampler2D u_fina;    // desfoque curto
uniform sampler2D u_media;   // desfoque médio (clareza)
uniform sampler2D u_ampla;   // desfoque largo (realces e sombras)
uniform sampler2D u_mascara;

uniform bool u_recortar;     // na tela: fora do recorte fica transparente
uniform bool u_original;     // "antes"
uniform float u_verMascara;
uniform vec3 u_corMascara;
uniform vec2 u_tamanho;      // px da foto

uniform vec4 u_corretivo;    // intensidade, textura, brilho, -
// Ajustes: os valores saem prontos de uniforms.ts (aqui ninguém divide por 100).
uniform vec3 u_balanco;      // ganho de R, G e B
uniform vec4 u_luz;          // EV, contraste, realces, sombras
uniform vec2 u_pontas;       // brancos, pretos
uniform vec4 u_tom;          // fator de saturação, vibração, textura, clareza
uniform vec3 u_detalhe;      // nitidez, granulação, opacidade

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float luma(vec3 c) { return dot(c, LUMA); }
vec3 paraLinear(vec3 c) { return mix(c / 12.92, pow((max(c, 0.0) + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 paraSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

// Muda a luminosidade mantendo a cor do ponto.
vec3 comLuma(vec3 c, float antes, float depois) {
  float razao = clamp((max(depois, 0.0) + 0.02) / (antes + 0.02), 0.0, 4.0);
  return c * razao;
}

float ruido(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec3 corrigirPele(vec3 c, float m) {
  vec3 base = texture(u_pele, v_uv).rgb;
  vec3 fina = texture(u_fina, v_uv).rgb;
  float lb = luma(base);
  float dif = luma(c) - lb;
  // Fio, cílio ou contorno que o bilateral não segurou: volta ao original.
  float borda = smoothstep(0.10, 0.24, -dif);
  // Microtextura (só luminosidade: cor de poro e espinha não volta).
  float micro = clamp(luma(c) - luma(fina), -0.06, 0.06);
  vec3 lisa = base + micro * u_corretivo.y;
  // Brilho: o que sobra acima da pele em volta é comprimido; regiões quase brancas descem um pouco.
  float excesso = max(luma(lisa) - 0.72, 0.0);
  lisa = comLuma(lisa, luma(lisa), luma(lisa) - excesso * 0.45 * u_corretivo.z);
  float brilhoLocal = max(dif, 0.0) * (1.0 - u_corretivo.z) * 0.5;
  lisa += brilhoLocal;
  return mix(c, lisa, m * u_corretivo.x * (1.0 - borda));
}

vec3 ajustar(vec3 c, float pele) {
  // Temperatura e matiz: ganhos em luz linear, sem mudar a luminosidade.
  vec3 lin = paraLinear(c);
  float y0 = luma(lin);
  lin *= u_balanco;
  lin *= (y0 + 1e-5) / (luma(lin) + 1e-5);
  lin *= exp2(u_luz.x);
  c = paraSrgb(lin);
  // Ombro suave: clarear não estoura as altas luzes de uma vez.
  vec3 ombro = mix(c, 0.82 + 0.18 * (1.0 - exp(-(c - 0.82) / 0.18)), step(0.82, c));
  c = mix(c, ombro, clamp(u_luz.x * 1.25, 0.0, 1.0));

  // Realces e sombras pela luz da região (não do pixel): o contraste local fica. As curvas nunca se
  // invertem: um ponto mais claro que outro continua mais claro nos extremos.
  float l = luma(c);
  // Perto de um contorno forte o desfoque largo mistura os dois lados e cria halo: ali vale o bilateral.
  float perto = luma(texture(u_pele, v_uv).rgb);
  float longe = luma(texture(u_ampla, v_uv).rgb);
  float regiao = mix(longe, perto, smoothstep(0.04, 0.16, abs(longe - perto)));
  regiao = mix(regiao * exp2(u_luz.x * 0.45), l, 0.4);
  float nl = l;
  nl += u_luz.z * smoothstep(0.32, 0.95, regiao) * (u_luz.z > 0.0 ? 0.60 * (1.0 - l) : 0.36 * l);
  nl += u_luz.w * (1.0 - smoothstep(0.05, 0.60, regiao)) * (u_luz.w > 0.0 ? (1.0 - l) * (0.05 + l) : 0.60 * l);
  nl += u_pontas.x * l * l * l;
  nl += u_pontas.y * pow(clamp(1.0 - l, 0.0, 1.0), 4.0);

  // Detalhe: pele já tratada recebe menos, para os poros não voltarem.
  float lf = luma(texture(u_foto, v_uv).rgb);
  float fino = lf - luma(texture(u_fina, v_uv).rgb);
  float dose = 1.0 - 0.75 * pele;
  float meio = 1.0 - pow(abs(2.0 * clamp(l, 0.0, 1.0) - 1.0), 3.0);
  nl += fino / (1.0 + 3.0 * abs(fino)) * u_tom.z * dose;
  // Diferença grande é contorno, não textura: entra comprimida para não criar halo.
  float local = lf - luma(texture(u_media, v_uv).rgb);
  nl += local / (1.0 + 4.0 * abs(local)) * u_tom.w * meio * dose;

  if (u_detalhe.x > 0.0) {
    // Máscara de nitidez com teto local: o fio escurece, mas não ganha contorno branco.
    vec2 r = vec2(max(u_tamanho.x, u_tamanho.y) * 0.0008) / u_tamanho;
    float soma = 0.0, mn = lf, mx = lf;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      if (i == 0 && j == 0) continue;
      float v = luma(texture(u_foto, v_uv + vec2(float(i), float(j)) * r).rgb);
      soma += v; mn = min(mn, v); mx = max(mx, v);
    }
    float alta = (lf - soma / 8.0) * 3.4 + fino * 0.8;
    alta *= smoothstep(0.006, 0.045, abs(alta)); // não amplia ruído
    float alvo = clamp(lf + alta * u_detalhe.x, mn - 0.20 * u_detalhe.x, mx + 0.05 * u_detalhe.x);
    nl += (alvo - lf) * dose;
  }
  // Perto do preto a razão não funciona (preto vezes qualquer coisa é preto): ali a mudança é somada.
  c = clamp(mix(c + (nl - l), comLuma(c, l, nl), smoothstep(0.0, 0.12, l)), 0.0, 1.0);

  // Contraste em S: aproxima das pontas sem cortar.
  c = u_luz.y >= 0.0 ? mix(c, c * c * (3.0 - 2.0 * c), u_luz.y) : mix(c, 0.25 + 0.5 * c, -u_luz.y * 0.8);

  // Vibração: pega as cores apagadas, poupa tons de pele e cores já vivas. Multiplica a saturação, então
  // saturação -100 é sempre preto e branco.
  float y = luma(c);
  float viva = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  float tomPele = smoothstep(0.02, 0.10, c.r - c.g) * smoothstep(-0.02, 0.06, c.g - c.b);
  float vibra = 1.0 + u_tom.y * (u_tom.y > 0.0 ? 1.4 : 0.9) * (1.0 - clamp(viva * 1.4, 0.0, 1.0)) * (1.0 - 0.8 * tomPele);
  c = clamp(y + (c - y) * u_tom.x * vibra, 0.0, 1.0);

  if (u_detalhe.y > 0.0) {
    // Grão preso à foto e do mesmo tamanho em qualquer resolução.
    vec2 g = floor(v_uv * u_tamanho * (1600.0 / max(u_tamanho.x, u_tamanho.y)));
    float n = ruido(g) + ruido(g + 71.7) - 1.0;
    c += n * 0.09 * u_detalhe.y * (1.0 - 0.6 * abs(2.0 * luma(c) - 1.0));
  }
  return clamp(c, 0.0, 1.0);
}

void main() {
  bool fora = any(lessThan(v_uv, vec2(0.0))) || any(greaterThan(v_uv, vec2(1.0)));
  if (u_recortar) fora = fora || any(lessThan(v_saida, vec2(0.0))) || any(greaterThan(v_saida, vec2(1.0)));
  // As texturas são lidas antes do descarte para as derivadas (mipmap) continuarem válidas.
  vec3 foto = texture(u_foto, v_uv).rgb;
  float m = texture(u_mascara, v_uv).r;
  vec3 c = foto;
  if (!u_original) {
    c = corrigirPele(foto, m);
    c = mix(c, ajustar(c, m * u_corretivo.x), u_detalhe.z);
    c = mix(c, u_corMascara, m * u_verMascara);
  }
  cor = (u_recortar && fora) ? vec4(0.0) : vec4(c, 1.0);
}`;

/** Logo da marca d'água, já com alfa pré-multiplicado. */
export const VERT_MARCA = `#version 300 es
uniform vec2 u_destino;
uniform vec4 u_ret; // x, y, largura, altura em px do canvas
out vec2 v_uv;
void main() {
  // Um pouco maior que a logo, para a sombra caber.
  vec2 p = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1) * 1.4 - 0.2;
  v_uv = p;
  vec2 px = u_ret.xy + p * u_ret.zw;
  gl_Position = vec4(px.x / u_destino.x * 2.0 - 1.0, 1.0 - px.y / u_destino.y * 2.0, 0.0, 1.0);
}`;

export const FRAG_MARCA = `${CABECALHO}
in vec2 v_uv;
out vec4 cor;
uniform sampler2D u_tex;
uniform float u_alfa;
uniform vec4 u_tinta;   // cor da silhueta; a = 0 mantém as cores da logo
uniform vec4 u_sombra;  // cor e força
uniform vec2 u_raio;    // raio da sombra, em uv da logo
float dentro(vec2 uv) { return step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0); }
void main() {
  vec4 logo = texture(u_tex, v_uv) * dentro(v_uv);
  logo.rgb = mix(logo.rgb, u_tinta.rgb * logo.a, u_tinta.a);
  float s = 0.0, pesos = 0.0;
  if (u_sombra.a > 0.0) {
    // Espiral de 32 amostras: desfoque da silhueta sem passe extra.
    for (int i = 0; i < 32; i++) {
      float t = (float(i) + 0.5) / 32.0;
      float r = sqrt(t);
      float a = float(i) * 2.39996;
      vec2 uv = v_uv + vec2(cos(a), sin(a)) * r * u_raio;
      float w = 1.0 - 0.8 * t;
      s += textureLod(u_tex, uv, 1.0).a * dentro(uv) * w;
      pesos += w;
    }
    s = min(1.0, s / pesos * 2.2) * u_sombra.a; // letras finas também projetam
  }
  // A sombra entra por trás da logo.
  cor = (logo + vec4(u_sombra.rgb, 1.0) * s * (1.0 - logo.a)) * u_alfa;
}`;

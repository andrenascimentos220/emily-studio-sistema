// Testes do editor de fotos (sem navegador): node --no-warnings --import ./scripts/_ts-alias.mjs scripts/test-photo-editor.mts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as A from "../lib/photo-editor/auto-skin-mask";
import * as G from "../lib/photo-editor/geometria";
import * as H from "../lib/photo-editor/historico";
import * as L from "../lib/photo-editor/limpeza";
import * as M from "../lib/photo-editor/mascara";
import * as P from "../lib/photo-editor/presets";
import * as R from "../lib/photo-editor/rosto";
import { FRAG_FINAL } from "../lib/photo-editor/shaders";
import * as T from "../lib/photo-editor/tipos";
import { EV_MAX, uniformsDeAjustes } from "../lib/photo-editor/uniforms";

let falhas = 0;
function ok(nome: string, f: () => void) {
  try {
    f();
    console.log(`  ✔ ${nome}`);
  } catch (e) {
    falhas++;
    console.log(`  ✘ ${nome}\n    ${e instanceof Error ? e.message.split("\n").slice(0, 6).join("\n    ") : e}`);
  }
}
const perto = (a: number, b: number, tol = 1e-6, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b}`);
const FOTO = { w: 1200, h: 1600 };
const geo = (g: Partial<T.Geometria> = {}): T.Geometria => ({ ...T.GEOMETRIA_PADRAO, ...g });
const centroEDentro = (c: T.Retangulo, g: G.Tamanho, graus: number) => G.dentroDaFoto(g, graus, (c.x + c.w / 2 - 0.5) * g.w, (c.y + c.h / 2 - 0.5) * g.h, c.w * g.w, c.h * g.h, 1);

console.log("▸ força dos controles");
const uni = (a: Partial<T.Ajustes> = {}) => uniformsDeAjustes({ ...T.AJUSTES_NEUTROS, ...a });
ok("neutro não mexe na foto e a opacidade geral abre em 100%", () => {
  assert.equal(T.ESTADO_INICIAL.ajustes.opacidade, 100);
  assert.deepEqual(uni(), { u_balanco: [1, 1, 1], u_luz: [0, 0, 0, 0], u_pontas: [0, 0], u_tom: [1, 0, 0, 0], u_detalhe: [0, 0, 1] });
});
ok("cada controle gera valores distintos e relevantes em -100, 0 e +100", () => {
  for (const k of T.CHAVES_AJUSTE) {
    const { min, max } = T.LIMITES[k];
    const planos = [min, 0, max].map((v) => Object.values(uni({ [k]: v })).flat());
    const dif = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    assert.ok(dif(planos[0], planos[2]) >= 0.2, `${k}: extremos quase iguais (dividido por 100 duas vezes?)`);
    if (min < 0) assert.ok(dif(planos[0], planos[1]) >= 0.2 && dif(planos[1], planos[2]) >= 0.2, `${k}: um dos lados não age`);
  }
});
ok("exposição vai de -1,5 a +1,5 EV", () => {
  perto(uni({ exposicao: 100 }).u_luz[0], EV_MAX);
  perto(uni({ exposicao: -100 }).u_luz[0], -1.5);
});
ok("temperatura e matiz empurram para o lado certo, com ida e volta simétricas", () => {
  const [frio, quente] = [uni({ temperatura: -100 }).u_balanco, uni({ temperatura: 100 }).u_balanco];
  assert.ok(frio[2] > 1.5 && frio[0] < 0.8 && quente[0] > 1.3 && quente[2] < 0.7);
  const [verde, magenta] = [uni({ matiz: -100 }).u_balanco, uni({ matiz: 100 }).u_balanco];
  assert.ok(verde[1] > 1.3 && verde[0] < 1 && verde[2] < 1 && magenta[1] < 0.8 && magenta[0] > 1 && magenta[2] > 1);
  frio.forEach((v, i) => perto(v * quente[i], 1, 1e-9));
  verde.forEach((v, i) => perto(v * magenta[i], 1, 1e-9));
});
ok("saturação -100 zera a croma, mesmo com vibração no máximo", () => {
  assert.equal(uni({ saturacao: 100 }).u_tom[0], 2);
  // A mesma conta do shader: cinza + (cor - cinza) * saturação * vibração.
  assert.ok(FRAG_FINAL.includes("c = clamp(y + (c - y) * u_tom.x * vibra, 0.0, 1.0);"));
  for (const vibracao of [-100, 0, 100]) {
    const [sat, vib] = uni({ saturacao: -100, vibracao }).u_tom;
    const cor = [0.9, 0.55, 0.42];
    const y = 0.2126 * cor[0] + 0.7152 * cor[1] + 0.0722 * cor[2];
    const saida = cor.map((c) => y + (c - y) * sat * (1 + vib * 1.4));
    assert.equal(Math.max(...saida) - Math.min(...saida), 0);
  }
});
ok("tela e arquivo em alta usam os mesmos uniforms, e o shader usa todos", () => {
  const motor = readFileSync(new URL("../lib/photo-editor/motor.ts", import.meta.url), "utf8");
  for (const nome of Object.keys(uni())) {
    assert.ok(motor.includes(`"${nome}"), u.${nome}`), `${nome} não é enviado`);
    assert.ok(FRAG_FINAL.split(nome).length > 2, `${nome} é declarado e não usado`);
  }
  assert.ok(!/\ba\.[a-z]+ \/ 100/.test(motor), "ajuste convertido fora de uniforms.ts");
  assert.ok(readFileSync(new URL("../lib/photo-editor/exportar.ts", import.meta.url), "utf8").includes("motor.desenhar("));
});

console.log("▸ parâmetros e presets");
ok("valores fora do limite são cortados; inválidos voltam ao neutro", () => {
  const a = T.normalizarAjustes({ exposicao: 999, contraste: -999, nitidez: -5, matiz: NaN, opacidade: 140 });
  assert.deepEqual([a.exposicao, a.contraste, a.nitidez, a.matiz, a.opacidade, a.sombras], [100, -100, 0, 0, 100, 0]);
});
ok("neutro é neutro; opacidade 0 também", () => {
  assert.ok(T.ajustesNeutros(T.AJUSTES_NEUTROS));
  assert.ok(T.ajustesNeutros({ ...T.AJUSTES_NEUTROS, exposicao: 50, opacidade: 0 }));
  assert.ok(!T.ajustesNeutros({ ...T.AJUSTES_NEUTROS, nitidez: 1 }));
});
ok("os 5 presets existem, respeitam os limites e não se acumulam", () => {
  assert.deepEqual(P.PRESETS.map((p) => p.id), ["original", "pele-natural", "luz-neutra", "editorial-quente", "fios-nitidos"]);
  for (const p of P.PRESETS) {
    const a = P.aplicarPreset(p);
    for (const k of T.CHAVES_AJUSTE) assert.ok(a[k] >= T.LIMITES[k].min && a[k] <= T.LIMITES[k].max && (p.ajustes[k] ?? T.LIMITES[k].padrao) === a[k], `${p.id}.${k}`);
    assert.equal(P.presetAtivo(a), p.id);
  }
  assert.ok(T.ajustesNeutros(P.aplicarPreset(P.presetPorId("original"))));
  assert.equal(P.presetAtivo({ ...P.aplicarPreset(P.presetPorId("luz-neutra")), exposicao: 77 }), null);
});

console.log("▸ recorte, giro e inclinação");
for (const [prop, razao] of [["4:5", 0.8], ["9:16", 9 / 16], ["1:1", 1]] as const) {
  ok(`${prop} exato em foto em pé, deitada, girada e inclinada`, () => {
    for (const foto of [FOTO, { w: 1600, h: 900 }]) {
      for (const giro of [0, 90, 180, 270] as const) {
        for (const inclinacao of [0, -15, 7.5, 15]) {
          const g = G.mudarGeometria(foto, G.mudarGeometria(foto, geo(), { giro, proporcao: prop }), { inclinacao });
          const s = G.tamanhoSaida(foto, g);
          perto(s.w / s.h, razao, 1e-6, `${giro}° ${inclinacao}°`);
          assert.ok(centroEDentro(g.corte, G.tamanhoGirado(foto, giro), inclinacao), "canto vazio");
        }
      }
    }
  });
}
ok("sem inclinação, o maior recorte encosta na foto", () => {
  const c = G.corteInicial(FOTO, geo({ proporcao: "1:1" }));
  perto(c.w, 1);
  perto(c.h, 0.75);
});
ok("inclinação fica entre -15 e 15", () => {
  assert.equal(G.mudarGeometria(FOTO, geo(), { inclinacao: 80 }).inclinacao, 15);
  assert.equal(G.mudarGeometria(FOTO, geo(), { inclinacao: -80 }).inclinacao, -15);
});
ok("arrastar e puxar cantos nunca sai da foto nem perde a proporção", () => {
  let semente = 7;
  const sorte = () => ((semente = (semente * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const razao of [null, 0.8, 1]) {
    for (const graus of [0, 9, -15]) {
      const base = G.mudarGeometria(FOTO, geo(), { proporcao: razao === null ? "livre" : razao === 1 ? "1:1" : "4:5" });
      let c = G.mudarGeometria(FOTO, base, { inclinacao: graus }).corte;
      for (let i = 0; i < 300; i++) {
        c = G.arrastarCorte(c, (["mover", "se", "sd", "ie", "id"] as const)[i % 5], sorte() * 0.6, sorte() * 0.6, FOTO, graus, razao);
        assert.ok(centroEDentro(c, FOTO, graus), `saiu no passo ${i}`);
        assert.ok(c.w > 0.01 && c.h > 0.01, "sumiu");
        if (razao) perto((c.w * FOTO.w) / (c.h * FOTO.h), razao, 1e-4);
      }
    }
  }
});
ok("espelhar duas vezes volta ao mesmo lugar", () => {
  const g = geo({ proporcao: "livre", inclinacao: 5, corte: { x: 0.2, y: 0.3, w: 0.3, h: 0.4 } });
  const volta = G.mudarGeometria(FOTO, G.mudarGeometria(FOTO, g, { espelhar: true }), { espelhar: false });
  perto(volta.corte.x, 0.2);
  assert.equal(volta.inclinacao, 5);
});
ok("foto → saída: giro de 90° leva o topo esquerdo ao topo direito; espelho inverte", () => {
  const p = G.aplicar(G.fotoParaSaida(FOTO, geo({ giro: 90 }), false), 0, 0);
  perto(p.x, 1600, 1e-6);
  perto(p.y, 0, 1e-6);
  perto(G.aplicar(G.fotoParaSaida(FOTO, geo({ espelhar: true })), 0, 0).x, 1200);
});
ok("ida e volta tela ↔ foto (onde o dedo toca é onde pinta)", () => {
  const g = G.mudarGeometria(FOTO, geo(), { giro: 270, espelhar: true, inclinacao: 6, proporcao: "4:5" });
  const m = G.compor(G.saidaParaTela(G.tamanhoSaida(FOTO, g), { w: 375, h: 480, margem: 12 }, { zoom: 2.4, x: 30, y: -18 }), G.fotoParaSaida(FOTO, g));
  const t = G.aplicar(m, 431, 977);
  const v = G.aplicar(G.inverter(m), t.x, t.y);
  perto(v.x, 431, 1e-6);
  perto(v.y, 977, 1e-6);
});

console.log("▸ zoom, marca d'água e tamanho do arquivo");
ok("zoom de 1x a 5x; em 1x a foto volta ao centro", () => {
  const palco = { w: 375, h: 480, margem: 12 };
  assert.deepEqual(G.limitarVista({ zoom: 0.3, x: 90, y: 90 }, FOTO, palco), { zoom: 1, x: 0, y: 0 });
  assert.equal(G.limitarVista({ zoom: 40, x: 0, y: 0 }, FOTO, palco).zoom, 5);
});
ok("a pinça mantém o ponto entre os dedos", () => {
  const palco = { w: 375, h: 480, margem: 12 };
  const de = { x: 120, y: 300 };
  const para = { x: 150, y: 280 };
  const antes = G.inverter(G.saidaParaTela(FOTO, palco, G.VISTA_INICIAL));
  const v = G.pinca(G.VISTA_INICIAL, de, para, 2, palco);
  const a = G.aplicar(antes, de.x, de.y);
  const b = G.aplicar(G.inverter(G.saidaParaTela(FOTO, palco, v)), para.x, para.y);
  perto(a.x, b.x, 1e-6);
  perto(a.y, b.y, 1e-6);
});
ok("logo inteira dentro da foto nos 4 cantos, larga ou alta", () => {
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    for (const razao of [4, 1, 0.3]) {
      const r = G.retanguloMarca({ w: 1080, h: 1350 }, { tamanho: 45, x, y }, razao);
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1080 && r.y + r.h <= 1350);
      perto(r.w / r.h, razao, 1e-6);
    }
  }
});
ok("logo acompanha o dedo, para na borda e volta sem perder o passo", () => {
  const s = { w: 1080, h: 1350 };
  const inicio = { tamanho: 22, x: 1, y: 1 };
  const a = G.retanguloMarca(s, inicio, 2.4);
  const b = G.retanguloMarca(s, { ...inicio, ...G.arrastarMarca(s, inicio, 2.4, -300, -420) }, 2.4);
  perto(b.x - a.x, -300, 1e-6);
  perto(b.y - a.y, -420, 1e-6);
  for (const [dx, dy, x, y] of [[-9999, -9999, 0, 0], [9999, 9999, 1, 1], [-9999, 9999, 0, 1]] as const) assert.deepEqual(G.arrastarMarca(s, inicio, 2.4, dx, dy), { x, y });
});
ok("posição arrastada vale igual na tela e no arquivo, e nunca sai em 4:5, 9:16 e 1:1", () => {
  const marca = { tamanho: 45, x: 0.83, y: 0.07 };
  for (const proporcao of ["original", "4:5", "9:16", "1:1"] as const) {
    const g = G.mudarGeometria(FOTO, geo(), { proporcao });
    const tela = G.tamanhoSaida(FOTO, g);
    const alta = G.tamanhoSaida({ w: 2400, h: 3200 }, g);
    for (const razao of [4, 0.4]) {
      const p = G.retanguloMarca(tela, marca, razao);
      const q = G.retanguloMarca(alta, marca, razao);
      for (const [m, n, t, u] of [[p.x, q.x, tela.w, alta.w], [p.w, q.w, tela.w, alta.w], [p.y, q.y, tela.h, alta.h], [p.h, q.h, tela.h, alta.h]]) perto(m / t, n / u, 1e-9, proporcao);
      assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= tela.w && p.y + p.h <= tela.h);
    }
  }
});
ok("logo abre em 70%, no estilo original; margem vazia do arquivo é aparada", () => {
  assert.deepEqual([T.MARCA_PADRAO.opacidade, T.MARCA_PADRAO.estilo, T.OPACIDADE_LOGO.min, T.OPACIDADE_LOGO.max], [70, "original", 10, 100]);
  const d = new Uint8ClampedArray(20 * 10 * 4);
  for (let y = 3; y < 6; y++) for (let x = 5; x < 14; x++) d.set([240, 200, 210, 255], (y * 20 + x) * 4);
  assert.deepEqual(M.areaVisivel(d, 20, 10), { x: 5, y: 3, w: 9, h: 3 });
  assert.equal(M.areaVisivel(new Uint8ClampedArray(400), 10, 10), null);
  assert.ok(M.lumaDaLogo(d) > 200);
});
ok("arquivo respeita lado e área máximos e nunca amplia", () => {
  assert.deepEqual(G.tamanhoSeguro({ w: 6000, h: 8000 }, 3200), { w: 2400, h: 3200 });
  const q = G.tamanhoSeguro({ w: 9000, h: 9000 }, 8192);
  assert.ok(q.w * q.h <= G.AREA_MAX);
  assert.deepEqual(G.tamanhoSeguro({ w: 800, h: 600 }, 3200), { w: 800, h: 600 });
});

console.log("▸ pincel, borracha e máscara");
ok("pincel pinta cheio no centro, borda suave, e repetir não endurece", () => {
  const m = M.novaMascara(100, 100);
  M.pintarSegmento(m, 50.5, 50.5, 50.5, 50.5, 20);
  const em = (x: number) => m.dados[50 * 100 + x];
  assert.equal(em(50), 255);
  assert.ok(em(63) > 0 && em(63) < 255);
  assert.equal(em(71), 0);
  const antes = em(63);
  for (let i = 0; i < 5; i++) M.pintarSegmento(m, 50.5, 50.5, 50.5, 50.5, 20);
  assert.equal(em(63), antes);
});
ok("borracha devolve a original; fora da foto não quebra", () => {
  const m = M.novaMascara(60, 60);
  M.pintarSegmento(m, 10, 30, 50, 30, 10);
  M.pintarSegmento(m, 0, 30, 60, 30, 30, { apagar: true, dureza: 0.9 });
  assert.equal(m.dados[30 * 60 + 30], 0);
  assert.equal(M.pintarSegmento(m, -100, -100, -90, -90, 5), null);
});
ok("a área devolvida cobre tudo o que mudou", () => {
  const m = M.novaMascara(80, 50);
  const a = M.pintarSegmento(m, 70, 10, 78, 45, 9)!;
  m.dados.forEach((v, i) => v && assert.ok(i % 80 >= a.x && i % 80 < a.x + a.w && Math.floor(i / 80) >= a.y && Math.floor(i / 80) < a.y + a.h));
  assert.ok(a.x + a.w <= 80 && a.y + a.h <= 50);
});
ok("compactar e descompactar é exato (inclusive trechos longos) e economiza", () => {
  const m = M.novaMascara(768, 1024);
  M.pintarSegmento(m, 200, 200, 500, 800, 90);
  const c = M.compactar(m);
  assert.deepEqual(M.descompactar(c, 768, 1024).dados, m.dados);
  assert.ok(c.length < m.dados.length / 2, `${c.length}`);
});
ok("suavizar não inventa valor nem desloca", () => {
  const m = M.novaMascara(101, 101);
  M.preencherPoligono(m, [{ x: 30, y: 30 }, { x: 71, y: 30 }, { x: 71, y: 71 }, { x: 30, y: 71 }]);
  const s = M.suavizar(m, 8);
  assert.equal(s.dados[50 * 101 + 50], 255);
  assert.equal(s.dados[0], 0);
  for (let x = 0; x <= 100; x++) assert.ok(Math.abs(s.dados[50 * 101 + x] - s.dados[50 * 101 + (100 - x)]) <= 1);
});

ok("logo com fundo liso perde só o fundo; logo já recortada ou sobre foto não muda", () => {
  const px = (fundo: number[]) => {
    const d = new Uint8ClampedArray(9 * 9 * 4);
    for (let i = 0; i < 81; i++) d.set(i === 40 ? [247, 172, 207, 255] : fundo, i * 4);
    return d;
  };
  for (const fundo of [[255, 255, 255, 255], [10, 10, 12, 255]]) {
    const d = px(fundo);
    assert.ok(M.retirarFundoLiso(d, 9, 9));
    assert.equal(d[3], 0);
    assert.ok(d[40 * 4 + 3] > 200, `${fundo}: ${d[40 * 4 + 3]}`);
  }
  assert.equal(M.retirarFundoLiso(px([0, 0, 0, 0]), 9, 9), false);
  const foto = px([200, 30, 30, 255]);
  foto.set([10, 200, 10, 255], 0);
  assert.equal(M.retirarFundoLiso(foto, 9, 9), false);
});

console.log("▸ Limpar");
// Almofada rosa com trama, degradê de luz e pontinhos de cola.
const LW = 300;
const LH = 400;
const tecido = (x: number, y: number, k = 1) => [226 - (x / k) * 0.08 + (((x / k) % 4) < 2 ? 3 : -3), 160 - (y / k) * 0.05 + (((y / k) % 4) < 2 ? 3 : -3), 178];
function almofada(pontos: [number, number, number][], k = 1): L.Pixels {
  const p = { w: LW * k, h: LH * k, dados: new Uint8ClampedArray(LW * k * LH * k * 4) };
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) p.dados.set([...(pontos.some(([a, b, r]) => Math.hypot(x + 0.5 - a * k, y + 0.5 - b * k) < r * k) ? [18, 14, 16] : tecido(x, y, k)), 255], (y * p.w + x) * 4);
  return p;
}
const copia = (p: L.Pixels): L.Pixels => ({ ...p, dados: p.dados.slice() });
const verm = (p: L.Pixels, x: number, y: number) => p.dados[(Math.floor(y) * p.w + Math.floor(x)) * 4];
const fr = (x: number, y: number, r: number) => [x / LW, y / LH, r / LH] as const;
ok("um toque apaga o pontinho sem emenda nem borrão", () => {
  const orig = almofada([[150, 200, 4]]);
  const p = copia(orig);
  const l = L.novaLimpeza(p, ...fr(151, 199, 12))!;
  L.aplicarLimpeza(p, orig, l);
  let maior = 0;
  const trama: number[] = [];
  for (let y = 186; y < 214; y++)
    for (let x = 136; x < 166; x++) {
      for (let c = 0; c < 3; c++) maior = Math.max(maior, Math.abs(p.dados[(y * LW + x) * 4 + c] - tecido(x, y)[c]));
      if (Math.hypot(x - 151, y - 199) < 7) trama.push(verm(p, x, y));
    }
  assert.ok(maior <= 14, `diferença ${maior}`);
  assert.ok(Math.max(...trama) - Math.min(...trama) >= 4, "a trama do tecido sumiu");
  assert.equal(p.dados[(50 * LW + 50) * 4], orig.dados[(50 * LW + 50) * 4]);
});
ok("o trecho escolhido foge de outros pontinhos e de fios", () => {
  const vizinhos: [number, number, number][] = [[176, 200, 3], [124, 200, 3], [150, 226, 3], [150, 174, 3], [170, 182, 3], [131, 217, 3]];
  const p = almofada([[150, 200, 4], ...vizinhos]);
  for (let y = 0; y < LH; y++) p.dados.set([20, 15, 15, 255], (y * LW + 185) * 4); // fio solto
  const d = L.escolherTrecho(p, 150, 200, 12)!;
  const [x, y] = [150 + d.dx, 200 + d.dy];
  assert.ok(Math.hypot(d.dx, d.dy) >= 24, "encosta na própria mancha");
  for (const [a, b, r] of vizinhos) assert.ok(Math.hypot(x - a, y - b) > 12 + r - 0.8, `copiaria o pontinho ${a},${b}`);
  assert.ok(Math.abs(x - 185.5) > 12, "copiaria o fio");
});
ok("na divisa pele/almofada e no canto da foto, não deixa carimbo nem sai da foto", () => {
  const p = almofada([]);
  for (let y = 0; y < LH; y++) for (let x = 0; x < 150; x++) p.dados.set([205, 165, 140, 255], (y * LW + x) * 4);
  for (const [cx, cy] of [[160, 200], [4, 4], [296, 396]]) {
    const q = copia(p);
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) q.dados.set([10, 10, 10, 255], ((cy + y) * LW + cx + x) * 4);
    const orig = copia(q);
    const l = L.novaLimpeza(q, ...fr(cx, cy, 9))!;
    L.aplicarLimpeza(q, orig, l);
    for (let c = 0; c < 3; c++) {
      const i = (cy * LW + cx) * 4 + c;
      assert.ok(Math.abs(q.dados[i] - p.dados[i]) <= 22, `${cx},${cy}: ${q.dados[i]} x ${p.dados[i]}`);
    }
  }
  assert.equal(L.novaLimpeza(p, -0.1, 0.5, 0.02), null);
});
ok("fio ao lado de um contorno forte sai sem a cor do contorno escorrer (reto e inclinado)", () => {
  for (const inclina of [0, 0.2]) {
    const limpo = almofada([]);
    const limite = (y: number) => 120 + y * inclina;
    for (let y = 0; y < LH; y++) for (let x = 0; x < limite(y); x++) limpo.dados.set([14, 16, 24, 255], (y * LW + x) * 4);
    const orig = copia(limpo);
    for (let y = 180; y < 225; y++) for (let k = 0; k < 2; k++) orig.dados.set([30, 20, 18, 255], (y * LW + Math.round(limite(y)) + 7 + k) * 4);
    const p = copia(orig);
    const r = 10 / LH;
    const de = { x: (limite(176) + 8) / LW, y: 176 / LH };
    for (const q of [de, ...L.pontosDoTraco(de, { x: (limite(230) + 8) / LW, y: 230 / LH }, r, LW, LH)]) L.aplicarLimpeza(p, orig, L.novaLimpeza(p, q.x, q.y, r)!);
    for (let y = 182; y < 223; y++) for (const d of [5, 8, 12, 16]) {
      const x = Math.round(limite(y)) + d;
      assert.ok(Math.abs(verm(p, x, y) - verm(limpo, x, y)) <= 26, `inclina ${inclina}, ${x},${y}: ${verm(p, x, y)} x ${verm(limpo, x, y)}`);
    }
  }
});
ok("raio acompanha o zoom: 4x mais perto, círculo 4x menor na foto", () => {
  const palco = { w: 375, h: 480, margem: 12 };
  const em = (zoom: number, dedo = 12) => L.raioDoToque(dedo, G.saidaParaTela(FOTO, palco, { zoom, x: 0, y: 0 }).a, 1600);
  perto(em(1) / em(4), 4, 1e-9);
  perto(em(1, 24) / em(1), 2, 1e-9);
  perto(em(2) * 1600 * G.saidaParaTela(FOTO, palco, { zoom: 2, x: 0, y: 0 }).a, 12, 1e-9, "círculo da tela = área limpa");
  assert.equal(L.raioDoToque(0.001, 5, 1600), L.RAIO_TOQUE_MIN);
  assert.equal(L.raioDoToque(900, 0.1, 1600), L.RAIO_TOQUE_MAX);
});
ok("borracha devolve só o que foi limpo ali e não conta fora das limpezas", () => {
  const orig = almofada([[100, 100, 4], [200, 300, 4]]);
  const p = copia(orig);
  const a = L.novaLimpeza(p, ...fr(100, 100, 12))!;
  L.aplicarLimpeza(p, orig, a);
  const b = L.novaLimpeza(p, ...fr(200, 300, 12))!;
  L.aplicarLimpeza(p, orig, b);
  assert.ok(verm(p, 100, 100) > 180 && verm(p, 200, 300) > 180);
  const [x, y, r] = fr(100, 100, 22);
  assert.ok(L.tocaEmLimpeza([a, b], x, y, r, LW, LH));
  assert.ok(!L.tocaEmLimpeza([a, b], ...fr(20, 380, 12), LW, LH));
  L.aplicarLimpeza(p, orig, { x, y, r, de: null });
  for (let i = 88; i <= 112; i++) assert.equal(verm(p, i, 100), verm(orig, i, 100));
  assert.ok(verm(p, 200, 300) > 180, "a outra limpeza continua");
});
ok("desfazer e refazer: refazer a lista dá exatamente os mesmos pixels", () => {
  const orig = almofada([[100, 100, 4], [130, 110, 3], [200, 300, 4]]);
  const vivo = copia(orig);
  let h = H.novoHistorico({ estado: { limpezas: [] as readonly T.Limpeza[] }, mascara: null });
  const fotos = [copia(vivo)];
  for (const [x, y] of [[100, 100], [130, 110], [200, 300]]) {
    const l = L.novaLimpeza(vivo, ...fr(x, y, 12))!;
    L.aplicarLimpeza(vivo, orig, l);
    h = H.registrar(h, { estado: { limpezas: [...h.atual.estado.limpezas, l] }, mascara: null });
    fotos.push(copia(vivo));
  }
  const iguais = (n: number) => assert.ok(Buffer.from(L.refazerLimpezas(orig, h.atual.estado.limpezas).dados).equals(Buffer.from(fotos[n].dados)), `passo ${n}`);
  for (const n of [2, 1, 0]) {
    h = H.desfazer(h);
    iguais(n);
  }
  for (const n of [1, 2, 3]) {
    h = H.refazer(h);
    iguais(n);
  }
});
ok("a mesma limpeza funciona na foto em alta (2x)", () => {
  const p = almofada([[150, 200, 4]]);
  const l = L.novaLimpeza(p, ...fr(150, 200, 12))!;
  const alta = L.refazerLimpezas(almofada([[150, 200, 4]], 2), [l]);
  for (let y = 380; y < 420; y++) for (let x = 280; x < 320; x++) assert.ok(Math.abs(verm(alta, x, y) - tecido(x, y, 2)[0]) <= 14, `${x},${y}`);
});
ok("traço curto apaga um fio inteiro", () => {
  const orig = almofada([]);
  for (let y = 180; y < 220; y++) for (let x = 149; x < 151; x++) orig.dados.set([20, 15, 15, 255], (y * LW + x) * 4);
  const p = copia(orig);
  const [x, y0, r] = fr(150, 176, 9);
  for (const q of [{ x, y: y0 }, ...L.pontosDoTraco({ x, y: y0 }, { x, y: 226 / LH }, r, LW, LH)]) L.aplicarLimpeza(p, orig, L.novaLimpeza(p, q.x, q.y, r)!);
  for (let y = 180; y < 220; y++) assert.ok(verm(p, 150, y) > 185, `linha ${y}: ${verm(p, 150, y)}`);
  assert.equal(L.pontosDoTraco({ x: 0.5, y: 0.5 }, { x: 0.501, y: 0.5 }, r, LW, LH).length, 0);
});

console.log("▸ desfazer e refazer");
ok("desfaz, refaz e um passo novo apaga o refazer", () => {
  let h = H.novoHistorico({ estado: 0, mascara: null } as H.Passo<number>);
  for (const n of [1, 2, 3]) h = H.registrar(h, { estado: n, mascara: null });
  h = H.desfazer(H.desfazer(h));
  assert.equal(h.atual.estado, 1);
  assert.equal(H.refazer(h).atual.estado, 2);
  h = H.registrar(h, { estado: 9, mascara: null });
  assert.equal(h.futuro.length, 0);
  assert.equal(H.refazer(h), h);
});
ok("no máximo 20 passos e o teto de memória; máscara repetida conta uma vez", () => {
  let h = H.novoHistorico({ estado: 0, mascara: null } as H.Passo<number>);
  const uma = new Uint8Array(1000);
  for (let i = 1; i <= 50; i++) h = H.registrar(h, { estado: i, mascara: uma });
  assert.equal(h.passado.length, 20);
  assert.equal(H.bytesDoHistorico(h), 1000);
  for (let i = 0; i < 10; i++) h = H.registrar(h, { estado: i, mascara: new Uint8Array(1000) }, { bytes: 5000 });
  assert.ok(H.bytesDoHistorico(h) <= 5000);
  assert.ok(h.passado.length >= 1);
});

console.log("▸ máscara facial");
// Rosto sintético com as posições aproximadas da malha canônica (0 a 1, de frente).
function rostoFalso(girar = 0): M.Ponto[] {
  const pts: M.Ponto[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.55 }));
  const elipse = (ids: readonly number[], cx: number, cy: number, rx: number, ry: number, inicio: number, sentido: 1 | -1) =>
    ids.forEach((id, i) => {
      const t = inicio + (sentido * 2 * Math.PI * i) / ids.length;
      pts[id] = { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) };
    });
  elipse(R.OVAL, 0.5, 0.5, 0.3, 0.38, -Math.PI / 2, 1);
  elipse(R.OLHOS.dir, 0.38, 0.42, 0.06, 0.022, Math.PI, -1);
  elipse(R.OLHOS.esq, 0.62, 0.42, 0.06, 0.022, 0, 1);
  elipse(R.SOBRANCELHAS.dir, 0.38, 0.335, 0.075, 0.012, Math.PI, -1);
  elipse(R.SOBRANCELHAS.esq, 0.62, 0.335, 0.075, 0.012, 0, 1);
  elipse(R.NARINAS.dir, 0.47, 0.57, 0.018, 0.01, 0, 1);
  elipse(R.NARINAS.esq, 0.53, 0.57, 0.018, 0.01, 0, 1);
  elipse(R.LABIOS, 0.5, 0.69, 0.09, 0.035, Math.PI, -1);
  const [s, c] = [Math.sin(girar), Math.cos(girar)];
  return pts.map((p) => ({ x: 0.5 + (p.x - 0.5) * c - (p.y - 0.5) * s, y: 0.5 + (p.x - 0.5) * s + (p.y - 0.5) * c }));
}
const N = 512;
for (const [nome, ang] of [["de frente", 0], ["inclinado 35°", 0.61], ["deitado 90°", Math.PI / 2]] as const) {
  ok(`rosto ${nome}: olhos, cílios, sobrancelhas, narinas e lábios ficam fora; bochecha, testa e queixo dentro`, () => {
    const r = rostoFalso(ang);
    const res = R.mascaraDePele([r], N, N)!;
    const em = (x: number, y: number) => {
      const [s, c] = [Math.sin(ang), Math.cos(ang)];
      const px = 0.5 + (x - 0.5) * c - (y - 0.5) * s;
      const py = 0.5 + (x - 0.5) * s + (y - 0.5) * c;
      return res.mascara.dados[Math.floor(py * N) * N + Math.floor(px * N)];
    };
    for (const ids of [R.OLHOS.dir, R.OLHOS.esq, R.SOBRANCELHAS.dir, R.SOBRANCELHAS.esq, R.NARINAS.dir, R.NARINAS.esq, R.LABIOS])
      for (const i of ids) assert.ok(res.mascara.dados[Math.floor(r[i].y * N) * N + Math.floor(r[i].x * N)] <= 2, `ponto ${i}`);
    assert.ok(em(0.38, 0.385) <= 4, "cílios superiores");
    assert.ok(em(0.3, 0.405) <= 8, "cílios do canto externo");
    assert.ok(em(0.38, 0.452) <= 8, "cílios inferiores");
    for (const [x, y, onde] of [[0.33, 0.58, "bochecha"], [0.67, 0.58, "bochecha"], [0.5, 0.22, "testa"], [0.5, 0.82, "queixo"], [0.5, 0.48, "nariz"]] as const) assert.ok(em(x, y) > 235, `${onde}: ${em(x, y)}`);
    assert.equal(em(0.02, 0.98), 0);
  });
}
ok("a borda é gradual (sem degrau de recorte)", () => {
  const { mascara } = R.mascaraDePele([rostoFalso()], N, N)!;
  let maior = 0;
  for (let i = 1; i < mascara.dados.length; i++) if (i % N) maior = Math.max(maior, Math.abs(mascara.dados[i] - mascara.dados[i - 1]));
  assert.ok(maior < 70, `degrau ${maior}`);
});
ok("franja escura sai da máscara; pele continua", () => {
  const rgba = new Uint8ClampedArray(N * N * 4).fill(200);
  for (let y = 0; y < N * 0.24; y++) for (let x = 0; x < N; x++) rgba.fill(25, (y * N + x) * 4, (y * N + x) * 4 + 3);
  const { mascara } = R.mascaraDePele([rostoFalso()], N, N, rgba)!;
  assert.ok(mascara.dados[Math.floor(0.18 * N) * N + N / 2] < 10);
  assert.ok(mascara.dados[Math.floor(0.58 * N) * N + Math.floor(0.33 * N)] > 235);
});
ok("sem rosto, rosto minúsculo ou pontos faltando = null; raio acompanha o rosto", () => {
  assert.equal(R.mascaraDePele([], N, N), null);
  assert.equal(R.mascaraDePele([rostoFalso().slice(0, 100)], N, N), null);
  assert.equal(R.mascaraDePele([rostoFalso().map((p) => ({ x: p.x * 0.03, y: p.y * 0.03 }))], N, N), null);
  assert.ok(R.raioParaRosto(400, 1000) > R.raioParaRosto(250, 1000));
  assert.equal(R.raioParaRosto(5, 1000), T.RAIO_MIN);
});
const g = globalThis as Record<string, unknown>;
g.self ??= globalThis;
g.document ??= { createElement: () => ({}) };
const { FaceLandmarker } = await import("@mediapipe/tasks-vision");
ok("contornos iguais aos do pacote instalado", () => {
  const conj = (c: { start: number; end: number }[]) => new Set(c.flatMap((x) => [x.start, x.end]));
  assert.deepEqual(new Set<number>(R.OVAL), conj(FaceLandmarker.FACE_LANDMARKS_FACE_OVAL));
  for (const [nosso, oficial] of [[R.OLHOS.esq, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE], [R.OLHOS.dir, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE], [R.SOBRANCELHAS.esq, FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW], [R.SOBRANCELHAS.dir, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW]] as const)
    assert.deepEqual(new Set<number>(nosso), conj(oficial));
  const labios = conj(FaceLandmarker.FACE_LANDMARKS_LIPS);
  assert.ok(R.LABIOS.every((i) => labios.has(i)));
});


console.log("▸ Automático");
ok("motor do MediaPipe na mesma versão do package.json e usado só por import dinâmico", () => {
  assert.equal(JSON.parse(readFileSync("node_modules/@mediapipe/tasks-vision/package.json", "utf8")).version, A.VERSAO_MEDIAPIPE);
  assert.doesNotMatch(readFileSync("lib/photo-editor/auto-skin-mask.ts", "utf8"), /^import .*mediapipe/m);
});
ok("ponto achado na foto girada ou com respiro volta ao lugar certo", () => {
  const alvo = { x: 0.2, y: 0.7 };
  const c = { x: alvo.x - 0.5, y: alvo.y - 0.5 };
  for (const t of A.tentativas(90)) {
    const rad = (t.giro * Math.PI) / 180; // o mesmo giro do canvas
    const girado = { x: 0.5 + (c.x * Math.cos(rad) - c.y * Math.sin(rad)) * t.escala, y: 0.5 + (c.x * Math.sin(rad) + c.y * Math.cos(rad)) * t.escala };
    const v = A.paraFoto(girado, t);
    perto(v.x, alvo.x, 1e-9);
    perto(v.y, alvo.y, 1e-9);
  }
});
ok("começa pela posição da tela e cobre a cliente deitada dos quatro lados", () => {
  const t = A.tentativas(270);
  assert.deepEqual(t[0], { giro: 270, escala: 1 });
  assert.deepEqual(new Set(t.map((x) => x.giro)), new Set([0, 90, 180, 270]));
});

console.log(falhas ? `\n${falhas} falha(s)` : "\nEditor de fotos: tudo certo.");
process.exit(falhas ? 1 : 0);

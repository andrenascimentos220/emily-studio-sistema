// Matemática pura do enquadrador de fotos do Catálogo (lib/studio/enquadramento.ts).
// Retângulo de origem, limites de arraste sem borda vazia em qualquer zoom (1x–3x) e rotação
// (0/90/180/270), fotos retrato, paisagem e quadradas, e a transformação usada no canvas.
//
// Uso: node --no-warnings scripts/test-enquadramento.mjs
import "./_ts-alias.mjs";

const q = await import("../lib/studio/enquadramento.ts");
const A = 4 / 3; // proporção dos cartões da vitrine (aspect-[4/3])
let falhas = 0;
const check = (c, m) => {
  if (!c) falhas++;
  console.log(`  ${c ? "✔" : "✘"} ${m}`);
};
const perto = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));

// Ponto do espaço girado → ponto da foto original (o inverso do desenho no canvas).
function paraOriginal(X, Y, w, h, rot) {
  if (rot === 0) return [X, Y];
  if (rot === 90) return [Y, h - X];
  if (rot === 180) return [w - X, h - Y];
  return [w - Y, X];
}
// O que o canvas faz: translate(rw/2, rh/2) · rotate(rot) · drawImage(img, -w/2, -h/2).
function desenho(x0, y0, w, h, rot) {
  const { rw, rh } = q.dimsGiradas(w, h, rot);
  const t = (rot * Math.PI) / 180;
  const [x, y] = [x0 - w / 2, y0 - h / 2];
  return [x * Math.cos(t) - y * Math.sin(t) + rw / 2, x * Math.sin(t) + y * Math.cos(t) + rh / 2];
}

const fotos = [
  ["retrato 3000×4000", 3000, 4000],
  ["paisagem 4000×3000", 4000, 3000],
  ["quadrada 2000×2000", 2000, 2000],
  ["panorâmica 5000×1500", 5000, 1500],
  ["muito alta 1080×2400", 1080, 2400],
];
const rots = [0, 90, 180, 270];
const zooms = [1, 1.3, 1.75, 2.2, 2.5, 3];
const arrastes = [[0, 0], [99999, 0], [-99999, 0], [0, 99999], [0, -99999], [99999, -99999], [-321, 457]];

console.log("▸ retângulo de origem sempre dentro da foto, na proporção da vitrine");
for (const [nome, w, h] of fotos) {
  let ok = true;
  let detalhe = "";
  for (const rot of rots) {
    for (const z of zooms) {
      for (const [dx, dy] of arrastes) {
        let e = q.comZoom(q.enquadreInicial(w, h, A, rot), z, A);
        e = q.arrastar(e, dx, dy, 360, A);
        const r = q.retanguloOrigem(e, A);
        const { rw, rh } = q.dimsGiradas(w, h, rot);
        const dentro = r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= rw + 1e-6 && r.y + r.h <= rh + 1e-6;
        const proporcao = perto(r.w / r.h, A);
        // Zoom 1 = maior retângulo possível (encosta em 2 lados opostos da foto).
        const cheio = z !== 1 || perto(r.w, rw) || perto(r.h, rh);
        const zoomCerto = perto(q.areaVisivel(w, h, rot, A, 1).vw / r.w, z);
        // Cantos voltam para dentro da foto ORIGINAL (o que o canvas recorta existe de verdade).
        const cantos = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].every(([X, Y]) => {
          const [x0, y0] = paraOriginal(X, Y, w, h, rot);
          return x0 >= -1e-6 && y0 >= -1e-6 && x0 <= w + 1e-6 && y0 <= h + 1e-6;
        });
        if (!(dentro && proporcao && cheio && zoomCerto && cantos)) {
          ok = false;
          detalhe = `rot ${rot} zoom ${z} arraste ${dx},${dy}: ${JSON.stringify(r)}`;
        }
      }
    }
  }
  check(ok, `${nome}: 4 rotações × zoom 1–3x × arrastes extremos sem borda vazia${detalhe ? ` — ${detalhe}` : ""}`);
}

console.log("▸ controles");
{
  const e0 = q.enquadreInicial(3000, 4000, A);
  check(perto(e0.cx, 1500) && perto(e0.cy, 2000) && e0.zoom === 1, "Centralizar: zoom 1 e centro da foto");
  check(q.comZoom(e0, 9, A).zoom === q.ZOOM_MAX && q.comZoom(e0, 0.2, A).zoom === q.ZOOM_MIN && q.comZoom(e0, Number.NaN, A).zoom === 1, "zoom limitado a 1x–3x (valores inválidos voltam para 1x)");
  const r0 = q.retanguloOrigem(e0, A);
  const z2 = q.retanguloOrigem(q.comZoom(e0, 2, A), A);
  check(perto(z2.w, r0.w / 2) && perto(z2.x + z2.w / 2, r0.x + r0.w / 2) && perto(z2.y + z2.h / 2, r0.y + r0.h / 2), "zoom 2x mostra metade da largura, mantendo o mesmo centro");
  const d = q.arrastar(q.comZoom(e0, 2, A), 100, 0, 400, A);
  check(d.cx < q.comZoom(e0, 2, A).cx, "arrastar para a direita mostra mais do lado esquerdo da foto (a foto acompanha o dedo)");
  let g = e0;
  for (let i = 0; i < 4; i++) g = q.girar90(g, A);
  check(g.rot === 0 && perto(g.cx, e0.cx) && perto(g.cy, e0.cy), "4 × Girar 90° volta à foto original");
  const g1 = q.girar90(e0, A);
  check(g1.rot === 90 && perto(q.retanguloOrigem(g1, A).w / q.retanguloOrigem(g1, A).h, A), "Girar 90° troca retrato ↔ paisagem e mantém a moldura 4:3");
}

console.log("▸ transformação do canvas = espaço girado");
{
  let ok = true;
  for (const [, w, h] of fotos) {
    for (const rot of rots) {
      for (const [x0, y0] of [[0, 0], [w, 0], [0, h], [w, h], [w * 0.3, h * 0.7]]) {
        const [X, Y] = desenho(x0, y0, w, h, rot);
        const [bx, by] = paraOriginal(X, Y, w, h, rot);
        if (!perto(bx, x0, 1e-6) || !perto(by, y0, 1e-6)) ok = false;
      }
    }
  }
  const t = q.transformacaoDeSaida(q.enquadreInicial(4000, 3000, A), A, 1200);
  check(ok && t.outH === 900 && perto(t.escala * q.retanguloOrigem(q.enquadreInicial(4000, 3000, A), A).w, 1200),
    "drawImage girado (0/90/180/270°) cai exatamente no espaço usado no recorte; saída 1200×900");
}


console.log("▸ arraste horizontal (esquerda ↔ direita)");
{
  const moveX = (e, dx) => q.arrastar(e, dx, 0, 400, A).cx - e.cx;
  // Paisagem mais larga que 4:3 no 1x: anda para os dois lados.
  const pano = q.enquadreInicial(1920, 1080, A);
  check(moveX(pano, 120) < 0 && moveX(pano, -120) > 0 && q.folgaDeArraste(pano, A).x, "paisagem 16:9 em 1x: arrastar → e ← move a foto (folga horizontal)");
  // Paisagem exatamente 4:3 no 1x: encosta nas 4 bordas; com zoom passa a andar.
  const exata = q.enquadreInicial(4000, 3000, A);
  const exataZ = q.comZoom(exata, 1.5, A);
  check(!q.folgaDeArraste(exata, A).x && moveX(exata, 120) === 0 && moveX(exataZ, 120) < 0 && moveX(exataZ, -120) > 0,
    "paisagem 4:3 em 1x já encosta nos lados (dica de zoom); em 1.5x anda → e ←");
  // Retrato no 1x: sem folga lateral (mostra a dica); com 1.5x e 2x anda para os dois lados.
  const ret = q.enquadreInicial(3000, 4000, A);
  check(!q.folgaDeArraste(ret, A).x && q.folgaDeArraste(ret, A).y, "retrato em 1x: só anda para cima/baixo → dica \"Aumente um pouco o zoom para mover para os lados\"");
  for (const z of [1.5, 2, 3]) {
    const e = q.comZoom(ret, z, A);
    check(moveX(e, 150) < 0 && moveX(e, -150) > 0 && q.folgaDeArraste(e, A).x, `retrato com zoom ${z}x: arraste horizontal positivo e negativo funciona`);
  }
  // Fotos giradas 90° e 270°: o arraste segue a TELA (direita = foto vai para a direita).
  for (const rot of [90, 270]) {
    let e = q.enquadreInicial(3000, 4000, A); // girada vira paisagem 4000×3000 (4:3)
    for (let i = 0; i < rot / 90; i++) e = q.girar90(e, A);
    e = q.comZoom(e, 1.6, A);
    const r0 = q.retanguloOrigem(e, A);
    const dir = q.retanguloOrigem(q.arrastar(e, 200, 0, 400, A), A);
    const esq = q.retanguloOrigem(q.arrastar(e, -200, 0, 400, A), A);
    check(e.rot === rot && dir.x < r0.x && esq.x > r0.x && perto(dir.y, r0.y) && perto(esq.y, r0.y),
      `foto girada ${rot}° com zoom: arraste horizontal move só na horizontal, nos dois sentidos`);
  }
  // Arraste horizontal extremo nunca cria borda vazia (qualquer zoom até 3x).
  let ok = true;
  for (const [w, h] of [[1920, 1080], [3000, 4000], [4000, 3000]]) {
    for (const z of [1, 1.5, 2, 3]) {
      for (const dx of [-99999, 99999]) {
        const r = q.retanguloOrigem(q.arrastar(q.comZoom(q.enquadreInicial(w, h, A), z, A), dx, 0, 400, A), A);
        const { rw } = q.dimsGiradas(w, h, 0);
        if (r.x < -1e-6 || r.x + r.w > rw + 1e-6) ok = false;
      }
    }
  }
  check(ok && q.ZOOM_MAX === 3, "arraste horizontal extremo (← e →) sem borda vazia em zoom 1x–3x");
}

console.log(falhas ? `✘ ${falhas} falha(s)` : "✔ enquadramento OK");
process.exit(falhas ? 1 : 0);

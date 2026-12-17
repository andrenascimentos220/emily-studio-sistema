import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { VitrinePublica } from "@/components/vitrine/vitrine-publica";
import { getVitrine } from "@/lib/data/public/vitrine";
import { carregarFotosEstudio } from "@/lib/data/studio-photos";

// Prévia de QA da landing (SÓ em desenvolvimento): a vitrine real com textos de EXEMPLO na seção
// "Me conheça", nos diferenciais e na FAQ e as 2 fotos RECORTADAS (sem fundo) da marca (topo e
// "Sobre"), para revisar o visual sem gravar nada na marca real.
// Em produção, 404.

export const metadata: Metadata = { title: "Prévia de QA da vitrine", robots: { index: false, follow: false } };

const EXEMPLO = {
  frase: "Realce o seu olhar com *naturalidade*",
  historia:
    "Texto de exemplo para a revisão visual: aqui entra a trajetória da profissional — como começou, a especialidade em cílios e sobrancelhas e o que ensina nas formações.\nCada atendimento é individual, com hora marcada e cuidado do começo ao fim.",
  diferenciais: ["Atendimento individual e com hora marcada", "Materiais de qualidade e biossegurança", "Resultado natural e personalizado"],
  tituloSobre: "Conheça sua *Lash*",
  destaqueExperiencia: "5+ anos de experiência",
  fotoSobre: "",
  subtituloTopo: "",
  depoimento: "Frase de exemplo: cada olhar que eu realço é uma história de autoestima.",
  faq: [
    { pergunta: "Como faço para agendar?", resposta: "Escolha o procedimento aqui na vitrine, toque em Agendar e escolha o dia e o horário livres. A confirmação sai na hora." },
    { pergunta: "Posso remarcar ou cancelar?", resposta: "Pode sim: fale com o estúdio pelo WhatsApp com antecedência para escolher outro horário." },
    { pergunta: "Quanto tempo dura a manutenção?", resposta: "Resposta de exemplo para a revisão visual." },
  ],
};

export default function PreviaQa({ searchParams }: PageProps<"/studio/previa-qa">) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({ searchParams }: Pick<PageProps<"/studio/previa-qa">, "searchParams">) {
  await connection();
  const v = await getVitrine();
  if (!v) notFound();
  // Composição completa com as 2 fotos RECORTADAS reais da marca (só leitura): a do topo (a da
  // vitrine, se já for recortada; senão a 1ª recortada) e OUTRA recortada no bloco "Sobre".
  // ?hero=real: mantém no topo a foto da vitrine como está.
  const recortadas = (await carregarFotosEstudio(v.brandId).catch(() => [])).filter((x) => x.semFundo);
  const { hero: modo } = await searchParams;
  const topo = v.fotoRecortada || modo === "real" ? null : recortadas[0]?.url;
  const fotoTopo = topo ?? v.foto;
  const fotoSobre = recortadas.find((x) => x.url !== fotoTopo)?.url ?? "";
  return <VitrinePublica v={{ ...v, ...(topo ? { foto: topo, fotoRecortada: true } : {}), landing: { ...EXEMPLO, fotoSobre } }} />;
}

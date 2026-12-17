import type { NicheCategory } from "@/lib/images/niche-photos";

// Rótulos, descrição curta e serviços sugeridos dos 5 nichos do produto (painel e prompts).

export const NICHE_INFO: Record<NicheCategory, { nome: string; descricao: string; servicos: string[] }> = {
  estetica_facial: {
    nome: "Estética",
    descricao: "Facial, corporal e procedimentos",
    servicos: ["Limpeza de pele", "Peeling", "Microagulhamento", "Drenagem linfática", "Massagem modeladora", "Depilação"],
  },
  beleza_cilios_maquiagem: {
    nome: "Cílios e Sobrancelhas",
    descricao: "Extensão, lash lifting, design e henna",
    servicos: ["Extensão de cílios", "Lash lifting", "Design de sobrancelhas", "Henna", "Brow lamination"],
  },
  unhas_manicure: {
    nome: "Unhas / Nail Designer",
    descricao: "Manicure, gel e nail art",
    servicos: ["Manicure", "Pedicure", "Alongamento em gel", "Esmaltação em gel", "Nail art"],
  },
  cabeleireiro_salao: {
    nome: "Salão de Beleza",
    descricao: "Corte, cor e tratamentos",
    servicos: ["Corte feminino", "Coloração", "Mechas", "Escova", "Hidratação"],
  },
  barbearia: {
    nome: "Barbearia",
    descricao: "Corte, barba e acabamento",
    servicos: ["Corte masculino", "Barba", "Pigmentação", "Sobrancelha masculina"],
  },
};

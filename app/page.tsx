import { redirect } from "next/navigation";

// A raiz abre o painel (o proxy manda para o login quem não estiver logado).
// A vitrine pública fica em /studio.
export default function Home(): never {
  redirect("/dashboard");
}

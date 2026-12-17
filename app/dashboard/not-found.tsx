import { TelaAviso } from "@/components/studio/tela-aviso";

export default function NaoEncontradoNoPainel() {
  return <TelaAviso titulo="Não encontramos este registro" texto="Ele pode ter sido removido, ou o link está incompleto." destino={{ href: "/dashboard", rotulo: "Ir para o resumo" }} />;
}

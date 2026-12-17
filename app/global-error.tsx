"use client";

// Último recurso: substitui o layout raiz, então não tem acesso ao CSS nem às fontes do projeto.
export default function ErroGlobal({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, background: "#1b1d20", color: "#f7f2ef", fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
        <title>Algo deu errado</title>
        <main>
          <h1 style={{ fontSize: 28, margin: "0 0 12px" }}>Algo deu errado</h1>
          <p style={{ margin: "0 0 24px", opacity: 0.8 }}>Confira sua internet e tente de novo.</p>
          <button type="button" onClick={() => retry()} style={{ minHeight: 44, padding: "0 24px", borderRadius: 999, border: 0, background: "#f7f2ef", color: "#1b1d20", fontSize: 16, fontWeight: 600 }}>
            Tentar de novo
          </button>
        </main>
      </body>
    </html>
  );
}

/* Service worker do painel: só avisos push (sem cache offline, sem interceptar requisições).
   Funciona no Android (Chrome) e no iPhone com o app adicionado à Tela de Início (iOS 16.4+). */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let dados = {};
  try {
    dados = event.data ? event.data.json() : {};
  } catch {
    dados = { body: event.data ? event.data.text() : "" };
  }
  const titulo = dados.title || "Novo aviso do estúdio";
  // O iOS exige que todo push mostre uma notificação: sempre chama showNotification.
  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: dados.body || "Abra o painel para ver.",
      tag: dados.tag || undefined,
      renotify: Boolean(dados.tag),
      icon: "/app-icon?s=192",
      badge: "/app-icon?s=192",
      lang: "pt-BR",
      data: { url: typeof dados.url === "string" && dados.url.startsWith("/dashboard") ? dados.url : "/dashboard" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = new URL(event.notification.data?.url || "/dashboard", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const abertas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Reaproveita uma janela do painel já aberta (foca e navega); senão abre uma nova.
      const painel = abertas.find((c) => new URL(c.url).pathname.startsWith("/dashboard")) || abertas[0];
      if (painel) {
        await painel.focus();
        if ("navigate" in painel && painel.url !== destino) await painel.navigate(destino).catch(() => {});
        return;
      }
      await self.clients.openWindow(destino);
    })(),
  );
});

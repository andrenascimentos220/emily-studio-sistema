// Peças de página do painel do estúdio (servidor e cliente).
import { cn } from "@/lib/utils";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex flex-col gap-2">
        <span className="text-[11px] font-medium uppercase tracking-[0.35em] text-primary">{eyebrow}</span>
        <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: React.ReactNode;
  tone?: "default" | "positive" | "negative" | "highlight";
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-2xl border bg-card p-5",
        tone === "highlight" && "border-primary/40 bg-gradient-to-br from-primary/15 to-card",
      )}
    >
      <span className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] text-muted-foreground [&_svg]:size-4">
        {icon}
        {label}
      </span>
      <span
        className={cn(
          "font-heading text-2xl font-semibold tabular-nums",
          tone === "positive" && "text-emerald-300",
          tone === "negative" && "text-rose-300",
        )}
      >
        {value}
      </span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: React.ReactNode; title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary [&_svg]:size-5">{icon}</div>
      <div className="flex flex-col gap-1">
        <p className="font-heading text-lg font-semibold">{title}</p>
        <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function Panel({ title, icon, action, children, className }: { title: string; icon?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-2xl border bg-card p-5", className)}>
      <header className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-heading text-lg font-semibold [&_svg]:size-4 [&_svg]:text-primary">
          {icon}
          {title}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Badge({ children, tone = "default" }: { children: React.ReactNode; tone?: "default" | "primary" | "success" | "warning" | "danger" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium [&_svg]:size-3",
        tone === "primary" && "border-primary/30 bg-primary/10 text-primary",
        tone === "success" && "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
        tone === "warning" && "border-amber-400/30 bg-amber-400/10 text-amber-300",
        tone === "danger" && "border-rose-400/30 bg-rose-400/10 text-rose-300",
      )}
    >
      {children}
    </span>
  );
}

export function PageSkeleton({ linhas = 4 }: { linhas?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Carregando">
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted" />
      ))}
    </div>
  );
}

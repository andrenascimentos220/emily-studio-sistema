import { TriangleAlert } from "lucide-react";

export function FormError({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return (
    <p role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
      <TriangleAlert className="size-4 shrink-0" /> {msg}
    </p>
  );
}

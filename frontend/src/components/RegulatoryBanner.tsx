"use client";

import { ShieldAlert } from "lucide-react";

export function RegulatoryBanner() {
  return (
    <div
      role="status"
      className="w-full bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs sm:text-sm text-amber-950 flex items-center justify-center gap-2"
    >
      <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
      <p className="text-center font-medium">
        Protótipo de apoio à decisão clínica com dados sintéticos. Não substitui avaliação profissional e não realiza
        diagnóstico autônomo.
      </p>
    </div>
  );
}

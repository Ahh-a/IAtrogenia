import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Conecta APS — Telemedicina + IA na Atenção Primária",
  description:
    "Protótipo de apoio à decisão clínica e organização da jornada de pacientes crônicos na Atenção Primária à Saúde (dados sintéticos).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased min-h-screen bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}

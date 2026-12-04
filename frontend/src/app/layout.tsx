import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

// A fonte é baixada no build e servida pelo próprio app (funciona sem internet depois).
const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AcolheZap — Cuidado pelo WhatsApp na Atenção Primária",
  description:
    "Protótipo de apoio à decisão clínica e organização da jornada de pacientes crônicos na Atenção Primária à Saúde (dados sintéticos).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={plex.variable}>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}

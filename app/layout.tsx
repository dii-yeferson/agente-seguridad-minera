import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Agente de Seguridad Minera · Priorización de inspecciones",
  description: "Agente de IA que prioriza inspecciones de seguridad en unidades mineras con datos MSHA.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full font-sans">
        <div className="fondo" aria-hidden />
        {children}
      </body>
    </html>
  );
}

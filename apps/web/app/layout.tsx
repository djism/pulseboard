import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "PulseBoard",
  description: "Real-time AI agent monitoring dashboard",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <header
          className="h-14 flex items-center px-6 shrink-0"
          style={{ backgroundColor: "#0f172a" }}
        >
          <span className="text-white font-bold text-lg tracking-tight">
            PulseBoard
          </span>
          <span className="ml-auto text-slate-400 text-sm">
            Real-time AI Monitoring
          </span>
        </header>
        <main className="min-h-[calc(100vh-3.5rem)]">{children}</main>
      </body>
    </html>
  );
}

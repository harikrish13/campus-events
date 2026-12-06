import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

// shadcn's theme (globals.css) reads --font-sans; Geist provides it.
const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CampusPulse",
  description: "Campus events for verified university students.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* Decorative backdrop (P029): static gradient + drifting aurora + grain, CSS only.
            Aurora is hidden on form pages ([data-static-bg]) and frozen for reduced motion. */}
        <div aria-hidden="true" className="app-backdrop">
          <span className="aurora aurora-1" />
          <span className="aurora aurora-2" />
          <span className="aurora aurora-3" />
        </div>
        {children}
        {/* ui-design §6: independent identity, no university logos or seals. */}
        <footer className="border-t bg-background/80 px-4 py-4 text-center text-xs text-muted-foreground">
          CampusPulse is a student project and is not affiliated with or endorsed by UNC Charlotte.
        </footer>
      </body>
    </html>
  );
}

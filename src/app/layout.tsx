import type { Metadata } from "next";
import { Inter, Sora } from "next/font/google";
import "./globals.css";

// Sora for headings, Inter for body copy (design/DESIGN.md).
const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
  display: "swap",
  fallback: ["sans-serif"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
  fallback: ["sans-serif"],
});

export const metadata: Metadata = {
  title: "Exam Arena",
  description:
    "Sharpen your knowledge, practise under pressure and see what you can achieve.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${sora.variable} ${inter.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col font-inter text-body-md text-on-surface">
        {children}
      </body>
    </html>
  );
}

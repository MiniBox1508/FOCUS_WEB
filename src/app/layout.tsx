import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { SoundProvider } from "@/components/SoundProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "FocusApp — Tập trung, Thư giãn & Vòng quay",
  description:
    "Ứng dụng đếm ngược thời gian tập trung/thư giãn, bộ 2 vòng quay ngẫu nhiên và thống kê phiên theo ngày, tuần, tháng, năm.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-screen antialiased">
        <SoundProvider>
          <Navbar />
          <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
        </SoundProvider>
      </body>
    </html>
  );
}

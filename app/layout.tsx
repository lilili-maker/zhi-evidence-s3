import type { Metadata, Viewport } from "next";
import { SiteHeader } from "@/components/layout/site-header";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ZhiEvidence 知证｜研究工作台", template: "%s｜ZhiEvidence 知证" },
  description: "用公开资料查证一个问题，沿着结论找到出处。",
  openGraph: { title: "ZhiEvidence 知证", description: "从问题到证据", locale: "zh_CN", type: "website" },
  other: { "page-type": "software", "site-kind": "software" },
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" data-type="software">
      <body>
        <a className="skip-link" href="#main-content">跳到主要内容</a>
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}

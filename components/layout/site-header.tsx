"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { demoJobId } from "@/lib/demo-data";
import { jobHref } from "@/lib/research-view";

export function SiteHeader() {
  const pathname = usePathname();
  const exampleReport = jobHref("report", demoJobId);
  return (
    <header className="site-header">
      <div className="site-width wrap header-inner">
        <Link className="brand" href="/" aria-label="ZhiEvidence 知证首页">
          <span className="brand-word">知证</span>
          <span className="brand-en">ZhiEvidence</span>
        </Link>
        <nav aria-label="主导航" className="header-nav">
          <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>工作台</Link>
          <Link href="/#atlas">证据图谱</Link>
          <Link href={exampleReport} aria-current={pathname === exampleReport ? "page" : undefined}>示例报告</Link>
        </nav>
      </div>
    </header>
  );
}

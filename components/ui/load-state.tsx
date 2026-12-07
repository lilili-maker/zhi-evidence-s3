import Link from "next/link";
import { CircleAlert, LoaderCircle, RotateCw } from "lucide-react";

export function LoadingState() {
  return <div className="state-card" role="status"><LoaderCircle className="loading-icon" size={23} />正在读取研究任务…</div>;
}

export function ErrorState({ title, message, retry, homeLabel = "返回研究工作台" }: {
  title: string; message: string; retry?: () => void; homeLabel?: string;
}) {
  return (
    <section className="state-card state-error" role="alert">
      <CircleAlert size={26} aria-hidden="true" />
      <h2>{title}</h2>
      <p>{message}</p>
      <div className="button-row">
        {retry && <button className="button button-primary" onClick={retry}><RotateCw size={16} />重新读取</button>}
        <Link href="/" className="button button-secondary">{homeLabel}</Link>
      </div>
    </section>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { clampResearchQuestion, createResearchJob } from "@/lib/research-api";
import { jobHref } from "@/lib/research-view";
import { saveResearchHistory } from "@/lib/storage";

export function ResearchComposer() {
  const router = useRouter();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const requestPending = useRef(false);
  const composing = useRef(false);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestPending.current) return;
    const text = clampResearchQuestion(question).trim();
    if (text !== question) setQuestion(text);
    if (!text) {
      setError("请先输入一个研究问题。");
      textarea.current?.focus();
      return;
    }
    requestPending.current = true;
    setPending(true);
    setError("");
    try {
      const job = await createResearchJob(text);
      saveResearchHistory({ ...job, question: text, createdAt: new Date().toISOString() });
      router.push(jobHref("research", job.jobId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法创建研究，请重试。");
      requestPending.current = false;
      setPending(false);
    }
  }

  return (
    <div className="composer-wrap" data-enter>
      <form className="composer" onSubmit={submit} aria-busy={pending}>
        <label className="sr-only" htmlFor="research-question">研究问题</label>
        <textarea
          ref={textarea}
          id="research-question"
          value={question}
          rows={3}
          placeholder="输入想查证的问题"
          aria-describedby={error ? "composer-error question-limit" : "question-limit"}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={(event) => {
            composing.current = false;
            setQuestion(clampResearchQuestion(event.currentTarget.value));
          }}
          onChange={(event) => {
            const next = composing.current ? event.target.value : clampResearchQuestion(event.target.value);
            setQuestion(next);
            setError("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          disabled={pending}
        />
        <div className="composer-actions">
          <span className="question-count" id="question-limit" aria-label={`${question.trim().length} 字，最多 1000 字`}>{question.trim().length} / 1000</span>
          <button className="button button-primary" type="submit" disabled={pending}>
            {pending && <LoaderCircle size={17} className="loading-icon" />}
            {pending ? "正在创建…" : "开始研究"}
          </button>
        </div>
        {error && <p className="composer-error" id="composer-error" role="alert"><CircleAlert size={16} />{error}</p>}
      </form>
    </div>
  );
}

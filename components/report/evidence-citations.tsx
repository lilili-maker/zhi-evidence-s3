import { ArrowUpRight } from "lucide-react";

export function EvidenceCitation({ id, number }: { id: string; number: number }) {
  return <a href={`#evidence-${encodeURIComponent(id)}`} className="text-link">证据 {number}<ArrowUpRight size={14} aria-hidden="true" /></a>;
}

export function EvidenceCitations({ ids, numbers, label }: { ids: string[]; numbers: Map<string, number>; label?: string }) {
  const citations = [...new Set(ids)].flatMap((id) => {
    const number = numbers.get(id);
    return number === undefined ? [] : <EvidenceCitation key={id} id={id} number={number} />;
  });
  return citations.length > 0 ? <div className="citation-links" role={label ? "group" : undefined} aria-label={label}>{label && <strong>{label}</strong>}{citations}</div> : null;
}

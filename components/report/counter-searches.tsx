import { ScanSearch } from "lucide-react";
import { EvidenceCitation } from "@/components/report/evidence-citations";
import { stanceLabels } from "@/lib/research-view";
import type { Claim, CounterSearchRecord, EvidenceRelation } from "@/types/research";

export function CounterSearches({ records, claims, byClaim, evidenceNumbers, mock }: {
  records: CounterSearchRecord[];
  claims: Map<string, Claim>;
  byClaim: Map<string, EvidenceRelation[]>;
  evidenceNumbers: Map<string, number>;
  mock: boolean;
}) {
  return (
    <section className="report-section" id="counter-search" aria-labelledby="counter-search-title">
      <h2 id="counter-search-title"><ScanSearch size={22} />主动反证检索</h2>
      <div className="report-panel">
        {mock && <p className="mock-source">演示模式。此区域的搜索记录仅供模拟演示。</p>}
        {records.length === 0 && <p className="subtle">尚未记录反向检索。</p>}
        {records.map((record, index) => {
          const evidenceIds = [...new Set(record.evidenceIds)];
          const relations = byClaim.get(record.claimId) ?? [];
          return (
            <article className="counter-search-record" key={index}>
              <h3>被检验的观点</h3>
              <p>{claims.get(record.claimId)?.text}</p>
              <p className="counter-query"><strong>{mock ? "模拟搜索关键词" : "搜索关键词"}</strong><span>{record.query}</span></p>
              <p className="counter-meta"><span>{record.platform === "zhihu" ? "知乎" : "公开互联网"}</span><span>{evidenceIds.length} 条关联证据</span></p>
              {evidenceIds.length === 0 ? (
                <p>这条记录没有可引用的匹配证据。空的证据列表不是反面证据，也不能据此判断原观点是否成立。</p>
              ) : (
                <ul className="citation-links counter-citations" aria-label="本次检索的关联证据">
                  {evidenceIds.map((id) => {
                    const number = evidenceNumbers.get(id);
                    const stances = new Set(relations.filter((relation) => relation.evidenceId === id).map(({ stance }) => stance));
                    return number === undefined ? null : (
                      <li key={id}>
                        <EvidenceCitation id={id} number={number} />
                        {stances.size === 0 && <span className="small-tag">关系未标注</span>}
                        {[...stances].map((stance) => <span className={`tone-tag tone-${stance}`} key={stance}>{stanceLabels[stance]}</span>)}
                      </li>
                    );
                  })}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

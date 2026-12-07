import type { Platform } from "../research/internal";
import { fetchJson, ResearchFailure } from "../utils/errors";
import { object, text } from "../utils/validation";
import type { SearchHit, SearchProvider } from "./contracts";

const endpoints = {
  zhihu: "https://developer.zhihu.com/api/v1/content/zhihu_search",
  web: "https://developer.zhihu.com/api/v1/content/global_search",
};

function plainText(value: unknown, max: number) {
  return text(value, max * 2).replace(/<\/?em>/gi, "").slice(0, max);
}

export class ZhihuSearchProvider implements SearchProvider {
  readonly platform: Platform = "zhihu";

  constructor(
    private readonly secret: string | undefined,
    private readonly request: typeof fetch = fetch,
  ) {}

  async search(query: string): Promise<SearchHit[]> {
    const channel = this.platform === "zhihu" ? "知乎站内搜索" : "全网搜索";
    if (!this.secret) throw new ResearchFailure("PROVIDER_UNAVAILABLE", channel + "未配置 Access Secret。");
    const url = new URL(endpoints[this.platform]);
    url.search = new URLSearchParams({ Query: query, Count: "3" }).toString();
    const body = object(await fetchJson(this.request, url, {
      headers: {
        Authorization: "Bearer " + this.secret,
        "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
        "Content-Type": "application/json",
      },
    }, channel, 12_000));
    if (body.Code === 30001) throw new ResearchFailure("RATE_LIMITED", channel + "达到频率上限。");
    const items = object(body.Data).Items;
    if (body.Code !== 0 || !Array.isArray(items)) {
      throw new ResearchFailure("PROVIDER_UNAVAILABLE", channel + "认证失败或响应结构无效。");
    }
    return items.flatMap((value) => {
      const item = object(value);
      const title = plainText(item.Title, 350);
      const url = text(item.Url, 4096);
      if (!title || !url) return [];
      const editDate = typeof item.EditTime === "number" ? new Date(item.EditTime * 1000) : null;
      return [{
        title, url,
        summary: plainText(item.ContentText, 1800),
        author: text(item.AuthorName, 200) || undefined,
        ...(editDate && Number.isFinite(+editDate) && +editDate > 0 ? {
          sourceDate: editDate.toISOString(),
          sourceDateKind: this.platform === "web" ? "edited" as const : "published_or_edited" as const,
        } : {}),
      }];
    });
  }
}

export class WebSearchProvider extends ZhihuSearchProvider {
  override readonly platform = "web";
}

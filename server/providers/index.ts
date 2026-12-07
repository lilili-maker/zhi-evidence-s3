import { ResearchFailure } from "../utils/errors";
import type { ResearchProviders } from "./contracts";
import { DeepSeekProvider } from "./deepseek";
import { MockProvider, MockSearchProvider } from "./mock-provider";
import { WebSearchProvider, ZhihuSearchProvider } from "./zhihu-search";

export function getResearchProviders(env: Readonly<Record<string, string | undefined>> = process.env): ResearchProviders {
  const mode = env.RESEARCH_MODE?.trim() || "live";
  if (mode === "mock") {
    return { mode, search: [new MockSearchProvider("zhihu"), new MockSearchProvider("web")], model: new MockProvider() };
  }
  if (mode !== "live") throw new ResearchFailure("PROVIDER_UNAVAILABLE", "RESEARCH_MODE 必须为 mock 或 live。");
  const key = env.DEEPSEEK_API_KEY?.trim();
  const sharedSecret = env.ZHIHU_ACCESS_SECRET?.trim() || env.ZHIHU_API_TOKEN?.trim();
  const zhihuSecret = env.ZHIHU_SEARCH_ACCESS_SECRET?.trim() || sharedSecret;
  const webSecret = env.WEB_SEARCH_ACCESS_SECRET?.trim() || sharedSecret;
  if (!key) throw new ResearchFailure("PROVIDER_UNAVAILABLE", "Live 模式需要 DEEPSEEK_API_KEY。");
  if (!zhihuSecret && !webSecret) {
    throw new ResearchFailure("PROVIDER_UNAVAILABLE", "Live 模式需要至少一个知乎开放平台搜索渠道的 Access Secret。");
  }
  return {
    mode,
    search: [new ZhihuSearchProvider(zhihuSecret), new WebSearchProvider(webSecret)],
    model: new DeepSeekProvider(key, env.DEEPSEEK_BASE_URL?.trim() || undefined, env.DEEPSEEK_MODEL?.trim() || undefined),
  };
}

import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkSourceLinks } from "../../scripts/acceptance/sources.mjs";

const { lookup, request } = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup }));
vi.mock("node:https", () => ({ request }));

beforeEach(() => {
  lookup.mockReset();
  request.mockReset();
});

function respond(statusCode: number, headers: Record<string, string> = {}) {
  request.mockImplementation((_url, _options, callback) => ({
    on: vi.fn(), end: () => callback({ statusCode, headers, destroy: vi.fn() }),
  }));
}

describe("来源链接探测", () => {
  it("合并同地址并把连接固定在已校验的公网 IP", async () => {
    lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    respond(200);
    const results = await checkSourceLinks([
      { id: "first", url: "https://example.com/article#top" }, { id: "second", url: "https://example.com/article" },
    ]);
    expect(results).toEqual({ status: "passed", checks: [{ sourceIds: ["first", "second"], status: "passed", httpStatus: 200 }] });
    expect(request).toHaveBeenCalledOnce();
    const [, options] = request.mock.calls[0];
    const useAddress = vi.fn();
    options.lookup("example.com", {}, useAddress);
    expect(useAddress).toHaveBeenCalledWith(null, "93.184.216.34", 4);
  });

  it("重定向重新检查目标，并保留非公网或限流的未核查状态", async () => {
    lookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }])
      .mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]);
    respond(302, { location: "https://local.example/" });
    const source = { id: "first", url: "https://example.com/article" };
    await expect(checkSourceLinks([source])).resolves.toMatchObject({ status: "not_verified", checks: [{ reason: "non_public_resolution" }] });
    expect(request).toHaveBeenCalledOnce();

    lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    respond(429);
    await expect(checkSourceLinks([source])).resolves.toMatchObject({ status: "not_verified", checks: [{ httpStatus: 429 }] });
  });
});

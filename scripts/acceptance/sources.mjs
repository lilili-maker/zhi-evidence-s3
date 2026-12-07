import { lookup } from "node:dns/promises";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList } from "node:net";

const blockedIPv4 = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
]) blockedIPv4.addSubnet(network, bits);
const globalIPv6 = new BlockList();
globalIPv6.addSubnet("2000::", 3, "ipv6");
const blockedIPv6 = new BlockList();
for (const [network, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]]) {
  blockedIPv6.addSubnet(network, bits, "ipv6");
}

function publicAddress({ address, family }) {
  return family === 4 ? !blockedIPv4.check(address) : family === 6
    && globalIPv6.check(address, "ipv6") && !blockedIPv6.check(address, "ipv6");
}

async function getHeaders(url, signal) {
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return;
  const addresses = await Promise.race([
    lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true }),
    once(signal, "abort").then(() => signal.throwIfAborted()),
  ]);
  if (!addresses.length || addresses.some((entry) => !publicAddress(entry))) return { nonPublic: true };
  const { address, family } = addresses.find((entry) => entry.family === 4) ?? addresses[0];
  const request = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const client = request(url, {
      signal, family, agent: false,
      // Connect to the checked address while preserving the original Host header and TLS name.
      lookup: (_name, _options, callback) => callback(null, address, family),
      headers: { "User-Agent": "ZhiEvidence acceptance/1.0" },
    }, (response) => {
      resolve({ code: response.statusCode, location: response.headers.location });
      response.destroy();
    });
    client.on("error", reject);
    client.end();
  });
}

const redirects = new Set([301, 302, 303, 307, 308]);

async function probe(raw) {
  const signal = AbortSignal.timeout(10_000);
  let url = new URL(raw);
  try {
    for (let hop = 0; hop < 5; hop++) {
      const response = await getHeaders(url, signal);
      if (!response) return { status: "failed", reason: "unsupported_destination" };
      if (response.nonPublic) return { status: "not_verified", reason: "non_public_resolution" };
      const { code, location } = response;
      if (redirects.has(code) && location) {
        url = new URL(location, url);
        continue;
      }
      if (code >= 200 && code < 300 && code !== 204 && code !== 205) return { status: "passed", httpStatus: code };
      if ([401, 403, 429, 451].includes(code) || code >= 500) return { status: "not_verified", httpStatus: code };
      return { status: "failed", httpStatus: code };
    }
    return { status: "failed", reason: "redirect_limit" };
  } catch {
    return { status: "not_verified", reason: signal.aborted ? "timeout" : "network_or_tls" };
  }
}

export async function checkSourceLinks(sources) {
  const byUrl = new Map();
  for (const { id, url } of sources) {
    const target = new URL(url);
    target.hash = "";
    const ids = byUrl.get(target.href) ?? [];
    ids.push(id);
    byUrl.set(target.href, ids);
  }
  const entries = [...byUrl];
  const checks = [];
  for (let index = 0; index < entries.length; index += 4) {
    checks.push(...await Promise.all(entries.slice(index, index + 4).map(async ([url, sourceIds]) => ({
      sourceIds, ...await probe(url),
    }))));
  }
  const status = checks.some((check) => check.status === "failed") ? "failed"
    : checks.length > 0 && checks.every((check) => check.status === "passed") ? "passed" : "not_verified";
  return { status, checks };
}

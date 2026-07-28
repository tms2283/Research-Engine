import { describe, expect, it, vi, afterEach } from "vitest";
import {
  assertSafeRemoteUrl,
  fetchRemoteResource,
  remoteNetworkPolicy,
  selectPinnedAddress
} from "./hub/remoteFetch";
import { mockTextResponse } from "./test-fixtures/providerFixtures";

describe("remoteFetch DNS pinning", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("selects a validated IPv4 address for the connect pin", () => {
    expect(selectPinnedAddress([
      { address: "2001:db8::1", family: 6 },
      { address: "93.184.216.34", family: 4 }
    ])).toEqual({ address: "93.184.216.34", family: 4 });
  });

  it("returns pinned hostname and addresses from assertSafeRemoteUrl", async () => {
    vi.spyOn(remoteNetworkPolicy, "lookup").mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const pinned = await assertSafeRemoteUrl("https://example.com/article", false);
    expect(pinned).toMatchObject({
      url: "https://example.com/article",
      hostname: "example.com",
      addresses: [{ address: "93.184.216.34", family: 4 }]
    });
  });

  it("passes validated addresses into remoteNetworkPolicy.fetch (no hostname re-resolve for connect)", async () => {
    const addresses = [{ address: "93.184.216.34", family: 4 }];
    vi.spyOn(remoteNetworkPolicy, "lookup").mockResolvedValue(addresses);
    const fetchSpy = vi.spyOn(remoteNetworkPolicy, "fetch").mockResolvedValue(
      mockTextResponse("<html><body>Pinned</body></html>", {
        url: "https://example.com/pinned",
        contentType: "text/html"
      })
    );

    const resource = await fetchRemoteResource("https://example.com/pinned", { checkRobots: false });

    expect(resource.finalUrl).toBe("https://example.com/pinned");
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [, , pinned] = fetchSpy.mock.calls[0];
    expect(pinned).toMatchObject({
      hostname: "example.com",
      addresses
    });
  });

  it("rejects when DNS resolves only to a private address", async () => {
    vi.spyOn(remoteNetworkPolicy, "lookup").mockResolvedValue([{ address: "10.0.0.8", family: 4 }]);
    await expect(assertSafeRemoteUrl("https://evil.example/private", false))
      .rejects.toThrow("That URL is not allowed for local security reasons");
  });
});

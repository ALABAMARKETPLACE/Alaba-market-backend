import { clientIp } from "./guards/client-throttler.guard";

describe("visitor address for request limits", () => {
  const req = (headers: object) => ({ headers, ip: "127.0.0.1" });

  it("uses the address Cloudflare reports", () => {
    expect(
      clientIp(req({ "cf-connecting-ip": "1.2.3.4", "x-real-ip": "9.9.9.9" })),
    ).toBe("1.2.3.4");
  });

  it("ignores forwarded entries the visitor added themselves", () => {
    expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 5.5.5.5" }))).toBe(
      "5.5.5.5",
    );
  });

  it("falls back to the connection address", () => {
    expect(clientIp(req({}))).toBe("127.0.0.1");
  });
});

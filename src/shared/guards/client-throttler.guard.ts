import { Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

// Requests arrive through Cloudflare and a local proxy, so req.ip is the same
// for everyone. Limit by the visitor's own address instead.
export function clientIp(req: any): string {
  const header = (name: string) => String(req?.headers?.[name] ?? "").trim();
  return (
    header("cf-connecting-ip") ||
    header("x-real-ip") ||
    // The last entry is the one our own proxy added.
    header("x-forwarded-for").split(",").pop()?.trim() ||
    req?.ip
  );
}

@Injectable()
export class ClientThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    return clientIp(req);
  }
}

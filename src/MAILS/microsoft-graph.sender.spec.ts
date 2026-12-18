import axios from "axios";
import { MicrosoftGraphSender } from "./microsoft-graph.sender";

describe("MicrosoftGraphSender", () => {
  const originalEnv = process.env;
  const tokenResponse = { data: { access_token: "token-1", expires_in: 3600 } };
  const mail = {
    to: [{ email: "buyer@example.com" }],
    subject: "Your order",
    html: "<p>Thanks</p>",
  };
  let post: jest.SpyInstance;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      MS_GRAPH_TENANT_ID: "tenant",
      MS_GRAPH_CLIENT_ID: "client",
      MS_GRAPH_CLIENT_SECRET: "secret",
      MS_GRAPH_SENDER: "no-reply@example.com",
    };
    post = jest.spyOn(axios, "post");
  });

  afterEach(() => {
    process.env = originalEnv;
    post.mockRestore();
  });

  it("sends from the configured mailbox and reuses the token", async () => {
    post.mockResolvedValueOnce(tokenResponse).mockResolvedValue({ status: 202 });
    const sender = new MicrosoftGraphSender();

    await sender.send(mail);
    await sender.send({
      ...mail,
      attachments: [{ filename: "a.pdf", content: Buffer.from("pdf") }],
    });

    expect(post).toHaveBeenCalledTimes(3);
    const [url, body, config] = post.mock.calls[2];
    expect(url).toBe(
      "https://graph.microsoft.com/v1.0/users/no-reply%40example.com/sendMail",
    );
    expect(config.headers.Authorization).toBe("Bearer token-1");
    expect(body.message.body).toEqual({
      contentType: "HTML",
      content: "<p>Thanks</p>",
    });
    expect(body.message.toRecipients).toEqual([
      { emailAddress: { address: "buyer@example.com" } },
    ]);
    expect(body.message.attachments[0].contentBytes).toBe(
      Buffer.from("pdf").toString("base64"),
    );
  });

  it("reports Microsoft's reason and keeps the status for retries", async () => {
    post.mockResolvedValueOnce(tokenResponse).mockRejectedValueOnce({
      response: {
        status: 429,
        data: { error: { code: "TooManyRequests", message: "Slow down" } },
      },
    });

    await expect(new MicrosoftGraphSender().send(mail)).rejects.toMatchObject({
      status: 429,
      message: "Microsoft 365 send failed (429): TooManyRequests: Slow down",
    });
  });

  it("names the missing settings instead of calling Microsoft", async () => {
    delete process.env.MS_GRAPH_CLIENT_SECRET;

    await expect(new MicrosoftGraphSender().send(mail)).rejects.toThrow(
      "MS_GRAPH_",
    );
    expect(post).not.toHaveBeenCalled();
  });
});

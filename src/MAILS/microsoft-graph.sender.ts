import axios from "axios";

// Sends mail through Microsoft 365 with the Graph API and an app registration
// (client credentials). Exchange Online is retiring password-based SMTP, so no
// mailbox password is used.

export type GraphMail = {
  to: { email: string; name?: string }[];
  subject: string;
  text?: string;
  html?: string;
  attachments?: {
    filename: string;
    content: Buffer;
    contentType?: string;
  }[];
};

const REQUEST_TIMEOUT_MS = 20000;

export const isMicrosoftGraphConfigured = (): boolean =>
  !!process.env.MS_GRAPH_TENANT_ID &&
  !!process.env.MS_GRAPH_CLIENT_ID &&
  !!process.env.MS_GRAPH_CLIENT_SECRET &&
  !!process.env.MS_GRAPH_SENDER;

// The status is kept so the caller can tell throttling and outages apart from
// configuration mistakes.
const toGraphError = (step: string, err: any): Error => {
  const status = err?.response?.status;
  const body = err?.response?.data;
  const detail =
    body?.error_description ||
    [body?.error?.code, body?.error?.message].filter(Boolean).join(": ") ||
    err?.message ||
    String(err);

  return Object.assign(
    new Error(
      `Microsoft 365 ${step} failed${status ? ` (${status})` : ""}: ${detail}`,
    ),
    { status },
  );
};

export class MicrosoftGraphSender {
  private token: { value: string; expiresAt: number } | null = null;

  private async getToken(): Promise<string> {
    if (this.token && Date.now() < this.token.expiresAt) {
      return this.token.value;
    }

    const tenant = encodeURIComponent(process.env.MS_GRAPH_TENANT_ID);
    const form = new URLSearchParams({
      client_id: process.env.MS_GRAPH_CLIENT_ID,
      client_secret: process.env.MS_GRAPH_CLIENT_SECRET,
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    });

    try {
      const { data } = await axios.post(
        `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
        form.toString(),
        {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          timeout: REQUEST_TIMEOUT_MS,
        },
      );
      // Renew a minute early so a token never expires mid-request.
      this.token = {
        value: data.access_token,
        expiresAt: Date.now() + (Number(data.expires_in) - 60) * 1000,
      };
      return this.token.value;
    } catch (err) {
      throw toGraphError("sign-in", err);
    }
  }

  async send(mail: GraphMail): Promise<void> {
    if (!isMicrosoftGraphConfigured()) {
      throw new Error(
        "Microsoft 365 is enabled but MS_GRAPH_TENANT_ID/CLIENT_ID/CLIENT_SECRET/SENDER is missing",
      );
    }

    const token = await this.getToken();
    const sender = encodeURIComponent(process.env.MS_GRAPH_SENDER);

    const message = {
      subject: mail.subject,
      body: mail.html
        ? { contentType: "HTML", content: mail.html }
        : { contentType: "Text", content: mail.text || "" },
      toRecipients: mail.to.map((recipient) => ({
        emailAddress: {
          address: recipient.email,
          ...(recipient.name ? { name: recipient.name } : {}),
        },
      })),
      ...(mail.attachments?.length
        ? {
            attachments: mail.attachments.map((attachment) => ({
              "@odata.type": "#microsoft.graph.fileAttachment",
              name: attachment.filename,
              contentType: attachment.contentType,
              contentBytes: Buffer.from(attachment.content).toString("base64"),
            })),
          }
        : {}),
    };

    try {
      await axios.post(
        `https://graph.microsoft.com/v1.0/users/${sender}/sendMail`,
        { message, saveToSentItems: false },
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: REQUEST_TIMEOUT_MS,
        },
      );
    } catch (err) {
      if (err?.response?.status === 401) this.token = null;
      throw toGraphError("send", err);
    }
  }
}

import { Injectable } from "@nestjs/common";
import { z } from "zod";
import type { SignInConfig } from "./config.js";

const accepted = z.object({ messages: z.array(z.object({ id: z.string().min(1).max(512) })).min(1) });
const rejected = z.object({ error: z.object({ code: z.number().int() }) });

@Injectable()
export class WhatsAppSender {
  async send(config: SignInConfig, phone: string, code: string) {
    const parameters = [{ type: "text", text: code }];
    try {
      const response = await fetch(
        `https://graph.facebook.com/${config.graphVersion}/${config.phoneNumberId}/messages`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${config.accessToken}`, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(5000),
          redirect: "error",
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: phone.slice(1),
            type: "template",
            template: {
              name: config.templateName,
              language: { code: config.templateLanguage },
              components: [
                { type: "body", parameters },
                { type: "button", sub_type: "url", index: "0", parameters },
              ],
            },
          }),
        },
      );
      const payload: unknown = await response.json();
      if (response.ok) {
        const parsed = accepted.safeParse(payload);
        if (parsed.success) return { messageId: parsed.data.messages[0]!.id };
      } else {
        const parsed = rejected.safeParse(payload);
        if (parsed.success && [131030, 131026].includes(parsed.data.error.code))
          return { code: "OTP_RECIPIENT_UNREACHABLE" as const };
      }
    } catch {
      // The provider's body and thrown error can contain private request data.
    }
    return { code: "OTP_DELIVERY_FAILED" as const };
  }
}

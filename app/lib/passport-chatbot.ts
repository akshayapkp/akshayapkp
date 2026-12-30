/* Passport Seva Virtual Assistant chatbot backend (socket.io),
   called server-side so results show inside our Status Center in
   our own UI — their widget is NOT embedded and no branding/assets
   are copied. Verified 2026-12-30 against the official widget
   (services1.passportindia.gov.in/chatbot/, socket
   wss://cbapp1.passportindia.gov.in:5002, Rasa-style
   user_uttered/bot_uttered):
   - "/greet" returns the option buttons (Track Application
     Status, Document Advisor, Fee Calculator, Check Appointment
     Availability, Locate Passport Seva Kendra).
   - "Check Appointment Availability" is the ONE flow gated by an
     invisible reCAPTCHA Enterprise token that only their own page
     can mint (payload "appointmentavailability <token>"); without
     a valid token the bot stays silent. That token cannot be
     produced from our site/server, so appointment availability
     uses the official captcha-relay API instead (staff types the
     plain image captcha) — see app/api/passport-appointment.
   - "Track Application Status" needs NO captcha/login: file
     number + date of birth, dummy number returns a clean
     "status … is not available in the system" reply. */

const SOCKET_URL =
  "wss://cbapp1.passportindia.gov.in:5002/socket.io/?EIO=4&transport=websocket";

export type ChatbotReply = { texts: string[] };

/* Send a fixed sequence of messages (option payloads / typed
   answers), waiting for the bot to go quiet after each one, and
   return every bot text received after the final message. */
export async function runPassportChatbot(
  messages: string[],
  waitFor: (RegExp | null)[] = [],
  totalTimeoutMs = 60_000
): Promise<ChatbotReply> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(SOCKET_URL);
    let sessionId = "";
    let index = 0;
    let finalTexts: string[] = [];
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(totalTimer);
      if (idleTimer) clearTimeout(idleTimer);
      try {
        ws.close();
      } catch {}
      if (error) reject(error);
      else resolve({ texts: finalTexts });
    };
    const totalTimer = setTimeout(
      () => finish(new Error("chatbot timeout")),
      totalTimeoutMs
    );

    const sendNext = () => {
      if (index >= messages.length) {
        finish();
        return;
      }
      const message = messages[index++];
      if (index === messages.length) finalTexts = [];
      ws.send(
        "42" +
          JSON.stringify([
            "user_uttered",
            { message, session_id: sessionId, lang_var: "en" },
          ])
      );
      // With an expected prompt, wait for it (idle fallback only);
      // without one, advance after a quiet gap.
      armIdle(waitFor[index - 1] ? 12_000 : 6000);
    };
    const armIdle = (ms = 1600) => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(sendNext, ms);
    };

    ws.addEventListener("message", (event) => {
      const data = String(event.data);
      if (data === "2") {
        ws.send("3"); // engine.io pong
        return;
      }
      if (data.startsWith("0{")) {
        ws.send("40");
        return;
      }
      if (data.startsWith("40")) {
        try {
          sessionId = JSON.parse(data.slice(2)).sid ?? "";
        } catch {}
        ws.send(
          "42" +
            JSON.stringify(["session_request", { session_id: sessionId }])
        );
        armIdle();
        return;
      }
      if (data.startsWith('42["bot_uttered"')) {
        try {
          const parsed = JSON.parse(data.slice(2));
          const text = parsed?.[1]?.text;
          if (typeof text === "string" && text.trim()) {
            if (index >= messages.length) finalTexts.push(text.trim());
          }
        } catch {}
        const expected = waitFor[index - 1];
        if (expected && expected.test(data)) {
          // Expected prompt arrived; brief settle for trailing
          // attachments, then send the next message.
          armIdle(400);
        } else if (!expected) {
          armIdle(6000);
        }
      }
    });
    ws.addEventListener("error", () => finish(new Error("chatbot connect failed")));
    ws.addEventListener("close", () => {
      if (!settled && index >= messages.length && finalTexts.length > 0) {
        finish();
      } else if (!settled) {
        finish(new Error("chatbot closed early"));
      }
    });
  });
}

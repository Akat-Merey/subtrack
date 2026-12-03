# Connecting messengers

SubTrack's Inbox works with three messengers. The code for all three is in the project; each one
switches on when its keys are put in `server/.env`.

| Messenger | What it needs | Status in v1.1 |
|---|---|---|
| Telegram | A bot token from @BotFather | Works (see README) |
| WhatsApp Business | Meta business account, WhatsApp Cloud API, public HTTPS address | Code ready, not connected |
| Instagram | Meta business account, Instagram professional account linked to a Facebook page, public HTTPS address | Code ready, not connected |

We do not have a Meta business account yet, so WhatsApp and Instagram are not connected.
Until they are, replies to those chats are saved with the note "channel not connected", and the
**Demo message** button in the Inbox shows how an incoming message looks.

## How it works

- **Sending** — `server/src/services/meta.ts` calls the Meta Graph API:
  - WhatsApp: `POST https://graph.facebook.com/<version>/<phone-number-id>/messages`
  - Instagram: `POST https://graph.facebook.com/<version>/<page-id>/messages`
- **Receiving** — Meta calls our webhook `https://<your-domain>/api/webhooks/meta`:
  - `GET` once, to check the address (we answer with `hub.challenge` if `hub.verify_token` matches);
  - `POST` for every new message. We check the `X-Hub-Signature-256` signature with the app secret,
    then save the message in the Inbox and link it to a client by phone number.
- Tests with a fake Meta API: `server/src/tests/updates.test.ts`.

## Steps to connect (when the studio has a Meta business account)

1. Deploy SubTrack on a server with HTTPS (Meta does not call `localhost`).
2. In [developers.facebook.com](https://developers.facebook.com) create an app of type **Business** and add the **WhatsApp** and/or **Instagram** products.
3. WhatsApp: in *WhatsApp → API Setup* copy the **Phone number ID** and create a **permanent access token** (System User in Business Settings).
4. Instagram: link the studio's Instagram professional account to a Facebook page, copy the **Page ID** and a **Page access token** with messaging permission.
5. In *App settings → Basic* copy the **App secret**. Make up any long **verify token**.
6. Put them in `server/.env` and restart:
   ```
   META_APP_SECRET="..."
   META_VERIFY_TOKEN="any-long-random-text"
   WHATSAPP_TOKEN="..."
   WHATSAPP_PHONE_NUMBER_ID="..."
   INSTAGRAM_TOKEN="..."
   INSTAGRAM_PAGE_ID="..."
   ```
7. In the app's **Webhooks** settings enter the callback URL `https://<your-domain>/api/webhooks/meta` and the same verify token, then subscribe to `messages`.
8. Open **Settings** in SubTrack: the messenger shows as *Connected*. Send a test message from a phone.

## Limits to know

- **WhatsApp 24-hour window.** A business can write free text only within 24 hours after the
  client's last message. Later messages (for example automatic reminders) need a template
  approved by Meta. If Meta refuses, the message is saved as "Not delivered" with Meta's reason.
- **Instagram** shows the sender's id, not their name or phone. Link the chat to a client by hand
  or ask for the phone number in the chat.
- WhatsApp Cloud API conversations are paid by Meta's price list once the free tier is used.

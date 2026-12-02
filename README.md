# DX Access guide

Responsive FreeLLMAPI setup guide with a Node.js server. The Telegram bot issues `DX-…` one-time codes to the configured owner; buyers redeem each code once to unlock the OS-specific guide. There is no web admin panel.

## Configure

Set these environment variables before starting the server:

- `TELEGRAM_BOT_TOKEN`: token for the Telegram bot, stored only on the server.
- `TELEGRAM_ADMIN_IDS`: comma-separated numeric Telegram user IDs allowed to issue codes and view statistics.
- `ALLOWED_ORIGINS`: comma-separated site origins allowed to call the API. Defaults include the current GitHub Pages origin and localhost.
- `HOST`: bind address, defaults to `127.0.0.1`.
- `PORT`: port, defaults to `8080`.

Edit `config.js` to add the YouTube and support links. Add the OS instructions to `data/guides.json`; keep the `data` directory private and out of a public GitHub repository. The server blocks direct requests to `/data`.

## Telegram bot commands

In a private chat with the configured bot:

- `/code ORDER-ID` creates a one-time `DX-…` code and records the order reference.
- `/stats` reports issued, redeemed, and unused code counts.

Only Telegram user IDs listed in `TELEGRAM_ADMIN_IDS` can issue codes or view statistics. A code is accepted by the website only if this Telegram bot created it. The server stores hashes, order references, and redemption timestamps; it does not collect buyer names, IPs, or device data. Redemption logs show that a code was accepted, not that setup or API usage was completed.

## Run

Requires Node.js 20+. On PowerShell:

```json
 $env:TELEGRAM_BOT_TOKEN = "bot-token-from-botfather"
 $env:TELEGRAM_ADMIN_IDS = "your-numeric-telegram-user-id"
 node .\server.mjs
```

Open `http://127.0.0.1:8080/` for the buyer page. Keep the terminal and server running. Do not publish the bot token.

The buyer page calls `POST /api/redeem`; a valid Telegram-issued code is marked used and receives a 30-minute session token. `GET /api/guide?os=windows|mac|linux` requires that token. GitHub Pages hosts only the static page; the Node server must also be reachable over HTTPS and `config.js` must point `verifyEndpoint` to its public base URL. A local `127.0.0.1` address only works on the computer running the server.

This project includes code issuance and redemption, but FunPay auto-delivery does not call it automatically. Generate a code per purchase and paste it into the delivery message unless the delivery service supports calling this server's issuance API (not implemented here). Do not put provider credentials or the admin password in the repository.

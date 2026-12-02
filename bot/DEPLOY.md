# Деплой Telegram-бота в Cloudflare Workers

Токены хранятся только в Cloudflare Secrets. Не вставляй их в `worker.js`, `wrangler.toml`, GitHub или чат.

1. В PowerShell перейди в папку `bot`, установи Wrangler и войди в Cloudflare:

   ```powershell
   cd "C:\Users\pc\Downloads\Telegram Desktop\free-claude-code\free-claude-code\bot"
   npm.cmd install --global wrangler
   npx.cmd wrangler login
   ```

2. Создай базу D1 и скопируй выданный `database_id` в `wrangler.toml` вместо `REPLACE_WITH_D1_DATABASE_ID`:

   ```powershell
   npx.cmd wrangler d1 create free-claude-code-codes
   ```

3. В `wrangler.toml` замени `SITE_ORIGIN` и `SITE_URL` на адрес своего GitHub Pages.

4. Создай таблицу кодов и опубликуй Worker:

   ```powershell
   npx.cmd wrangler d1 execute free-claude-code-codes --remote --file=./schema.sql
   npx.cmd wrangler deploy
   ```

5. Задай секреты по очереди. Wrangler запросит значение скрытым вводом:

   ```powershell
   npx.cmd wrangler secret put BOT_TOKEN
   npx.cmd wrangler secret put OWNER_ID
   npx.cmd wrangler secret put WEBHOOK_SECRET
   ```

   `OWNER_ID` — твой числовой Telegram ID. `WEBHOOK_SECRET` — случайная строка из латинских букв, цифр, `_` и `-`. После каждого `secret put` Wrangler публикует обновлённую версию Worker.

6. В `site/config.js` укажи URL Worker в `apiBase`, опубликуй сайт и задай Telegram webhook с этим URL и тем же `WEBHOOK_SECRET`. Команда PowerShell для webhook находится в корневом `README.md`.

Проверка Worker: открой `https://ИМЯ-WORKER.ТВОЙ-ПРОФИЛЬ.workers.dev/health`; ожидаемый ответ — `{"ok":true}`. Бот отвечает только владельцу и создаёт одноразовые коды `DX-…`. Код при проверке атомарно помечается использованным в D1.

# DX Access: сайт и Telegram-бот

Сайт открывает инструкцию только после проверки одноразового кода `DX-…`. Бот выдаёт коды только владельцу. Коды хранятся в Cloudflare D1 в виде SHA-256-хэшей.

Краткий деплой бота: [bot/DEPLOY.md](bot/DEPLOY.md).

## Где находится токен бота

Токен **не вставляется в `worker.js` или `wrangler.toml`**. Он хранится как секрет Cloudflare Worker. В PowerShell открой папку `bot` и выполни:

```powershell
npx.cmd wrangler secret put BOT_TOKEN
```

Когда появится запрос, вставь токен от BotFather в терминал. Не добавляй его в GitHub, сайт или сообщения. Остальные секреты задаются так же:

```powershell
npx.cmd wrangler secret put OWNER_ID
npx.cmd wrangler secret put WEBHOOK_SECRET
```

`OWNER_ID` — твой числовой Telegram ID. Узнай его у доверенного сервиса просмотра собственного Telegram ID, затем введи только в запрос `wrangler`. `WEBHOOK_SECRET` придумай сам: латинские буквы, цифры, дефис или подчёркивание. Его нужно будет ввести повторно при настройке Telegram webhook.

## Первичная настройка Worker и базы

Нужны Node.js и аккаунт Cloudflare. Команды ниже запускай в PowerShell:

```powershell
cd "C:\Users\pc\Downloads\Telegram Desktop\free-claude-code\free-claude-code\bot"
npm.cmd install --global wrangler
npx.cmd wrangler login
npx.cmd wrangler d1 create free-claude-code-codes
```

Команда создания базы покажет её `database_id`. Вставь этот ID вместо `REPLACE_WITH_D1_DATABASE_ID` в `wrangler.toml`. В этом же файле замени:

- `SITE_ORIGIN` на начало адреса GitHub Pages, например `https://твой-ник.github.io`;
- `SITE_URL` на полный адрес опубликованной страницы, например `https://твой-ник.github.io/имя-репозитория/`.

Создай таблицу кодов и опубликуй Worker:

```powershell
npx.cmd wrangler d1 execute free-claude-code-codes --remote --file=./schema.sql
npx.cmd wrangler deploy
npx.cmd wrangler secret put BOT_TOKEN
npx.cmd wrangler secret put OWNER_ID
npx.cmd wrangler secret put WEBHOOK_SECRET
```

Сначала `deploy` создаст Worker. При каждом `secret put` Wrangler запросит значение скрытым вводом и опубликует обновлённую версию. Адрес Worker будет показан после первого `deploy`.

## Настройка адреса сайта

Открой `site/config.js` и впиши адрес Worker в `apiBase`, без завершающего слэша:

```js
apiBase: "https://ИМЯ-WORKER.ТВОЙ-ПРОФИЛЬ.workers.dev",
```

Чтобы поставить свой ролик, впиши его адрес в `videoUrl`. Если оставить поле пустым, кнопка видео ведёт на поиск YouTube по FreeLLMAPI и Claude Code. Кнопка скачивания ведёт на официальные релизы FreeLLMAPI.

Файл `.github/workflows/pages.yml` публикует папку `site` в GitHub Pages при push в `main`. В настройках репозитория открой **Settings → Pages**, выбери источник **GitHub Actions**, затем проверь завершение workflow на вкладке **Actions**. После публикации укажи origin страницы в `SITE_ORIGIN` в `bot/wrangler.toml` и снова выполни `npx.cmd wrangler deploy`, чтобы Worker разрешил запросы именно с этого сайта.

## Установка Telegram webhook

После деплоя Worker задай Telegram webhook, подставив адрес своего Worker. PowerShell попросит токен и секрет скрытым вводом; не вставляй их в команду или переписку:

```powershell
$tokenSecure = Read-Host "Токен BotFather" -AsSecureString
$token = [Net.NetworkCredential]::new('', $tokenSecure).Password
$secretSecure = Read-Host "WEBHOOK_SECRET" -AsSecureString
$hookSecret = [Net.NetworkCredential]::new('', $secretSecure).Password
$hookUrl = Read-Host "HTTPS-адрес Worker"
$payload = @{ url = $hookUrl; secret_token = $hookSecret } | ConvertTo-Json
Invoke-RestMethod -Uri "https://api.telegram.org/bot$token/setWebhook" -Method Post -ContentType "application/json" -Body $payload
Remove-Variable token, hookSecret, tokenSecure, secretSecure, payload
```

Напиши своему боту `/start` и нажми «Создать DX-код». Для остальных аккаунтов бот не показывает меню и не создаёт коды. Сайт принимает только активный код из базы, и код помечается использованным при успешном открытии инструкции.

## Проверка состояния

Открой `https://ИМЯ-WORKER.ТВОЙ-ПРОФИЛЬ.workers.dev/health`. Ответ `{"ok":true}` означает, что Worker запущен. Для проверки кода открой опубликованный GitHub Pages сайт и введи тестовый DX-код, созданный ботом.

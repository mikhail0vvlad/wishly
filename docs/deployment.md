# Публикация Wishly

[Репозиторий](https://github.com/mikhail0vvlad/wishly) · [Адрес сайта](https://mikhail0vvlad.github.io/wishly/)

## Первый запуск

1. Проверьте, что в **Settings → Pages → Build and deployment → Source** выбрано **GitHub Actions**. [Документация GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
2. Отправьте интеграционный коммит в `main`. Workflow **CI and GitHub Pages** установит зависимости через `npm ci`, запустит линтер, проверку типов и модульные тесты, соберёт фронтенд, установит Chromium для Playwright и запустит E2E. После прохождения проверок GitHub Pages получит `dist/`. Pull request проходит те же проверки без публикации.
3. Дождитесь завершения `deploy` во вкладке **Actions** и откройте ссылку из окружения `github-pages`. Обновите страницу списка по скопированной ссылке и проверьте, что загружаются стили и изображения. Сборка использует относительную базу Vite `./` для работы под `/wishly/`.

## Подключение Supabase

Для публикации подключите Supabase и примените миграции из репозитория. Сборка для GitHub Pages требует обе переменные ниже.

1. В GitHub откройте **Settings → Secrets and variables → Actions → Variables** и добавьте обе переменные уровня репозитория.
   - `VITE_SUPABASE_URL` — URL проекта Supabase.
   - `VITE_SUPABASE_PUBLISHABLE_KEY` — публичный ключ `sb_publishable_…` проекта Supabase.
2. Если в проекте включён вход через Supabase Auth, укажите `https://mikhail0vvlad.github.io/wishly/` в **Authentication → URL Configuration → Site URL** и добавьте используемый приложением адрес возврата в **Redirect URLs**. [Документация Supabase Auth](https://supabase.com/docs/guides/auth/redirect-urls).
3. Запустите **Actions → CI and GitHub Pages → Run workflow** для `main`. Vite встраивает эти значения при сборке, поэтому после изменения переменных нужна новая публикация. После неё проверьте вход и открытие публичного списка по ссылке в отдельной сессии браузера.

Переменные `VITE_*` доступны посетителям сайта. Ключи `sb_secret_…`, `service_role` и другие закрытые значения храните в интерфейсе соответствующего провайдера.

## Автозаполнение подарков

Разверните Edge Function `product-metadata` из каталога `supabase/functions/product-metadata`. Она проверяет токен сессии через Supabase Auth перед запросом к магазину. Для этого обработчика проверка legacy JWT на шлюзе выключена. При недоступной карточке товара можно заполнить поля и загрузить фото вручную.

## Вход через Яндекс ID

1. Создайте веб-приложение в [Яндекс OAuth](https://oauth.yandex.ru/) с доступом `login:info` и Redirect URI `https://npfseiqolavotradcxnk.supabase.co/auth/v1/callback`.
2. На macOS откройте `scripts/connect-yandex.command` из рабочей копии. На других системах запустите из корня проекта `node scripts/connect-yandex.mjs` (Node.js 22+). Введите Supabase Personal Access Token, затем Client ID и Client Secret Яндекса. Скрипт скрывает ввод. [Создать токен Supabase](https://supabase.com/dashboard/account/tokens).
3. Проверьте вход на опубликованном сайте. Скрипт ожидает активную функцию `yandex-oauth` с отключённой проверкой JWT на шлюзе. Он сохраняет прежние Redirect URLs и добавляет точные адреса Pages и Vite. После частичного сбоя повторите запуск с теми же данными.

Для токена с ограниченными правами выберите только проект Wishly. Нужны `auth_config_read`, `auth_config_write`, `project_admin_write`, `edge_functions_read`, `edge_functions_secrets_write`, `api_gateway_keys_read` и `api_gateway_keys_secret_read`. Ключ для Auth Admin скрипт получает из Management API и держит в памяти. [Права токенов Supabase](https://supabase.com/docs/guides/platform/personal-access-tokens).

Если API недоступен, откройте [проект Wishly в Supabase](https://supabase.com/dashboard/project/npfseiqolavotradcxnk). В **Edge Functions → Secrets** задайте `YANDEX_CLIENT_ID` и `YANDEX_CLIENT_SECRET`. В **Authentication → Providers** создайте или обновите `custom:yandex` по [настройкам провайдера](auth.md#настройка-владельцем). В **Authentication → URL Configuration** задайте **Site URL** `https://mikhail0vvlad.github.io/wishly/` и добавьте в **Redirect URLs** этот адрес и `http://localhost:5173/`.

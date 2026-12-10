# Публикация Wishly

[Репозиторий](https://github.com/mikhail0vvlad/wishly) · [Адрес сайта](https://mikhail0vvlad.github.io/wishly/)

## Первый запуск

1. Проверьте, что в **Settings → Pages → Build and deployment → Source** выбрано **GitHub Actions**. [Документация GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
2. Отправьте интеграционный коммит в `main`. Workflow **CI and GitHub Pages** установит зависимости через `npm ci`, запустит линтер, проверку типов и модульные тесты, соберёт фронтенд, установит Chromium для Playwright и запустит E2E. После прохождения проверок GitHub Pages получит `dist/`. Pull request проходит те же проверки без публикации.
3. Дождитесь завершения `deploy` во вкладке **Actions** и откройте ссылку из окружения `github-pages`. Обновите страницу списка по скопированной ссылке и проверьте, что загружаются стили и изображения. Сборка использует относительную базу Vite `./` для работы под `/wishly/`.

## Подключение Supabase

Без переменных сайт публикуется в деморежиме. Для облачного режима сначала подготовьте проект Supabase и примените миграции из репозитория.

1. В GitHub откройте **Settings → Secrets and variables → Actions → Variables** и добавьте обе переменные уровня репозитория.
   - `VITE_SUPABASE_URL` — URL проекта Supabase.
   - `VITE_SUPABASE_PUBLISHABLE_KEY` — публичный ключ `sb_publishable_…` проекта Supabase.
2. Если в проекте включён вход через Supabase Auth, укажите `https://mikhail0vvlad.github.io/wishly/` в **Authentication → URL Configuration → Site URL** и добавьте используемый приложением адрес возврата в **Redirect URLs**. [Документация Supabase Auth](https://supabase.com/docs/guides/auth/redirect-urls).
3. Запустите **Actions → CI and GitHub Pages → Run workflow** для `main`. Vite встраивает эти значения при сборке, поэтому после изменения переменных нужна новая публикация. После неё проверьте вход и открытие публичного списка по ссылке в отдельной сессии браузера.

Переменные `VITE_*` доступны посетителям сайта. Ключи `sb_secret_…`, `service_role` и другие закрытые значения храните в интерфейсе соответствующего провайдера.

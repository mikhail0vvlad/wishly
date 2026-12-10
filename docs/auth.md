# Вход через Яндекс ID

`src/auth.ts` экспортирует Supabase-клиент, `session()`, `login()` и `logout()`. При старте React вызовите `session()`, чтобы завершить обмен кода и получить `{ id, name }`. `id` — UUID пользователя Supabase, который используется в `auth.uid()`. Ошибки входа и выхода возвращаются через отклонённый Promise. При отсутствии конфигурации `client` и результат `session()` равны `null`.

Supabase проверяет OAuth state и выполняет PKCE на обоих этапах. После входа браузер получает код в query-строке корневой страницы проекта, например `/wishlist/?code=…`. Модуль восстанавливает маршрут из `sessionStorage` той же вкладки и убирает параметры OAuth из URL. При выходе SDK завершает текущую сессию Wishly.

Edge Function обменивает код на токен Яндекса, проверяет `client_id` в профиле и преобразует строковый `id` в `sub`, а `display_name`, `real_name` или `login` — в `name`. Email не запрашивается и не передаётся в Supabase, поэтому совпадение адресов не может связать аккаунты. GoTrue возвращает штатные токены сессии Supabase и зашифрованный билет адаптера. Билет действует 60 секунд и подходит только для запроса профиля в адаптере. OAuth-токены Яндекса остаются в Edge Function.

## Настройка владельцем

1. В Supabase откройте **Authentication → Providers → New Provider → Manual configuration**. Укажите идентификатор `custom:yandex` и скопируйте показанный **Callback URL**. Обычно это `https://<project-ref>.supabase.co/auth/v1/callback`.
2. В [Яндекс OAuth](https://oauth.yandex.ru/) зарегистрируйте веб-приложение для входа пользователей. В поле **Redirect URI** укажите Callback URL из Supabase. Выберите доступ к логину, имени и фамилии (`login:info`). Скопируйте Client ID и Client Secret.
3. В **Supabase → Edge Functions → Secrets** добавьте `YANDEX_CLIENT_ID` и `YANDEX_CLIENT_SECRET`. Разверните функцию из корня репозитория в проекте Wishly.

   ```sh
   supabase functions deploy yandex-oauth --project-ref <project-ref> --use-api --no-verify-jwt
   ```

   У функции собственная проверка запроса. Для `/token` она принимает OAuth Client ID и Client Secret через HTTP Basic, для `/userinfo` — билет адаптера. Флаг отключает проверку JWT Supabase только для этой функции.
4. Завершите настройку провайдера **custom:yandex** в Supabase.

   | Поле | Значение |
   | --- | --- |
   | Client ID / Client Secret | Значения веб-приложения из Яндекс OAuth |
   | Authorization URL | `https://oauth.yandex.ru/authorize` |
   | Token URL | `https://<project-ref>.supabase.co/functions/v1/yandex-oauth/token` |
   | UserInfo URL | `https://<project-ref>.supabase.co/functions/v1/yandex-oauth/userinfo` |
   | Scopes | `login:info` |
   | PKCE | Включено |
   | Allow users without email | Включено (`email_optional: true`) |
   | Attribute mapping | Пустое, адаптер возвращает `sub` и `name` |

5. В **Authentication → URL Configuration** задайте **Site URL** и добавьте в **Redirect URLs** точный адрес корневой страницы Pages с путём проекта и завершающим слешем, например `https://<owner>.github.io/wishlist/`. Для Vite добавьте отдельный точный URL, например `http://localhost:5173/`. В переменные сборки передайте `VITE_SUPABASE_URL=https://<project-ref>.supabase.co` и `VITE_SUPABASE_PUBLISHABLE_KEY` из **Settings → API Keys**.

После настройки откройте ссылку со вложенным hash-маршрутом, выполните вход в той же вкладке и проверьте восстановление маршрута, сохранение сессии после перезагрузки и выход. Повторный вход тем же Яндекс ID должен вернуть тот же UUID Supabase. Отдельно проверьте отказ от согласия и возврат на исходный маршрут.

Тесты адаптера с подставными ответами Яндекса запускаются через `node --test tests/auth-yandex.test.mts` (Node.js 24+). Вход с реальными учётными данными и прохождение запроса через шлюз развёрнутой функции требуют настройки проекта.

[Документация Supabase по пользовательским провайдерам](https://supabase.com/docs/guides/auth/custom-oauth-providers) · [Обмен кода Яндекс OAuth](https://yandex.com/dev/id/doc/ru/codes/code-url) · [Поля профиля Яндекс ID](https://yandex.com/dev/id/doc/ru/user-information)

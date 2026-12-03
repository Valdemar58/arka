<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Мини-профили пользователей

При отображении аватара, имени или `@логина` аккаунта по умолчанию подключай общий мини-профиль. Используй `UserAvatar`, `PersonPreview` или `PersonProfileLink`. Сохраняй задержку наведения из общего `HoverCardHost` и серверную проверку видимости. Если элемент уже управляет другим действием, выбери `hoverOnly` либо вынеси аватар в отдельный триггер. Вложенные кнопки и ссылки запрещены.

Строки «аватар и имя» оформляй через `PersonIdentity`: аватар слева, имя сверху, `@логин` под именем. Для аккаунта без логина оставляй одну строку имени.

Стопки участников, голосовавших и подтвердивших участие оформляй через `RoomMemberStack`. Клик по всей стопке, включая `+N`, открывает список рядом со стопкой. Мини-профиль доступен у каждого пользователя в этом списке.

Отсутствие превью допустимо только как намеренное исключение с понятной причиной. Примеры — собственно страница или редактор профиля, повторный аватар внутри мини-профиля, декоративные аватары на кнопке стопки с профилями внутри списка, удалённая учётная запись без доступного профиля и нативный `option`. Указывай причину у нового исключения. Для вымышленных персонажей используй отдельные компоненты.

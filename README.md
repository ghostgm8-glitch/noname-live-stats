# NoName LIVE STATS — Clean Club Edition 1.2

Для сборки публичной версии сгенерируй `npr-engine.js` из проверенного коммита Android командой `node app/scripts/export-npr-web.cjs /путь/к/noname-live-stats/npr-engine.js`. Затем задай новый номер оболочки в корне Web командой `node scripts/release-pwa.cjs <версия>` и проверь `node scripts/release-pwa.cjs --check`. Публикуй все файлы одним коммитом.

Service Worker проверяет контрольные суммы HTML, CSS и JavaScript перед переключением. После загрузки новой версии в установленной PWA появится кнопка «Доступно обновление». Клик активирует новую оболочку и перезагружает страницу. При отсутствии интернета доступна оболочка, а статистика загружается из Supabase после восстановления связи.

## Проверка обновления в Chromium

Установи Playwright и Chromium (`npm install --no-save playwright`, `npx playwright install chromium`) и запусти `node scripts/test-pwa-update.cjs`. Проверка использует локальный HTTP-сервер. Она проверяет несовместимую выкладку ресурсов, переключение релизов, работу оболочки без интернета и сохранение кешей других приложений.

Для визуального теста `node scripts/test-club-ui.cjs /путь/к/снимку.json` требуется опубликованный контрольный сезон «Осень 2026/27» в формате `SeasonSource` с реальными матчами и участиями. Скриншоты сохраняются в `test-screens` или в каталог `NONAME_TEST_SCREENS`. При необходимости переопредели путь к Chromium через `NONAME_CHROMIUM`. Проверка читает локальный снимок и подставляет ответы REST в браузере.

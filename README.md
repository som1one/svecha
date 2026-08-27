# Свеча — сайт кафе-музея в Бресте

Одностраничный сайт семейного кафе-музея «Свеча» (Брест, пр-т Машерова, 96)
и панель владельца к нему. Задача страницы — звонок или заявка на бронь вечера.

**Прод:** https://svechabrest.ariettaweb.ru

## Что внутри

Статика без сборки: открывается как есть, собирать нечего.

| Файл | Назначение |
| --- | --- |
| `index.html` | сама страница; текст в разметке — источник по умолчанию |
| `styles.css` | вся вёрстка страницы |
| `main.js` | шапка, проявления по скроллу, повод → форма брони |
| `booking.js` | модалка и отправка заявки |
| `store.js` | хранилище: Supabase в бою, localStorage в demo |
| `cms.js` | накладывает правки владельца поверх разметки |
| `content-map.js` | карта редактируемых мест страницы |
| `content.json` | правки, выгруженные из панели на хостинг |
| `config.js` | единственное место с ключами Supabase и телефоном |
| `admin.html` `admin.css` `admin.js` | панель владельца: заявки и правка текстов |
| `db/schema.sql` | таблицы и RLS-политики Supabase |
| `assets/` | фотографии, съёмка пламени, og-картинка |
| `vendor/` | GSAP, ScrollTrigger, Lenis — от прежних версий, текущая страница их не грузит |
| `archive/` | предыдущие направления вёрстки (v2–v4, «Один день») — только история |

Выкладка: `deploy/deploy.sh` (запускается на сервере), хост nginx — `deploy/nginx.conf`.

Документация проекта: `PRODUCT.md`, `DESIGN.md`, `SPEC.md`, `REFERENCE.md`, `docs/`, `plans/`.

## Локальный запуск

```bash
python -m http.server 8741
```

Открыть http://127.0.0.1:8741/ — страница, `/admin.html` — панель.
Через `file://` не работает: `cms.js` читает `content.json` через fetch.

## Demo и боевой режим

Пока `supabaseUrl` и `supabaseAnonKey` в `config.js` пустые, сайт живёт в demo-режиме:
заявки и правки складываются в localStorage браузера, вход в панель — по `demoPassword`.
Заполнили оба поля — заявки уходят в Supabase, вход в панель по учётной записи Supabase Auth.
Таблицы и политики — в `db/schema.sql`. Service-role ключ в `config.js` класть нельзя:
файл отдаётся браузеру, безопасен только anon-ключ под RLS.

## Деплой

Прод — nginx на 186.246.10.51, копия репозитория лежит в `/srv/svecha`.

```bash
cd /srv/svecha && git pull && deploy/deploy.sh
```

`deploy/deploy.sh` кладёт в `/var/www/svechabrest.ariettaweb.ru` только то, что
нужно браузеру, и перечитывает nginx. Документация, `archive/`, `db/` и `vendor/`
остаются в репозитории. `config.js` и `content.json` на хостинге не перезаписываются:
в первом боевые ключи Supabase, во втором — правки владельца из панели.

Хост nginx — `deploy/nginx.conf` (символьная ссылка в `sites-enabled`),
сертификат — `certbot --nginx -d svechabrest.ariettaweb.ru`.

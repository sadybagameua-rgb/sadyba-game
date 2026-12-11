# Ассети

Гра не завантажує зовнішніх ассетів: жодних CDN, Google Fonts чи файлів шрифтів.

| Ассет | Де | Джерело та ліцензія |
| --- | --- | --- |
| Іконки інтерфейсу | `src/ui/icons.ts` | Inline SVG у стилі [Lucide](https://lucide.dev) (ISC License). Рендеряться функцією `icon(name, size)`, кольором керує `currentColor`. |
| Постер 3D-сцени | `index.html`, `#scene-poster` | Процедурний вбудований SVG (вечірнє село), створений для проєкту; показується, доки WebGL-сцена не готова або недоступна. |
| 3D-сцена | `src/scene/` | Процедурна геометрія Three.js (MIT) без зовнішніх моделей і текстур. |
| Портрети працівників | `src/ui/components/Portrait.ts` | Процедурні SVG, створені для проєкту, без зовнішніх ассетів і без реальних осіб; кольори — токени `--portrait-*`. |
| Імена працівників | `src/data/workerNames.json` | Вигадані імена й незмінні за родом прізвища; збіг із реальними особами випадковий; `assumption: true`. |
| Іконки застосунку | `public/icons/*`, `scripts/generate-pwa-icons.mjs` | Процедурні, створені для проєкту без зовнішніх ассетів; палітра постера. |
| Ринкові та насіннєві ціни | `src/data/market.json`, `src/data/seed-price-references.json` | Джерело й дата в кожному записі; параметри моделі без джерел позначені `ASSUMPTION`. |
| Клімат | `src/data/climate.json` | `ASSUMPTION`: станційні ряди зі специфікації не перевірені як обласні норми; див. коментар у #27. |
| 3D-моделі техніки | `src/ui/selectors/machineModel.ts`, `src/ui/panels/sections/viewer/` | Процедурна геометрія Three.js (MIT) з примітивів, без моделей і текстур; розміри — нормалізовані мистецькі одиниці, не технічні специфікації. |
| Концепт-арт v2 | `docs/mockups/v2/*.webp` | Згенеровані зображення для проєкту (не runtime-ассети, у збірку не потрапляють): мапа України, цифрове поле, техніка, працівники, тварини. Числа й тексти на них — ілюстрація, не специфікація (DEC-027). На зображеннях трапляються згенеровані назви/марки техніки та обличчя — це **орієнтир стилю**, їх не копіюємо в UI й ассети (правило «без реальних брендів і осіб», `docs/UI_VISION.md` §7). |
| Концепт-арт екрана поля | `docs/mockups/v2/field-screen.webp`, `field-machine-window.webp` | Згенеровані зображення для проєкту (не runtime-ассети); числа й тексти — ілюстрація, марка техніки й обличчя — орієнтир стилю, не копіюємо (DEC-029). |
| Каталог полів (дані) | `docs/fields/data/` | Власні розрахунки на основі джерел `docs/fields/data/sources.md`: Держстат (публічні дані), Держкомзем 6-зем 2006 (через вторинне видання), Держгеокадастр (угоди, CC BY 4.0, через вторинні агрегатори, позначено), Natural Earth (public domain). Ціни й оренда — «довідкове», вторинні. |
| Статистика розмірів полів | `docs/fields/data/field-sizes-2023.json`, `oblasts.csv` (поля `sat2023_*`) | Агрегати, обчислені з даних Sadeh Y. et al., «National-Scale In-Season Field Boundaries of Ukraine Using Remote Sensing», *Scientific Data* (2025), https://doi.org/10.1038/s41597-025-05190-7; Zenodo https://zenodo.org/records/12791903 — **CC BY 4.0**; внесено зміни (агрегація, без геометрії полів). Атрибуція також у «Довідці» гри. |
| Межі областей і Дніпро | `src/data/geo/` | [Natural Earth 10m Admin 1](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/) і [Rivers + Lake Centerlines](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-rivers-lake-centerlines/), public domain. UA-43 і UA-40 мають `adm0_a3 = RUS`; відбір лише за `iso_3166_2` з префіксом `UA-`. Деталі відтворення — DEC-031. |
| Форми полів | `docs/fields/data/shape-templates.json` | Процедурні, створені для проєкту (`ASSUMPTION`), без зовнішніх ассетів. Ліцензійних обмежень немає. |
| Шрифти | `src/ui/theme.css` | Системні: інтерфейс — `system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`; логотип і великі заголовки — `Georgia, "Times New Roman", serif`. Див. DEC-023. |

## Примітки

- Вигляд шрифтів залежить від операційної системи користувача; для чисел увімкнено `tabular-nums`.
- Нові ассети додавайте лише з сумісною ліцензією та записом у цю таблицю.

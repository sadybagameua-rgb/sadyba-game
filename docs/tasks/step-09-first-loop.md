Етап M (1/2): перші 30 хвилин — повна петля першого врожаю: ядро (пункти 0–7)
https://github.com/sadybagameua-rgb/sadyba-game/issues/32
# Етап M (частина 1/2): перші 30 хвилин гри — повна іграбельна петля «поле → урожай → гроші → розширення»

> **Спека з двох issue:** ця (спільні правила, рішення, аудит, пункти 0–7: ядро) і **#33** (пункти 8–16: UI петлі, радник, «Наступний крок» v2, підсумок циклу, звуки/анімації, e2e, DEC-061…066, PR). Прочитай **обидві повністю** перед стартом; друга частина посилається на імена з першої.

> **Старт:** нова сесія **від `main` після злиття етапів K і L**. Перед пунктом 0 перевір у `main`:
> - K: є `src/core/market.ts` (`marketPrice`, `anchorPrice`), `src/core/weather.ts` (`weatherForDate`, `isRainBlocked`, `applyDailyWater`), `src/core/mood.ts`, `src/core/random.ts` (`uniform01`), `src/data/climate.json`, `src/testUtils/marketFixture.ts`;
> - L: є `src/ui/selectors/layout.ts` (`selectLayoutMode`), `src/ui/toasts.ts`, `src/ui/selectors/sadyba.ts` (`selectSadybaOverview`), компоненти `renderSheet`/`renderToast` у `src/ui/components`, вкладки Садиба/Мапа/Поля/Техніка/Люди + «Ще».
>
> Якщо чогось із цього немає — **нічого не роби**, напиши в коментарі до цього issue «Чекаю злиття етапів K і L» і зупинись. Назви файлів/функцій K і L могли трохи змінитися при рев'ю — шукай через `rg`, а не вигадуй нові дублікати.

## Навіщо

Зараз новачок не може пройти гру від старту до прибутку: поле одне й умовне, урожай — константа, погода на врожай не впливає, добрив і захисту немає, а орендовані на мапі ділянки не обробляються. Етап M робить повну петлю «поле → урожай → гроші → розширення» іграбельною від початку до кінця.

**Що таке «перші 30 хвилин».** Темп гри фіксований: **1 ігрова доба = 1 реальна година** (VISION §2), без прискорення, перемотки чи пропуску часу. Тому перші ~30 реальних хвилин — це **старт циклу**:

1. стартовий екран → область (завжди 1 березня, весна);
2. короткі поради старого агронома бульбашками (можна вимкнути);
3. оренда першого поля за **реальною ставкою області**;
4. аналіз ґрунту → **план добрив** за реальними нормами;
5. вибір культури з **прогнозом прибутку** (ячмінь/соя, реальні ціни K);
6. закупівля насіння, добрив, гербіциду (пальне — для власної техніки);
7. культивація → внесення добрив → (якщо вікно сівби вже відкрите) сівба підрядником або власною технікою;
8. перші події росту: сходи, фази, погода області, відкриття вікна обприскування.

**Далі — реальний час.** Ячмінь росте ~125 ігрових діб, соя ~145 — це 5–6 реальних діб. Обприскування у вікні, збирання, склад, продаж на живому ринку, **підсумок циклу** (витрати/виручка/прибуток, чому такий урожай) і чітка наступна ціль «розширитися: друге поле» (яке **справді обробляється**) настають у наступні дні. Світ іде й без гравця — офлайн-прогрес до 14 ігрових діб (DEC-025); про події, що сталися за його відсутності, гравець дізнається з тосту «Поки вас не було» (L) і журналу. Картка «Наступний крок» завжди показує, що робити зараз, а під час очікування — коли настане наступна подія (дата й «через N діб», лише інформація).

## Незмінні правила (читай перед кожним пунктом)

- **Квота Copilot:** ти пишеш код і тести. Після **кожного** пункту — `commit` + `push`. Дозволено лише швидкий `npm run typecheck` перед push. **Не запускай** lint, test, build, audit, вимірювання бандла, скриншоти — перевірку робить рев'юер.
- **DEC-030:** логіка — лише в `src/core` і `src/ui/selectors` (чисті функції з тестами); вигляд — лише токени `theme.css` і компоненти `src/ui/components`. Жодних «магічних» кольорів/відступів у панелях.
- **Ліниві чанки цілі:** нові панелі/діалоги петлі, що не потрібні на першому екрані (підсумок циклу, прогноз, звуки), — через наявний механізм `lazySections`/динамічний `import()`. Стартовий бандл не тягне лінивих модулів статично.
- **Детермінізм (VISION §9):** будь-яка зміна світу — лише `Command` → `executeCommand`. Жодного `Math.random()`/`Date.now()` у `src/core`; випадковість — `uniform01`/`gaussian01` з `random.ts` (K) з ключем від `seed`.
- **Ціни й норми:** кожне число в нових JSON/константах має `source` (посилання + дата) або позначку `ASSUMPTION` з поясненням. Цін не вигадуй — бери з таблиць цієї спеки дослівно.
- **Тести без зашитих сум:** ціни живі (K). Очікувані гроші рахуй зі стану (`state.market.prices`, `anchorPrice`) або фіксуй через `withMarketPrices` (K).
- **Без сезонів і кінця (VISION §1–2, DEC-041):** жодних «кінець сезону»/скидань. Слово «сезон» у новому UI не вживай — кажи «цикл поля» або «урожай 2026».
- **Гра лише горизонтальна (L, DEC-059):** усі нові екрани перевіряй подумки на 852×393 і 1280×800; кнопки ≥ 44×44; нічого не виходить за шухляду/сцену L.
- **Українська:** увесь текст гри українською, коротко, без канцеляриту. Без політики, без досягнень, без персонажа гравця.
- **SaveState:** якщо після K і L `schemaVersion` = 39 — етап M робить **v40** (ключ `sadyba.save.v40`, резерв `sadyba.save.v40.backup`, `sadyba.save.v39` — першим у `LEGACY_SAVE_KEYS`). Якщо L уже підняв версію до N — роби N+1 і заміни «v40» у цій спеці на свою версію.
- **Не чіпай** історичні тексти DEC-001…060, `generatorVersion` каталогу полів і знімки каталогу.

## Ключове рішення: темп часу (власник: «НІ» на перемотку)

- Темп **фіксований**: 1 ігрова доба = 1 реальна година (VISION §2). У цьому етапі **не додавай** жодного способу пришвидшити, перемотати чи пропустити час: ні команди, ні кнопки «⏩», ні зміни швидкості годинника. Наявні `TIME_SCALES` у стані лишаються як є, UI їх не показує.
- Очікування заповнюється змістом, а не часом: прогноз до сівби, фази росту й фактори врожаю, події погоди, поради радника, картка «Наступний крок» з датою наступної події, офлайн-прогрес до 14 діб і повернення до вже зіграного.
- **Тести не чекають реального часу:** модульні тести просувають світ наявними командами `ADVANCE_TIME` (тестовий годинник = виклики рушія), а e2e — через `page.clock` Playwright і офлайн-прогрес при перезавантаженні (п. 15 частини 2). Це лише тестова інфраструктура, у грі її немає.

## Ключове рішення: економіка першого врожаю (реальні норми, баланс)

Поле старту — 20 га (`assumptions.initialFieldAreaHa`). Нижче — орієнтир для **Київської області (UA-32)**, ціни K на дату збирання (сезонна опорна ціна `anchorPrice`, без шуму), урожай = референтний × 1 (повний догляд, нормальна погода). Таблиця — для пояснення; у коді й тестах **усе рахується формулами** з даних п. 1.

| Стаття, 20 га | Соя (C-08), з аналізом ґрунту | Ячмінь ярий (C-03), з аналізом |
|---|---|---|
| Оренда (UA-32: 13 000 грн/га/рік, S7) | 260 000 | 260 000 |
| Аналіз ґрунту | 4 000 | 4 000 |
| Культивація (підрядник 700 грн/га) | 14 000 | 14 000 |
| Добрива за планом (норма − запас ґрунту; запас-приклад N35/P20/K40) | 103 608 (AN 15 + TSP 87 + MOP 34 кг/га) | 132 576 (AN 117 + TSP 66 + MOP 17 кг/га) |
| Внесення добрив (400 грн/га) | 8 000 | 8 000 |
| Насіння (норма × ціна каталогу) | 60 800 (95 кг × 32 грн) | 48 300 (175 кг × 13,8 грн) |
| Сівба (підрядник 1 000 грн/га) | 20 000 | 20 000 |
| Гербіцид 1 л/га × 1 200 + обприскування 400 грн/га | 32 000 | 32 000 |
| Збирання (підрядник 3 500 грн/га) | 70 000 | 70 000 |
| **Витрати** | **572 408** | **588 876** |
| Урожай: 2,43 / 3,99 т/га (Держстат 2025) × 20 га | 48,6 т | 79,8 т |
| Ціна на збиранні (K, anchor 08.09 / 15.07) | ≈ 16 394 грн/т | ≈ 6 142 грн/т |
| **Виручка** | **≈ 796 761** | **≈ 490 141** |
| **Прибуток** | **≈ +224 000 (+39 %)** | **≈ −99 000** |

Що з цього випливає для гри (і для тестів балансу в п. 7):
- Перший цикл **прибутковий, але не тривіальний**: соя з повним доглядом у плюсі в **кожній** області; без аналізу ґрунту (повна норма добрив) у UA-32 лише ≈ +97 000; без гербіциду (−25 % урожаю) ≈ +57 000; посуха (водний фактор 0,6) — збиток. Ячмінь у дорогих за орендою областях — збиток (у UA-51 Одеська, 3 500 грн/га, — ≈ +91 000). Це реальна агроекономіка 2025–2026, а не «кара».
- Стартові гроші (1 450 000) покривають цикл і лишають запас — «старт малий» (VISION §13) не ламаємо.
- Прогноз (п. 7) показує це гравцеві **до** сівби; радник радить культуру з найбільшим прогнозом, вікно сівби якої ще не минуло.

## Аудит: що є і чого бракує (`main` @ 0c07b84 + K `feat/living-market-weather-mood`)

| Крок петлі | Є зараз | Дірка (закриває M) |
|---|---|---|
| Старт | `StartOblastScreen` — лише список областей; старт 1 березня (K) | Немає інформації для вибору (оренда, клімат, прогноз), немає перемикача порад |
| Поле | Одне `state.field` (`'FIELD-01'`, 20 га); `RENT_PARCEL`/`BUY_PARCEL` списують гроші, але ділянка **не обробляється** (лише `catalog.parcels[id]`) | `fields: Field[]`, орендована/куплена ділянка стає полем (п. 2–3) |
| Оренда | `leaseCostPerHaPerYearUah: 18 000` (ASSUMPTION) — дорожче за **будь-яку** реальну ставку областей (1 000–13 000, S7); оренда **ніколи не спливає** | Ставка області × площа, строк 1 рік, продовження (п. 4) |
| Аналіз ґрунту | Ставить `soilAnalyzed = true`, але `npk` лишається `{0,0,0}` — аналіз нічого не дає | Детермінований запас NPK → план добрив дешевшає (п. 4) |
| Вводи | Насіння оплачується грошима в момент `SOW_CROP`; складу насіння/добрив немає | `inputs` (склад вводів), `BUY_INPUT`, витрата з запасу (п. 4) |
| Обробіток, добрива, захист | Немає | `TILL_FIELD`, `FERTILIZE_FIELD`, `SPRAY_FIELD` (п. 5) |
| Техніка | Власна — лише комбайн M-06 на збиранні; трактори й агрегати з каталогу не працюють | Підрядник **або** власний трактор + агрегат + оператор для кожної операції (п. 5) |
| Ріст | Фіксована тривалість; урожай = константа 4,2 / 2,8 т/га (ASSUMPTION) | Фази росту, FAO-56 водний баланс, заморозки, бур'яни, живлення → урожай (п. 6) |
| Збирання | Поза `harvestWindow` — `OUTSIDE_HARVEST_WINDOW`: дозріла культура може «застрягнути» назавжди | Збирати можна з `READY`; після кінця вікна — втрати на корені (п. 6) |
| Час | Фіксований темп 0,4 хв/с (1 доба = 1 год); `TIME_SCALES` 1…24 у стані, але не використовуються | Не змінюється: очікування заповнюють події росту, поради й дата наступної події в картці; тести — тестовий годинник |
| Задачі | Одна глобальна `activeTask` — друге поле чекало б першого | `activeTasks[]`: по одній на поле + рейс (п. 2–3) |
| Ціль/план | `nextGoal` (4 кроки, лише підрядник), без економіки | 12 кроків петлі, прогноз, підсумок циклу, наступна ціль (п. 7, 10, 13) |
| Радник, звуки | Немає (VISION §21–22 лише в тексті) | Радник-бульбашки, звукові ефекти з вимикачем (п. 9, 14) |

---

## 0. Гілка, спека, draft PR

- Гілка `feat/first-loop` від свіжого `main` (після K і L).
- Скопіюй обидві частини цієї спеки дослівно в `docs/tasks/step-09-first-loop.md` (якщо L зайняв інший номер кроку — візьми наступний вільний; у тексті документа номер кроку виправ).
- Відкрий **draft PR** «Етап M: перші 30 хвилин — повна петля першого врожаю» з посиланнями на обидва issue і чеклістом пунктів 0–16.

commit + push.

## 1. Дані й константи (без зміни поведінки)

### 1.1 `src/data/inputs.json` (створи дослівно) + zod-схема й `getInput(id)` у `src/data/catalog.ts`

```json
{
  "asOf": "2026-12-11",
  "inputs": [
    { "id": "SKU-02", "kind": "seed", "cropId": "C-03", "name": "Насіння ячменю ярого", "unit": "кг", "priceUahPerUnit": 13.8, "packUnits": 25, "source": "crops.json seedPriceUahPerTon 13 800 грн/т (наявне значення каталогу)", "assumption": false },
    { "id": "SKU-05", "kind": "seed", "cropId": "C-08", "name": "Насіння сої", "unit": "кг", "priceUahPerUnit": 32, "packUnits": 25, "source": "crops.json seedPriceUahPerTon 32 000 грн/т (наявне значення каталогу)", "assumption": false },
    { "id": "FERT-AN", "kind": "fertilizer", "name": "Аміачна селітра N34,4", "unit": "кг", "priceUahPerUnit": 27.8, "packUnits": 50, "nutrient": "n", "activeShare": 0.344, "source": "Оптові ціни УАПГ, листопад 2026: аміачна селітра N34,4 — 27 800 грн/т, https://agro-dobryva.com/blog/tsiny-dobryv-lystopad-2026/ (переглянуто 11.12.2026)", "assumption": false },
    { "id": "FERT-TSP", "kind": "fertilizer", "name": "Суперфосфат потрійний P46", "unit": "кг", "priceUahPerUnit": 44.2, "packUnits": 50, "nutrient": "p", "activeShare": 0.46, "source": "Там само: TSP P46 — 44 200 грн/т", "assumption": false },
    { "id": "FERT-MOP", "kind": "fertilizer", "name": "Калій хлористий K60", "unit": "кг", "priceUahPerUnit": 27.0, "packUnits": 50, "nutrient": "k", "activeShare": 0.6, "source": "Там само: MOP K60 — 27 000 грн/т", "assumption": false },
    { "id": "HERB-01", "kind": "herbicide", "name": "Гербіцид (умовний, бакова суміш)", "unit": "л", "priceUahPerUnit": 1200, "packUnits": 5, "ratePerHa": 1.0, "source": "ASSUMPTION: усереднена вартість гербіцидного захисту 1 200 грн/га при нормі 1 л/га; потребує дослідження за діючими речовинами", "assumption": true }
  ]
}
```
- `packUnits` — крок закупівлі (кількість округлюється вгору до кратного). Ціни вводів у цьому етапі **статичні** (на живий ринок K не додаємо — це окремий етап; DEC-061).

### 1.2 `src/data/operations.json` (дослівно) + схема й `getOperation(id)`

```json
{
  "asOf": "2026-12-11",
  "contractorLeadMinutes": { "value": 240, "source": "ASSUMPTION: підрядник приїжджає й готується ~4 год", "assumption": true },
  "operations": [
    { "id": "TILL", "name": "Передпосівна культивація", "implementModelId": "M-14", "contractorFeeUahPerHa": 700, "source": "Прайс ADAM/FERM «Послуги з захисту та догляду»: міжрядна культивація від 700 грн/га, https://adam.ua/en/products/p/posluhy-po-zakhystu-ta-dohliadom-za-posivamy (переглянуто 11.12.2026); ASSUMPTION: суцільна культивація за тією ж ставкою", "assumption": true },
    { "id": "FERTILIZE", "name": "Внесення добрив", "implementModelId": "M-18", "contractorFeeUahPerHa": 400, "source": "Там само: підживлення та внесення добрив від 400 грн/га", "assumption": false },
    { "id": "SOW", "name": "Сівба", "implementModelId": "M-15", "contractorFeeUahPerHa": 1000, "source": "ADAM/FERM: сівба технічних і зернових культур від 1 000 грн/га, https://adam.ua/en/products/p/posluhy-posivu-tekhnichnykh-ta-zernovykh-kultur (переглянуто 11.12.2026)", "assumption": false },
    { "id": "SPRAY", "name": "Обприскування гербіцидом", "implementModelId": "M-17", "contractorFeeUahPerHa": 400, "source": "ADAM/FERM: обприскування від 400 грн/га (переглянуто 11.12.2026)", "assumption": false },
    { "id": "HARVEST", "name": "Збирання", "implementModelId": "M-06", "contractorFeeUahPerHa": 3500, "source": "Житомирщина, липень 2026: обмолот зернових 2 500–4 000 грн/га, https://zemliak.com/news/biznes-u-seli/11059-do-4000-grn-za-gektar-kombayneri-nazvali-aktualni-cini-na-obmolot-zernovih (09.07.2026); наявне значення 3 500 у межах діапазону", "assumption": false }
  ]
}
```
- Тривалість роботи підрядника = `contractorLeadMinutes + ceil(areaHa / implement.workRateHaPerHour × 60)`, округлено **вгору до кратного 15** (рушій крокує по 15 хв). Для `HARVEST` — `workRateHaPerHour` M-06.
- `assumptions.contractorCostPerHaUah` (3 500) **видали**; усі місця читають `getOperation('HARVEST').contractorFeeUahPerHa`. `sowingDurationGameMinutes`, `harvestDurationGameMinutes` видали — тривалість рахує п. 5.

### 1.3 `src/data/agronomy.json` (дослівно) + схема й `getAgronomy(cropId)`

```json
{
  "asOf": "2026-12-11",
  "crops": [
    {
      "cropId": "C-03",
      "referenceYieldTPerHa": 3.99,
      "yieldSource": "Держстат, підсумки 2025 станом на 22.01.2026: ячмінь 3,99 т/га — https://superagronom.com/news/22053-v-ukrayini-naybilshe-yachmenyu-v-2026-zibrali-na-odeschini-a-lider-z-urojaynosti--hmelnichchina (04.02.2026)",
      "kc": { "ini": 0.3, "mid": 1.15, "end": 0.25 },
      "kcSource": "FAO-56, Table 12 (Barley)",
      "depletionFraction": 0.55,
      "depletionSource": "FAO-56, Table 22 (Barley p = 0,55)",
      "ky": 1.15,
      "kySource": "ASSUMPTION: FAO-33 Ky для ярої пшениці (1,15), застосовано до ячменю",
      "frostDamageBelowC": -6,
      "frostSource": "ASSUMPTION: ярий ячмінь переносить заморозки до −6 °C у ранніх фазах",
      "weedWindowPct": [5, 35],
      "phases": [
        { "fromPct": 0, "name": "Сходи" }, { "fromPct": 15, "name": "Кущіння" }, { "fromPct": 35, "name": "Вихід у трубку" },
        { "fromPct": 55, "name": "Колосіння" }, { "fromPct": 70, "name": "Налив зерна" }, { "fromPct": 90, "name": "Дозрівання" }
      ]
    },
    {
      "cropId": "C-08",
      "referenceYieldTPerHa": 2.43,
      "yieldSource": "Держстат, 2025: соя по Україні 24,3 ц/га — https://agrospravka.com.ua/yak-vyroshchuvaty-soyu-poltavska-2026/ (набір «Площі, валові збори та урожайність…», 24.07.2026)",
      "kc": { "ini": 0.4, "mid": 1.15, "end": 0.5 },
      "kcSource": "FAO-56, Table 12 (Soybeans)",
      "depletionFraction": 0.5,
      "depletionSource": "FAO-56, Table 22 (Soybeans p = 0,50)",
      "ky": 0.85,
      "kySource": "FAO-33, Ky для сої 0,85",
      "frostDamageBelowC": -2,
      "frostSource": "ASSUMPTION: сходи сої пошкоджуються при −2 °C і нижче",
      "weedWindowPct": [5, 35],
      "phases": [
        { "fromPct": 0, "name": "Сходи" }, { "fromPct": 15, "name": "Трійчасті листки" }, { "fromPct": 35, "name": "Бутонізація" },
        { "fromPct": 50, "name": "Цвітіння" }, { "fromPct": 70, "name": "Налив бобів" }, { "fromPct": 90, "name": "Дозрівання" }
      ]
    }
  ]
}
```
- `assumptions.barleyYieldPerHaTons` і `soybeanYieldPerHaTons` **видали** — урожай рахує п. 6 з `referenceYieldTPerHa`.

### 1.4 `src/core/config.ts` — додай у кінець `assumptions` (кожна з коментарем, як тут)

```ts
// Source: S7 (oblasts.json rent.value, грн/га/рік) — оренда поля старту за ставкою області (DEC-063).
// ASSUMPTION: оренда триває 1 ігровий рік; продовжити можна за 30 діб до кінця.
fieldLeaseRenewWindowDays: 30,
// ASSUMPTION: запас доступних N/P/K у шарі 0–30 см, кг д.р./га (діапазон до дослідження ґрунтів області).
soilSupplyKgPerHa: { n: [20, 50], p: [10, 30], k: [20, 60] },
// ASSUMPTION: без жодного живлення урожай падає до 70 % (закон мінімуму, лінійно до 100 % при повному покритті).
nutrientYieldFloor: 0.7,
// ASSUMPTION: необроблені від бур'янів посіви втрачають 25 % урожаю.
weedYieldLossPct: 25,
// ASSUMPTION: нижня межа водного фактора (повна посуха не дає 0, бо частину вологи дає ґрунт глибше 0,6 м).
waterYieldFloor: 0.2,
// ASSUMPTION: кожна доба заморозку нижче порогу культури — −10 % урожаю, сумарно не більше 60 %.
frostLossPctPerDay: 10,
frostLossCapPct: 60,
// ASSUMPTION: після кінця вікна збирання втрати на корені 0,5 %/добу, не більше 30 %.
lateHarvestLossPctPerDay: 0.5,
lateHarvestLossCapPct: 30,
// ASSUMPTION: Kc: початкова фаза до 15 % росту, лінійний підйом до 40 %, середина до 75 %, спад до 100 % (частки стадій FAO-56 узагальнено).
kcStagePct: { iniEnd: 15, devEnd: 40, midEnd: 75 },
```
- `leaseCostPerHaPerYearUah` **видали** (п. 4 бере ставку області).

### 1.5 Тести даних
`src/data/firstLoopData.test.ts`: кожен запис `inputs.json`, `operations.json`, `agronomy.json` має `source` або `assumption: true` (якщо `source` починається з «ASSUMPTION», то `assumption === true`); `implementModelId` існує в `machinery.json` і має `workRateHaPerHour`; для кожної культури з `crops.json` є агрономія; фази зростають за `fromPct` і починаються з 0; `seed`-вводи збігаються з `crop.seedSku`.

commit + push.

## 2. Типи й SaveState v40 (поля, вводи, цикли, кілька задач, радник)

### 2.1 `src/core/types.ts`
```ts
export type CropId = 'C-03' | 'C-08';
export type InputId = 'SKU-02' | 'SKU-05' | 'FERT-AN' | 'FERT-TSP' | 'FERT-MOP' | 'HERB-01';
export type OperationId = 'TILL' | 'FERTILIZE' | 'SOW' | 'SPRAY' | 'HARVEST';
export type Executor = 'CONTRACTOR' | 'OWN';
export type CostCategory = 'RENT' | 'SOIL' | 'SEED' | 'FERTILIZER' | 'HERBICIDE' | 'SERVICES' | 'FUEL';

export interface CropGrowth {
  sownAtMinute: number;
  sumEtcMm: number;           // потенційне водоспоживання культури за цикл
  sumEtaMm: number;           // фактичне
  frostLossPct: number;
  lateLossPct: number;
  weedsControlled: boolean;
  weedWindowMissed: boolean;
  lastPhaseIndex: number;
}
export interface FieldCycle {
  no: number;                 // 1, 2, … для цього поля
  openedAtMinute: number;
  costs: Record<CostCategory, number>;
}
export interface Field {
  fieldId: string;            // 'FIELD-01' для поля старту; id ділянки каталогу (`UA-32-F0123`) для розширення
  oblastId: string;           // область поля (погода й оренда)
  areaHa: number;
  tenure: 'NONE' | 'LEASED' | 'OWNED';
  leaseUntilMinute: number | null;
  soilAnalyzed: boolean;
  humusPct: number;
  moisturePct: number;
  waterMm: number;            // K
  npk: { n: number; p: number; k: number };   // запас ґрунту, кг д.р./га (видимий після аналізу)
  tilled: boolean;
  appliedNpk: { n: number; p: number; k: number }; // внесено в поточному циклі, кг д.р./га
  cropId: CropId | null;
  stage: 'FALLOW' | 'SOIL_ANALYSIS' | 'SOWN' | 'GROWING' | 'READY' | 'HARVESTING';
  progressPct: number;
  growthRemainingMinutes: number;
  growth: CropGrowth | null;
  previousCropId: string | null;
  cycle: FieldCycle;
}
export interface InputStock { quantity: number; valueUah: number } // середньозважена собівартість
export interface CycleReport {
  fieldId: string; cycleNo: number; cropId: CropId; areaHa: number;
  sownAtMinute: number; harvestedAtMinute: number;
  costs: Record<CostCategory, number>;
  harvestedTons: number; soldTons: number; revenueUah: number;
  factors: { water: number; nutrients: number; weeds: number; frost: number; late: number };
}
```
- `Field.leased: boolean` → замінюється на `tenure`. `FieldTask.targetFieldId: string`; `FieldTask.kind` += `'TILL' | 'FERTILIZE' | 'SPRAY'`; додай `FieldTask.executor: Executor`, `FieldTask.cropId?: CropId`.
- `Batch` += `cycleRef: string | null` (`${fieldId}#${cycleNo}`, для старих партій `null`).
- `WorldState`: `schemaVersion: 40`; `field` → `fields: Field[]` (перше поле — завжди поле старту `'FIELD-01'`); `activeTask` → `activeTasks: ActiveTask[]`; нові `inputs: Record<InputId, InputStock>`, `cycleHistory: CycleReport[]`, `adviser: { enabled: boolean; seenTipIds: string[] }`.
- Нові `Command` (payload — рівно так):
```ts
| { commandKey; commandType: 'BUY_INPUT'; payload: { inputId: InputId; quantity: number }; issuedAtGameMinute }
| { commandKey; commandType: 'TILL_FIELD'; payload: { fieldId: string; executor: Executor }; issuedAtGameMinute }
| { commandKey; commandType: 'FERTILIZE_FIELD'; payload: { fieldId: string; executor: Executor }; issuedAtGameMinute }
| { commandKey; commandType: 'SPRAY_FIELD'; payload: { fieldId: string; executor: Executor }; issuedAtGameMinute }
| { commandKey; commandType: 'ADVISER_SET'; payload: { enabled: boolean }; issuedAtGameMinute }
| { commandKey; commandType: 'ADVISER_TIP_SEEN'; payload: { tipId: string }; issuedAtGameMinute }
```
- Змінені payload: `RENT_FIELD { fieldId: string }`, `ANALYZE_SOIL { fieldId: string }`, `SOW_CROP { fieldId: string; cropId: CropId; executor: Executor }`, `HARVEST_FIELD { fieldId: string; executor: Executor }`.

### 2.2 `initialState.ts`
`fields: [createStartField(startOblastId)]`, де `createStartField` (експортуй з `src/core/fields.ts`, п. 3): `fieldId 'FIELD-01'`, `oblastId = startOblastId`, `areaHa = initialFieldAreaHa`, `tenure 'NONE'`, `leaseUntilMinute null`, `tilled false`, `appliedNpk {0,0,0}`, `growth null`, `cycle: { no: 1, openedAtMinute: 0, costs: zeroCosts() }`, вода/вологість — як у K. `activeTasks: []`, `inputs` — усі `InputId` з `{ quantity: 0, valueUah: 0 }`, `cycleHistory: []`, `adviser: { enabled: true, seenTipIds: [] }` (стартовий екран п. 8 частини 2 передає вибір гравця).

### 2.3 `src/core/save.ts` — v40 і міграція `migrateToV40(v39)`
- Схеми v40 (zod strict) для всіх нових полів; `stateSchemaV39` збережи **перед** v38 (як K зробив для v38): зміни в ланцюгу — за зразком K.
- Міграція: `fields = [{ ...field, fieldId: 'FIELD-01', oblastId: catalog.startOblastId, tenure: field.leased ? 'LEASED' : 'NONE', leaseUntilMinute: field.leased ? gameMinute + 365·1440 : null (ASSUMPTION: старий сейв не знав дати оренди — даємо повний рік від міграції), tilled: field.stage !== 'FALLOW' || field.cropId !== null, appliedNpk: field.cropId ? { ...crop.npk } : {0,0,0} (вже посіяне вважаємо удобреним — не карати старі сейви), growth: field.stage in GROWING/READY/HARVESTING/SOWN ? { sownAtMinute: gameMinute, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0, weedsControlled: true, weedWindowMissed: false, lastPhaseIndex: phaseIndex(progress) } : null, cycle: { no: 1, openedAtMinute: 0, costs: zeroCosts() } }]`, **плюс** для кожної `catalog.parcels[id]` з `mode` `rented`/`owned` — нове поле `createParcelField(catalogField, mode, since)` (п. 3; для `rented` — `leaseUntilMinute = since + parcelRentTermGameMinutes`). Якщо `field.soilAnalyzed` і `npk` нулі — заповни `npk = soilSupply(seed, 'FIELD-01')` (п. 4).
- `activeTasks = activeTask ? [{ ...activeTask, executor: activeTask.machineUnitId ? 'OWN' : 'CONTRACTOR' }] : []`; `batches` += `cycleRef: null`; `inputs` нулі; `cycleHistory: []`; `adviser: { enabled: false, seenTipIds: [] }` (досвідченого гравця порадами не вітаємо — він увімкне в налаштуваннях).
- **Вже зіграний цикл не ламається:** культура, що росте в старому сейві, дозріває в той самий час і збирається з фактором 1 за всім, крім погоди від моменту міграції (`sumEtc/sumEta` стартують з нуля, отже водний фактор рахується лише за решту росту).
- `main.ts`: ключі v40; `'sadyba.save.v39'` — на початок `LEGACY_SAVE_KEYS`; онови `rg "v39|schemaVersion: 39|literal\(39\)" src scripts` там, де мова про поточну схему (e2e теж).
- Тести (`save.test.ts`, наявні адаптуй): v39-сейв (з `serializeSave` + підміна версії й видалення нових полів, перерахунок checksum) → v40: одне поле `FIELD-01` з тим самим `areaHa`, `balance` без змін, `tenure` з `leased`; v39 з орендованою ділянкою каталогу → два поля; v39 з `activeTask` SOWING → `activeTasks.length === 1` і задача завершується в той самий `dueGameMinute`; v39 з культурою `GROWING` 60 % → після `ADVANCE_TIME` до дозрівання (тестовий годинник) збирається, урожай > 0; ланцюги v38/v37/v36/legacy → v40 не гублять гроші, працівників і партії; роундтріп v40 зберігає `inputs`, `cycleHistory`, `adviser`; `validateState` відхиляє: два поля з однаковим `fieldId`, дві задачі на одне поле, `inputs.quantity < 0`, `appliedNpk` від'ємний, `tenure 'LEASED'` без `leaseUntilMinute`.

commit + push.

## 3. Кілька полів і кілька задач у рушії (без зміни балансу)

Механічний рефакторинг — поведінка для одного поля **та сама**, усі наявні тести мають лишитися зеленими після адаптації назв.

- `src/core/fields.ts` (+ `fields.test.ts`): `getField(state, fieldId)` (кидає `FIELD_NOT_FOUND`), `homeField(state)` (= `fields[0]`), `createStartField`, `createParcelField(catalogField: FieldInstance, mode: 'rented'|'owned', sinceMinute)` (`fieldId = catalogField.id`, `oblastId = catalogField.oblastId`, `areaHa = catalogField.areaHa`, `tenure` LEASED/OWNED, `leaseUntilMinute`, вода/вологість — стартові K, `cycle.no 1`), `taskForField(state, fieldId)`, `zeroCosts()`.
- **Рушій:** усі `state.field` → поле з `payload.fieldId` (команди) або `homeField` там, де йдеться про сцену/погоду домашньої області. Ріст, вода (K `applyDailyWater`), `expire`-логіка — **у циклі по всіх полях**. Погода поля = `weatherForDate(seed, field.oblastId, date)` (кеш на добу в межах одного `DAILY_WORLD_UPDATE`, щоб не рахувати область двічі); `state.weather`/`weatherDay` лишаються погодою **домашньої** області (сцена, HUD).
- **Задачі:** `activeTasks` — не більше однієї на поле (`FIELD_BUSY`) і не більше одного рейсу `DELIVERY`. `dispatchDueEvents` шукає задачу за `taskId` у масиві; `ADVANCE_TIME` оновлює `remainingMinutes` кожної задачі. Перевірки «зайнятості» техніки й людей (K `busyWorkerIds`, фліт) — по всіх задачах: одна машина/працівник не може бути у двох задачах (`MACHINE_BUSY`, `OPERATOR_BUSY`).
- `RENT_PARCEL`/`BUY_PARCEL`: крім `catalog.parcels[id]` — `fields.push(createParcelField(...))`; `BUY_PARCEL` на вже орендованій ділянці міняє `tenure` на `OWNED` і `leaseUntilMinute = null` (поле лишається тим самим, цикл не скидається). Витрата оренди/купівлі йде в `cycle.costs.RENT` цього поля (купівля землі — **не** в RENT: це актив; у підсумок циклу не входить).
- Закінчення оренди ділянки каталогу (наявний цикл у `ADVANCE_TIME`): якщо на полі є культура або задача — **відкласти** до моменту після збирання (подія «Оренду ділянки … буде завершено після збирання»); інакше видалити і з `catalog.parcels`, і з `fields` (подія як зараз).
- **Селектори й UI:** усі `state.field`/`state.activeTask` у `src/ui` → `homeField(state)`/`taskForField(state, id)` або список полів. `selectFieldWorks(state, fieldId, cropId)` бере поле з `getField`. `selectActiveQuests` показує задачі всіх полів (підпис «Поле 2 · Сівба»). Сцена (`FarmScene`) — домашнє поле.
- `isTierUnlocked('progress-1')`: «є хоча б один `cycleHistory`» замість `state.field.previousCropId !== null` (старі сейви: або `previousCropId` будь-якого поля).
- Тести: `fields.test.ts`; у `engine.test.ts` — оренда ділянки каталогу додає поле, на ньому проходить `ANALYZE_SOIL` паралельно з задачею на `FIELD-01`; друга задача на те саме поле → `FIELD_BUSY`; та сама власна машина у двох задачах → `MACHINE_BUSY`; погода двох полів у різних областях різна (K-тест з двома областями, але через поля).

commit + push.

## 4. Оренда за ставкою області, аналіз ґрунту, склад вводів, план добрив

### 4.1 Оренда поля старту (DEC-063)
- `src/core/lease.ts`: `startFieldRentUah(state)` = `Math.round(oblast.rent.value × field.areaHa)` з `oblasts.json` (`rent.value` — грн/га/рік, S7); якщо значення відсутнє/0 → кидай `RENT_REFERENCE_MISSING` (тест: для всіх стартових областей є).
- `RENT_FIELD { fieldId }`: для `FIELD-01` — ця ставка; `tenure 'LEASED'`, `leaseUntilMinute = gameMinute + parcelRentTermGameMinutes`; ledger «Оренда поля на рік»; `cycle.costs.RENT += cost`. Повторний `RENT_FIELD` дозволено лише за `fieldLeaseRenewWindowDays` до кінця (`LEASE_NOT_RENEWABLE_YET`) — продовжує на рік від `leaseUntilMinute`. Для полів каталогу — продовження за `quoteParcel(field, 'rent')`.
- Кінець оренди `FIELD-01` (у `ADVANCE_TIME`): якщо культура/задача — відкласти до після збирання; інакше `tenure 'NONE'`, `leaseUntilMinute null`, подія «Оренда поля завершилась. Продовжте, щоб сіяти далі.». Поле `FIELD-01` **не видаляється** (воно — подвір'я старту).
- Подія за 30 діб до кінця будь-якої оренди: «Оренда <поле> спливає <дата>.» (один раз на строк — ключ у `processedCommandKeys`, напр. `LEASE-WARN-${fieldId}-${leaseUntilMinute}`).

### 4.2 Аналіз ґрунту дає запас NPK
- `src/core/agronomy.ts`: `soilSupply(seed, fieldId): {n,p,k}` = для кожного елемента `Math.round(min + (max − min) × uniform01(`${seed}:soil:${fieldId}:${el}`))` з `soilSupplyKgPerHa`. Фізично запас діє **завжди**; гравець бачить його й економить на добривах лише після аналізу.
- Завершення `SOIL_ANALYSIS`: `field.npk = soilSupply(...)`, подія «Аналіз ґрунту: N 34 · P 18 · K 41 кг/га. План добрив оновлено.»; `cycle.costs.SOIL += 4 000` (при запуску аналізу).
- Вимога `SOIL_NOT_ANALYZED` для сівби **прибери**: аналіз — вигідна рекомендація, а не стіна (без нього план добрив = повна норма).

### 4.3 Склад вводів і `BUY_INPUT`
- `BUY_INPUT { inputId, quantity }`: `quantity` > 0, ціле кратне `packUnits` (інакше `INVALID_QUANTITY`); `cost = Math.ceil(quantity × priceUahPerUnit)`; `INSUFFICIENT_FUNDS`; ledger «Закупівля: <назва> · <кількість> <од.>»; `inputs[id] = { quantity + q, valueUah + cost }`. Витрата з запасу — функція `consumeInput(state, id, qty): number` (повертає собівартість `valueUah × qty / quantity`, 2 знаки; кидає `INSUFFICIENT_INPUT`, якщо бракує).
- Ємності складу вводів у цьому етапі немає (ASSUMPTION: мішки й каністри зберігаються в наявній коморі) — запиши в DEC-061.

### 4.4 План добрив (чисті функції, `agronomy.ts`)
```ts
export function fertilizerNeedKgAiPerHa(field: Field, cropId: CropId): { n: number; p: number; k: number };
// norm = crop.npk (crops.json); supply = field.soilAnalyzed ? field.npk : {0,0,0};
// need_e = max(0, norm_e − supply_e − field.appliedNpk_e)
export function fertilizerPlan(field: Field, cropId: CropId): { inputId: 'FERT-AN'|'FERT-TSP'|'FERT-MOP'; kgPerHa: number; totalKg: number; buyKg: number }[];
// kgPerHa = ceil(need_e / activeShare); totalKg = ceil(kgPerHa × areaHa); buyKg = totalKg округлено вгору до packUnits; елементи з need 0 пропускаються
export function seedNeedKg(field: Field, cropId: CropId): number; // ceil(crop.seedRateKgPerHa × areaHa)
export function herbicideNeedL(field: Field): number;             // ceil(ratePerHa × areaHa × 10) / 10
export function nutrientFactor(field: Field, cropId: CropId): number;
// coverage_e = norm_e === 0 ? 1 : min(1, (supply_e + applied_e) / norm_e), де supply — ФІЗИЧНИЙ soilSupply (не лише після аналізу);
// factor = min_e (nutrientYieldFloor + (1 − nutrientYieldFloor) × coverage_e)
```
- Тести `agronomy.test.ts`: для поля `{ soilAnalyzed: true, npk: {35,20,40}, appliedNpk: 0, areaHa: 20 }` і сої план = AN 15 / TSP 87 / MOP 34 кг/га, `totalKg` 300 / 1 740 / 680, `buyKg` кратні 50; для ячменю 117 / 66 / 17; без аналізу соя → 117 / 131 / 100; `nutrientFactor` = 1 при повному внесенні, 0,7 при нульовому запасі й внесенні, монотонний; `soilSupply` детермінований і в межах діапазону.

commit + push.

## 5. Польові операції: підрядник або власна техніка

### 5.1 Чиста оцінка операції (`src/core/operations.ts` + `operations.test.ts`)
```ts
export interface OperationQuote {
  operation: OperationId; fieldId: string; executor: Executor;
  ok: boolean; code: string | null;          // перший блокер (коди нижче) або null
  feeUah: number;                            // підрядник: fee × areaHa; власна: 0
  fuelLiters: number;                        // власна: hours × tractor/combine fuelLitersPerHour (3 знаки); підрядник: 0
  hours: number;                             // areaHa / workRateHaPerHour (2 знаки)
  durationMinutes: number;                   // кратне 15 (див. п. 1.2); власна — без contractorLeadMinutes
  inputs: { inputId: InputId; quantity: number }[];   // що спишеться зі складу
  machineUnitIds: string[]; operatorWorkerId: string | null;
}
export function quoteOperation(state: WorldState, fieldId: string, operation: OperationId, executor: Executor, cropId?: CropId): OperationQuote;
export function ownExecutorFor(state: WorldState, operation: OperationId): { tractor: OwnedMachine | null; implement: OwnedMachine | null; reason: string | null };
```
- **Власна техніка:** для `HARVEST` — комбайн M-06 (`conditionPct > 10`) + оператор S-02 (як зараз). Для решти — власний агрегат `implementModelId` + власний трактор (M-01…M-05) з `powerHp ≥ implement.tractorPowerHpMin` (найслабший придатний) + оператор S-01 (`operatorBlockCode`); пальне — `hours × tractor.fuelLitersPerHour` зі складу пального. Коди: `NO_IMPLEMENT`, `NO_TRACTOR_POWER` (трактор є, але слабкий — у тексті потрібна потужність), `MACHINE_BUSY`, коди оператора з `staffing.ts`/K, `INSUFFICIENT_FUEL_STOCK`.
- **Спільні блокери (у такому порядку):** `FIELD_NOT_RENTED` (`tenure 'NONE'`), `FIELD_BUSY`, стадія поля (нижче), `WEATHER_BLOCKED` (погода **області поля**: дощ ≥ `rainBlockMm` або вологість > 85 % для TILL/SOW; дощ для SPRAY/FERTILIZE/HARVEST), `INSUFFICIENT_INPUT` (з `inputId` у повідомленні), `INSUFFICIENT_FUNDS` (для підрядника: `feeUah`).
- **Стадії:**
  - `TILL`: `stage 'FALLOW'`, `!tilled`, немає культури (`ALREADY_TILLED`, `FIELD_NOT_AVAILABLE`).
  - `FERTILIZE`: план `fertilizerPlan` не порожній (`NOTHING_TO_APPLY`); `FALLOW` (до сівби) **або** `GROWING` з `progressPct < 35` (підживлення; інакше `FERTILIZE_TOO_LATE`); списує всі позиції плану `totalKg`.
  - `SOW`: `FALLOW`, `tilled` (`SOIL_NOT_TILLED`), вікно сівби культури (`OUTSIDE_SOWING_WINDOW`), насіння `seedNeedKg`.
  - `SPRAY`: `GROWING`, `!growth.weedsControlled`, `progressPct` у `weedWindowPct` (`WEED_WINDOW_NOT_OPEN` / `WEED_WINDOW_MISSED`), гербіцид `herbicideNeedL`.
  - `HARVEST`: `READY` (`CROP_NOT_READY`). **`OUTSIDE_HARVEST_WINDOW` прибери** — див. п. 6.

### 5.2 Команди в рушії
- `TILL_FIELD`, `FERTILIZE_FIELD`, `SPRAY_FIELD`, `SOW_CROP`, `HARVEST_FIELD` — **одна** спільна гілка: `quote = quoteOperation(...)`; якщо `!quote.ok` → `reject(quote.code)`. Інакше: списати вводи (`consumeInput` → `cycle.costs.SEED|FERTILIZER|HERBICIDE`), підрядник → ledger «Підрядник: <операція> · <поле>» і `cycle.costs.SERVICES`; власна → `recordFuelMovement OUT` і `cycle.costs.FUEL += fuelLiters × marketPrice('SKU-55')` (оцінка за поточною ціною, 2 знаки). Запланувати задачу (`kind` = операція, `executor`, `machineUnitId`/`operationHours` як зараз для M-06).
- Ефекти **на старті** задачі: `SOW` → `cropId`, `stage 'SOWN'`; `HARVEST` → `stage 'HARVESTING'`. **На завершенні:** `TILL` → `tilled = true`; `FERTILIZE` → `appliedNpk += need` (кг д.р./га з плану); `SOW` → `stage 'GROWING'`, `growthRemainingMinutes` (наявні константи тривалості культур), `growth = { sownAtMinute, 0, 0, 0, 0, weedsControlled: false, weedWindowMissed: false, lastPhaseIndex: 0 }`; `SPRAY` → `growth.weedsControlled = true`; `HARVEST` → п. 6.4. Завершення власних робіт нараховує мотогодини, знос і години оператора — **та сама** логіка, що зараз для M-06 (винеси в одну функцію `creditOwnWork`).
- Подія старту: «<Підрядник|Власна техніка>: <операція> на <поле> · до <дата час>.» Події завершення — людські («Поле культивовано.», «Добрива внесено: N 15 · P 87 · K 34 кг д.р./га.», «Сою посіяно.», «Посіви оброблено від бур'янів.»).
- Тести `operations.test.ts` + `fieldOps.engine.test.ts`: повний ланцюг підрядником на 20 га — кожна операція списує рівно `quote.feeUah` і вводи, тривалість = формула п. 1.2; власний M-03 + M-14 + оператор S-01 культивує без плати, списує `hours × 16` л; M-01 (45 к.с.) + M-14 → `NO_TRACTOR_POWER`; дощ у області поля → `WEATHER_BLOCKED`, у іншій області — ні; `SOW` без культивації → `SOIL_NOT_TILLED`; `SPRAY` до 5 % → `WEED_WINDOW_NOT_OPEN`; паритет: `quoteOperation(...).code` = код відмови рушія для 8 станів (як `fieldWorks.parity.test.ts`).

commit + push.

## 6. Ріст, погода й урожай (DEC-062)

### 6.1 Добовий крок культури (`agronomy.ts`, чисті функції)
```ts
export function kcAt(cropId: CropId, progressPct: number): number;
// ini до kcStagePct.iniEnd; лінійно ini→mid до devEnd; mid до midEnd; лінійно mid→end до 100 (2 знаки)
export function phaseIndex(cropId: CropId, progressPct: number): number; // остання фаза з fromPct ≤ progress
export function applyCropDay(field: Field, day: WeatherDay): { field: Field; frostHit: boolean };
// для stage GROWING:
//   TAW = soilWaterCapacityMm; p = depletionFraction; etc = kcAt × day.et0Mm;
//   ks = min(1, field.waterMm / ((1 − p) × TAW)); eta = ks × etc;
//   waterMm' = clamp(waterMm + day.rainMm − eta, 0, TAW) (замість K-шного випаровування 0,5·ET0 для цього поля);
//   growth.sumEtcMm += etc; growth.sumEtaMm += eta (3 знаки);
//   if (day.tMinC <= frostDamageBelowC) frostLossPct = min(frostLossCapPct, frostLossPct + frostLossPctPerDay), frostHit = true;
//   if (!weedsControlled && progressPct > weedWindowPct[1]) weedWindowMissed = true;
// для інших стадій — K-шний applyDailyWater без змін
export function waterFactor(growth: CropGrowth, cropId: CropId): number;
// sumEtc === 0 ? 1 : clamp(1 − ky × (1 − sumEta / sumEtc), waterYieldFloor, 1)
export function yieldFactors(field: Field, seed: number): CycleReport['factors'];
// water; nutrients = nutrientFactor (фізичний запас); weeds = weedsControlled ? 1 : 1 − weedYieldLossPct/100;
// frost = 1 − frostLossPct/100; late = 1 − lateLossPct/100
export function expectedYieldT(field: Field, seed: number): number;
// areaHa × referenceYieldTPerHa × добуток факторів (3 знаки)
```

### 6.2 У рушії
- `DAILY_WORLD_UPDATE`: для кожного поля після K-шного оновлення погоди — `applyCropDay(field, weatherOfFieldOblast)`; `moisturePct` з `waterMm` (K). Події: зміна фази («Соя: цвітіння (50 %).» — коли `phaseIndex` > `lastPhaseIndex`), відкриття вікна обприскування (один раз), пропущене вікно («Бур'яни взяли гору: −25 % урожаю.»), заморозок («Заморозок −3 °C пошкодив сою: −10 % урожаю.»), сильний водний стрес (коли `ks < 0,5` уперше за цикл: «Соя страждає від посухи.»).
- Після дозрівання (`READY`) і після `harvestWindow.end` (за календарем поточного року дати) — `lateLossPct += lateHarvestLossPctPerDay` до `lateHarvestLossCapPct`; одна подія при першому дні втрат («Урожай осипається: збирайте якнайшвидше.»).

### 6.3 `selectFieldAgronomy(state, fieldId)` (`src/ui/selectors/fieldAgronomy.ts` + тест)
Для UI «Поля → Стан» і радника: фаза (назва, індекс, наступна фаза і % до неї), вода (`waterMm`, % від TAW, `ks`, текст «норма/стрес/посуха»), живлення (покриття N/P/K у %, після аналізу — з запасом), бур'яни (стан: «вікно через N %», «відкрито», «оброблено», «пропущено»), заморозок (%), очікуваний урожай `expectedYieldT` і т/га, і фактори текстом «Вода 92 % · Живлення 100 % · Бур'яни 100 % · Заморозки 100 %».

### 6.4 Збирання
- На завершенні `HARVEST`: `quantity = expectedYieldT(field, seed)` (≥ 0); партія як зараз + `cycleRef = ${fieldId}#${cycle.no}`; `cycleHistory.push({ ...costs з поля, harvestedTons: quantity, soldTons: 0, revenueUah: 0, factors, sownAtMinute, harvestedAtMinute })`; поле: `previousCropId`, `cropId null`, `stage 'FALLOW'`, `progressPct 0`, `tilled false`, `appliedNpk {0,0,0}`, `growth null`, `cycle = { no: no + 1, openedAtMinute: gameMinute, costs: zeroCosts() }`. Подія «Зібрано 48,6 т сої (2,43 т/га). Урожай на складі.».
- `SELL_BATCH` і завершення `DELIVERY`: якщо `batch.cycleRef` — додай `soldTons` і `revenueUah` у відповідний `CycleReport`.
- `completeSeasonIfCropsCleared` → перейменуй на `unlockAfterFirstCycle` (ті самі UI-04/UI-10), без слова «сезон» у подіях.
- Тести `growth.engine.test.ts`: вологий сценарій (підстав `weatherDay` через чисту функцію) → `waterFactor ≈ 1`; суха серія → фактор знижується монотонно, не нижче 0,2; заморозок −3 °C на сої в `GROWING` → −10 %, на ячмені — без втрат; пропущене вікно → `weeds 0,75`; урожай = формула; дозріле поле збирається поза `harvestWindow`, а втрати ростуть 0,5 %/добу після кінця вікна до 30 %; детермінізм: два прогони петлі з одним seed → однаковий урожай.

commit + push.

## 7. Економіка циклу, прогноз і тести балансу

- `src/ui/selectors/cropForecast.ts` (+ тест):
```ts
export interface ForecastLine { category: CostCategory | 'REVENUE'; label: string; amountUah: number; note: string | null; source: string | null }
export interface CropForecast {
  cropId: CropId; fieldId: string; executor: Executor;
  sowingWindowText: string; canStillSow: boolean; expectedHarvestDate: string;
  yieldTPerHa: number; tons: number; priceUahPerT: number; priceNote: string;
  lines: ForecastLine[]; costsUah: number; revenueUah: number; profitUah: number; marginPct: number;
  recommended: boolean; warnings: string[];
}
export function selectCropForecast(state: WorldState, fieldId: string, cropId: CropId, executor?: Executor): CropForecast;
export function selectCropForecasts(state: WorldState, fieldId: string): CropForecast[]; // обидві культури, recommended — найбільший profit серед canStillSow
```
  - Витрати: оренда — **уже сплачена** в цьому циклі (`cycle.costs.RENT`) або річна ставка, якщо ще не орендовано; аналіз — якщо ще не зроблено (як рекомендація; рядок «Аналіз ґрунту здешевить добрива» з різницею); насіння, добрива (план), гербіцид — за ціною `inputs.json` мінус уже наявний запас (оцінка за собівартістю складу); операції — `quoteOperation(...).feeUah` (підрядник) або пальне × `marketPrice('SKU-55')` (власна); уже витрачене в циклі (`cycle.costs`) додається як факт.
  - Дата збирання = дата сівби (сьогодні або початок вікна) + тривалість культури; ціна = `anchorPrice(cropId, expectedHarvestDate)` (K) — «за сезонною опорною ціною, без коливань ринку»; урожай = `referenceYieldTPerHa × nutrientFactor(після плану = 1) × 1 × 1` — «за нормальної погоди й повного догляду».
  - `warnings`: «Вікно сівби минуло», «Прогноз у мінусі: оренда <ставка> грн/га з'їдає маржу», «Без гербіциду −25 %».
- `src/ui/selectors/cycleReport.ts` (+ тест): `selectCycleReport(state, fieldId, cycleNo)` → рядки витрат за категоріями, виручка (продано + `(harvestedTons − soldTons) × marketPrice` як «на складі за ринком сьогодні»), прибуток, маржа, фактори урожаю текстом і **одне** речення-пояснення найбільшої втрати («Найбільше коштувала посуха в липні: −18 % урожаю.»); `selectLatestCycleReport(state)`.
- **Тести балансу** `src/core/firstLoopBalance.test.ts` (ціни через `withMarketPrices` = `anchorPrice` на дату збирання; погода — чиста підстановка «норма»: `ks = 1`):
  - для **кожної** стартової області (`startOblastIds`) соя з аналізом ґрунту й повним доглядом підрядником: `profitUah > 0`, і `costsUah ≥ 250 000` (цикл не тривіальний);
  - UA-32: соя з аналізом — прибуток у межах `[150 000; 300 000]` (точне значення залежить від запасу ґрунту з seed; орієнтир таблиці ≈ +224 000), без аналізу — менше рівно на різницю вартості плану добрив мінус 4 000 за аналіз; ячмінь з аналізом < 0; UA-51: ячмінь з аналізом > 0;
  - без гербіциду прибуток менший рівно на `0,25 × виручка − витрати на гербіцид і обприскування`;
  - водний фактор 0,6 → збиток для сої в UA-32;
  - **інтеграційний прогін петлі командами з тестовим годинником** (UA-32, seed 20260301). Тестовий годинник — допоміжна функція лише для тестів `advanceDays(state, days)` у `src/testUtils/testClock.ts`: викликає `ADVANCE_TIME` кроками по добі (або одним викликом), як це робить реальний/офлайн-годинник; **у `src/core` і UI нічого не додає**. Сценарій: `RENT_FIELD` → `ANALYZE_SOIL` → `advanceDays` до завершення аналізу → `BUY_INPUT` (насіння, добрива, гербіцид за планом) → `TILL_FIELD` → `FERTILIZE_FIELD` → `advanceDays` до відкриття вікна сівби → `SOW_CROP` (якщо `WEATHER_BLOCKED` — `advanceDays(1)` до сухого дня) → `advanceDays` до відкриття вікна обприскування → `SPRAY_FIELD` → `advanceDays` до `READY` → `HARVEST_FIELD` → `advanceDays` до завершення збирання → `SELL_BATCH` усе.
  - Перевірки: `cycleHistory[0].revenueUah > 0`; `balance` = старт − витрати + виручка (до копійки за ledger); кількість команд-рішень гравця (без `ADVANCE_TIME`) ≤ 15 — стільки рішень займає весь цикл, а перші ~30 хвилин гри покривають старт циклу до сівби й перших подій росту; **офлайн-еквівалентність:** той самий сценарій, де просування часу робить `advanceOfflineTime` (наявна функція `gameClock.ts`, `lastRealTimestamp` зсунуто в минуле, з лімітом 14 діб за виклик), дає той самий `cycleHistory` і `balance`.

commit + push.

**Далі — частина 2/2 (пункти 8–16):** стартовий екран, радник, «Наступний крок» v2, «Поля», «Склад»/закупівля, підсумок циклу й наступна ціль, анімації/звуки, e2e «пройти повну петлю», документи, DEC-061…066, PR. Посилання: **#33**.



---

Етап M (2/2): перші 30 хвилин — UI петлі, радник, підсумок, звуки, e2e, DEC-061…066 (пункти 8–16)
https://github.com/sadybagameua-rgb/sadyba-game/issues/33
# Етап M (частина 2/2): перші 30 хвилин гри — UI петлі, радник, «Наступний крок» v2, підсумок, звуки, e2e, DEC-061…066

> Це частина 2/2 специфікації етапу M. Частина 1/2 — **#32** (старт після злиття K і L, незмінні правила, рішення про фіксований темп часу й економіку, аудит, пункти 0–7: дані, SaveState v40, кілька полів, операції, ріст і урожай, прогноз і баланс). **Правила з частини 1 діють і тут**: commit + push після кожного пункту, лише швидкий typecheck, без lint/test/build/audit/скриншотів; DEC-030; ліниві чанки цілі; лише горизонтальна гра; українська.

Усі нові екрани — у шухлядах/картках оболонки L (`renderSheet`, `renderToast`, `renderStatTile`, `renderSegmented`, `renderHudChip`), без власних оверлеїв. Кожна кнопка дії: `data-*` атрибут + команда через наявний шлях `dispatch`/`runCommand` у `main.ts` (той самий, що для `data-action="goal"`), ≥ 44×44, `disabled` + коротка причина з `messageForCode`.

## 8. Стартовий екран: область з підказками, весна, поради

- `src/ui/selectors/startOblasts.ts`: розшир `selectStartOblasts()` до `{ id, name, fieldCount, rentUahPerHaYear, rentLabel ('S7, 11.2025' | 'довідкове, за сусідньою областю: …'), annualPrecipMm, julyMeanC, bestCrop: { cropId, name, profitUah } }`: оренда — `oblasts.json`; клімат — `climate.json` K (сума `precipMm`, середнє `(tMaxC + tMinC)/2` липня); `bestCrop` — `selectCropForecasts(createInitialState(seed, id), 'FIELD-01')` з орендою за ставкою області (обчислюй ліниво й кешуй на сесію — 27 прогнозів, без DOM).
- `StartOblastScreen` (горизонтальна розкладка, `phone`: список областей ліворуч зі скролом, картка обраної праворуч; `desktop`: те саме ширше):
  - заголовок «Нове господарство · весна, 1 березня 2026»;
  - картка області: «Оренда 13 000 грн/га на рік (S7)», «Опади 618 мм/рік · липень +20 °C», «Найвигідніший старт: соя ≈ +224 000 грн за перший урожай (прогноз)»;
  - перемикач «Поради агронома» (увімкнено за замовчуванням; `data-adviser-toggle`);
  - кнопка «Почати» (`data-action="start-game"`, як зараз).
- Після «Почати»: `createInitialState(seed, id)` + `ADVISER_SET { enabled }` за перемикачем; відкривається «Садиба» з карткою «Наступний крок» у `peek`.
- Тести: селектор (оренда й клімат для UA-32 і UA-51, `bestCrop.cropId` — соя для UA-32), рядковий рендер (є перемикач, «весна, 1 березня»).

commit + push.

## 9. Радник — старий агроном (VISION §21, DEC-065)

- Персонаж: **Степан Іванович, старий агроном** (портрет — наявний `Portrait` з `src/ui/components` з фіксованим seed `'adviser'` або SVG-іконка `sprout` у колі, якщо `Portrait` не підходить для не-працівника). Він не персонаж гравця — лише радник.
- `src/ui/selectors/adviser.ts` (+ тест): `selectAdviserTip(state, loopStep): AdviserTip | null`, де `AdviserTip = { id; text; actionLabel?; actionAttr? }`. Повертає **першу** незакриту пораду (`!adviser.seenTipIds.includes(id)`) з правил нижче, якщо `adviser.enabled`. Тексти ≤ 140 символів, дослівно:

| id | Коли | Текст |
|---|---|---|
| `welcome` | старт, поле не орендоване | «Я Степан Іванович, сорок років на землі. Почнімо з малого: орендуйте поле — я підкажу далі.» |
| `soil` | орендовано, аналізу немає | «Не сійте наосліп. Аналіз ґрунту за 4 000 грн покаже, скільки добрив не треба купувати.» |
| `crop` | аналіз є, культуру не обрано | «Порівняйте прогноз. Цього року соя вигідніша; ячмінь при такій оренді може піти в мінус.» (друге речення — лише якщо прогноз ячменю < 0) |
| `inputs` | обрано культуру, бракує вводів | «Купіть насіння, добрива й гербіцид наперед — кнопка в картці рахує кількість за нормою.» |
| `till` | вводи є, не культивовано | «Спершу культивація: розпушить ґрунт і знищить сходи бур'янів.» |
| `window` | культивовано, вікно сівби ще не відкрилось | «Соя любить теплий ґрунт — сіяти з 15 квітня. Поки чекаємо, підготуйте все: час іде сам, і поле не чекатиме.» |
| `rain` | наступна дія заблокована дощем | «По мокрому не їдьте — ущільните ґрунт. Перечекаймо до сухого дня.» |
| `weeds` | відкрилось вікно обприскування | «Бур'яни пішли! Обприскайте зараз — пропустите, втратите чверть урожаю.» |
| `drought` | перше повідомлення про посуху (водний стрес) | «Суховій тягне вологу. Тут ми безсилі — зрошення буде пізніше. Тримаймося.» |
| `frost` | перший заморозок із втратами | «Приморозок прихопив сходи. Така наша земля — у прогнозі на наступний рік врахуємо.» |
| `harvest` | `READY` | «Дозріло! Збирайте, поки не осипалось — після кінця вікна щодня втрачаємо.» |
| `sell` | є непродана партія циклу | «Ціна гуляє. Продати можна зараз або почекати — на «Базарі» видно графік.» |
| `expand` | є `cycleHistory`, прибуток > 0 | «Перший урожай у плюсі. Тепер — друге поле: земля годує того, хто її має більше.» |

- Компонент `src/ui/components/AdviserBubble.ts` (+ тест): бульбашка з портретом, текстом, кнопками «Зрозумів» (`data-adviser-seen="<id>"` → `ADVISER_TIP_SEEN`), необов'язкова дія (`actionAttr`), «Вимкнути поради» (`data-adviser-off` → `ADVISER_SET false`). Розташування: над карткою «Наступний крок» у лівому нижньому куті сцени (не перекриває рейку й HUD; на `phone` максимум `min(360px, 46vw)`), `role="status"`, `aria-live="polite"`. Одна бульбашка за раз, без затемнення екрана, без блокування гри.
- «Налаштування» (L): перемикач «Поради агронома» (`ADVISER_SET`) і кнопка «Показати поради знову» (очищення `seenTipIds` — `ADVISER_SET { enabled: true }` з прапорцем скидання: додай у payload необов'язкове `resetSeen?: boolean`).
- Тести: правила по черзі на станах петлі; вимкнений радник → `null`; закрита порада не повертається; рендер бульбашки (кнопки, aria).

commit + push.

## 10. «Наступний крок» v2

- `src/ui/selectors/loopStep.ts` (+ тест) **замінює** логіку `nextGoal.ts` (L використовує `selectNextGoal` у `selectSadybaOverview` — перепідключи на нове API, старий файл видали разом із тестами, які покриває новий):
```ts
export type LoopStepId = 'RENT' | 'SOIL' | 'CROP' | 'INPUTS' | 'TILL' | 'FERTILIZE' | 'SOW' | 'SPRAY' | 'GROW' | 'HARVEST' | 'SELL' | 'REVIEW';
export interface LoopAction { label: string; attr: string; command?: Command; enabled: boolean; code: string | null; costText: string | null }
export interface NextEventHint { text: string; date: string; inDays: number }  // лише інформація, без дії
export interface LoopStepView {
  id: LoopStepId; index: number; total: 12; title: string; detail: string;
  primary: LoopAction;                 // одна головна дія
  secondary: LoopAction[];             // ≤ 2: «Власна техніка», «Прогноз», «На Базар»
  nextEvent: NextEventHint | null;     // коли крок — очікування: «Сходи сої · 24 квітня · через 9 діб»
  fieldId: string;
}
export function selectLoopStep(state: WorldState, selectedCropId: CropId, fieldId?: string): LoopStepView;
```
  - Порядок: `RENT` (оренда, ціна з п. 4) → `SOIL` (рекомендовано; `secondary`: «Пропустити аналіз» переходить до `CROP` локально в UI-стані, не в сейві) → `CROP` (вибір культури з прогнозом: `primary` «Обрати сою · +224 000 (прогноз)», `secondary` «Порівняти» — відкриває прогноз п. 11) → `INPUTS` (одна кнопка «Купити все за планом · 168 400 ₴» — послідовність `BUY_INPUT` для бракуючих позицій; якщо грошей бракує на все — `disabled` з сумою) → `TILL` → `FERTILIZE` → `SOW` (якщо вікно ще не відкрите — `primary` вимкнено, `nextEvent` «Вікно сівби сої · 15 квітня · через 44 доби») → `SPRAY` (у вікні) → `GROW` (фаза, %, фактори коротко; `nextEvent` — наступна фаза, відкриття вікна обприскування або дозрівання) → `HARVEST` → `SELL` (продати все за поточною ціною; `secondary` «На Базар») → `REVIEW` (відкрити підсумок, п. 13).
  - Коли триває задача поля — `primary` вимкнено, у `detail` прогрес «Культивація · 34 % · ще 2 год».
  - Якщо дія заблокована дощем — `detail` «Дощ: робота можлива в сухий день», без жодної кнопки часу.
  - `nextEvent` — **текст, не кнопка**: наступна передбачувана подія з календаря й задач (кінець задачі за `dueGameMinute`, наступна фаза/дозрівання з `growthRemainingMinutes` і порогів фаз, відкриття вікна сівби чи обприскування). Час іде лише сам.
  - Виконавець за замовчуванням — `'OWN'`, якщо `quoteOperation(..., 'OWN').ok`, інакше `'CONTRACTOR'`; у `secondary` — альтернатива з ціною («Підрядник · 14 000 ₴» / «Власна техніка · 52 л»).
  - `primary.command` завжди дорівнює команді, яку рушій прийме (паритетний тест: для 12 станів `executeCommand(state, primary.command).ok === primary.enabled`).
- **Картка «Наступний крок»** у «Садибі» (L `renderSadybaPeek`/`Overview`): `Крок 4/12` + 12 точок (компактно, на `phone` — смужка прогресу замість точок, якщо не вміщується), заголовок, одна головна кнопка, ≤ 2 вторинні, рядок `nextEvent` (`data-next-event`), вибір культури (`data-crop-choice`) — лише на кроці `CROP`/`SOW`. Довгий `detail` — лише у `half`/`full`.
- Події росту, що сталися, поки гравця не було (сходи, фаза, вікно обприскування, дозрівання), показуються в наявному тості «Поки вас не було» (L) і в журналі — нічого нового для цього не додавай, лише переконайся, що нові події рушія (п. 6 частини 1) потрапляють у `eventLog`.
- Тести: `loopStep.test.ts` (12 станів з `testUtils` фікстур — додай `src/testUtils/loopFixture.ts` з функцією `stateAtStep(id: LoopStepId)`, що будує стан командами п. 7 частини 1 і тестовим годинником `advanceDays`), паритет, `nextEvent` для кроків `SOW` (вікно ще не відкрите) і `GROW`, рядковий рендер картки (`Крок 4/12`, рівно одна `data-action="goal"`, немає жодної кнопки прискорення/перемотки часу).

commit + push.

## 11. «Поля»: кілька полів, роботи з вибором виконавця, стан культури, прогноз

- Аркуш «Поля» (L): у `headerExtra` — перемикач полів (`renderSegmented` або `select` 44 px, `data-field-choice`), підпис «Поле старту · 20 га» / «UA-32-F0123 · 37 га · орендовано до 01.03.2027». Обране поле — UI-стан (`sessionStorage`, не сейв).
- **«Роботи»** (`renderFieldWorks`): список 5 операцій + аналіз ґрунту для обраного поля з `quoteOperation` для обох виконавців: назва, статус (зроблено/доступно/заблоковано — причина), кнопки «Підрядник · 14 000 ₴ · 4 год» і «Власна техніка · 52 л · 3 год» (`data-field-op="TILL"` `data-executor="CONTRACTOR"` `data-field-id`). Наявний `selectFieldWorks` переведи на `quoteOperation` (паритет зберігається).
- **«Стан»**: `selectFieldAgronomy` — фаза з індикатором фаз (6 сегментів), вода (смужка, `ks`), живлення N/P/K (три смужки), бур'яни, заморозки, «Очікуваний урожай: 46,1 т (2,31 т/га)» і фактори текстом.
- **Прогноз** (лінивий модуль `renderCropForecast.ts`, відкривається з картки «Наступний крок» і з «Роботи»): дві колонки (соя / ячмінь), рядки `ForecastLine` з джерелом у `<details>`, підсумок прибутку (зелений/червоний через токени `--color-positive`/`--color-negative`; якщо їх немає — додай у `theme.css`), `warnings`, кнопка «Обрати» (`data-crop-choice`).
- «Мапа»: на орендованих/куплених ділянках у шухляді ділянки — кнопка «Відкрити поле» (`#/polya` + вибір цього поля).
- Тести: рядкові рендери (кнопки обох виконавців з причинами; `data-field-choice` для двох полів; прогноз з двома колонками).

commit + push.

## 12. «Склад»: вводи й закупівля за планом; продаж з підказкою

- `selectStorage` (L) + блок **«Насіння, добрива, засоби захисту»**: для кожного `InputId` — запас, потреба за планом обраного поля/культури, кнопка «Докупити 1 750 кг · 77 350 ₴» (`data-buy-input="FERT-TSP"` `data-quantity`), загальна кнопка «Купити все за планом» (та сама, що в п. 10). Ціна й джерело — у `title`/`<details>`.
- Партія зерна з циклу: поруч із «Продати» — «Ціна сьогодні 16 420 ₴/т · середня за 30 діб 16 100 ₴/т» (з `market.history` K) і кнопка «На Базар» (`#/bazar`).
- Пальне: без змін (K/L), але підказка «Потрібно для власної техніки: ≈ 52 л на культивацію» з `quoteOperation`, якщо в гравця є власний трактор.
- Тести: селектор (потреба = план; кнопка вимкнена при нестачі коштів), рендер.

commit + push.

## 13. Підсумок циклу й наступна ціль

- Лінивий модуль `src/ui/panels/cycle/renderCycleSummary.ts` у модальній шухляді `renderSheet({ id: 'cycle-summary', modal: true, size: 'wide', state: 'full' })`. Відкривається автоматично **один раз**, коли перша партія циклу повністю продана або через 3 ігрові доби після збирання (що раніше; прапорець «показано» — у `adviser.seenTipIds` як `cycle-summary:${fieldId}#${no}`, щоб не додавати поле в сейв), і вручну з кроку `REVIEW` / «Поля → Історія».
  - Вміст: «Урожай 2026 · Соя · 20 га»; великі числа: **Виручка**, **Витрати**, **Прибуток** (+ маржа %); таблиця витрат за категоріями; «Урожай 2,31 т/га із 2,43 можливих» і фактори (Вода 95 % · Живлення 100 % · Бур'яни 100 % · Заморозки 100 %) + речення-пояснення з `selectCycleReport`; анімація лічильника прибутку (п. 14).
  - **Наступна ціль** (`src/ui/selectors/nextExpansion.ts` + тест): `selectNextExpansion(state)` → до 3 варіантів, перший — головний:
    1. «Друге поле» — найдешевша за орендою вільна ділянка T1–T3 у стартовій області з позитивним прогнозом сої (`selectCropForecast` на тимчасовому полі з `createParcelField`): назва, площа, оренда, прогноз; кнопка «Орендувати» (`RENT_PARCEL`) і «Показати на мапі» (`#/mapa` з фокусом ділянки — наявний механізм фокусу мапи; якщо його немає — лише перехід на `#/mapa` і підсвітка за `data-parcel-id`);
    2. «Засіяти поле знову» — дата найближчого вікна сівби, перевірка оренди (якщо спливає — «Продовжити оренду» `RENT_FIELD`);
    3. «Власна техніка» — скільки заплачено підрядникам за цикл vs вартість мінімального комплекту (трактор M-03 + культиватор M-14 + сівалка M-15 + обприскувач M-17 + розкидач M-18 з `machinery.json`) → «окупиться за ≈ N циклів на цій площі» (лише інформація, кнопка «До Техніки»).
  - Головна ціль потрапляє в картку «Наступний крок» (крок `REVIEW` → після закриття підсумку картка показує «Розширення: друге поле»), і петля для нового поля починається з `RENT`/`SOIL` уже на ньому.
- Тести: селектор розширення (вибирає найдешевшу з позитивним прогнозом; без грошей — вимкнено з сумою), рендер підсумку (усі категорії, знак прибутку).

commit + push.

## 14. Відчуття гри: тости, анімації, звуки, сцена

- **Тости (L `toasts.ts`)** для кожної команди петлі: успіх — людська подія з рушія (5 с), відмова — `messageForCode` (до закриття). Додай у `messageForCode` українські тексти **всіх** нових кодів (`FIELD_BUSY`, `MACHINE_BUSY`, `NO_IMPLEMENT`, `NO_TRACTOR_POWER`, `SOIL_NOT_TILLED`, `ALREADY_TILLED`, `NOTHING_TO_APPLY`, `FERTILIZE_TOO_LATE`, `WEED_WINDOW_NOT_OPEN`, `WEED_WINDOW_MISSED`, `INSUFFICIENT_INPUT`, `LEASE_NOT_RENEWABLE_YET`, `RENT_REFERENCE_MISSING`, `FIELD_NOT_FOUND`) і тест «кожен код із `src/core` має текст» (зібрати коди `reject(…, '…')` регуляркою по файлу `engine.ts` і `operations.ts`).
- **Анімації** (лише CSS з токенами `--motion-fast`/`--motion-base` — якщо їх немає, додай у `theme.css`; усе вимикається `@media (prefers-reduced-motion: reduce)`):
  - зміна кроку в картці — плавна зміна (fade/slide 150–250 мс), точки прогресу заповнюються;
  - **дельта грошей** біля чипа балансу в HUD: «+796 761 ₴» / «−14 000 ₴» спливає й зникає за 1,2 с (`data-money-delta`, рахується з різниці `balance.UAH` до/після команди в `main.ts`, не в ядрі);
  - нова ігрова доба (зміна дати в HUD) — коротка підсвітка дати (0,4 с);
  - підсумок циклу — лічильник прибутку від 0 до значення за 0,8 с.
- **Звуки (VISION §22, DEC-066):** `src/ui/sound/sfx.ts` (лінивий імпорт при першому жесті користувача): `playCue(cue: 'tap' | 'success' | 'error' | 'day' | 'harvest' | 'cash' | 'tip')` — короткі синтезовані сигнали Web Audio (`OscillatorNode` + `GainNode` з огинаючою, 60–400 мс, гучність ≤ 0,2), **без аудіофайлів**. Вимикач «Звукові ефекти» в «Налаштуваннях» (L), значення в `localStorage['sadyba.pref.sfx']` (за замовчуванням увімкнено; це налаштування пристрою, не сейв). Музики в цьому етапі немає — у налаштуваннях її не показуй. Хуки: успіх команди → `success`, відмова → `error`, нова ігрова доба → `day` (не частіше разу на хвилину реального часу), завершення збирання → `harvest`, продаж → `cash`, нова порада → `tip`. `AudioContext` створюється лише після жесту; у тестах/без підтримки — тиха заглушка. Тест: чиста функція `cueEnvelope(cue)` (тривалість/частоти в межах) і «вимкнено → не створює контекст».
- **Сцена (`FarmScene`/`SceneLayer`, домашнє поле):** культивоване поле — колір `scene-color-tilled-soil` (новий токен) замість `bare-field`; після внесення добрив/обприскування — короткий «пил» (кілька частинок, ≤ 1 с, лише `desktop`-якість); збирання — висота культури плавно спадає до 0 за час задачі (з `progress` задачі); фаза росту вже впливає на висоту. Ключ оновлення `update` враховує `tilled` і задачу поля.

commit + push.

## 15. Тести: модульні добірка + e2e «пройти повну петлю»

- Переконайся, що є всі модульні тести з пунктів 1–14 (дописати відсутні). Наявні тести K/L, що зламались через `fields[]`/`activeTasks[]`/нові коди, — адаптуй (не видаляй перевірки, лише заміни шлях до даних).
- **Тестовий годинник в e2e:** гра не має жодної кнопки часу, тому e2e просуває час ззовні: `await page.clock.install()` до завантаження сторінки, далі `page.clock.fastForward(...)` (реальний час → ігровий за темпом 0,4 хв/с, 1 доба = 1 год) **або** зсув `lastRealTimestamp` у `localStorage` назад і перезавантаження — тоді спрацьовує наявний офлайн-прогрес (до 14 діб за виклик; повторюй для довших періодів). Якщо `page.clock` не перехоплює `Date.now` у таймері гри — використай офлайн-шлях. Перевір, що в DOM немає елементів `[data-skip]` чи кнопок «⏩»/«Перемотати».
- **E2E** `src/firstLoopE2e.test.ts` (за зразком `startOblastStartup.test.ts`: Vite dev server + `chromium`; `beforeAll` з таймаутом **60 000**, `hookTimeout` 60 000; таймаут кожного тесту 240 000). Два прогони — `852×393` (`isMobile: true`, `hasTouch: true`, ландшафт) і `1280×800`:
  1. **Старт циклу (перші 30 хвилин, без просування часу понад реальне):** чистий `localStorage` → стартовий екран; обрати «Київська», перемикач порад увімкнено → «Почати»; видно бульбашку радника `welcome` (`[data-adviser-seen="welcome"]`); натиснути «Зрозумів». Далі лише кнопки гравця: до 30 ітерацій, якщо головна кнопка картки «Наступний крок» `[data-action="goal"]` активна — натиснути (на кроці `CROP` обрати сою, `data-crop-choice`; бульбашки радника закривати «Зрозумів»); зупинитись, коли кнопка вимкнена через очікування (вікно сівби, робота триває, ріст). Перевірити в `localStorage['sadyba.save.v40']`: поле `FIELD-01` орендоване, аналіз зроблено, вводи за планом куплені, поле культивоване й удобрене; картка показує рядок `[data-next-event]` з датою. Кількість натискань головної кнопки ≤ 12.
  2. **Повна петля в реальному часі (тестовий годинник):** просувати час тестовим годинником порціями (до доби або до події) і після кожної порції робити кроки гравця, які стали доступні: сівба, обприскування у вікні, збирання, продаж усе; ліміт 250 ігрових діб.
  3. Перевірити: модалка підсумку `[data-sheet="cycle-summary"]` видима й містить «Прибуток»; у `localStorage['sadyba.save.v40']`: `cycleHistory.length === 1`, `cycleHistory[0].cropId === 'C-08'`, `revenueUah > 0`, `harvestedTons > 0`, баланс = 1 450 000 − сума ledger-витрат + сума ledger-доходів; на картці після закриття — ціль «Друге поле».
  4. **Офлайн-прогрес:** окремий сценарій — сейв із соєю `GROWING`, `lastRealTimestamp` на 3 реальні години раніше → перезавантаження → тост «Поки вас не було», ріст просунувся на ≈ 3 доби.
  5. На кожному кроці: немає горизонтального переповнення (`scrollWidth <= innerWidth`), картка «Наступний крок» повністю у вікні, розміри кнопок ≥ 44×44.
- **Міграція в e2e:** `localStorage['sadyba.save.v39']` зі старим сейвом (культура `GROWING`) → гра відкривається, картка показує крок `GROW`, ключ `sadyba.save.v40` з'являється.

commit + push.

## 16. Документи, DEC, опис PR

- `PROGRESS.md`: розділ «Крок 9 — перші 30 хвилин: повна петля першого врожаю» (5–8 пунктів: перші 30 хвилин = старт циклу при фіксованому темпі; кілька полів і задач; оренда за ставкою області; вводи й операції підрядником/власною технікою; модель урожаю FAO-56; прогноз і підсумок циклу; радник; звуки; v40 і міграція; що не зроблено).
- `docs/ROADMAP-v2.md`: розділ «Епік (j) — Перша петля (крок 9: DEC-061…066)» 6–8 рядків; «що далі»: живі ціни на добрива й насіння, зрошення, озимі культури (сівба восени), більше культур (пшениця, кукурудза, соняшник, ріпак), регіональна врожайність Держстату, кредити, ботові конкуренти, музика.
- `docs/VISION.md`: **не змінюй** (ні тексту, ні доповнень).
- `DECISIONS.md` — допиши в кінець (після DEC-060) дослівно:

## DEC-061 — Петля поля: вводи, операції, підрядник або власна техніка
- **Вибір:** склад вводів `inputs` (насіння, добрива, гербіцид) із собівартістю; операції TILL/FERTILIZE/SOW/SPRAY/HARVEST виконує підрядник (ставки ADAM/FERM, Житомирщина 2026) або власний трактор + агрегат + оператор з пальним. Ціни вводів поки статичні (джерела в `inputs.json`), ємності складу вводів немає (ASSUMPTION).
- **Як скасувати:** повернути оплату насіння при сівбі й підрядника лише на збиранні; видалити `inputs` міграцією.

## DEC-062 — Модель урожаю: FAO-56 водний баланс, живлення, бур'яни, заморозки
- **Вибір:** урожай = площа × референтна врожайність Держстату 2025 (ячмінь 3,99, соя 2,43 т/га) × водний фактор (FAO-56 Kc і p, FAO-33 Ky) × живлення (закон мінімуму, нижня межа 0,7) × бур'яни (−25 % без обробки у вікні) × заморозки × втрати на корені. Погода — область поля (K). Параметри без джерела позначені ASSUMPTION.
- **Як скасувати:** `expectedYieldT` повернути до констант; `growth` ігнорується.

## DEC-063 — Оренда поля старту за ставкою області й строк оренди
- **Вибір:** оренда FIELD-01 = ставка області (S7, `oblasts.json`) × площа замість 18 000 грн/га (ASSUMPTION, вище за всі реальні ставки); строк 1 рік, продовження за 30 діб до кінця; оренда не спливає, поки на полі культура. Аналіз ґрунту дає запас N/P/K і зменшує план добрив; без аналізу сіяти можна.
- **Як скасувати:** повернути константу `leaseCostPerHaPerYearUah` і безстрокову оренду.

## DEC-064 — Кілька полів і задач; SaveState v40
- **Вибір:** `fields: Field[]` (FIELD-01 + орендовані/куплені ділянки каталогу, що раніше лише списували гроші) і `activeTasks[]` (одна задача на поле, техніка й люди не дублюються); `cycleHistory` для підсумків; міграція v39 → v40 зберігає гроші, культуру й задачі.
- **Як скасувати:** міграція v40 → v39 бере `fields[0]` і першу задачу.

## DEC-065 — Радник-агроном і «Наступний крок» v2
- **Вибір:** 12 кроків петлі з однією головною дією, паритетом із рушієм і рядком дати наступної події (без кнопок часу); радник Степан Іванович — короткі бульбашки (≤ 140 символів), по одній, вимикаються на старті й у налаштуваннях; прогноз прибутку до сівби й підсумок циклу з поясненням урожаю; наступна ціль — друге поле.
- **Як скасувати:** повернути `nextGoal.ts`; радник вимкнути прапорцем.

## DEC-066 — Звукові ефекти без файлів
- **Вибір:** короткі синтезовані сигнали Web Audio, лінивий модуль, вимикач «Звукові ефекти» (налаштування пристрою); музики поки немає.
- **Як скасувати:** `playCue` → заглушка.

- Опис PR: що зроблено за пунктами, таблиця «крок петлі → де в UI», таблиця економіки з частини 1, **відомі обмеження** (ціни вводів статичні; одна задача на поле; лише ячмінь і соя; врожайність — середня по Україні; музики немає), як перевірити вручну (852×393: новий старт → старт циклу до сівби/очікування; повний цикл до підсумку перевіряє e2e з тестовим годинником). Позначка «Ready for review» — **не** ставь (рев'юер зробить сам).
- Напиши в PR коментар **«ГОТОВО»**.

commit + push.


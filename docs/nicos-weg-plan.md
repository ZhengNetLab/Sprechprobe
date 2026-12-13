# Nicos Weg 导入规划

把 DW 德语课程 [Nicos Weg](https://learngerman.dw.com/de/nicos-weg/c-36519687) 的对话改编成场景，放进 `nicos-weg-a1`（以后是 `nicos-weg-a2`、`nicos-weg-b1`）项目。仅供个人使用。

## English overview

Scenes adapted from DW's Nicos Weg course. Each lesson's dialogue (Manuskript) is cleaned up: greetings, goodbyes, English filler, plot-only lines and anything that repeats the library are dropped, and the rest becomes 0–2 short scenes. The learner plays whichever character has the useful lines (usually Nico, sometimes Lisa). Scene ids start with `nw-a1-`. Raw DW scripts are not committed. Audio is generated only after a sample has been approved.

## 改编规则

- 每课只留能开口练的部分；寒暄、告别、英语夹杂、纯剧情的台词删掉，和库里已有台词重复的也删掉。一课可以产出 0–2 个场景。
- 学习者扮演台词最有用的角色（通常是 Nico，有时是 Lisa），context 里写明角色和集数。
- 原台词能用就保留，不自然或太碎的改写成简单常用的说法。

## A1 进度

| 章 | 课 | 场景 | 状态 |
|---|---|---|---|
| Intro | 1 Hallo! | — 只有问候 | 跳过 |
| Intro | 2 Kein Problem! | nw-a1-taxi-ziel | 已入库 |
| Intro | 3 Tschüss! | nw-a1-flughafen-hilfe | 已入库 |
| Intro | 4 Von A bis Z | — 只有名字介绍，并入 kennenlernen | 跳过 |
| 1 Kennenlernen | 5 Ich heiße Emma | nw-a1-kennenlernen（与第 7 课合并） | 已入库 |
| 1 Kennenlernen | 6 Das ist Nico | nw-a1-taxi-tasche | 已入库 |
| 1 Kennenlernen | 7 Woher kommst du? | nw-a1-kennenlernen | 已入库 |
| 1 Kennenlernen | 8 Nico hat ein Problem | nw-a1-telefon-polizei | 已入库 |
| 2 Kontaktinformationen | 9 Zahlen von 1 bis 100 | — 只有数数 | 跳过 |
| 2 Kontaktinformationen | 10 Wichtige Nummern | — 电台剧情 | 跳过 |
| 2 Kontaktinformationen | 11 Adressen | nw-a1-handynummer, nw-a1-radio-tasche | 已入库 |
| 2 Kontaktinformationen | 12 Auf dem Amt | nw-a1-polizei-angaben | 已入库 |
| 3 In Gesellschaft | 13 Was machst du hier? | nw-a1-wg-lampe | 已入库 |
| 3 In Gesellschaft | 14 Was trinkst du? | nw-a1-wg-getraenke | 已入库 |
| 3 In Gesellschaft | 15 Eine Pizza, bitte! | nw-a1-pizza-bestellen | 已入库 |
| 3 In Gesellschaft | 16 Zahlen, bitte! | nw-a1-pizza-bezahlen | 已入库 |
| 4 Länder und Sprachen | 17 Ich war schon in Berlin | nw-a1-staedte | 已入库 |
| 4 Länder und Sprachen | 18 Wo liegt das? | nw-a1-wo-liegt-das | 已入库 |
| 4 Länder und Sprachen | 19 In Europa | nw-a1-spezialitaeten | 已入库 |
| 4 Länder und Sprachen | 20 Andere Länder | nw-a1-sprachen | 已入库 |
| 5 Gegenstände | 21 Was ist das? | nw-a1-wie-heisst-das | 已入库 |
| 5 Gegenstände | 22 Wem gehört das? | — 课堂练冠词 | 跳过 |
| 5 Gegenstände | 23 Ich habe kein … | nw-a1-wg-zimmer | 已入库 |
| 5 Gegenstände | 24 Das Auto ist rot | — 猜词游戏、剧情 | 跳过 |
| 6 Wohnen | 25 So wohne ich | nw-a1-wg-umziehen | 已入库 |
| 6 Wohnen | 26 Meine Wohnung | nw-a1-zimmer-besichtigen | 已入库 |
| 6 Wohnen | 27 Sofa, Sessel und Tisch | nw-a1-wohnzimmer-meinung | 已入库 |
| 6 Wohnen | 28 Unser Haus | nw-a1-wg-fragen | 已入库 |
| 7 Tage und Uhrzeiten | 29 Emmas Tag | nw-a1-zeitplan | 已入库 |
| 7 Tage und Uhrzeiten | 30 Tageszeiten | nw-a1-tagesablauf | 已入库 |
| 7 Tage und Uhrzeiten | 31 Am Sonntag koche ich | — 寒暄、剧情 | 跳过 |
| 7 Tage und Uhrzeiten | 32 Emmas Wochenende | nw-a1-hausaufgaben | 已入库 |
| 8 Termine | 33 Wie spät ist es? | nw-a1-uhrzeit | 已入库 |
| 8 Termine | 34 Hast du morgen Zeit? | nw-a1-frueher-kommen, nw-a1-reservierung | 已入库 |
| 8 Termine | 35 Wann spielen wir? | nw-a1-fussball-termin | 已入库 |
| 8 Termine | 36 Zu spät!? | nw-a1-zu-spaet | 已入库 |
| 9 Arbeitsleben | 37 Ich bin Lehrerin | nw-a1-beruf-fragen | 已入库 |
| 9 Arbeitsleben | 38 Mein Beruf | nw-a1-taetigkeiten | 已入库 |
| 9 Arbeitsleben | 39 Wo ist der Aufzug? | nw-a1-empfang | 已入库 |
| 9 Arbeitsleben | 40 Traumberufe | nw-a1-studium | 已入库 |
| 10 Orientierung | 41 Wo ist der Bahnhof? | nw-a1-neue-adresse | 已入库 |
| 10 Orientierung | 42 An der Ampel links | nw-a1-weg-fragen | 已入库 |
| 10 Orientierung | 43 Mit Bus und Bahn | nw-a1-heimweg | 已入库 |
| 10 Orientierung | 44 Im Büro | nw-a1-suchen | 已入库 |
| 11 Essen und Freizeit | 45 Lebensmittel | — | 跳过 |
| 11 Essen und Freizeit | 46 Ich mag (nicht)! | nw-a1-essen-vorlieben | 已入库 |
| 11 Essen und Freizeit | 47 Haushaltsarbeit | nw-a1-hausarbeit | 已入库 |
| 11 Essen und Freizeit | 48 Was macht dir Spaß? | nw-a1-freizeit | 已入库 |
| 12 Lebensmittel | 49 Mengen und Preise | nw-a1-einkaufsliste | 已入库 |
| 12 Lebensmittel | 50 Was darf es sein? | nw-a1-baeckerei | 已入库 |
| 12 Lebensmittel | 51 Sonst noch etwas? | nw-a1-markt | 已入库 |
| 12 Lebensmittel | 52 Wie viel Mehl? | nw-a1-kochen | 已入库 |
| 13 Wetter und Urlaub | 53 Wie war dein Urlaub? | nw-a1-urlaub-erzaehlen | 已入库 |
| 13 Wetter und Urlaub | 54 Jahreszeiten | — | 跳过 |
| 13 Wetter und Urlaub | 55 Der Ausflug | nw-a1-ausflug | 已入库 |
| 13 Wetter und Urlaub | 56 Wie wird das Wetter? | nw-a1-wetter-telefon | 已入库 |
| 14 Kleidung | 57 Das ist jetzt modern | nw-a1-pullover | 已入库 |
| 14 Kleidung | 58 Mein Lieblingspulli | nw-a1-lieblingsfarbe | 已入库 |
| 14 Kleidung | 59 Das passt gut! | nw-a1-kleidung-kaufen | 已入库 |
| 14 Kleidung | 60 Schick! | nw-a1-tasche-wieder | 已入库 |
| 15 Familie | 61 Meine Familie | nw-a1-familie | 已入库 |
| 15 Familie | 62 Meine Eltern | nw-a1-vermisst, nw-a1-eltern | 已入库 |
| 15 Familie | 63 Meine Tante | nw-a1-flug-buchen | 已入库 |
| 15 Familie | 64 Mein Bruder | nw-a1-bruder | 已入库 |
| 16 Sport und Fitness | 65 Von Kopf bis Fuß | nw-a1-schuhe | 已入库 |
| 16 Sport und Fitness | 66 Bist du fit? | nw-a1-training | 已入库 |
| 16 Sport und Fitness | 67 Fitness | nw-a1-fitness-tipps | 已入库 |
| 16 Sport und Fitness | 68 Ist das gesund? | nw-a1-gesund-essen | 已入库 |
| 17 Gesundheit | 69 Geht es dir gut? | nw-a1-schmerzen | 已入库 |
| 17 Gesundheit | 70 Beim Arzt | nw-a1-arztpraxis | 已入库 |
| 17 Gesundheit | 71 Gute Besserung! | nw-a1-patient-suchen | 已入库 |
| 17 Gesundheit | 72 Nehmen Sie … | nw-a1-medikamente-erklaeren | 已入库 |
| 18 Eine neue Heimat | 73 Meine Heimat | nw-a1-heimat-beschreiben | 已入库 |
| 18 Eine neue Heimat | 74 Leben in Deutschland | nw-a1-deutsches-essen | 已入库 |
| 18 Eine neue Heimat | 75 Anders als zu Hause | nw-a1-unterschiede | 已入库 |
| 18 Eine neue Heimat | 76 Ich träume von … | nw-a1-traum | 已入库 |
| Abschlusstest | 77 Abschlusstest A1 | — | 跳过 |

## A2 (project `nicos-weg-a2`, ids `nw-a2-*`)

Lessons 1–76 drafted as 70 scenes (Dec 13). Lines are condensed and reworded; greetings, filler and repeats dropped.
Skipped: 31 (text messages), 57 (song), 59 and 60 (argument / reminiscing, overlaps earlier scenes), 70 (phone monologue), 72 (football commentary), 76 (cliffhanger), 77 (final test).
Audio estimate: about 32,300 characters (both "me" voices), about 14,200 credits.

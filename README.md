# Lubart Shift Logic: Drivetrain Picker

A free companion tool for the **Lubart Shift Logic** mods for **Euro Truck Simulator 2** and **American Truck Simulator**.
Choose your truck and the work it does (long haul, mountains, heavy loads), type the weight of the cargo, and it finds the engine, gearbox and axle that fit.

### [⬇ Download for Windows](../../releases/latest/download/LSL-Drivetrain-Picker.exe)

![Drivetrain Picker: four setups for one truck and one cargo](screenshot.png)

[Українська](#українська) · [Deutsch](#deutsch) · [Español](#español)

## What it does

- Gives four setups for that work: **maximum economy**, **balance**, **adaptability** and **pull**.
- You type only the cargo. The weight of the truck and of the empty trailer comes from the game.
- Shows cruise rpm, the grade that top gear holds, speed on a hill, start on a grade, fuel and price.
- Lets you keep your engine or gearbox and compare every axle for it.
- Speaks English, Deutsch, Español and Українська, in km and tonnes or miles and pounds.

## How to start

1. [Download the program](../../releases/latest/download/LSL-Drivetrain-Picker.exe). It is one file, there is nothing to install.
2. Open it. The page opens in your browser.
3. It finds the games in your Steam folders. If one is missing, a short line asks where it is.

You need Windows and at least one of the mods below.

## Before you run it

You do not know us, and this is a program from the internet. Being careful is right. So here is everything it does on your computer, and you can decide.

| | |
|---|---|
| **Reads** | Where Steam keeps your games, and the files of the Lubart Shift Logic mods. If Steam does not say where the games are, it looks for a Steam folder in the usual places on your drives. |
| **Writes** | One small settings file, only if you choose a folder or switch a game off yourself: `%APPDATA%\LSL Drivetrain Picker`. When you click *Update*, it replaces its own file. Your last choices and the language stay in your browser. |
| **Sends** | When it opens, it asks GitHub for the number of the newest version. GitHub sees your IP address, as any website does. If you click *Update*, it downloads the new file from there. It connects to nothing else. |
| **Does not need** | Administrator rights, an account, your Steam login, or a place in the Windows startup. |

The page in your browser comes from the program itself, at `127.0.0.1`. That address means "this computer", so other computers cannot open it.

**What you can check yourself**

- Read the code: it is all in the folder [src](src). You can build the program yourself and get exactly the same file as the download, byte for byte. The steps are there.
- Turn the internet off and open it. Everything works except the search for a new version.
- Scan the file with your antivirus before you open it.
- Close the page and look in Task Manager: the program is gone after about 15 seconds.

**Why Windows warns you.** Windows shows "unknown publisher" because the program has no paid certificate. The warning is honest: Windows really does not know who made it. If you decide to go on, choose *More info*, then *Run anyway*.

**You do not need this program to play.** Every mod works without it. It only saves you time in the dealer menu.

## The mods

All mods in Steam Workshop: **[Euro Truck Simulator 2](https://steamcommunity.com/id/DeBlud/myworkshopfiles/?appid=227300)** · **[American Truck Simulator](https://steamcommunity.com/id/DeBlud/myworkshopfiles/?appid=270880)**

| Euro Truck Simulator 2 | American Truck Simulator |
|---|---|
| [DAF](https://steamcommunity.com/sharedfiles/filedetails/?id=3849595322) | [International](https://steamcommunity.com/sharedfiles/filedetails/?id=3775641948) |
| [Ford](https://steamcommunity.com/sharedfiles/filedetails/?id=3772188648) | [Kenworth](https://steamcommunity.com/sharedfiles/filedetails/?id=3863825594) |
| [IVECO](https://steamcommunity.com/sharedfiles/filedetails/?id=3763269365) | [Mack](https://steamcommunity.com/sharedfiles/filedetails/?id=3864400932) |
| [MAN](https://steamcommunity.com/sharedfiles/filedetails/?id=3750858123) | [Peterbilt](https://steamcommunity.com/sharedfiles/filedetails/?id=3852895430) |
| [Mercedes-Benz](https://steamcommunity.com/sharedfiles/filedetails/?id=3769833696) | [Volvo](https://steamcommunity.com/sharedfiles/filedetails/?id=3772676607) |
| [Renault](https://steamcommunity.com/sharedfiles/filedetails/?id=3752055485) | [Western Star](https://steamcommunity.com/sharedfiles/filedetails/?id=3776165645) |
| [Scania](https://steamcommunity.com/sharedfiles/filedetails/?id=3803700844) | |
| [Volvo](https://steamcommunity.com/sharedfiles/filedetails/?id=3749936389) | |

The tool shows only the mods that you have from Steam. When a mod is updated, the tool reads the new numbers the next time you open it.

## Good to know

- **Updates:** when there is a new version, a small *Update* link appears at the top. Nothing is installed until you click it. Each version is signed, and the program refuses a file without our signature.
- **Removing:** delete the program and the folder `%APPDATA%\LSL Drivetrain Picker`.
- **How exact it is:** engine curves, ratios and prices are read from the mods. Fuel is a calculation, and part of it is still a hypothesis. The page explains each number at the bottom.

Found a mistake or have an idea? Write in [Issues](../../issues).

---

## Українська

Безкоштовна програма до модів **Lubart Shift Logic** для ETS2 і ATS. Вибери вантажівку й те, що вона робить (магістраль, гори, важкий вантаж), впиши вагу вантажу, і програма підбере двигун, коробку й міст: для економії, балансу, адаптивності або тяги.

1. [Завантаж програму](../../releases/latest/download/LSL-Drivetrain-Picker.exe). Це один файл, встановлювати нічого не треба.
2. Відкрий її. Сторінка з'явиться у твоєму браузері.
3. Ігри у Steam вона знайде сама. Якщо якоїсь не знайде, запитає, де вона.

**Що вона робить на твоєму комп'ютері.** Читає, де Steam тримає ігри, і файли модів Lubart Shift Logic. Записує лише маленький файл налаштувань, і то тільки якщо вибрати папку вручну або вимкнути гру. Під час відкриття питає в GitHub, чи є нова версія, до інших сайтів не звертається. Прав адміністратора, облікового запису чи входу у Steam не просить.

Windows покаже «Невідомий видавець», бо в програми немає платного сертифіката: Windows справді не знає, хто її зробив. Якщо вирішиш запустити, натисни «Докладніше», потім «Усе одно запустити». Моди працюють і без цієї програми. Увесь код відкритий, його можна прочитати в папці [src](src).

Усі моди в майстерні Steam: [ETS2](https://steamcommunity.com/id/DeBlud/myworkshopfiles/?appid=227300) · [ATS](https://steamcommunity.com/id/DeBlud/myworkshopfiles/?appid=270880)

## Deutsch

Ein kostenloses Programm zu den Mods **Lubart Shift Logic** für ETS2 und ATS. Wähle deinen Lkw und seine Aufgabe (Fernverkehr, Berge, schwere Ladung), gib das Gewicht der Ladung ein, und es findet Motor, Getriebe und Achse: für Sparsamkeit, Balance, Vielseitigkeit oder Zugkraft.

1. [Programm herunterladen](../../releases/latest/download/LSL-Drivetrain-Picker.exe). Es ist eine einzige Datei, eine Installation ist nicht nötig.
2. Öffnen. Die Seite erscheint in deinem Browser.
3. Die Spiele in Steam findet es selbst. Fehlt eines, fragt es, wo es liegt.

**Was es auf deinem Computer macht.** Es liest, wo Steam die Spiele ablegt, und die Dateien der Mods Lubart Shift Logic. Es schreibt nur eine kleine Datei mit Einstellungen, und nur wenn du selbst einen Ordner wählst oder ein Spiel abschaltest. Beim Öffnen fragt es GitHub nach einer neuen Version, andere Verbindungen baut es nicht auf. Es braucht keine Administratorrechte, kein Konto und keine Steam-Anmeldung.

Windows meldet einen unbekannten Herausgeber, weil das Programm kein bezahltes Zertifikat hat: Windows weiß wirklich nicht, wer es gemacht hat. Wenn du es starten möchtest, klicke auf „Weitere Informationen“ und dann auf „Trotzdem ausführen“. Die Mods funktionieren auch ohne dieses Programm. Der ganze Code ist offen und liegt im Ordner [src](src).

Alle Mods im Steam Workshop: [ETS2](https://steamcommunity.com/id/DeBlud/myworkshopfiles/?appid=227300) · [ATS](https://steamcommunity.com/id/DeBlud/myworkshopfiles/?appid=270880)

## Español

Un programa gratuito para los mods **Lubart Shift Logic** de ETS2 y ATS. Elige tu camión y el trabajo que hace (larga distancia, montaña, cargas pesadas), escribe el peso de la carga y encuentra el motor, la caja y el eje: para economía, equilibrio, adaptabilidad o tracción.

1. [Descarga el programa](../../releases/latest/download/LSL-Drivetrain-Picker.exe). Es un solo archivo, no hay que instalar nada.
2. Ábrelo. La página aparece en tu navegador.
3. Encuentra los juegos en Steam por sí solo. Si falta alguno, pregunta dónde está.

**Qué hace en tu ordenador.** Lee dónde guarda Steam los juegos y los archivos de los mods Lubart Shift Logic. Solo escribe un pequeño archivo de ajustes, y solo si tú eliges una carpeta o desactivas un juego. Al abrirse pregunta a GitHub si hay una versión nueva; no se conecta a ningún otro sitio. No pide permisos de administrador, ni cuenta, ni tu acceso a Steam.

Windows avisa de un editor desconocido porque el programa no tiene un certificado de pago: Windows de verdad no sabe quién lo ha hecho. Si decides abrirlo, pulsa «Más información» y luego «Ejecutar de todas formas». Los mods funcionan también sin este programa. Todo el código es abierto y está en la carpeta [src](src).

Todos los mods en Steam Workshop: [ETS2](https://steamcommunity.com/id/DeBlud/myworkshopfiles/?appid=227300) · [ATS](https://steamcommunity.com/id/DeBlud/myworkshopfiles/?appid=270880)

---

Not affiliated with SCS Software or the truck makers. Names and trademarks belong to their owners.

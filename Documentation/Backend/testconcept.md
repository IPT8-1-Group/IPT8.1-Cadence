# Testkonzept Backend – Cadence

**Stand:** 09.12.2026  
**Version:** 1.0  
**Dokumentstatus:** Testplanung; keine Testausführung und keine bestätigten Testergebnisse.

## 1. Ziel und Zweck

Dieses Testkonzept beschreibt die Tests für das Cadence-Backend. Es soll zeigen, ob die API fachlich korrekt arbeitet, Daten dauerhaft und zusammenhängend speichert und Zugriffe richtig prüft. Es dient als Arbeitsgrundlage für die Entwicklung automatisierter Tests und für ergänzende manuelle API-Tests.

Der Katalog deckt alle im ZIP erkennbaren Routen und ihre wesentlichen Entscheidungszweige ab. Er umfasst erfolgreiche Abläufe, ungültige Eingaben, Grenzwerte, fehlende Daten, Berechtigungen, Datenbankfehler und gleichzeitige Änderungen. Eine vollständige Abdeckung beliebiger Eingaben kann ein endlicher Testkatalog nicht garantieren. Varianten sind deshalb als parametrisierte Tests umzusetzen.

## 2. Umfang und Grenzen

Enthalten sind Authentifizierung, Passwortverwaltung, Zugangsanfragen, Benutzerverwaltung, Module und Lernziele, Kurse und Kurstage, Grobplanung, Themenzuordnung und Feinplanung. Hinzu kommen HTTP-Verhalten, Datenbanktransaktionen, Sicherheitsprüfungen und das Admin-Setup-Skript.

Nicht enthalten sind Frontend-Darstellung, Tastaturbedienung, Browserlayouts und Drag-and-drop-Gesten. Die vom Frontend aufgerufenen Verschiebe- und Sortier-APIs sind enthalten. Im ZIP sind keine Routen für Abwesenheiten, E-Mail-Versand, Modul-Duplikation oder Dateiexporte vorhanden; solche Funktionen werden hier nicht als vorhandene APIs beschrieben.

Das ZIP enthält weder `package.json` noch Lockdatei, Datenbank-DDL, Migrationen, Seed-Dateien oder vorhandene Tests. Express-Version, installierte Abhängigkeiten, Spaltenlängen, Constraints und Löschkaskaden müssen vor der Ausführung aus dem tatsächlichen Projekt ergänzt werden. Datenbankabhängige Erwartungen sind im Katalog entsprechend markiert. Es wurden keine Pakete installiert und keine API-Aufrufe gegen einen laufenden Server ausgeführt.

### 2.1 Kennzeichnung der Erwartungen

| Kennzeichen | Bedeutung |
| --- | --- |
| I | Aus dem vorhandenen Code abgeleitetes Verhalten. Ein bestandener Test bestätigt dieses Verhalten, aber nicht automatisch dessen fachliche Eignung. |
| S | Vorgeschlagenes Sollverhalten, insbesondere für erkannte Lücken. Der aktuelle Code kann diesen Test verfehlen; das ist als Befund zu erfassen. |
| O | Fachliche Regel oder Datenbankvertrag offen. Vor der endgültigen Bewertung verbindlich festlegen; bis dahin Status „blockiert“. |

**Prioritäten:** P1 = zentrale Funktion, Zugriffs- oder Datenintegrität; P2 = weitere Funktions- und Validierungsfälle; P3 = ergänzende Betriebs- und Qualitätsprüfungen. Ein bereits sichtbarer Fehler macht einen Test nicht überflüssig.

## 3. Teststrategie

| Teststufe | Inhalt | Durchführung |
| --- | --- | --- |
| Unit | Validatoren, Controller-Zweige, Auth-Middleware, Fehlerabbildung, Zeitgrenzen und Modell-Fehlerpfade | Abhängigkeiten kontrolliert ersetzen; Uhr und Zufallswerte bei Bedarf steuern. |
| API-Integration | Routing, Middleware-Reihenfolge, Statuscodes, JSON-Verträge und Berechtigungen | Express-App aus `src/app.js` mit einem HTTP-Testclient aufrufen. |
| Datenbankintegration | Reale SQL-Abfragen, Tabellenbeziehungen, Transaktionen, Sperren und Persistenz | Separate MariaDB-Testdatenbank mit dem tatsächlichen Projektschema verwenden. |
| Systemtest | Zusammenhängende Abläufe über mehrere Endpunkte | Reales Backend und Testdatenbank; ergänzend mit Postman oder vergleichbarem API-Client. |
| Sicherheit/Robustheit | Rollen, Token, Manipulationen, Datenlecks, CORS, Eingabegrenzen und Parallelität | API-Tests und gezielte Fehlerinjektion in einer isolierten Testumgebung. |

HTTP-Tests alleine ersetzen keine Datenbankintegration: Ein gemocktes `query()` beweist weder SQL-Korrektheit noch Rollbacks oder Sperrverhalten. Für Nebenläufigkeit zwei unabhängige Verbindungen verwenden und die relevante Reihenfolge mit Barrieren steuern; keine zufälligen Wartezeiten als Testbeweis verwenden.

## 4. Voraussetzungen, Rollen und Testdaten

Die Entwicklung implementiert Unit- und Integrationstests. Die testende Person führt Systemtests aus und dokumentiert Befunde. Die Projektverantwortlichen entscheiden offene Fachregeln und die Freigabe. Konkrete Namen werden im Testprotokoll ergänzt.

Vor dem Test: vollständiges Projekt bereitstellen, Version/Commit dokumentieren, separates DB-Schema migrieren, `DB_NAME` explizit auf die Testdatenbank setzen, `DB_HOST`, Port und Anmeldedaten prüfen und ein eigenes `JWT_SECRET` setzen. Der Code verwendet ohne Konfiguration den DB-Namen `stundenplaner`; nicht stillschweigend `cadence_db` voraussetzen. Keine Produktivdaten verwenden.

| Kürzel | Daten und Zweck |
| --- | --- |
| A | Aktiver Admin, z. B. `admin.test@example.com`; Passwort `Test1234!`. |
| U1 / U2 | Zwei aktive Benutzer mit Rolle `user`, unterschiedlichen E-Mails und separaten Sitzungen. |
| U0 / UX | Deaktivierter Benutzer / nach Tokenausgabe gelöschter Benutzer. |
| M1 / M2 / M0 | Zwei unterschiedliche Module; zusätzlich ein leeres Modul zum Löschen. |
| C1 / C2 / C3 | C1 und C2 gehören zu M1; C3 gehört zu M2. |
| D1 / D2 / D3 | Zwei Kurstage von C1 und ein Kurstag von C3; weitere Tage von C2 für Klassentrennung. |
| O1 / O2 / O3 | Zwei Themen in M1, ein Thema in M2; Themen mit und ohne `day_index` sowie mit und ohne Feinplanung. |
| F1 / F2 / F3 | Feinplanungseinträge mit 15, 30 und 45 Minuten; mehrere Einträge am selben Tag. |
| R1 / R2 / R3 | Zugangsanfrage mit Status `pending`, `approved` bzw. `rejected`. |
| J / K / T | JWT, RSA-Privatschlüssel mit zugehörigem DB-Token und Passwort-Setzen-Token. Je gültige, abgelaufene, fremde und manipulierte Varianten. |
| N | Syntaktisch gültige, garantiert nicht vorhandene positive ID. Nicht blind eine beliebige hohe ID annehmen. |

IDs nach dem Anlegen aus Antworten/DB übernehmen. Pro Test isolierte Daten anlegen oder die Fixtures vollständig zurücksetzen. Nach Fehlerfällen die DB mit dem vorherigen Zustand vergleichen. Die Reihenfolge von Tests darf das Ergebnis nicht verändern. Testpasswörter und Tokens nicht in öffentliche Testberichte übernehmen.

### 4.1 Allgemeine Prüfregeln

Jeder erfolgreiche Schreibtest prüft Status, Antwortfelder und anschliessendes GET bzw. einen unabhängigen DB-Lesezugriff. Jeder abgewiesene Schreibtest prüft zusätzlich, dass keine unerlaubten Änderungen oder Teildaten zurückbleiben. Bei 204 muss der Body leer sein. Bei JSON-Antworten Datentypen und `Content-Type` prüfen; Arrays ohne zugesicherte Sortierung nicht auf zufällige DB-Reihenfolge testen.

Wenn eine Tabellenzeile mehrere Varianten nennt, ist **jede Variante ein eigener ausführbarer Test** mit separatem Ergebnis. Bezeichnungen wie „je Feld“ oder „alle geschützten Routen“ sind verbindliche Testmatrizen, keine Stichproben. Globale Matrizen werden mit jedem passenden Endpunkt aus Kapitel 5 kombiniert.

## 5. Endpunktinventar und Rückverfolgbarkeit

`AUTH` bedeutet den kanonischen Präfix `/api/auth`. Alle acht Auth-Routen sind zusätzlich unter `/api` und ohne Präfix eingebunden. Beispielsweise existieren `/api/auth/login`, `/api/login` und `/login` tatsächlich parallel. Diese Aliase müssen im Routingtest berücksichtigt werden.

| Bereich / Testgruppe | Methode und Pfad | Zugang laut Code |
| --- | --- | --- |
| AUTH | POST `AUTH/login`, `AUTH/register`, `AUTH/verify`, `AUTH/refresh`, `AUTH/logout`, `AUTH/set-password` | Öffentlich; Login mit Rate-Limit. Registrierung aktuell ebenfalls öffentlich. |
| AUTH | GET `AUTH/me`; POST `AUTH/change-password` | Angemeldet |
| REQ | POST `/api/access-requests` | Öffentlich, Rate-Limit |
| ADM | GET `/api/admin/users`; GET und PATCH `/api/admin/users/:id` | Admin |
| REQ | GET `/api/admin/access-requests`; POST `/api/admin/access-requests/:id/approve` und `.../:id/reject` | Admin |
| MOD | GET und POST `/api/modules`; GET, PATCH und DELETE `/api/modules/:moduleId` | Angemeldet |
| MOD | PUT `/api/modules/:moduleId/learning-objectives` | Angemeldet |
| CRS | GET und POST `/api/courses`; GET, PUT und DELETE `/api/courses/:id` | Angemeldet |
| DAY | GET und POST `/api/courses/:courseId/days`; GET, PUT und DELETE `/api/courses/days/:dayId` | Angemeldet |
| DAY | PUT und DELETE `/api/courses/:courseId/days/:dayId` | Angemeldet; zusätzliche Aliasroute |
| OUT | GET und POST `/api/grobplanung`; GET, PUT und DELETE `/api/grobplanung/:id` | Angemeldet |
| OUT | PUT `/api/grobplanung/module/:moduleId/layout`; POST `/api/grobplanung/:id/move` | Angemeldet |
| PLC | GET und PUT `/api/grobplanung/course/:courseId/placements` | Angemeldet |
| FIN | GET und POST `/api/feinplanung`; GET, PUT und DELETE `/api/feinplanung/:id` | Angemeldet |
| FIN | PUT und POST `/api/feinplanung/reorder`; PUT und POST `/api/feinplanung/:id/move` | Angemeldet |

Das Backend prüft für Module, Kurse und Planung nur die Anmeldung. Eine Besitz-, Institutions- oder Klassenberechtigung wird dort nicht geprüft. Tests auf eine solche Trennung sind als offene Fachregel ausgewiesen und dürfen nicht mit der tatsächlich implementierten Modulzugehörigkeitsprüfung verwechselt werden.

## 6. Testfallkatalog

Der Katalog enthält **226 Testfallgruppen**. Die Zahl ausführbarer Tests ist durch die ausdrücklich genannten Varianten und Routenmatrizen grösser.

**Spalten:** ID; Priorität/Erwartungsart; Aufruf oder Ebene; Durchführung/Testdaten; erwartetes Ergebnis. Pfade mit `AUTH` sind wie oben zu ersetzen. Nach jedem erfolgreichen Schreibvorgang gelten die Persistenzprüfungen aus 4.1.

### 6.1 HTTP, Routing und gemeinsame Fehlerbehandlung

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| HTTP-001 | P1/I | Alle Routen | Jeden in Kapitel 5 aufgeführten Methoden-/Pfadvertrag mit gültigen Fixtures aufrufen. | Zuständiger Handler wird erreicht; keine versehentliche 404 durch Reihenfolge oder Parameterroute. |
| HTTP-002 | P1/I | Auth-Aliase | Alle acht Auth-Routen unter `/api/auth`, `/api` und `/` mit identischen Daten testen. | Gleiche Fachantwort und gleiche Zugangskontrolle je Alias; für zustandsändernde Tests frische Fixtures verwenden. |
| HTTP-003 | P2/I | Unbekannte Route | GET und POST `/api/unbekannt`. | 404 mit `error.code=ROUTE_NOT_FOUND`. |
| HTTP-004 | P2/I | Nicht unterstützte Methode | Z. B. PUT `/api/modules/:id` statt PATCH; gültige Anmeldung verwenden. | 404 laut aktuellem Routing, keine Datenänderung. |
| HTTP-005 | P1/I | JSON-Parser | Defektes JSON an POST-Endpunkt mit `application/json` senden. | 400 `INVALID_JSON`; Prozess bleibt verfügbar. |
| HTTP-006 | P2/S | Schreibendpunkte | Fehlender Body, `null`, Array, String, Zahl und falscher Content-Type jeweils separat. | 400 für ungültigen Request statt ungefangener Ausnahme oder 500; keine DB-Änderung. |
| HTTP-007 | P2/I | Fehlerbehandlung | Modell wirft unerwarteten Fehler; anschliessend gültigen Request senden. | Kontrollierte 500-Antwort ohne Stack/SQL; Folgeaufruf funktioniert. |
| HTTP-008 | P2/I | Fehlerformat | `sendError` mit/ohne Code und Details auf Unit-Ebene aufrufen. | JSON `{error:{code,message}}`, optionale `details`; Standardcodes korrekt, generischer Fallback bei unbekanntem Status. |
| HTTP-009 | P2/S | Alle Fehlerrouten | Validierung, 401, 403, 404, 409 und 500 inkl. Kurstag-Handler auslösen. | Einheitliches Fehlerobjekt; aktuelle Kurstag-Antworten mit String-`error` als Abweichung erfassen. |
| HTTP-010 | P2/I | CORS/OPTIONS | OPTIONS mit Origin und angeforderten erlaubten Headern senden. | 204; erlaubte Methoden und Header inkl. Authorization sowie Legacy-Header, Credentials=true. |
| HTTP-011 | P2/I | CORS ohne Origin | Request ohne Origin senden. | `Access-Control-Allow-Origin: *`; keine Credentials-Freigabe gesetzt. |
| HTTP-012 | P1/S | CORS fremde Origin | Origin ausserhalb der freigegebenen Frontend-Origins senden. | Keine reflektierte Credentials-Freigabe für beliebige Origins; erlaubte Liste vor Umsetzung definieren. |
| HTTP-013 | P3/I | Statisches Frontend | App getrennt mit/ohne `public/index.html` starten; vorhandene Datei, SPA-Pfad, unbekannten API-Pfad und Nicht-GET prüfen. | Nur mit Build werden statische Dateien/SPA ausgeliefert; API-404 bleibt JSON; kein SPA-Fallback für POST. |
| HTTP-014 | P2/I | Body-Grösse | JSON knapp unter und über effektivem `express.json()`-Limit senden. | Unterhalb normaler Handler; oberhalb 413, keine Speicherung; tatsächlich verwendete Grenze dokumentieren. |
| HTTP-015 | P2/I | Bereits begonnene Antwort | Error-Middleware mit `headersSent=true` und Next-Spy aufrufen. | Fehler wird an next weitergegeben; kein zweites Senden. |
| HTTP-016 | P3/I | DB-Konfiguration | DB_PORT, DB_PORT_HOST und DB_NAME getrennt und gemeinsam konfigurieren; Pool-Konstruktion kontrolliert prüfen. | DB_PORT hat Vorrang; sonst DB_PORT_HOST, sonst 3307; expliziter DB_NAME wird verwendet. |

### 6.2 Authentifizierung, Rollen und Sitzungen

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| AUTH-001 | P1/I | POST AUTH/login | A und U1 mit korrektem Passwort anmelden. | 200 mit JWT, `private_key` und Benutzerprofil; öffentlicher RSA-Schlüssel in Token-Tabelle; kein Passwort/Hash im Profil. |
| AUTH-002 | P1/I | POST AUTH/login | Unbekannte E-Mail, falsches Passwort, fehlende E-Mail/Passwort getrennt testen. | Je 401 `INVALID_CREDENTIALS`; keine neue Sitzung. |
| AUTH-003 | P1/I | POST AUTH/login | Deaktiviertes Konto U0 anmelden. | 401; keine Sitzung erstellt. |
| AUTH-004 | P2/S | POST AUTH/login | Passwort/E-Mail als Zahl, Objekt, Array und Null senden. | Kontrollierte 4xx statt Hashing-Ausnahme/500; keine Sitzung. |
| AUTH-005 | P1/I | GET AUTH/me | Gültiges Bearer-JWT und separat `x-auth-token` verwenden. | 200; Profil stammt aus DB und enthält aktuelle Rolle und Namen sowie `funktion`. |
| AUTH-006 | P1/I | Alle geschützten Routen | Je ohne Zugangsdaten aufrufen. | 401 `AUTHENTICATION_REQUIRED`; keine Datenfreigabe/-änderung. |
| AUTH-007 | P1/I | Alle geschützten Routen | JWT manipuliert, abgelaufen, vor Gültigkeitsbeginn, falscher Signaturschlüssel, ungültiges Format. | Je 401 `TOKEN_INVALID`; keine Handlerwirkung. |
| AUTH-008 | P1/I | GET AUTH/me | Gültiges JWT von U0 bzw. nachträglich gelöschtem UX verwenden. | 401 `ACCOUNT_INACTIVE` trotz gültiger Signatur. |
| AUTH-009 | P1/I | Admin-Routen | Jede Admin-Route als U1, ohne Anmeldung und als A aufrufen. | U1:403 `ADMIN_REQUIRED`; anonym:401; A erreicht Fachlogik. |
| AUTH-010 | P1/I | Rollenwechsel | JWT von A ausstellen, Rolle in DB zu user ändern und Admin-Route aufrufen; umgekehrte Richtung separat. | Aktuelle DB-Rolle entscheidet sofort; alte JWT-Rolle allein gewährt keine Rechte. |
| AUTH-011 | P2/I | GET AUTH/me | JWT und Legacy-Zugangsdaten gleichzeitig, gültig/ungültig kombiniert; beide JWT-Header setzen. | Bearer hat Vorrang vor x-auth-token; vorhandenes ungültiges JWT fällt nicht auf Legacy zurück. |
| AUTH-012 | P1/I | GET AUTH/me | E-Mail + RSA-Key über `x-user-email`/`x-private-key`, separat über Body ohne JWT. | Gültiges Schlüsselpaar erlaubt Zugriff; fremder/kaputter/fehlender/abgelaufener Key führt zu 401. |
| AUTH-013 | P1/S | Legacy-Authentifizierung | App im echten Modul-Ladepfad starten und Legacy-Login nach Anmeldung verwenden. | Keine fehlende `verifyToken`-Funktion infolge zyklischer Requires; aktuellen Laufzeitbefund erfassen. |
| AUTH-014 | P1/I | POST AUTH/verify | Passende E-Mail/Key, fremder Key, defekter PEM-Key und abgelaufener Token. | Passend:200 `{message:'Valid'}`; andere:401 `TOKEN_INVALID`. |
| AUTH-015 | P1/I | POST AUTH/refresh | Gültigen Token kurz vor Ablauf erneuern. | 200 `{message:'Refreshed'}`; DB-Ablaufzeit auf ungefähr jetzt+5 Minuten; kein neues JWT im Body. |
| AUTH-016 | P1/I | POST AUTH/refresh | Abgelaufenen, gelöschten oder fremden Token verwenden. | 401; Ablaufzeit unverändert; keine Wiederbelebung. |
| AUTH-017 | P1/I | POST AUTH/logout | Gültige Legacy-Sitzung abmelden, dann verify/refresh/Legacy-Zugriff wiederholen. | Logout 200; genau diese Tokenzeile gelöscht; Folgeaufrufe abgewiesen. |
| AUTH-018 | P2/I | POST AUTH/logout | Bereits abgemeldeten, fehlenden oder ungültigen Token senden. | 401 `TOKEN_INVALID`; andere Sitzungen bleiben erhalten. |
| AUTH-019 | P1/S | Logout und JWT | Mit U1 anmelden, logout mit E-Mail/Key durchführen und danach dasselbe JWT für geschützte Route verwenden. | Soll: Sitzung beendet, Zugriff verweigert. Aktuell wird JWT nicht mit DB-Tokenwiderruf verknüpft. |
| AUTH-020 | P2/I | Mehrere Sitzungen | Zweimal als U1 und einmal als U2 anmelden; eine U1-Sitzung abmelden. | Unterschiedliche RSA-Paare; nur adressierte Tokenzeile gelöscht; weitere Legacy-Sitzungen bleiben aktiv. |
| AUTH-021 | P1/I | Token-Zeitgrenzen | RSA-DB-Token bei Ablauf minus 1 Sekunde, exakt Ablauf und plus 1 Sekunde; JWT entsprechend um 8 Stunden prüfen. | DB-Token nur bei `expires_at > NOW()` gültig; JWT ab exp ungültig. Uhr/DB-Zeitzone kontrollieren. |
| AUTH-022 | P2/I | Rate-Limit Login | Auf jeder Aliasroute zusammen 10 Loginaufrufe derselben IP, dann elften Aufruf senden. | Erste 10 erreichen Loginlogik; elfter 429 `RATE_LIMITED`; alle Login-Aliase teilen denselben Zähler. |
| AUTH-023 | P2/I | Rate-Limit Fenster | Zweite IP sowie Zeitpunkte exakt 60 Sekunden und danach prüfen. | Zweite IP unabhängig; Reset laut Code erst bei `now > resetTime`, nicht bei Gleichheit. |
| AUTH-024 | P1/S | JWT-Konfiguration | App mit und ohne explizites JWT_SECRET starten; Token mit fremdem Secret signieren. | Fremdes Secret immer abgewiesen; Soll für Deployment: fehlendes Secret führt zu klarer Konfigurationsablehnung statt bekanntem Fallback. |
| AUTH-025 | P2/I | DB-Ausfall in Auth | DB-Lese-/Schreibfehler in Middleware und Login gezielt auslösen. | Kontrollierte 500 statt fälschlicher 401; kein geschützter Handler, keine halbe Antwort. |

### 6.3 Registrierung und Passwörter

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| PWD-001 | P1/I | POST AUTH/register | Neue E-Mail, `Test1234!` und alle Profilfelder senden. | 201 mit ID; Profil korrekt gespeichert, Passwort laut Ist als SHA-256-Hash; Login anschliessend möglich. |
| PWD-002 | P1/S | POST AUTH/register | Anonym sowie als U1 `role:'admin'` über alle drei Aliaspräfixe senden. | Unbefugte Konto-/Admin-Erstellung abweisen. Aktuell öffentliche Route mit übernehmbarer Rolle: kritischer Befund. |
| PWD-003 | P2/I | POST AUTH/register | E-Mail fehlt/leer/ohne @/ohne Punkt bzw. bereits vorhanden. | Ungültig:400 `INVALID_EMAIL`; Dublette:409 `EMAIL_ALREADY_REGISTERED`. |
| PWD-004 | P2/S | E-Mail-Validator und Speicherung | `a@.`, `a b@example.com`, führende/abschliessende Leerzeichen und Gross-/Kleinschreibung einer bestehenden Adresse testen. | Ungültige Formate abweisen; Normalisierung und Eindeutigkeit einheitlich anwenden. Ist-Validator prüft nur @ und Punkt; DB-Kollation prüfen. |
| PWD-005 | P1/I | Alle Passwort-Eingaben | Je 7/8 Zeichen, nur Buchstaben, nur Zahlen, Buchstaben+Zahl, fehlend, Null, Zahl und Objekt testen. | Ab 8 Zeichen mit ASCII-Buchstabe und Zahl zulässig; ungültige Werte kontrolliert abgewiesen; register/set/change beachten eigene Fehlercodes. |
| PWD-006 | P2/I | POST AUTH/register | Rolle und Profilfelder weglassen; jobTitle/job_title/funktion/function einzeln und widersprüchlich senden. | Ist: Rolle user, Profil defaults ''; Jobtitel wird mit im Code definierter Aliaspriorität übernommen. |
| PWD-007 | P2/S | POST AUTH/register | Unbekannte Rolle, falsche Profiltypen und überlange Felder senden. | Kontrollierte 400 ohne DB-Fehler; Rollen- und Feldlängenvertrag ergänzen. |
| PWD-008 | P1/I | POST AUTH/set-password | Gültigen T und gültiges neues Passwort senden. | 200; Hash geändert, reset_token und reset_token_expires NULL; Login mit neuem Passwort möglich. |
| PWD-009 | P1/I | POST AUTH/set-password | Token fehlt, unbekannt, abgelaufen und bereits verwendet jeweils senden. | Fehlend:400 `TOKEN_REQUIRED`; sonst 400 `RESET_LINK_INVALID`; kein Passwortwechsel. |
| PWD-010 | P1/I | POST AUTH/set-password | Gültigen Token mit ungültigem Passwort senden; danach mit gültigem Passwort wiederholen. | Zuerst 400 `INVALID_PASSWORD`; Token bleibt nutzbar; zweiter Aufruf erfolgreich. |
| PWD-011 | P1/I | Reset-Token-Erstellung | createPasswordResetToken zweimal für denselben Benutzer; Zeit und Zufall kontrollieren. | 64 Hexzeichen; 24 Stunden gültig; zweiter Token ersetzt ersten. |
| PWD-012 | P1/I | Reset-Token-Zeitgrenze | T vor, exakt bei und nach reset_token_expires verwenden. | Nur vor Ablauf gültig, da DB strikt `> NOW()` prüft. |
| PWD-013 | P1/S | POST AUTH/set-password parallel | Zwei gleichzeitige Aufrufe mit demselben T und verschiedenen Passwörtern steuern. | Genau einer erfolgreich, zweiter abgewiesen; Einmaligkeit darf nicht durch Race umgangen werden. |
| PWD-014 | P1/I | POST AUTH/change-password | Als U1 korrektes altes und gültiges neues Passwort senden. | 200; neues Passwort funktioniert, altes nicht; U2 unverändert. |
| PWD-015 | P1/I | POST AUTH/change-password | Altes/neues Passwort fehlt, neues ungültig, altes falsch; Service-Nutzer zwischenzeitlich gelöscht. | 400 `PASSWORDS_REQUIRED`/`INVALID_PASSWORD`, 401 `INVALID_CURRENT_PASSWORD`, Service-Fall 404 `USER_NOT_FOUND`. |
| PWD-016 | P1/S | Passwortänderung und Sitzungen | Nach Änderung/Reset alte JWT- und Legacy-Sitzungen prüfen. | Soll: alte Sitzungen widerrufen oder verbindlich vereinbarte Regel erfüllen; aktuell kein Widerruf im Passwortservice. |
| PWD-017 | P1/S | Passwortspeicherung | DB-Hash nach Registrierung/Änderung prüfen; zusätzlich gespeicherten Hash als Loginpasswort senden. | Soll: gesalzener Passwort-KDF und keine Anmeldung mit Hash als Passwort. Aktuell SHA-256 plus Klartextvergleich gegen password_hash. |
| PWD-018 | P2/O | Passwort-Sonderfälle | Sehr lange Passwörter, Unicode-Buchstaben und neues=altes Passwort testen. | Obergrenze, Unicode-Regel und Wiederverwendung vor Bewertung festlegen; bestehende ASCII-Regel dokumentieren. |

### 6.4 Zugangsanfragen und Freigabe

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| REQ-001 | P1/I | POST /api/access-requests | Alle Pflichtfelder inkl. jobTitle und optionale additionalInformation senden. | 201 mit ID; Status pending; Strings getrimmt; kein Benutzer erstellt. |
| REQ-002 | P2/I | POST /api/access-requests | firstName,lastName,email,institution,jobTitle je weglassen, leer, nur Leerzeichen und falscher Typ. | 400 `REQUIRED_FIELDS_MISSING`; keine Anfrage gespeichert. |
| REQ-003 | P2/I | POST /api/access-requests | Ungültige E-Mail, bestehendes Konto, bestehende pending-Anfrage getrennt testen. | 400 `INVALID_EMAIL`, 409 `EMAIL_ALREADY_REGISTERED`, 409 `REQUEST_ALREADY_PENDING`. |
| REQ-004 | P2/I | POST /api/access-requests | Jeden Jobtitel-Alias einzeln; additionalInformation fehlt/ist Zahl; vorherige Anfrage rejected. | Aliase übernommen; optionale Nicht-Strings als ''; neue Anfrage nach rejected möglich, sofern kein Konto besteht. |
| REQ-005 | P2/I | Rate-Limit Anfrage | 10 und 11 Anfragen derselben IP; gleichzeitig Loginzähler prüfen. | Elfte Anfrage 429; Anfrage- und Loginzähler voneinander unabhängig. |
| REQ-006 | P1/I | GET /api/admin/access-requests | Mehrere Status und unterschiedliche created_at anlegen; zusätzlich leere Liste. | 200 Array, neueste zuerst; Profilalias `funktion`; leere Liste []. |
| REQ-007 | P1/I | POST .../:id/approve | R1 genehmigen. | 200; genau ein aktiver user mit Profil angelegt; Status approved; setPasswordToken und relativer Link passen zusammen. |
| REQ-008 | P1/I | POST .../:id/approve | N, R2 und R3 genehmigen. | N:404 `ACCESS_REQUEST_NOT_FOUND`; bearbeitet:409 `ACCESS_REQUEST_ALREADY_PROCESSED`. |
| REQ-009 | P2/I | POST .../:id/approve | Nach Anfrage bereits Konto mit gleicher E-Mail anlegen. | Ist:409 `EMAIL_ALREADY_REGISTERED`, Anfrage wird trotzdem approved; kein zweites Konto. |
| REQ-010 | P1/O | Freigabe bei existierendem Konto | Fall aus vorherigem Test fachlich bewerten. | Festlegen, ob approved trotz Konflikt beabsichtigt ist oder Status unverändert bleiben muss. |
| REQ-011 | P1/I | POST .../:id/reject | R1 ablehnen; danach erneut ablehnen oder genehmigen. | Erst 200 und rejected, kein Konto/Reset-Token; danach 409. |
| REQ-012 | P2/I | POST .../:id/reject | N ablehnen. | 404 `ACCESS_REQUEST_NOT_FOUND`. |
| REQ-013 | P1/S | Genehmigung atomar | Fehler bei Benutzeranlage, Reset-Token-Speicherung und Statusänderung einzeln injizieren. | Keine halben Freigaben; alle Schritte gemeinsam wirksam oder rückgängig. Aktuell keine gemeinsame Transaktion. |
| REQ-014 | P1/S | Genehmigung parallel | R1 zweimal genehmigen sowie approve gegen reject gleichzeitig ausführen. | Genau ein eindeutiger Abschluss und höchstens ein Benutzer; kein widersprüchlicher Status oder verlorener Reset-Token. |
| REQ-015 | P1/S | Anfrage parallel | Zwei identische neue E-Mails gleichzeitig einreichen. | Höchstens eine pending-Anfrage; anderer Aufruf kontrolliert 409, keine ungefangene Unique-Verletzung. |
| REQ-016 | P2/I | DB-Fehler | Anfrage speichern und Liste laden jeweils mit Modellfehler testen. | 500 `ACCESS_REQUEST_CREATE_FAILED` bzw. `ACCESS_REQUESTS_LOAD_FAILED`; lesbare Fehlermeldung. |
| REQ-017 | P2/S | Anfrage-Feldgrenzen | Sehr lange Namen, Institution, Jobtitel und Zusatztext sowie injizierte Zusatzfelder senden. | Längenfehler als 400; Status/Rolle/ID nicht vom Client steuerbar; Limits anhand Schema ergänzen. |

### 6.5 Benutzerverwaltung

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| ADM-001 | P1/I | GET /api/admin/users | Mehrere Benutzer und leere Testdatenbank abfragen. | 200 Array nach ID aufsteigend; nur freigegebene Profilfelder; keine Hashes/Schlüssel/Reset-Tokens. |
| ADM-002 | P1/I | GET /api/admin/users/:id | U1 und N abfragen. | 200 Profil inkl. Jobtitel/Funktion; N:404 `USER_NOT_FOUND`. |
| ADM-003 | P1/I | PATCH /api/admin/users/:id | Namen, Institution, Jobtitel und Rolle einzeln ändern. | 200 aktualisiertes Profil; ausgelassene Felder unverändert; Rollenwechsel wirkt auf Folgezugriffe. |
| ADM-004 | P1/I | PATCH /api/admin/users/:id | U1 mit aktivem JWT und RSA-Key auf active:false setzen. | 200; DB active=0; alle DB-Sitzungstokens gelöscht; beide Zugriffsarten danach 401. |
| ADM-005 | P2/I | PATCH /api/admin/users/:id | U0 wieder aktivieren. | 200 active=1; neu anmelden möglich; gelöschte RSA-Sitzungen bleiben gelöscht. |
| ADM-006 | P2/I | PATCH /api/admin/users/:id | N, leeres Objekt und alle Jobtitel-Aliase testen. | N:404; leeres Objekt laut Ist 200 unverändert; Aliase werden mit festgelegter Priorität übernommen. |
| ADM-007 | P1/S | PATCH /api/admin/users/:id | active als 'false', 0, 1, Objekt; Rolle ungültig; Textfelder Null/Array/überlang. | Typfehler 400; keine versehentliche Aktivierung durch truthy String und keine ungültige Rolle. |
| ADM-008 | P2/I | PATCH /api/admin/users/:id | email/password_hash/reset_token/id als zusätzliche Felder senden. | Diese Felder werden nicht übernommen; zulässige Änderungen bleiben auf erlaubte Felder begrenzt. |
| ADM-009 | P1/O | Admin-Schutz | Letzten aktiven Admin deaktivieren/demotieren und sich selbst deaktivieren. | Festlegen, ob erlaubt; falls Schutz gefordert, 409 ohne Änderung und ohne vorzeitigen Sitzungswiderruf. |
| ADM-010 | P1/S | Deaktivierung bei DB-Fehler | Tokenlöschung erfolgreich, Benutzerupdate fehlschlagen lassen. | Atomarer oder verbindlich definierter sicherer Zustand; kein als vollständig gemeldeter Erfolg bei Teilausführung. |
| ADM-011 | P2/I | DB-Fehler | Benutzerliste mit Modellfehler aufrufen; Detail/Update über zentrale Fehlerbehandlung prüfen. | Liste:500 `USERS_LOAD_FAILED`; sonst kontrollierte 500, keine vertraulichen Details. |

### 6.6 Module und Lernziele

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| MOD-001 | P1/I | GET /api/modules | Ohne Query mit 25 Modulen aufrufen. | 200 `{data,pagination}`; page=1,pageSize=20,total=25; Standard updatedAt desc wird im Ist über ID abgebildet. |
| MOD-002 | P2/I | GET /api/modules | Suche nach Code und Titel, leer, kein Treffer sowie 100/101 Zeichen. | Code/Titel-Suche korrekt; leer ungefiltert; kein Treffer data=[]/total=0; 100 zulässig,101:400. |
| MOD-003 | P2/I | GET /api/modules | code/title/updatedAt mit asc/desc, gleiche Titel und Codes testen. | Whitelist-Sortierung; ID als stabiler Tie-Breaker; keine Beschreibungssuche zugesichert. |
| MOD-004 | P2/I | GET /api/modules | page=1/2/weit ausserhalb; pageSize=1/100. | Richtige Ausschnitte und Gesamtzahl; ausserhalb data=[] bei erhaltenem total. |
| MOD-005 | P2/I | GET /api/modules | page/pageSize je 0,-1,1.5,abc,01,unsichere Ganzzahl; pageSize=101; Offset-Überlauf. | 400 `VALIDATION_ERROR`. |
| MOD-006 | P2/I | GET /api/modules | Unbekannte Query, ungültiges sortBy/sortDirection, search als Array/Objekt und wiederholte Querywerte. | Ungültige Werte 400; tatsächliches Queryparser-Verhalten dokumentieren; keine SQL-Manipulation. |
| MOD-007 | P1/I | GET /api/modules/:id | M1 mit mehreren Kursen/Tagen/Einträgen lesen. | 200 data mit Lernzielen in Reihenfolge und statistics: courseCount,dayCount,detailedEntryCount ohne Join-Mehrfachzählung. |
| MOD-008 | P2/I | GET /api/modules/:id | M0 ohne Beziehungen lesen. | Statistikwerte 0, learningObjectives=[], externalUrl/createdAt/updatedAt laut Ist null. |
| MOD-009 | P2/I | Modul-ID-Routen | GET/PATCH/DELETE/Lernziel-PUT je ID 0,-1,1.5,abc,01,unsichere Ganzzahl und N. | Syntaktisch ungültig:400; N bei gültigem Body:404 `NOT_FOUND`. |
| MOD-010 | P1/I | POST /api/modules | code,title,description mit gültigen Strings senden. | 201 data; code/title getrimmt; description bleibt unverändert; DB und Folge-GET stimmen überein. |
| MOD-011 | P2/I | POST /api/modules | Jedes Pflichtfeld fehlt/falscher Typ; code/title leer oder nur Leerzeichen; description=''. | Ungültig:400 mit Feldfehlern; leere description ist zulässig, fehlende description nicht. |
| MOD-012 | P2/I | POST/PATCH /api/modules | Code mit 20/21, Titel mit 100/101 und Beschreibung mit 255/256 Zeichen testen. | Exakte Grenze akzeptiert, Grenze+1:400; code/title-Limit nach Trim, description-Limit vor Trim. |
| MOD-013 | P2/I | POST /api/modules | Zusatzfeld, Array und null als Body senden. | 400 `VALIDATION_ERROR`; keine Erstellung. |
| MOD-014 | P1/I | POST/PATCH /api/modules | Bereits vorhandenen Modulcode verwenden. | Bei ER_DUP_ENTRY:409 `MODULE_CODE_EXISTS`; keine Teiländerung. |
| MOD-015 | P1/I | PATCH /api/modules/:id | Jedes zulässige Feld einzeln ändern; description leeren. | 200 data; andere Felder und Lernziele erhalten. |
| MOD-016 | P2/I | PATCH /api/modules/:id | {}, unbekanntes Feld, falscher Typ, leere code/title senden. | 400 `VALIDATION_ERROR` und passende Feldzuordnung. |
| MOD-017 | P2/I | PATCH /api/modules/:id | externalUrl mit https/http/null und separat relativer URL/ftp/ungültiger URL senden. | Valide HTTP(S)/null:501 `MODULE_FIELD_UNSUPPORTED`; ungültige URL:400; auch bei kombiniertem Patch keine Teiländerung. |
| MOD-018 | P1/I | PUT .../:id/learning-objectives | Zwei Ziele ersetzen, Reihenfolge ändern und [] senden. | 200 data; vollständiger Ersatz in exakter Reihenfolge, Trim; [] löscht alle Ziele. |
| MOD-019 | P2/I | PUT .../:id/learning-objectives | Feld fehlt, kein Array, leeres/Whitespace-Ziel, Null/Zahl als Ziel oder Zusatzfeld. | 400 `VALIDATION_ERROR`; alte Lernziele unverändert. |
| MOD-020 | P1/I | Lernziele atomar | Nach DELETE der alten Ziele INSERT-Fehler injizieren. | Rollback erhält alte Ziele vollständig; Verbindung wird freigegeben. |
| MOD-021 | P1/I | Lernziele parallel | Zwei vollständige Ersatzlisten gleichzeitig speichern. | Dank Modulsperre genau eine vollständige Endliste; keine Mischung oder verlorene Teilinserts. |
| MOD-022 | P2/O | Lernziele Grenzen | Doppelte Ziele und Zieltext an DB-Spaltengrenze/über Grenze testen. | Duplikatregel und maximale Länge anhand Schema festlegen; kontrollierte Ablehnung ohne Verlust alter Ziele. |
| MOD-023 | P1/I | DELETE /api/modules/:id | Leeres M0 und Modul mit mindestens einem Kurs löschen. | Leer:204; mit Kurs:409 `MODULE_NOT_EMPTY`; Modul und Beziehungen bleiben erhalten. |
| MOD-024 | P1/O | DELETE /api/modules/:id | Modul ohne Kurse, aber mit Themen/Lernzielen löschen. | DDL-abhängigen Löschvertrag festlegen; keine Waisen. ER_ROW_IS_REFERENCED_2 wird aktuell als MODULE_NOT_EMPTY abgebildet. |
| MOD-025 | P2/I | Modul-DB-Fehler | Je Modelloperation allgemeinen DB-Fehler auslösen; Patch/Delete zusätzlich FK-Fehler testen. | Kontrollierte 500 `INTERNAL_ERROR` bzw. vorgesehene 409; Transaktionen rollback/release. |
| MOD-026 | P2/O | Aktualisierungsmetadaten | Nach Patch nach updatedAt sortieren und Zeitfelder prüfen. | Ist: NULL-Zeitfelder und ID-Sortierung; entscheiden, ob echte Änderungszeit erforderlich ist. |

### 6.7 Kurse

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| CRS-001 | P1/I | GET /api/courses | Mehrere und keine Kurse abfragen. | 200 Array mit id,title,desc,fk_module_id; leer []. |
| CRS-002 | P1/I | GET /api/courses/:id | C1 mit mehreren Kurstagen sowie N lesen. | 200 Kurs mit days; N:404 `COURSE_NOT_FOUND`. |
| CRS-003 | P1/I | POST /api/courses | title,desc,moduleId und separat fk_module_id senden. | 201 mit neuer ID und fk_module_id; Alias funktioniert; desc fehlend/leer wird null. |
| CRS-004 | P2/I | POST /api/courses | title oder Modul-ID weglassen bzw. leer senden. | 400 `REQUIRED_FIELDS_MISSING`; keine Erstellung. |
| CRS-005 | P2/S | POST /api/courses | Whitespace-Titel, falsche Typen, 0/negative/gebrochene Modul-ID und N senden. | Ungültige Eingaben 400, nicht vorhandenes Modul kontrolliert 404; aktuell teilweise erst DB-Fehler/500. |
| CRS-006 | P2/O | POST /api/courses | Widersprüchliche fk_module_id/moduleId sowie Titel-/Beschreibungslängen an DB-Grenze senden. | Aliaspriorität aktuell fk_module_id bei truthy Wert; verbindlichen Konflikt- und Längenvertrag festlegen. |
| CRS-007 | P1/I | PUT /api/courses/:id | title und desc ändern; N aktualisieren. | 200 mit Kurs und Tagen; N:404 `COURSE_NOT_FOUND`. |
| CRS-008 | P2/S | PUT /api/courses/:id | Titel leer/Whitespace/falscher Typ sowie fehlende Felder senden. | Kontrollierte Validierung ohne unbeabsichtigte Nullwerte oder 500; PUT-Pflichtfelder festlegen. |
| CRS-009 | P1/I | DELETE /api/courses/:id | Kurs ohne Beziehungen sowie N löschen. | Ist:je 204; kein Body; vorhandener Kurs anschliessend 404. |
| CRS-010 | P1/O | DELETE /api/courses/:id | Kurs mit Tagen, Placements und Feinplanung löschen. | Vor Ausführung DDL-Vertrag entscheiden: definierte Kaskade oder kontrollierte Sperre; kein Verlust gemeinsamer Modulthemen/anderer Klassen. |
| CRS-011 | P2/I | Kurs-DB-Fehler | Alle fünf Kursoperationen mit DB-Ausfall testen. | 500 mit COURSES_LOAD_FAILED, COURSE_LOAD_FAILED, COURSE_CREATE_FAILED, COURSE_UPDATE_FAILED bzw. COURSE_DELETE_FAILED. |

### 6.8 Kurstage und Zeitdaten

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| DAY-001 | P1/I | GET /api/courses/:id/days | Mehrere Tage mit unterschiedlichen Daten und Startzeiten lesen. | 200 Array nach date,start_time; courseId,startTime,endTime,durationMin korrekt. |
| DAY-002 | P2/I | GET /api/courses/:id/days | Bestehender Kurs ohne Tage und nicht vorhandener Kurs N. | Ist:je 200 []; kein Existenzcheck des Kurses im Listenmodell. |
| DAY-003 | P1/I | GET /api/courses/days/:id | D1 und N lesen. | D1:200 Tagesdaten; N:404 mit Fehlerstring. |
| DAY-004 | P1/I | POST /api/courses/:id/days | Datum '2026-12-10', startTime='08:15:00', endTime='16:45:00' senden. | 201; Unixsekunden-Datum gemäss Umwandlung; durationMin=510. |
| DAY-005 | P2/I | POST /api/courses/:id/days | Zeiten weglassen; Datum weglassen; Datum als Unixsekunden; snake_case-Zeiten separat testen. | Defaultzeiten 08:15/16:45; fehlendes Datum jetzt in Sekunden; Aliase und numerisches Datum korrekt. |
| DAY-006 | P2/I | POST /api/courses/:id/days | Nicht vorhandenen Kurs N verwenden. | 404 'Kurs nicht gefunden'; kein Tag gespeichert. |
| DAY-007 | P2/S | POST/PUT Kurstag | Ungültiges Datum, date=0, Millisekunden statt Sekunden, unzulässige Uhrzeit, endTime vor/gleich startTime senden. | Definierte 400 statt stiller Ersetzung/negativer Dauer/500; Datums- und Nachtunterrichtsregeln festlegen. |
| DAY-008 | P1/I | PUT Kurstag | Datum und Zeitfelder einzeln ändern; beide Aliasrouten verwenden. | 200; ausgelassene Werte bleiben erhalten; durationMin neu berechnet. |
| DAY-009 | P1/S | PUT/DELETE /api/courses/:courseId/days/:dayId | C3 in URL mit dayId von C1 kombinieren. | Ablehnung 404/403 ohne Änderung/Löschung; aktuell wird courseId im Handler nicht geprüft. |
| DAY-010 | P2/I | PUT Kurstag | N ändern; leeres Objekt für D1 senden. | N:404; {} laut Ist 200 mit bisherigen Daten. |
| DAY-011 | P1/I | DELETE Kurstag | Tag ohne Beziehungen über beide Routen löschen; N löschen. | Je 204 laut Ist; Folge-GET vorhandenen gelöschten Tages 404. |
| DAY-012 | P1/O | DELETE Kurstag | Tag mit Placements und Feinplanung löschen. | Löschkaskaden/Sperre anhand DDL festlegen; keine verwaisten Zuordnungen und keine Änderung anderer Tage. |
| DAY-013 | P2/I | Kurstag-DB-Fehler | Liste/Detail/Create/Update/Delete mit DB-Fehler aufrufen. | Kontrollierte 500 mit jeweiligem Fehlerstring; Server bleibt verfügbar. |
| DAY-014 | P2/O | Zeitumstellung | Datum um Schweizer Sommer-/Winterzeitwechsel sowie identische Daten mit mehreren Startzeiten testen. | Speicherformat/Zeitzone und Gleichstandsreihenfolge verbindlich festlegen; keine unbeabsichtigte Tagesverschiebung. |

### 6.9 Grobplanung und Modullayout

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| OUT-001 | P1/I | GET /api/grobplanung | Ohne Filter, mit moduleId=M1 und courseId=C1 aufrufen. | Ungefilterte bzw. modulbezogene Themen nach position,id; C1 und C2 sehen dieselben M1-Themen. |
| OUT-002 | P2/I | GET /api/grobplanung | Beide Filter zugleich; je Filter 0,-1,abc,1.5 und N. | Beide/ungültig:400 `INVALID_FILTER`; nicht vorhandener gültiger Filter liefert []. |
| OUT-003 | P1/I | GET /api/grobplanung/:id | O1 und N lesen. | O1:200 inkl. fk_module,day_index,position; N:404 `OUTLINE_NOT_FOUND`. |
| OUT-004 | P1/I | POST /api/grobplanung | title,desc,moduleId senden; separat courseId/fk_course und fk_module-Aliase testen. | 201; fk_module korrekt, fk_course=NULL; position wird ans Modulende gesetzt. |
| OUT-005 | P2/I | POST /api/grobplanung | Titel leer/Whitespace, 100/101 Zeichen; desc null,255/256 Zeichen,falscher Typ; keine Modul-/Kurszuordnung. | Gültige Grenzen akzeptiert; ungültig:400 `INVALID_OUTLINE`. |
| OUT-006 | P1/I | POST /api/grobplanung | Kurs C1 und Tag D2 mitsenden. | day_index entspricht nullbasiertem Index in Tagen nach date,start_time,id; Modul wird von Kurs abgeleitet. |
| OUT-007 | P1/I | POST /api/grobplanung | Kurs/Modul widersprechen sich; Tag fremder Klasse; dayId ohne courseId; Modul/Kurs N. | 404 `MODULE_OR_DAY_NOT_FOUND`; keine Themenanlage. |
| OUT-008 | P2/I | POST /api/grobplanung | Ungültige/gebrochene IDs und dayId als String gegenüber Zahl testen. | Controllerkonvertierung für Modul/Kurs berücksichtigen; dayId muss positive sichere Ganzzahl sein; ungültig 400. |
| OUT-009 | P1/I | PUT /api/grobplanung/:id | Titel/Beschreibung ändern, desc auslassen, N ändern. | 200; Trim Titel; ausgelassene desc wird null; gemeinsame Themenänderung in C1 und C2 sichtbar; N:404. |
| OUT-010 | P2/I | PUT /api/grobplanung/:id | Gleiche Textgrenzen und Typvarianten wie beim Anlegen. | 400 `INVALID_OUTLINE`; keine Änderung. |
| OUT-011 | P1/I | PUT /api/grobplanung/module/:id/layout | Vollständige positions mit dayIndex=0,364,null und position>=0 senden. | 200 `{status:'saved'}`; logische Tage/Reihenfolge modulweit gespeichert; konkrete Kurstage unverändert. |
| OUT-012 | P2/I | Layoutvalidierung | dayIndex=-1,365,Bruch; position negativ/Bruch; doppelte outlineId; keine Liste/ungültige IDs. | 400 `INVALID_LAYOUT`; vollständiger Vorzustand bleibt erhalten. |
| OUT-013 | P1/I | Layoutkonflikt | Ein Thema fehlt, zusätzliches/fremdes Thema oder veraltete Themenliste; Modul N. | Themenmenge ungleich:409 `LAYOUT_CHANGED`; Modul N:404 `MODULE_NOT_FOUND`. |
| OUT-014 | P2/I | Leeres Layout | positions=[] für Modul ohne Themen und für Modul mit Themen. | Ohne Themen:200; mit Themen:409; kein Teilupdate. |
| OUT-015 | P1/I | Layout-DB-Fehler | Nach erstem Positionsupdate DB-Fehler injizieren. | 500 `LAYOUT_SAVE_FAILED`; alle vorherigen Positionen durch Rollback erhalten; Verbindung freigegeben. |
| OUT-016 | P2/O | Gleichzeitige Layouts | Zwei vollständige, unterschiedliche Layouts desselben Moduls speichern. | Atomare vollständige Endversion erforderlich; aktueller Code erkennt Mengenänderung, aber keinen reinen veralteten Positionsstand. Last-write-wins fachlich entscheiden. |
| OUT-017 | P1/I | DELETE /api/grobplanung/:id | Unverknüpftes Thema mit Placement, verknüpftes Thema und N löschen. | Frei:204 plus Placements entfernt; verknüpft:409 `OUTLINE_LINKED`; N:404; Feinplanung bleibt erhalten. |
| OUT-018 | P1/I | POST /api/grobplanung/:id/move | Beliebigen Klassenwechsel anfordern. | Immer 409 `MODULE_TOPIC_SHARED`; keine Themenübertragung. |
| OUT-019 | P2/I | Grobplanung-DB-Fehler | Liste/Detail/Create/Update/Delete jeweils fehlschlagen lassen. | Passender 500-Code OUTLINES_LOAD_FAILED/OUTLINE_LOAD_FAILED/OUTLINE_CREATE_FAILED/OUTLINE_UPDATE_FAILED/OUTLINE_DELETE_FAILED. |
| OUT-020 | P1/I | Themenanlage parallel | Zwei Themen gleichzeitig am selben Modul anlegen. | Beide vollständig gespeichert; Modul-Lock serialisiert Positionsvergabe; eindeutige fortlaufende neue Positionen. |

### 6.10 Themenzuordnung zu Kurstagen

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| PLC-001 | P1/I | GET .../course/:id/placements | Explizites Placement, nur Feinplanungsverknüpfung und rein logisches day_index vorbereiten. | Alle vorgesehenen Zuordnungen mit outlineId,dayId,position,linkedCount; keine doppelte Zählung durch mehrere Detailzeilen. |
| PLC-002 | P1/I | GET Placements | Thema mit logischem Tag und explizitem Placement/Detail auf anderem Tag. | Explizite Zuordnung/Feinplanung hat Vorrang; keine zusätzliche logische Fallback-Zuordnung desselben Themas. |
| PLC-003 | P2/I | GET Placements | day_index ausserhalb vorhandener Tage; Kurs N; ungültige Kurs-ID. | Fehlender logischer Tag erzeugt kein Placement; N:200 []; ungültige ID:400 `INVALID_COURSE_ID`. |
| PLC-004 | P1/I | PUT Placements | Nicht zugeordnetes O1 mit fromDayId:null,targetDayId:D1 und vollständigen orderedIds platzieren. | 200 saved; Zielreihenfolge ab Position 1; andere Klasse unverändert. |
| PLC-005 | P1/I | PUT Placements | Thema innerhalb D1 umsortieren; danach von D1 nach D2 verschieben. | Vollständige Reihenfolge gespeichert; alte explizite Zuordnung entfernt; Ziel enthält genau eine Zuordnung. |
| PLC-006 | P1/I | PUT Placements | Thema mit mehreren verknüpften Feinplanungen von D1 nach D2 verschieben. | Alle zugehörigen Details nach D2 ans Ende übertragen, interne Reihenfolge erhalten; fremde Details bleiben am Ursprung. |
| PLC-007 | P1/I | PUT Placements | Unverknüpftes explizites Thema mit targetDayId:null entfernen. | 200 saved; Placement gelöscht; unabhängige Daten unverändert. |
| PLC-008 | P1/S | Logisches Placement entfernen | Thema nur über day_index zugeordnet; targetDayId:null senden und erneut GET lesen. | Soll: entfernte Klassenzuordnung bleibt entfernt; aktueller Fallback kann sie erneut sichtbar machen. Ebenso Verschieben/Entfernen nach Modul-Layoutwechsel prüfen. |
| PLC-009 | P1/I | PUT Placements | Verknüpftes Thema mit targetDayId:null entfernen. | 409 `PLACEMENT_LINKED`; weder Placement noch Details ändern sich. |
| PLC-010 | P2/I | Placementvalidierung | Fehlende fromDayId/targetDayId gegenüber explizitem null; String-IDs im Body, 0,Bruch; orderedIds kein Array/doppelt/ungültig. | 400 `INVALID_PLACEMENT`; Body-IDs müssen positive sichere Zahlen sein oder ausdrücklich null an erlaubten Stellen. |
| PLC-011 | P1/I | PUT Placements | Kurs/Thema/Tag N, fremder Klassentag oder Thema aus M2 verwenden. | 404 `PLACEMENT_NOT_FOUND`; keine modul-/klassenfremde Zuordnung. |
| PLC-012 | P1/I | PUT Placements | Falscher Ursprung, bereits zugeordnetes Thema mit fromDayId:null, bereits am Ziel vorhanden. | 409 `PLACEMENT_CHANGED`; bestehende Daten erhalten. |
| PLC-013 | P1/I | Zielreihenfolge | Fehlende, zusätzliche, fremde oder veraltete orderedIds senden. | 409 `PLACEMENT_CHANGED`; keine Teilumsortierung. |
| PLC-014 | P1/I | Placement-DB-Fehler | Fehler nach Löschen des Ursprungs, nach Detailverschiebung und nach erstem Zielupdate injizieren. | 500 `PLACEMENT_SAVE_FAILED`; komplette Rücknahme aller betroffenen Tabellen. |
| PLC-015 | P1/S | Placement parallel | Dasselbe Thema gleichzeitig von D1 nach D2 verschieben; zusätzlich entgegengesetzte Bewegungen testen. | Kein doppeltes/halb verschobenes Thema; veralteter Ursprung kontrolliert 409; keine dauerhafte Sperre oder verlorene Details. |
| PLC-016 | P2/I | Klassenunabhängigkeit | O1 für C1 umplatzieren und Placements von C2 lesen. | Nur C1 verändert; gemeinsamer Modultitel bleibt gemeinsam. |
| PLC-017 | P2/I | Placement-Lesefehler | DB-Fehler in GET injizieren. | 500 `PLACEMENTS_LOAD_FAILED` ohne interne Details. |

### 6.11 Feinplanung, Dauerberechnung und Verschieben

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| FIN-001 | P1/I | GET /api/feinplanung | Ungefiltert lesen; zusätzlich leere DB. | 200 Array nach fk_course_day,position,id; leer []. |
| FIN-002 | P1/I | GET /api/feinplanung?dayId=D1 | 15/30/45 Minuten in definierter Reihenfolge anlegen. | Tagesobjekt, entries mit Minuten 0–15,15–45,45–90 und timeRange; summary.totalDurationMin=90. |
| FIN-003 | P2/I | Tagesfilter | Alias fk_course_day testen; beide Filter widersprüchlich senden; Tag N und ungültige Werte. | dayId hat bei truthy Wert Vorrang; N:404 COURSE_DAY_NOT_FOUND; ungültig:400 INVALID_DAY. |
| FIN-004 | P1/I | Kapazität | Leeren Tag sowie Gesamtdauer unter, exakt auf und über Tagesdauer testen. | remainingMin korrekt; isOverCapacity nur bei >; Überplanung wird markiert und nicht als Schreibverbot behandelt. |
| FIN-005 | P1/I | GET /api/feinplanung/:id | F1 und N lesen. | 200 Einzelobjekt mit allen benannten Feldern; N:404 `LESSON_NOT_FOUND`. |
| FIN-006 | P1/I | POST /api/feinplanung | topic,dayId,duration und optionale Texte senden. | 201; Strings getrimmt; Position am Ende des Zieltags; unabhängiges GET bestätigt Werte. |
| FIN-007 | P2/O | POST /api/feinplanung | Dauer weglassen bzw. duration:null/dur_min:null senden. | Controller erlaubt Auslassen; DB-Default/NOT-NULL-Vertrag fehlt im ZIP. Fachlichen Default und DDL prüfen, anschliessend Erwartung festschreiben. |
| FIN-008 | P1/I | POST/PUT Feinplanung | topic mit 100/101 Zeichen; desc/comment 255/256; method/medium 100/101; Whitespace und falsche Typen. | Grenzen eingehalten; topic leer/null ungültig; optionale Textfelder null zulässig; sonst 400 `INVALID_ENTRY`. |
| FIN-009 | P1/I | POST/PUT Feinplanung | Dauer 1/2147483647 sowie 0,-1,Bruch,abc,2147483648 und numerischer String. | Positive sichere Ganzzahl bis INT-Max akzeptiert, auch konvertierbarer String; andere 400. |
| FIN-010 | P2/S | POST/PUT Feinplanung | Dauer true, [], Objekt sowie riesige Textlast senden. | Soll: keine unerwartete numerische Typumwandlung akzeptieren; kontrollierte 4xx statt fachlich falscher Minute. |
| FIN-011 | P1/I | POST Feinplanung | Thema oder Tag fehlt; Tag N; outlineId aus M2 bzw. unbekannt. | Pflichtfehler:400 INVALID_ENTRY; Tag N:404 COURSE_DAY_NOT_FOUND; fremdes/unbekanntes Thema:400 OUTLINE_MODULE_MISMATCH. |
| FIN-012 | P1/I | POST/PUT Feinplanung | outlineId aus M1 für Tag einer anderen M1-Klasse ohne explizites Placement verwenden. | Zulässig; Prüfung erfolgt auf Modulzugehörigkeit, nicht auf explizite Themenplatzierung. |
| FIN-013 | P2/I | Feld-Aliase | fk_course_day/dayId, dur_min/duration, fk_outline_planning/outlineId einzeln und widersprüchlich senden. | Aliaspriorität wie readFields; gültige numerische Konvertierung; kein stiller Wechsel zum falschen Modul. |
| FIN-014 | P1/I | PUT /api/feinplanung/:id | Nur comment ändern; {} senden; outlineId auslassen und explizit null senden. | Ausgelassene Felder bleiben erhalten; {} gibt unveränderten Eintrag zurück; null löst Verknüpfung, Auslassen erhält sie. |
| FIN-015 | P1/I | PUT /api/feinplanung/:id | N ändern und unbekannte Zusatzfelder/position/id mitsenden. | N:404; nicht benannte Felder ignoriert, Position/ID nicht direkt manipulierbar. |
| FIN-016 | P1/I | PUT/POST .../:id/move | F1 nach D2 verschieben, Zieltag via targetDayId/fk_course_day/dayId einzeln verwenden. | 200; am Zielende eingefügt; restliche Felder und ausgelassene Themenverknüpfung erhalten. |
| FIN-017 | P1/I | PUT/POST .../:id/move | targetOutlineId setzen/null/auslassen; Aliase fk_outline_planning/outlineId. | Explizite Zielverknüpfung wird gesetzt/gelöst; ausgelassen bleibt erhalten; Modulprüfung wird angewendet. |
| FIN-018 | P1/I | Move über Modulgrenze | Verknüpften F1 nach M2 ohne Anpassung, mit passendem M2-Thema und mit explizitem null bewegen. | Ohne Anpassung:400 OUTLINE_MODULE_MISMATCH; passend/null zulässig; keine fremde Verknüpfung. |
| FIN-019 | P2/I | Move-Fehler | Ziel fehlt/ungültig, Zieltag N, Eintrag N. | 400 TARGET_DAY_REQUIRED; gültiger N-Tag ohne Outline:404 COURSE_DAY_NOT_FOUND; N-Eintrag:404 LESSON_NOT_FOUND. Mit Outline kann Modulprüfung vorher greifen. |
| FIN-020 | P2/I | Move gleicher Tag | F1 auf aktuellen Tag mit und ohne neue Verknüpfung verschieben. | Keine neue Endposition, kein Duplikat; erlaubte Verknüpfungsänderung gespeichert. |
| FIN-021 | P1/I | PUT/POST /api/feinplanung/reorder | Alle Tages-IDs in neuer Reihenfolge senden. | 200 Tagesobjekt; Positionen 1..n; Zeitbereiche neu berechnet; andere Tage unverändert. |
| FIN-022 | P1/I | Reorder unvollständig | Fehlende, doppelte, zusätzliche und fremde Integer-IDs sowie veraltete Liste. | 409 PLAN_CHANGED; Reihenfolge vollständig unverändert. |
| FIN-023 | P2/I | Reordervalidierung | Tages-ID fehlt/ungültig; orderedIds fehlt/kein Array/enthält String oder Bruch. | 400 REORDER_FIELDS_REQUIRED. |
| FIN-024 | P2/I | Reorder leer | [] für leeren bestehenden Tag, belegten Tag und Tag N. | Leer:200; belegt:409 PLAN_CHANGED; N:404 COURSE_DAY_NOT_FOUND. |
| FIN-025 | P1/I | DELETE /api/feinplanung/:id | F1 löschen und N löschen. | Je 204 laut Ist; nur vorhandener Eintrag entfernt; Thema/Tag bleiben erhalten. |
| FIN-026 | P1/I | Feinplanung-Transaktionen | Fehler nach INSERT, Update oder erstem Reorder-Update injizieren. | Passender 500-Code; komplette Rücknahme; Verbindung auch bei Fehler/nicht vorhanden freigegeben. |
| FIN-027 | P1/S | Gleichzeitige Änderungen | Zwei Creates am selben Tag; entgegengesetzte Moves; Move gegen Reorder; zwei Moves desselben Eintrags. | Keine doppelten neuen Positionen, verlorenen Einträge oder Mischreihenfolgen; kontrollierter PLAN_CHANGED-Konflikt, wo erkannt; kein Hängen. |
| FIN-028 | P2/O | Gleichzeitige Textupdates | Zwei unterschiedliche PUTs auf denselben Eintrag ohne Tageswechsel senden. | Strategie für verlorene Änderungen festlegen; aktueller Code besitzt keinen Versionsvergleich für normale Textänderungen. |
| FIN-029 | P2/I | Feinplanung-DB-Fehler | Liste,Detail,Create,Update,Move,Reorder,Delete gezielt fehlschlagen lassen. | 500 mit LESSON_PLAN_LOAD_FAILED, LESSON_LOAD_FAILED, LESSON_CREATE_FAILED, LESSON_UPDATE_FAILED, LESSON_MOVE_FAILED, LESSON_REORDER_FAILED bzw. LESSON_DELETE_FAILED. |
| FIN-030 | P2/I | Summen nach Mutation | Nach Create,Update,Delete,Move und Reorder beide betroffenen Tagespläne neu lesen. | Summen, Kapazität und Minutenbereiche entsprechen aktuellen Einträgen; keine alten berechneten Werte persistiert. |

### 6.12 Datenintegrität, Sicherheit und Betrieb

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| SYS-001 | P1/S | Manipulierte IDs | Für alle IDs ohne strikte Validierung abc,0,-1,Bruch,unsichere Zahl und SQL-Fragmente verwenden. | Kontrollierte 400/404; keine SQL-Ausführung, fremde Daten oder 500 durch Typfehler. |
| SYS-002 | P1/I | SQL-Parameter | Apostrophe und harmlose SQL-Testzeichen in Titel,Text,E-Mail,Suche und IDs senden. | Nur Daten bzw. kontrollierte Validierung; keine zusätzlichen Zeilen oder Schemaänderungen; Sortierung nur Whitelist. |
| SYS-003 | P2/O | Suchsonderzeichen | Prozentzeichen, Unterstrich, Backslash und Mehrwortsuche für Module testen. | LIKE-Wildcards und zusammenhängende Suchphrase entsprechen aktuellem SQL; fachlich entscheiden, ob literale Suche/Token-Suche erforderlich ist. |
| SYS-004 | P1/S | Geheimnisse | Erfolgs-/Fehlerantworten sowie Logs aller Bereiche prüfen. | Keine Passwörter/Hashes/Keys/Reset-Tokens ausser bewusst vorgesehenen Login-/Freigabeantworten; Setup-Protokoll darf kein Passwort ausgeben. |
| SYS-005 | P1/O | Benutzer-/Institutionstrennung | U1 greift auf von U2/anderer Institution angelegte Module,Kurse,Planung zu. | Fachliche Berechtigungsmatrix festlegen. Ist erlaubt jedem aktiven Nutzer Zugriff; nur als Fehler werten, wenn Einschränkung vereinbart ist. |
| SYS-006 | P1/I | Transaktionsressourcen | begin/commit/rollback/query/getConnection an definierten Stellen fehlschlagen lassen. | Kein Erfolg trotz Fehler; Verbindungen nach Erwerb freigegeben; nachfolgende Aufrufe erschöpfen Pool nicht. |
| SYS-007 | P1/O | Schema und Constraints | Reale Migrationen gegen alle im Code verwendeten Tabellen/Spalten prüfen; FK-, Unique-, Index- und Kaskadenregeln erfassen. | Alle Abfragen ausführbar; ModuleLearningObjective und OutlinePlanningDay vorhanden; Referenzen und Löschverhalten dokumentiert. |
| SYS-008 | P1/I | Persistenz | Zusammenhängende Fixtures schreiben; Backend neu starten und unabhängig neu lesen. | Benutzer,Module,Kurse,Tage,Themen,Lernziele,Zuordnungen und Feinplanung erhalten; In-Memory-Rate-Limit ist nicht dauerhaft. |
| SYS-009 | P2/S | Dienstunterbruch | DB kurz trennen und wieder verbinden; Request während und nach Unterbruch senden. | Kontrollierte Fehler während Unterbruch; erneute Nutzung ohne stille Datenbeschädigung möglich; Verhalten dokumentiert. |
| SYS-010 | P3/O | Laufzeit und Last | Vereinbarte Datenmenge mit Modulliste,Statistik,Tagesplan,Placements und parallelen Writes testen. | Vorher Budget für Antwortzeit, Fehlerquote und Datenmenge festlegen; keine erfundenen SLA-Grenzen. |
| SYS-011 | P2/I | Appstart/Module-Ladepfad | App im normalen server.js-Ladepfad starten und Login ausführen. | Erfolgreiche JWT-Erstellung mit konfiguriertem Secret; Warnungen/Fehler durch zyklischen Import authService/authMiddleware erfassen. |
| SYS-012 | P2/I | Admin-Setup | Skript in isoliertem Kindprozess ohne Admin, mit Admin und bei DB-Fehler starten. | Ohne Admin genau ein Konto und Exit 0; mit Admin kein zweites; DB-Fehler Exit 1; ENV-Werte werden übernommen. |
| SYS-013 | P2/S | Admin-Setup parallel | Zwei Setup-Prozesse gleichzeitig ohne Admin starten. | Höchstens ein definierter initialer Admin; kein unkontrollierter doppelter Bootstrap. |
| SYS-014 | P2/O | Proxy/Rate-Limit | Direkte IPs und Header X-Forwarded-For hinter tatsächlichem Deploymentproxy testen. | Zähler identifiziert Nutzer-IP wie geplant; Header darf Limit nicht frei umgehen; trust-proxy-Konfiguration festlegen. |
| SYS-015 | P2/S | Rate-Limit Speicher | Viele verschiedene Test-IPs über mehrere Fenster simulieren. | Veraltete IP-Einträge werden begrenzt/entfernt; aktueller Map-Limiter bereinigt fremde alte Einträge nicht. |

### 6.13 Durchgängige Backend-Abläufe

| ID | Prio / Art | Aufruf / Ebene | Durchführung / Testdaten | Erwartetes Ergebnis |
| --- | --- | --- | --- | --- |
| E2E-001 | P1/I | Zugang bis Anmeldung | Anfrage einreichen → als Admin listen/genehmigen → Passwort per Linktoken setzen → anmelden → me. | Profil/Jobtitel konsistent; genau ein Konto; Token nur einmal verwendbar; Zugriff funktioniert. |
| E2E-002 | P1/I | Unterricht planen | Modul erstellen → Lernziele setzen → zwei Klassen und Tage → Modulthemen → Layout → Placement → Feinplanung. | Gemeinsame Themen und getrennte Klassenzuordnung korrekt; alle GETs und Statistiken konsistent. |
| E2E-003 | P1/I | Thema mit Unterricht verschieben | Thema samt zwei Detailzeilen nach anderem Tag verschieben → beide Tagespläne/Placements lesen. | Detailzeilen mitgewandert; Reihenfolge und Summen korrekt; zweite Klasse unverändert. |
| E2E-004 | P1/I | Löschen mit Abhängigkeiten | Verknüpftes Thema löschen → Details entfernen → Thema löschen → Kurse/Modul gemäss festgelegtem Löschvertrag entfernen. | Erst 409; danach erlaubte Löschung; keine Waisen und keine fremden Daten gelöscht. |
| E2E-005 | P1/I | Deaktivierung | Als U1 anmelden → Admin deaktiviert U1 → JWT,Legacy,Login und Adminzugriff prüfen. | Alle geschützten Zugriffe und Neuanmeldung für U1 abgewiesen; andere Nutzer weiter nutzbar. |
| E2E-006 | P1/S | Fehler und Wiederholung | Freigabe oder Planungsspeicherung im mittleren Schritt scheitern lassen → Zustand prüfen → gültig wiederholen. | Kein halbfertiger Fachzustand; Wiederholung erzeugt keine Duplikate oder unerreichbaren Datensätze. |

## 7. Erkannte Risiken und noch offene Verträge

Die folgenden Punkte stammen aus der statischen Codeprüfung. Sie sind **keine ausgeführten Testergebnisse**. Sicherheits-Solltests und offene Regeln sind im Katalog absichtlich von Ist-Tests getrennt.

| Befund / offene Regel | Quellstelle | Testbezug / Bedeutung |
| --- | --- | --- |
| Registrierung ist öffentlich und übernimmt die übergebene Rolle. | `routes/authRoutes.js`, `controllers/authController.js` | PWD-002: anonyme Admin-Erstellung muss vor einer sicheren Freigabe verhindert werden. |
| JWT und RSA-DB-Sitzung werden getrennt behandelt; Logout löscht nur die RSA-Tokenzeile. | `services/authService.js`, `middlewares/authMiddleware.js` | AUTH-019: JWT kann nach Logout weiter gültig sein. Passwortwechsel widerruft ebenfalls keine Sitzungen. |
| authService und authMiddleware importieren sich gegenseitig. Je Ladepfad können Funktionen oder der JWT_SECRET-Export unvollständig sein. | `services/authService.js`, `middlewares/authMiddleware.js` | AUTH-013 und SYS-011: Start, Login und Legacy-Zugriff im realen Ladepfad zwingend prüfen. |
| Passwortvergleich akzeptiert neben dem SHA-256-Ergebnis auch den direkt gespeicherten Wert als Eingabe. | `services/authService.js` | PWD-017: Hash-als-Passwort und Legacy-Klartextpfad prüfen; Speicherkonzept verbessern. |
| Genehmigung und Benutzerdeaktivierung bestehen aus mehreren Schritten ohne gemeinsame Transaktion. Reset-Token-Prüfung und Verbrauch sind ebenfalls getrennt. | `controllers/accessRequestController.js`, `controllers/adminController.js`, `services/authService.js` | REQ-013/014, ADM-010, PWD-013: Teilfehler und Parallelität dürfen nicht als erfolgreiche Fachabläufe gelten. |
| Verschachtelte Kurstag-Update-/Delete-Routen prüfen den übergebenen courseId nicht. | `controllers/kursController.js` | DAY-009: falscher Kurs in URL darf nicht einen anderen Tag verändern. |
| Logische Placements werden beim Lesen aus day_index rekonstruiert; eine klassenbezogene Entfernung hat keinen ausdrücklichen Ausschlussdatensatz. | `models/grobplanungModel.js` | PLC-007: Entfernen und erneutes Lesen prüfen. |
| CORS spiegelt jede Origin und erlaubt Credentials. | `app.js` | HTTP-012: erlaubte Origins festlegen und gezielt einschränken. |
| Uneinheitliche Validierung und Fehlerantworten; E-Mail-Prüfung erkennt nur @ und Punkt. | Controller, `utils/validators.js` | HTTP-006/009, PWD-004, CRS/DAY-Negativtests. |
| Echte Änderungszeiten fehlen; updatedAt-Sortierung verwendet ID. | `models/modulverwaltungmodels.js` | MOD-026: API-Vertrag ausdrücklich klären. |
| DDL, Constraints und Defaults fehlen im ZIP. | Nicht mitgeliefert | SYS-007; besonders Modul-/Kurs-/Taglöschung und Feinplanungsdauer vor Bewertung ergänzen. |
| Besitz-/Institutionstrennung und Schutz des letzten Admins fehlen als Fachvertrag. | Auth-/Admin-/Fachcontroller | SYS-005, ADM-009: verbindliche Berechtigungsmatrix festlegen. |

## 8. Umsetzung und Reihenfolge

1. Vollständige Laufzeit und DB-Schema ergänzen; offene Verträge entscheiden. Appstart und Login prüfen, bevor weitere Auth-Tests davon abhängig gemacht werden.
2. P1-Zugriffsprüfungen und kritische Sicherheits-Solltests ausführen. Auffällige Ist-Ergebnisse als Befund dokumentieren.
3. CRUD und Validierungen je Bereich automatisieren. Parametrisierte Varianten einzeln ausweisen.
4. Reale DB-Integration für Lernziele, Layout, Placements, Verschieben und Rollbacks durchführen.
5. Nebenläufigkeit und durchgängige Abläufe prüfen; anschliessend P2- und vereinbarte P3-Prüfungen vervollständigen.

Bei Tests mit Zeitgrenzen eine steuerbare Uhr verwenden; DB-Zeit und Anwendungszeit gezielt abstimmen. Exakte Ablaufzeitpunkte nicht durch minutenlanges Warten prüfen. Rate-Limiter für jeden isolierten Test neu instanziieren; für Aliasprüfungen ausdrücklich denselben App-Prozess verwenden.

## 9. Eintritts- und Abschlusskriterien

**Testbeginn:** vollständige Abhängigkeiten und Schema vorhanden, isolierte Umgebung erreichbar, Quellversion dokumentiert, Fixtures reproduzierbar, kritische offene API-Verträge entschieden.

**Abschluss:** alle katalogisierten Fälle einschliesslich der genannten Parameter- und Routenmatrizen ausgeführt oder begründet blockiert; keine offenen P1-Fehler; alle als verbindlich beschlossenen Sollfälle bestanden; Rollbacks und Rechteprüfungen durch reale Integration belegt. Bekannte P2/P3-Abweichungen müssen mit Auswirkung und begründetem Freigabeentscheid dokumentiert sein. Nicht entschiedene O-Fälle gelten als blockiert und zählen nicht als bestanden. Eine reine Anzahl grüner Tests ersetzt diese Kriterien nicht.

Nach Korrekturen mindestens den betroffenen Fall, seine negativen Varianten und die abhängigen Systemabläufe erneut ausführen. Für die vollständige Freigabe die gesamte vereinbarte Regression durchführen.

## 10. Vorlage Testprotokoll

Für jede parametrisierte Variante eine eigene Zeile oder eine eindeutig referenzierte Ergebnisdatei anlegen. Zusätzlich Commit/Build, Umgebung, DB-Schema-Version und Testdatum im Berichtskopf dokumentieren.

| Test-ID / Variante | Datum | Testende Person | Ist-Ergebnis / HTTP-Status | DB-Nachweis / Beleg | Status | Fehler-ID / Bemerkung |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |
| | | | | | | |
| | | | | | | |

Zulässige Status: **offen**, **bestanden**, **fehlgeschlagen**, **blockiert**, **nicht anwendbar mit Begründung**. Bei Befunden Request ohne Geheimnisse, erwartete und tatsächliche Antwort, Reproduktionsschritte, betroffene Daten und Priorität erfassen.

## 11. Ausgewertete Quellen

- `src/app.js`, `src/server.js` und alle sieben Dateien in `src/routes/` für Routing und Zugangskontrolle.
- Alle sieben Controllerdateien in `src/controllers/` für Eingaben, Antworten und Fehlerzweige.
- Alle fünf Modelldateien in `src/models/` für SQL, Beziehungen, Transaktionen und Reihenfolgen.
- `src/services/authService.js` sowie alle Middlewaredateien für Sitzungen, Rollen, Validierung, Rate-Limit und Fehlerbehandlung.
- `src/utils/`, `src/confing/database.js` und `src/scripts/setupAdmin.js` für Hilfsfunktionen, Konfiguration und Bootstrap.

Es wurden keine Endpunkte aus älteren Projektständen oder einer früheren Testvorlage übernommen.

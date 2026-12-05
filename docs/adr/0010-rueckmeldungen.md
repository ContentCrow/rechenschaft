# 0010 – Fehler melden und Funktionen vorschlagen

Status: angenommen · Datum: 2026-11-23

## Kontext

Wer einen Fehler findet oder eine Funktion vermisst, soll das aus der App heraus mit wenigen Klicks
melden können, ohne Konto und ohne Fachwissen. Für die Fehlersuche braucht das Projekt Version,
System und den Fehlerverlauf. Die App schrieb bisher kein Fehlerprotokoll. Gleichzeitig verwaltet
sie personenbezogene Daten Dritter (Kunden, Ansprechpartner), und das Projekt verspricht: keine
Telemetrie, Verbindungen nur für die gewählte Funktion (GOVERNANCE.md, Bedrohung T12/T13).

## Entscheidung

- **Fehlerprotokoll in der verschlüsselten Datenbank** (Tabelle `fehlerprotokoll`, Spalte `quelle`
  ab Migration 0021, Code `src/lib/server/protokoll.ts`): unerwartete Serverfehler (`handleError`),
  Fehler der Oberfläche (Konsole, Absturz, „reagiert nicht“), des Hauptprozesses und des Updaters.
  Nur Fehlertext, Stack und URL-Pfad (ohne Suchparameter), höchstens 500 Einträge, 4000 Zeichen je
  Eintrag. Keine Klartext-Logdatei. Vom Export ausgenommen, beim Löschen geleert.
- **Senden nur auf Knopfdruck** über „Fehler melden“ und „Funktion vorschlagen“ (Seitenleiste,
  Fehlerseite) an `https://rechenschaft.org/api/rueckmeldung.php`. Das Skript auf dem Webhosting
  leitet die Meldung per E-Mail an info@rechenschaft.org weiter. Es speichert nichts außer einem
  Zähler gegen Missbrauch (Hash der IP-Adresse, eine Stunde). Die Website nutzt denselben Weg für
  Vorschläge.
- **Datensparsam:** Ein Vorschlag enthält nur Text und eine freiwillige E-Mail-Adresse. Eine
  Fehlermeldung enthält zusätzlich, abwählbar, die App-Version, das Betriebssystem, die Laufzeit
  (Electron/Chromium), die Sprache, den Arbeitsspeicher, den Update-Kanal, ob Anwendungspasswort
  und Sperre aktiv sind, den Datenbank-Stand, abgeschaltete Funktionen und das Fehlerprotokoll der
  letzten 30 Tage (höchstens 50 Einträge, gleiche Fehler zusammengefasst). Keine Rechnungen, keine
  Belege, keine Beträge, keine Zählungen.
- **Anonymisierung vor dem Senden** (`src/lib/server/anonymisieren.ts`): Zuerst werden alle Werte
  ersetzt, die die App selbst kennt: Firma, Inhaber, Nutzer, Kunden, Ansprechpartner,
  Zahlungsempfänger, Benutzername und Rechnername. Danach folgen allgemeine Muster: E-Mail, IBAN,
  Telefon, Steuernummer, USt-IdNr. und Benutzerordner in Pfaden. An ihrer Stelle stehen
  Platzhalter wie ‹Kunde›. Das gilt auch für den eigenen Text der Meldung. Nur die freiwillige
  Adresse für Rückfragen bleibt stehen.
- **Vorschau:** Die Seite zeigt vor dem Senden genau die anonymisierten Systemdaten und das
  Protokoll.
- **Rückweg:** Scheitert das Senden (offline, Störung), lässt sich dieselbe anonymisierte Meldung
  als Textdatei speichern und selbst an info@rechenschaft.org schicken.
- Die Desktop-App sendet über `net.fetch` (Netzwerkstack von Chromium, Proxy des Systems).
  `RECHENSCHAFT_RUECKMELDUNG_URL` überschreibt das Ziel für Tests (`desktop/werkzeug/rueckmeldung.mjs`).

## Betrachtete Alternativen

- **GitHub-Issues:** Dafür braucht jede meldende Person ein GitHub-Konto. Das Protokoll müsste sie
  selbst anhängen, und alles wäre öffentlich. Für eine Buchhaltungs-App ist das ungeeignet. Bei
  Bedarf überträgt der Maintainer Meldungen von Hand in Issues.
- **Mailprogramm (`mailto:`) mit Datei:** Ohne eingerichtetes Mailprogramm scheitert es, und den
  Anhang muss die meldende Person selbst hinzufügen. Dieser Weg bleibt nur als Rückweg.
- **Fehlerdienst (Sentry o. Ä.):** automatische Übertragung, also Telemetrie, dazu ein fremder
  Dienst. Widerspricht den Grundsätzen.
- **Klartext-Logdatei im Profil:** Eine Datei wäre einfacher, läge aber unverschlüsselt neben der
  verschlüsselten Datenbank.

## Folgen

- Die App baut auf Knopfdruck eine Verbindung zu rechenschaft.org auf. Die Datenschutzerklärung der
  Website beschreibt sie.
- Die Anonymisierung ersetzt nur, was sie kennt oder erkennt. Ein Name, der weder in den
  Stammdaten steht noch einem Muster folgt, kann im eigenen Text stehen bleiben. Deshalb gibt es
  die Vorschau, und die Seite weist darauf hin.
- In Fehlermeldungen im Code gehören keine Geschäftsdaten (`CLAUDE.md`).
- Gegen Missbrauch prüft das PHP-Skript Größen, ein verstecktes Feld und die Häufigkeit. Bei
  Spam ist ein zusätzlicher Schutz nötig (z. B. ein einfaches Rechenrätsel auf der Website).

## Ergänzung (23.11.2026, nach den Prüfberichten)

- Gesendet wird genau der Protokollstand, den die Vorschau zeigt. Die Seite merkt sich den letzten
  angezeigten Eintrag. Später hinzugekommene Fehler gehen nicht mit, auch nicht in die Datei für
  den Rückweg.
- Jede Meldung trägt eine Kennung. Schickt die App nach einer Zeitüberschreitung dieselbe Meldung
  erneut, stellt `rueckmeldung.php` sie kein zweites Mal zu: Die Kennung wird einen Tag lang als
  Hash gemerkt.
- Der Haken für Protokoll und Systemdaten bleibt voreingestellt, weil das Fehlerprotokoll Teil der
  Anforderung ist. Die Seite sagt jetzt genauer, was die Filter nicht garantieren: Ein Betrag oder
  ein fremder Name in einem Fehlertext kann stehen bleiben. Deshalb soll man die Vorschau
  durchsehen oder den Haken entfernen.

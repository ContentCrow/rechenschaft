# 0006 – Datenschlüssel und Anwendungspasswort

Status: angenommen · Datum: 2026-11-22

## Kontext

Die Desktop-App speichert alles lokal. Wird der Rechner gestohlen oder die Festplatte ausgelesen,
dürfen die Geschäftsdaten nicht lesbar sein (Bedrohungsmodell T1). Gleichzeitig soll die App ohne
Passwort starten können, weil die meisten Menschen ihren Rechner allein nutzen und ein vergessenes
Passwort Datenverlust bedeutet. Wer den Rechner mit anderen teilt, braucht dagegen einen Schutz, der
über das Benutzerkonto hinausgeht. Linux-Systeme ohne Schlüsselbund bieten gar keinen
Schlüsseldienst; Electron `safeStorage` speichert dort faktisch im Klartext.

## Entscheidung

- Die Datenbank (inkl. WAL und Kopien vor Migrationen) ist mit **SQLite3 Multiple Ciphers**
  verschlüsselt (`better-sqlite3-multiple-ciphers`, Standardverfahren ChaCha20-Poly1305). Ein
  bestehender Klartext-Bestand wird beim ersten Start einmalig verschlüsselt.
- Der **Datenschlüssel** ist zufällig (256 Bit) und ändert sich nie. Er liegt auf genau eine von
  zwei Arten vor:
  - **Schlüsselbund** (Standard): `schluessel.bin`, verschlüsselt über `safeStorage` (Windows DPAPI,
    macOS Schlüsselbund, Linux libsecret/kwallet).
  - **Anwendungspasswort** (wählbar in Einstellungen → Konto & Daten): `passwort.json`. Der
    Datenschlüssel ist mit einem aus dem Passwort abgeleiteten Schlüssel per AES-256-GCM verpackt,
    ein zweites Mal mit einem **Wiederherstellungscode** (160 Bit, 8 Gruppen à 4 Zeichen, HKDF). Beim
    Start fragt ein Entsperrfenster vor dem Hauptfenster nach dem Passwort.
- Passwort festlegen, ändern oder entfernen packt nur den Datenschlüssel neu; die Datenbank wird
  nicht umgeschlüsselt. Ändern und Entfernen verlangen das bisherige Passwort. Nach einer
  Wiederherstellung per Code gibt es ein neues Passwort und einen neuen Code.
- **Schlüsselableitung: scrypt** (N = 2¹⁷, r = 8, p = 1, also 128 MiB, rund eine halbe Sekunde).
  Argon2id war geplant, steht in Electron aber nicht zur Verfügung: Dessen Node nutzt BoringSSL
  statt OpenSSL. Das Verfahren steht in der Datei (`kdf.name`), ein späterer Wechsel bleibt möglich.
  Zusätzlich wächst nach drei Fehlversuchen die Wartezeit.
- Ohne Schlüsseldienst ist das Passwort Pflicht und wird beim ersten Start festgelegt. Nie stiller
  Klartext: Kann die App keinen der beiden Wege nutzen, startet sie nicht und erklärt warum.
- Der Datenschlüssel bleibt im Hauptprozess. Die Seite (Renderer) sieht weder ihn noch den
  Wiederherstellungscode nach dessen einmaliger Anzeige.

## Betrachtete Alternativen

- **Immer Passwort:** bester Schutz, aber Datenverlust beim Vergessen ist für die Zielgruppe das
  größere Risiko. Bleibt eine Option.
- **App-Sperre ohne Schlüsselbindung** (nur die Oberfläche sperren): schützt nicht gegen jemanden,
  der die Dateien mit dem Benutzerkonto ausliest. Gibt es inzwischen zusätzlich (Sperre nach
  Leerlauf, nur mit Anwendungspasswort), ehrlich als reine Oberflächensperre benannt.
- **Argon2id über ein WebAssembly-Paket** (z. B. hash-wasm): zusätzliche Abhängigkeit für eine
  Sicherheitsfunktion, während scrypt eingebaut, geprüft und ebenfalls speicherhart ist.
- **Passwort direkt als Datenbankschlüssel:** Jede Änderung müsste die ganze Datenbank neu
  verschlüsseln, und ein Wiederherstellungscode wäre nicht möglich.

## Folgen

- Wer Passwort und Wiederherstellungscode verliert, verliert die Daten. Die App sagt das beim
  Festlegen deutlich und zeigt „Fertig“ erst nach Bestätigung.
- Der Datenschlüssel muss auch ins Notfallblatt (S4), damit eine Sicherung ohne alten Schlüsselbund
  wiederherstellbar ist.
- Belege, archivierte PDFs und XML waren zunächst nicht verschlüsselt; nachgezogen mit ADR 0008.
- Tests: `src/lib/server/db/oeffnen.spec.ts` (Verschlüsselung), `desktop/werkzeug/passwort.mjs`
  (alle Passwortabläufe in Electron), `desktop/werkzeug/abnahme.mjs` (S1-Abnahme).

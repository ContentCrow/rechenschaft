# Mitmachen bei Rechenschaft

Danke, dass du helfen möchtest! Rechenschaft ist ein ehrenamtliches Projekt. Jede Rückmeldung, jeder
Fehlerbericht und jede Verbesserung hilft.

## Fehler melden und Ideen einbringen

- **Fehler und Wünsche:** als Issue auf GitHub. Bitte beschreibe, was du getan hast, was passiert
  ist und was du erwartet hättest, dazu Betriebssystem und App-Version.
- **Keine echten Geschäftsdaten:** Hänge keine echten Rechnungen, Belege, Kundendaten oder
  Datenbanken an. Für die Fehlersuche reichen erfundene Beispiele. Der Fehlerbericht der App enthält
  von sich aus keine Geschäftsdaten.
- **Sicherheitslücken nie öffentlich**, sondern wie in [SECURITY.md](SECURITY.md) beschrieben.
- **Fragen:** in den GitHub Discussions oder per E-Mail an info@rechenschaft.org. Eine Steuer- oder
  Rechtsberatung können wir nicht leisten.

## Code beitragen

1. Für größere Änderungen bitte zuerst ein Issue oder eine Diskussion eröffnen, damit wir die Richtung
   abstimmen können.
2. Fork anlegen, Branch erstellen, Änderung umsetzen.
3. Vor dem Pull Request lokal prüfen:
   ```bash
   npm run check
   npx vitest --run
   npx prettier --check src
   npm run lizenzen
   ```
4. Pull Request mit kurzer Beschreibung: Was ändert sich, warum, wie getestet?

### Konventionen

- **Sprache:** Oberfläche, Code-Kommentare, Commit-Nachrichten und Dokumentation auf Deutsch.
- **Hinweise für die Entwicklung** (Dialoge, Theme, Hell/Dunkel, Uploads, Tests) stehen in
  [CLAUDE.md](CLAUDE.md). Sie gelten für alle, nicht nur für KI-Werkzeuge.
- **Testdaten nur erfunden:** Namen wie „Erika Muster“, „Beispiel GmbH“, Adressen wie „Weg 1“,
  E-Mail-Adressen unter `example.org`.
- **Neue Abhängigkeiten** müssen eine Lizenz aus der Positivliste haben (`npm run lizenzen`).
- **Größere Architekturentscheidungen** werden als ADR in [docs/adr/](docs/adr/) festgehalten.

### Mit KI erstellte Beiträge

KI-Werkzeuge sind erlaubt. Du bist für deinen Beitrag verantwortlich: Du hast ihn verstanden, geprüft
und getestet, und du darfst ihn unter der Projektlizenz einreichen. Wenn ein wesentlicher Teil mit KI
entstanden ist, schreib das bitte in den Pull Request.

## Lizenz und Herkunftsbestätigung (DCO)

Rechenschaft steht unter der [Mozilla Public License 2.0](LICENSE). Mit deinem Beitrag stellst du ihn
unter dieselbe Lizenz.

Statt einer Vereinbarung zur Rechteübertragung (CLA) nutzen wir das
[Developer Certificate of Origin 1.1](https://developercertificate.org/). Damit bestätigst du, dass du
den Beitrag einreichen darfst. Dafür reicht eine Zeile am Ende jeder Commit-Nachricht:

```
Signed-off-by: Vorname Nachname <deine@adresse.example>
```

Git setzt sie automatisch mit `git commit -s`. Ein Pseudonym ist in Ordnung, wenn du darüber
erreichbar bist.

## Verhalten

Wir gehen freundlich, sachlich und respektvoll miteinander um, auch bei Meinungsverschiedenheiten.
Beleidigungen, Belästigung und Diskriminierung haben hier keinen Platz. Beiträge, die dagegen
verstoßen, werden entfernt.

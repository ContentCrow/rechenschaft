# 0004 – Eine Person, eine Firma

Status: angenommen · Datum: 2026-11-22

## Kontext

Die bisherige Server-Version kennt mehrere Nutzer, Rollen, Anmeldung mit 2FA, Einladungen und ein
Admin-Konto. Die Desktop-App läuft lokal auf dem Rechner einer Person. Jede zusätzliche Rolle bräuchte
Rechteprüfungen, getrennte Schlüssel und Protokolle, ohne dass die Zielgruppe (Kleinunternehmen,
Freiberufliche) das in 1.0 braucht.

## Entscheidung

- Die Desktop-App verwaltet **eine Firma für eine Person**. Es gibt keine Anmeldung, keine Rollen,
  keine Einladungen.
- Den Zugriff schützen die Anmeldung am Betriebssystem, die Verschlüsselung der Daten und optional
  eine App-Sperre. Ein Passwortmodus ersetzt den Schlüsselbund, wo dieser fehlt.
- Die Steuerberatung bekommt ein **Exportpaket** (Zeitraum, DATEV-Stapel, Originale), keinen Zugang.
- Code für Anmeldung, Admin, 2FA, Einladungen, Tailscale/Cloudflare und Web-Push gehört nicht zur
  Desktop-App.

## Betrachtete Alternativen

- **Mehrere Firmen ab 1.0:** Firmenauswahl mit getrennten Datenbanken, Schlüsseln und Sicherungen.
  Mehr Aufwand in allen Sprints. Kommt später, wenn Bedarf besteht.
- **Mehrere Personen mit Rollen:** braucht eine koordinierende Instanz und Rechteprüfung, siehe die
  Überlegungen zu einem späteren Knoten.

## Folgen

- Deutlich weniger Code und Angriffsfläche als die Server-Version.
- Wer eine zweite Firma führt, nutzt bis dahin ein zweites Benutzerkonto des Betriebssystems.
- Datenmodell und Protokolle behalten die Firmen-ID. Ein späterer Ausbau auf mehrere Firmen bleibt
  möglich.

# ♥ migräne.log

Ein einfaches Migräne-Tagebuch als Web-App (PWA): Migränetage und eingenommene Medikamente eintragen, im Kalender ansehen und für die Ärztin/den Arzt exportieren.

- **Privat:** alle Daten bleiben lokal auf dem Gerät (kein Server)
- **Offline:** funktioniert ohne Internet, installierbar auf Android & iPad
- **Export:** CSV für Excel/LibreOffice, JSON-Backup

## Installieren

- **Android (Chrome):** Seite öffnen → Menü ⋮ → „App installieren“ / „Zum Startbildschirm hinzufügen“
- **iPad/iPhone (Safari):** Seite öffnen → Teilen-Symbol → „Zum Home-Bildschirm“

Wichtig auf iPad/iPhone: als App vom Home-Bildschirm nutzen, sonst kann Safari die Daten nach längerer Nichtnutzung löschen. Regelmäßig ein Backup machen, bis der Nextcloud-Sync fertig ist.

## Roadmap

- [x] Migräne & Medikamente eintragen, Medikamentenliste
- [x] Kalender mit Monatsstatistik
- [x] CSV-Export, Backup/Wiederherstellen
- [ ] Sync über Nextcloud (WebDAV)

## Entwicklung

Kein Build-Schritt – reines HTML/CSS/JS. Lokal starten:

```sh
python3 -m http.server 8000
```

Bei Änderungen die Cache-Version in `sw.js` hochzählen.

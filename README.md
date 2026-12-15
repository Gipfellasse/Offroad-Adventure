# 🚙 Offroad Adventure

3D-Offroad-Spiel im Browser — inspiriert von Smuggler's Run. Frei durch die Wildnis brettern, Hügel-Sprünge machen und optionale Missionen meistern.

## 🎮 Features

- **2 Fahrzeuge** (Taste `V` zum Wechseln): 🏖️ Strandbuggy (brummiger Boxer-Sound) & 🏍️ Motorrad (hochdrehend, Wheelies!)
- **3 Welten**: 🏜️ Wüste (Dünen, Kakteen, Felsen) · 🌲 Wald (enge Hügel, viele Bäume) · 🌍 Open World (Wiesen, See, alles gemischt)
- **Echtes 3D** (Three.js) mit Hügel-Sprüngen, Drift-Handbremse, Hindernis-Kollisionen, Wasser
- **Realistische Motor-Sounds** in Echtzeit synthetisiert (Web Audio API): Tonhöhe folgt der Drehzahl, Anlasser, Landungs-Schläge, Crash-Geräusche
- **Optionale Missionen**: 🏁 Checkpoint-Jagd · ⭐ Sternenjagd · 🚀 Weitsprung — Belohnungen als Punkte (gespeichert im Browser)
- **Minimap** mit Wegpunkt-Markern und Fahrzeug-Pfeil
- Läuft auf Desktop **und** Handy (Touch-Buttons)

## 🕹️ Steuerung

| Aktion | Tastatur | Handy |
|---|---|---|
| Fahren | WASD / Pfeiltasten | Touch-Buttons |
| Handbremse / Drift | Leertaste | — |
| Fahrzeug wechseln | `V` | 🔄-Button |
| Missionen | `M` | 🎯-Button |
| Zurück zum Start | `R` | 📍-Button |
| Pause | `P` | ⏸-Button |

## ▶️ Spielen

Einfach `index.html` im Browser öffnen oder über GitHub Pages aufrufen.

## 🛠️ Technik

- Three.js (WebGL), eigene Arcade-Fahrphysik mit analytischem Gelände
- Kein Build-Schritt, keine Assets — alles prozedural generiert
- Motor-Sounds: Oszillator-Stack (Sägezahn + Square + Sub) mit Sättigung, Lowpass, LFO-Putter und Auspuff-Rauschen

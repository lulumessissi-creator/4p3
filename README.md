# Mes Habitudes

Petite application (PWA) pour suivre chaque jour **course**, **yoga flow** et **méditation**, avec **4p3** comme coach.
Thème noir / vert / jaune / violet.

- ✅ **Aujourd'hui** : coche tes activités et note le temps pratiqué (boutons rapides 10/20/30/45/60 min), série de jours 🔥, navigation dans les jours passés.
- 📊 **Semaine** : bilan du lundi au dimanche — temps total, séances, jours actifs, objectifs (min/semaine), grille jour par jour, comparaison avec la semaine précédente, partage du bilan.
- ⏰ **Rappels** : rappels quotidiens (envoyés seulement s'il reste quelque chose à faire), relance du soir, bilan hebdomadaire, et export vers ton agenda (.ics) pour des alertes garanties même app fermée.
- Activités et objectifs modifiables, export / import des données. Tout reste sur ton appareil (pas de compte, pas de serveur).

## Installer sur ton téléphone

L'app doit être servie en HTTPS. Le workflow `.github/workflows/pages.yml` la publie sur GitHub Pages à chaque push sur `main`
(Settings → Pages → Source : **GitHub Actions**). Ouvre ensuite l'adresse sur ton téléphone :

- **iPhone (Safari)** : Partager → *Sur l'écran d'accueil*, puis ouvre l'app depuis l'icône et active les notifications dans l'onglet Rappels.
- **Android (Chrome)** : menu ⋮ → *Installer l'application*, puis active les notifications.

### À propos des rappels

- Quand l'app est ouverte : notifications / bandeaux aux heures choisies.
- En arrière-plan : sur Android avec l'app installée (synchronisation périodique de Chrome, fréquence décidée par le système).
- Pour des rappels **à l'heure pile partout** (iPhone compris) : onglet Rappels → *Ajouter à mon agenda*.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html`, `style.css`, `app.js` | Interface |
| `core.js` | Calculs (bilan, séries, rappels) partagés avec le service worker |
| `sw.js` | Hors ligne + notifications en arrière-plan |
| `manifest.webmanifest`, `icons/` | Installation sur l'écran d'accueil (icône = 4p3) |
| `assets/` | Images de 4p3 (avatar et portrait) |

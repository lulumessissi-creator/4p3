# Contexte du projet 4p3

## L'app
- **Mes Habitudes** : PWA (HTML/CSS/JS sans dépendance) pour cocher chaque jour course, yoga flow, méditation, noter le temps,
  voir un bilan hebdomadaire et recevoir des rappels. Les données restent sur l'appareil (localStorage), pas de serveur.
- Destinée à être partagée aux abonnés de la propriétaire du projet : chacun a ses propres données sur son téléphone.
- **4p3** est son personnage/mascotte (singe au masque de crâne, afro verte, marque CYME) : il sert de coach dans l'app
  (bulle sur « Aujourd'hui », « Le mot de 4p3 » sur la semaine, signature des notifications, icône de l'app).
  Images dans `assets/` et `icons/`, tirées de son illustration d'origine.
- Thème : **noir, vert, jaune, violet** (variables CSS en haut de `style.css`). Course = jaune, Yoga flow = violet, Méditation = vert.

## Mise en ligne
- Dépôt **public**. GitHub Pages est configuré avec la source **GitHub Actions** (`.github/workflows/pages.yml`).
- Chaque merge sur `main` republie automatiquement l'app : https://lulumessissi-creator.github.io/4p3/
- Après une modif du cache hors ligne, incrémenter `SHELL_CACHE` dans `sw.js` pour que les téléphones prennent la nouvelle version.

## Façon de travailler
- Tout en **français**, ton simple et direct.
- L'utilisatrice travaille depuis son **iPhone** : pour les manips GitHub, donner des étapes courtes et précises
  (sur mobile, les réglages s'affichent sous le menu : donner les liens directs, ex. `/settings/pages`).
- Les réglages du dépôt (visibilité, Pages) ne sont pas modifiables depuis l'environnement de Claude : les lui faire faire.
- Montrer des captures d'écran de l'app après chaque changement visuel.

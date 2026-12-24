# Mise en ligne d'Arc LoL

Le site tourne gratuitement sur GitHub : un programme passe toutes les 30 minutes environ, récupère les parties et republie la page.

Le dépôt doit être **public** pour que ce soit gratuit. Le code du site sera donc visible, mais pas vos données : noms, parties et rangs sont chiffrés avec le code d'accès, et rien de tout ça n'apparaît dans les journaux.

## Les secrets

À saisir ici : https://github.com/LamaJoker/arc-lol/settings/secrets/actions

| Nom | Contenu |
|---|---|
| `RIOT_KEY` | la clé Riot personnelle |
| `JOUEURS` | une ligne par ami : `Prénom = Riot ID#TAG` |
| `CODE_ACCES` | le code à donner aux amis, 14 caractères minimum, par exemple cinq mots au hasard |

Garde le code quelque part : personne ne peut le retrouver, et sans lui l'historique est perdu.

## Ordre à suivre
1. ~~Créer le dépôt et régler Pages~~ : fait, https://github.com/LamaJoker/arc-lol
2. Ajouter les trois secrets.
3. Envoyer le projet : le premier passage part tout seul.

## Ensuite
- **Ajouter un ami :** ajoute sa ligne dans `JOUEURS`. Ses parties depuis le début de la saison arrivent au passage suivant, mais pas ses anciens LP.
- **Retirer un ami :** supprime sa ligne, ses données sont effacées au passage suivant.
- **Changer le code :** mets l'ancien dans `ANCIEN_CODE`, le nouveau dans `CODE_ACCES`, attends un passage, puis supprime `ANCIEN_CODE`.
- **Date de début :** dans `collecte/config.json`. À vérifier quand Riot aura confirmé l'ouverture des ranked.
- **Arrêt de GitHub :** les passages automatiques peuvent être coupés après 60 jours sans modification du dépôt. GitHub prévient par mail, un clic les relance.

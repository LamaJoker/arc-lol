# Demande de clé Riot (à faire toi-même)

1. Connecte-toi sur https://developer.riotgames.com avec ton compte Riot.
2. Clique sur **Register Product**, puis choisis **Personal API Key**.
3. Remplis avec les textes ci-dessous (en anglais, c'est l'équipe Riot qui lit).
4. Quand la clé arrive, ne la colle ni dans une discussion, ni dans un fichier du site. On la rangera ensemble dans un espace secret de l'hébergeur.

**Product name**

    Arc LoL

**Product description**

    Arc LoL is a small private, non-commercial stats page for a single group of friends who play ranked together during the 2027 season. It is not open to the public: the page is protected by an access code shared only within the group, and only accounts whose owners agreed to take part are tracked.

    A scheduled script runs about every 30 minutes. For each member it reads:
    - account-v1: resolve the Riot ID to a PUUID (once)
    - league-v4: current Solo/Duo and Flex rank, to draw each member's progress over the season
    - match-v5: ranked games played since the start of the season (queues 420 and 440)

    The page shows each member's official rank over time, win rate, best and worst champions, win rate when members queue together, and side-by-side comparisons. Only group members' own statistics are kept; other players in the games are neither stored nor shown.

    It does not calculate any MMR/ELO or alternative ranking, gives no in-game advice, has no ads and no payments. The API key stays server-side and is never sent to the browser. Expected traffic is well below the personal key limits.

    If a personal key is not suitable for a private group like this one, please tell me which type of key I should apply for.

**Product group / Tournament** : laisse vide ou réponds non.

Les intitulés exacts du formulaire peuvent avoir changé.

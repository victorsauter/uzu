# Uzu — Périmètre V2 (v0.2)

**Version :** 0.2 · 01/12/2026

## Ce qui change depuis la V1

La V1 reste figée telle qu'elle est construite : ses documents ([périmètre](perimetre-v1.md), [spécification](specification-v1.md), [plan](plan.md)) sont la trace de ce qui existe. Tout ce qui suit est la **V2**, et la première version publiée de l'application sera la V2.

- **Une seule sortie publique, complète.** Le porteur veut une application stable visuellement dès le premier jour : pas de navigation à réapprendre après quelques semaines.
- **Six blocs ajoutés** : profils riches et amis, souvenirs et fil d'actualité, garde et promenades entre membres, messagerie unifiée, carte unifiée, modération à la hauteur de ces contenus.
- **La garde entre dans le produit.** La V1 la rangeait « plus tard » ; le porteur a décidé de l'intégrer dès le début pour que les gens voient tout de suite le potentiel de l'application ([points ouverts](points-ouverts.md), section 4).
- **La V3 = le paiement** et tout ce qui en dépend (réservation, calendriers, assurances).
- **Cinq onglets** au lieu de trois : Carte, Fil, Agenda, Discussions, Profil.

## Promesse et cible de la V2

La V2 tient en une phrase : trouver autour de soi des gens de confiance pour promener, sortir et faire garder son chien, et garder le lien avec eux.

- **Public :** les propriétaires de chiens de la zone pilote, les membres **sans chien** qui aiment les chiens et peuvent en garder, et les professionnels du secteur (clubs, éducateurs, pensions).
- **Zone pilote :** Seppois-le-Haut et ses environs (Haut-Rhin), inchangée.
- **Premier partenaire :** la société Energy Dog, sur Android et iPhone en même temps ([points ouverts](points-ouverts.md)).
- **Critère de réussite :** une organisation avec 3 éducateurs et au moins 20 clients actifs dans l'application (décision du porteur). Indicateurs suivis en plus : souvenirs publiés par semaine, gardes conclues, part des discussions restées dans Uzu.
- **Gratuité :** toute la V2 est gratuite. La garde est **non rémunérée** entre membres ; aucun argent ne transite par l'application.

## Principes directeurs

- **La balade d'abord.** La balade reste le cœur : c'est la rencontre qui précède la garde. Pour un inconnu, l'application propose une balade avant de confier son chien.
- **Un seul objet de contenu.** Le « souvenir » sert au profil, à la page du chien, au fil et au carnet de garde. Pas de deuxième circuit de publication à modérer.
- **Montrer tout, puis filtrer.** Une carte unique, un fil unique, une boîte de discussions unique, avec des filtres en pastilles.
- **Un particulier n'est jamais montré chez lui.** Seule une zone approximative est stockée et affichée ; seuls les professionnels ont un point exact.
- **Uzu met en relation, rien de plus.** L'application ne garantit ni les personnes ni les chiens, et le dit clairement à chaque étape de la garde.
- **Pas de temps réel.** Rafraîchissement et notifications push, comme en V1 ([ADR 0008](adr/0008-notifications-sans-temps-reel.md)).
- **Des amis, pas des abonnés.** On devient ami par une demande que l'autre accepte ou ignore en silence : le lien est réciproque. Les amis évitent le spam, créent des liens et donnent confiance (« nous avons 2 amis en commun », « il a fait 2 balades avec quelqu'un que je connais »). On ne « suit » pas un particulier.

## Périmètre V2

| Bloc | Ce qu'il fait en V2 |
| --- | --- |
| A. Profils riches et amis | **Humain :** photo de couverture, « À propos », centres d'intérêt, commune approximative, membre depuis, « actif récemment », balades faites et compagnons de balade, bloc « je peux garder des chiens » (gabarits acceptés, logement, jardin clos, autres animaux, jours habituels), avis reçus, galerie, nombre d'amis (visible de tous les membres ; la liste d'amis n'est visible que des amis, par défaut). **Amis :** demande d'ami avec un court message facultatif, acceptée ou ignorée en silence (une personne qui bloque ou est bloquée est indiscernable d'une demande ignorée) ; annuler une demande envoyée, retirer un ami ; sur le profil d'un autre membre, la **preuve sociale** : amis en commun (quelques noms et avatars), balades faites ensemble, « a marché avec {ami} » (mes amis qui ont marché avec lui, avec leur nombre) ; suggestions : gens avec qui j'ai marché et amis d'amis. **Chien :** galerie, « Il adore » (jouet, friandise, terrain préférés), compagnons de balade avec le nombre de balades partagées, anniversaire mis en avant, souvenirs, ses humains et leurs rôles (Propriétaire, Copropriétaire, Gardien régulier) |
| B. Souvenirs et fil | Un souvenir = texte, 1 à 6 photos, chiens identifiés, balade ou garde liée facultative. **Audience au choix de l'auteur** : « Tous les membres » (par défaut) ou « Amis seulement ». Visible sur le profil de l'auteur, la page de chaque chien identifié et le fil. Réaction « patte » et commentaires. Fil : souvenirs de mes amis (à toute distance), souvenirs proches et des gens avec qui j'ai marché, plus des cartes automatiques (nouvelle balade près de moi, nouveau chien dans le coin, anniversaire d'un chien, demande de garde publique) ; pastilles « Autour de moi » et « Mes amis » |
| C. Garde et promenades | Trois demandes : **promenade** (sortie ponctuelle d'environ une heure), **garde à la journée** (quelques heures, sans nuit), **garde avec nuits**. Lieu : chez le gardien ou chez le propriétaire (pour une promenade : départ de chez le propriétaire). Demande ciblée vers une personne et/ou publiée. Répétition hebdomadaire facultative. **Trois niveaux de droits sur un chien** (propriétaire principal, copropriétaire, gardien régulier : voir ci-dessous). **Garde ponctuelle** : droits temporaires qui expirent seuls. Candidats classés : amis d'abord, puis amis en commun, balades faites ensemble, note, distance. Carnet de garde. Avis après une garde terminée |
| D. Discussions | Onglet à part : une seule boîte qui réunit les discussions de balade, les conversations privées et celles des demandes de garde. Filtres Toutes / Balades / Privées / Gardes, compteurs de non-lus. **Qui peut écrire à qui :** une conversation privée est ouverte entre amis et entre personnes qui partagent une balade ou une demande de garde (pour se coordonner) ; pour écrire à toute autre personne, on envoie une demande d'ami, qui peut porter un court message, et l'accepter ouvre la conversation. Il n'y a qu'une sorte de demande. La section « Demandes » de la boîte montre les demandes d'ami reçues |
| E. Carte unifiée | Le premier onglet montre tout : patte = balades, maison = membres disponibles pour garder, bâtiment = pensions et autres professionnels, école = clubs et éducateurs, plus les demandes de garde publiées. Pastilles de filtre, « Tout » par défaut. Fiche vitrine simple pour chaque type |
| F. Modération et confiance | Signalement d'un souvenir, d'un commentaire, d'un message, d'un avis, d'une demande de garde ; retrait d'un contenu par l'administrateur ; blocage qui masque aussi profil, souvenirs, messages et présence sur la carte ; suppression d'une seule photo ; limites de débit des nouvelles écritures (demandes d'ami comprises) ; stockage des photos décidé pour la production ; écran de modération pour les administrateurs |

**Membres sans chien.** Ils s'inscrivent, remplissent leur profil, se déclarent disponibles pour garder et viennent aux balades avec un chien qu'ils gardent. L'accueil ne leur impose plus « Ajoute ton premier chien ».

**Navigation.** Cinq onglets : **Carte**, **Fil**, **Agenda** (mes balades et mes gardes), **Discussions**, **Profil**.

**Décisions déjà notées par le porteur et reprises en V2** ([points ouverts](points-ouverts.md)) : propriétaire principal d'un chien (le créateur) puis copropriétaires, 10 invitations en attente au plus par chien, mention de la catégorie 1 ou 2 d'un chien avec rappel de la muselière, écran d'administration. Elles contredisent ou précisent des ADR existants : voir « Écarts avec la V1 ».

**Droits sur un chien : trois niveaux.** Le porteur ne veut pas de droits égaux entre propriétaires : sa note des points ouverts (propriétaire principal, toujours le créateur du chien, puis copropriétaires) l'emporte sur l'ADR 0042. Libellés affichés : « Propriétaire », « Copropriétaire », « Gardien régulier » (et « Garde en cours » pour une garde ponctuelle).

| Action | Propriétaire principal | Copropriétaire | Gardien régulier, ou gardien ponctuel pendant la garde |
| --- | --- | --- | --- |
| Modifier la page et les photos du chien | oui | oui | non |
| Inscrire le chien à des balades | oui | oui | oui |
| Publier des souvenirs identifiant le chien | oui | oui | oui |
| Créer une demande de garde ou de promenade | oui | oui | non |
| Inviter ou retirer un gardien | oui | oui | non |
| Inviter un copropriétaire | oui | non | non |
| Retirer un copropriétaire | oui | non | non |
| Supprimer le chien | oui | non | non |
| Transmettre le rôle de principal | oui | non | non |

- Le créateur du chien est le propriétaire principal. S'il quitte le chien ou supprime son compte, le rôle passe au copropriétaire le plus ancien ; le chien n'est supprimé que s'il ne reste aucun copropriétaire.
- Les trois niveaux et la matrice, case par case, sont validés par le porteur.

## Hors V2

Rien n'est abandonné : chaque sujet est rangé, avec la raison du report.

| Sujet | Repoussé à | Raison |
| --- | --- | --- |
| Paiement (garde, balades pros, commission) | V3 | Prestataire, remboursements, litiges et fiscalité à cadrer |
| Calendriers de disponibilité, places, réservation (pensions, pros, particuliers) | V3 | Ne sert qu'avec le paiement et l'engagement qui va avec ; la V2 se limite à une fiche vitrine |
| Assurance ou garantie pendant une garde | V3 | Demande un partenaire assureur et un modèle économique |
| Vérification d'identité par un service tiers | V3, **question ouverte** | Coût par vérification, choix du prestataire, données sensibles ; à reconsidérer si la confiance bloque les gardes pendant le pilote |
| Abonnement asymétrique (« suivre ») | V3, **à reconsidérer pour les pages de professionnels** | Les amis (lien réciproque) couvrent les particuliers ; les organisations gardent leur système d'adhésion actuel |
| Mini-évaluation après balade, badges communautaires | Après la V2 | Les avis de garde couvrent le besoin de confiance ; l'anonymat demande du volume |
| Temps réel dans les discussions | Après la V2 | ADR 0008 maintenu ; à revoir si le rafraîchissement gêne à l'usage |
| Photos dans les messages privés | Après la V2 | Les photos passent par les souvenirs, déjà modérés ; évite un second circuit |
| Certification des éducateurs, accompagnement, IA d'assistance | Plus tard | Processus de vérification non défini |
| Vue tablette, pliables, version web (administration, organisations) | Après la V2 | Notés dans les [points ouverts](points-ouverts.md) ; la V2 reste utilisable sur ces écrans sans mise en page dédiée |
| Application équine | Hors feuille de route | Application à part (décision du porteur) |

## Amorçage

Le fil et la carte ne doivent pas être vides le premier jour.

1. **Energy Dog d'abord** : ses éducateurs créent l'organisation, ses balades et leurs fiches ; leurs clients arrivent avec leurs chiens.
2. **Cartes automatiques dans le fil** : nouvelles balades, nouveaux chiens, anniversaires et demandes de garde remplissent le fil avant que les souvenirs ne prennent le relais.
3. **Professionnels sur la carte** : pensions, clubs et éducateurs de la zone, validés à la main, donnent des épingles dès l'ouverture.
4. **Gardiens sans chien** : on invite les proches des membres à se déclarer disponibles ; ce sont les premières maisons sur la carte.
5. **Rétention** : la boîte Discussions réunit tout ce qui se dit autour des balades et des gardes, pour que le groupe ne parte pas sur WhatsApp une fois formé.

## Sécurité, confiance et modération

La V2 multiplie les contenus publiés par les membres (photos, commentaires, messages privés, avis). Les stores exigent pour cela un signalement, un blocage, un filtrage et un contact publié.

- **Signaler** un souvenir, un commentaire, un message, un avis, une demande de garde, en plus d'une personne, d'un chien ou d'une balade. Le signalement garde une copie du contenu au moment du signalement.
- **Retirer** : l'administrateur masque un contenu tout de suite ; l'auteur en est informé avec le motif.
- **Bloquer** masque, dans les deux sens, le profil, les souvenirs, les commentaires, les conversations et la présence sur la carte. La personne bloquée n'est pas prévenue et ne peut pas le deviner (même principe que l'[ADR 0037](adr/0037-organisations-gelees-et-blocage-indiscernable.md)).
- **Supprimer une seule photo** : avatar, couverture, photo d'un chien, photo d'un souvenir.
- **Demandes d'ami** : ignorer est silencieux ; une personne qui bloque ou est bloquée est indiscernable d'une demande ignorée ; bloquer supprime l'amitié ; au plus 30 demandes envoyées en attente par personne, plus une limite de débit comme pour toute écriture sensible (contre le spam).
- **Garde** : avertissement clair avant la première demande (« Uzu met en relation… »), proposition d'une balade avant de confier son chien à un inconnu (ni ami ni compagnon de balade), avis seulement après une garde terminée.
- **Catégories 1 et 2** : mention facultative sur la fiche du chien, rappel de la laisse et de la muselière sur les balades et les demandes de garde où il figure.
- **Écran de modération** dans l'application, réservé aux administrateurs : signalements ouverts, contenu signalé, retrait, suspension.

## Vie privée et localisation

- **Ce qui est stocké** : une commune (libellé) et un point **arrondi par le serveur** sur une grille d'environ 2 km. La position brute envoyée par le téléphone n'est ni enregistrée ni journalisée.
- **Ce qui est montré** : une zone (cercle d'environ 2 km) pour un particulier, jamais une épingle à l'adresse ; un point exact seulement pour un professionnel, qui l'a saisi lui-même.
- **Consentement** : la zone est facultative ; apparaître sur la carte comme gardien est un choix explicite, désactivé par défaut ; « actif récemment » peut être masqué.
- **Une garde chez le propriétaire** : l'adresse ne passe que par la conversation de garde, une fois le gardien accepté ; l'application ne la stocke pas dans un champ.
- **Amis** : le nombre d'amis est visible de tous les membres, la liste seulement des amis (par défaut). La preuve sociale montre à un autre membre les amis que nous avons en commun et les balades faites ensemble, jamais une liste complète.
- **Effacement** : la suppression du compte efface la zone, le profil de gardien, les souvenirs et leurs photos, les amitiés et les demandes d'ami.

## Points pour le juriste

À faire cadrer avant la publication, en plus des trois points du [périmètre V1](perimetre-v1.md) :

- **Responsabilité pendant une garde** : morsure, fugue, accident, frais vétérinaires. Qui est responsable de l'animal pendant la garde (propriétaire ou gardien) et que doivent dire les conditions d'utilisation pour qu'Uzu reste un simple intermédiaire.
- **Chiens de 1re et 2e catégorie** : qui peut les promener ou les garder (conditions imposées à la personne qui les détient ou les promène), et si la mention facultative de la catégorie sur la fiche est permise et suffisante.
- **Garde non rémunérée** : limite entre entraide et activité professionnelle non déclarée (dédommagement, répétition hebdomadaire), règles propres aux pensions.
- **Droit à l'image** : photos montrant des personnes, en particulier des enfants ; consentement des personnes visibles ; délai de retrait.
- **Contenus publiés et règlement européen sur les services numériques (DSA)** : mécanisme de signalement, motivation des retraits envoyée à l'auteur, point de contact, conservation des contenus retirés.
- **Avis** : avis nominatifs, risque de dénigrement, droit de réponse, durée d'affichage.
- **Localisation** : base légale du stockage de la zone, information dans la politique de confidentialité, déclarations des stores (fiche « sécurité des données », étiquettes de l'App Store).
- **Messages privés** : durée de conservation, accès de l'administrateur à un message signalé seulement.
- **Relations entre membres** : le graphe d'amis, les amis en commun et les balades faites ensemble sont montrés à d'autres membres ; base légale, information dans la politique de confidentialité, possibilité de masquer la liste d'amis.

## Décisions

| Décision prise par le porteur | Choix |
| --- | --- |
| Versions | V1 figée ; première publication = V2 ; V3 = paiement |
| Contenu de la V2 | Les six blocs A à F ci-dessus |
| Navigation | Cinq onglets : Carte, Fil, Agenda, Discussions, Profil |
| Garde | Gratuite, entre membres ; promenade, journée, nuits ; chez le gardien ou chez le propriétaire ; ciblée et/ou publiée ; répétition hebdomadaire |
| Amis | Lien réciproque créé par une demande que l'autre accepte ou ignore en silence ; preuve sociale sur le profil (amis en commun, balades ensemble, « a marché avec {ami} ») ; suggestions ; nombre d'amis public ; pas de « suivre » pour un particulier |
| Qui peut écrire à qui | Conversation ouverte entre amis et entre personnes qui partagent une balade ou une demande de garde ; sinon demande d'ami avec un court message facultatif (une seule sorte de demande) |
| Droits sur un chien | Trois niveaux : propriétaire principal (le créateur), copropriétaire, gardien régulier ; le droit égal entre propriétaires de l'ADR 0042 est abandonné |
| Gardien régulier | Lien durable sur le chien, par invitation d'un propriétaire ; inscrit le chien aux balades et publie des souvenirs, sans modifier le chien, créer de demande de garde ni inviter personne |
| Fil | Souvenirs des amis (à toute distance), souvenirs locaux et des compagnons de balade, sans abonnement ; pastilles « Autour de moi » et « Mes amis » ; réactions et commentaires ; cartes automatiques |
| Audience d'un souvenir | Deux niveaux au choix de l'auteur : « Tous les membres » (par défaut) ou « Amis seulement » |
| Particulier disponible pour garder sur la carte | Visible seulement s'il l'a choisi, désactivé par défaut |
| Stockage des photos | Stockage objet compatible S3 hébergé dans l'Union européenne, retenu par défaut (déjà écrit pour la démo) ; disque local seulement en développement ; il reste à choisir l'hébergeur, au moment de la publication |
| Carte | Tout montrer puis filtrer ; particuliers en zone approximative, professionnels au point exact ; fiche vitrine sans réservation |

| Décision à confirmer | Proposition | Ce qu'elle bloque |
| --- | --- | --- |
| Liste d'amis | Visible des amis seulement, par défaut ; le nombre d'amis est public | Lot Profils |
| Pas de temps réel | ADR 0008 maintenu : rafraîchissement à l'ouverture, toutes les 15 s dans une conversation ouverte, push pour le reste | Lot Discussions |
| Vérification d'identité | V3 ; aucune vérification en V2 au-delà de la connexion Apple ou Google | Rien en V2 |

Les autres questions ouvertes, avec la valeur par défaut proposée, sont dans le [plan V2](plan-v2.md), section « Questions ouvertes ».

## Écarts avec la V1

La V2 change des règles écrites dans des ADR. Chaque écart donne lieu à un nouvel ADR (lot 0 du [plan](plan-v2.md)) ; aucun ADR existant n'est réécrit.

| Écart | ADR touché | Résolution proposée |
| --- | --- | --- |
| Galeries et miniatures ; stockage objet en production | [0010](adr/0010-stockage-des-photos.md), [0032](adr/0032-nettoyage-des-photos.md), [0043](adr/0043-demo-hebergee.md) | ADR 0046 |
| Une zone de domicile est stockée (la V1 ne gardait aucune position) | [0021](adr/0021-carte-et-position-mobile.md) | ADR 0047 |
| Le blocage masque aussi profils, contenus et carte, dans les deux sens | [0037](adr/0037-organisations-gelees-et-blocage-indiscernable.md), spécification §4.7 | ADR 0048 |
| Signalement de contenus, retrait, écran de modération | [0020](adr/0020-administration-par-e-mails-configures.md), [0036](adr/0036-suspension-et-signalements.md) | ADR 0049 |
| Rôle `Trusted` renommé en gardien régulier ; trois niveaux de droits (principal, copropriétaire, gardien), alors que l'ADR 0042 donne des droits égaux aux propriétaires et écarte un « principal » ; le principal seul invite ou retire un copropriétaire, supprime le chien et transmet son rôle | [0042](adr/0042-chien-relie-a-plusieurs-humains.md) | ADR 0050 |
| Souvenirs et fil calculé à la lecture ; audience « Tous les membres » ou « Amis seulement » ; souvenirs des amis dans le fil | — | ADR 0051 |
| Messages rattachés à une conversation, plus seulement à une balade ; une conversation privée s'ouvre entre amis ou entre personnes qui partagent une balade ou une garde | [0008](adr/0008-notifications-sans-temps-reel.md) (confirmé), spécification §4.4 | ADR 0052 |
| Gardes, droits temporaires, avis | spécification §4.3 (inscription par un non-propriétaire) | ADR 0053 |
| Carte de tout ; organisations typées avec point exact | [0021](adr/0021-carte-et-position-mobile.md), [0028](adr/0028-balades-carte-et-panneau-coulissant.md), [0030](adr/0030-charte-graphique-uzu.md) | ADR 0054 |
| Cinq onglets ; le « fil de balade » devient « discussion de la balade » pour ne pas se confondre avec l'onglet Fil | [0026](adr/0026-ordre-de-declaration-des-ecrans.md), [0028](adr/0028-balades-carte-et-panneau-coulissant.md) | ADR 0055 |
| Une relation réciproque entre membres (amis), demandes ignorées en silence, preuve sociale ; le blocage supprime l'amitié et reste indiscernable | [0037](adr/0037-organisations-gelees-et-blocage-indiscernable.md), spécification §4.7 | ADR 0056 |

## Risques

- **Taille.** La V2 ajoute plus que toute la V1. Mitigation : lots qui laissent chacun l'application utilisable ; si le temps manque, le bloc E (carte unifiée) peut sortir en dernier sans casser le reste.
- **Fil vide.** Mitigation : cartes automatiques, professionnels et Energy Dog avant l'ouverture.
- **Vie privée dans un village.** Une zone de 2 km peut désigner un hameau. Mitigation : zone facultative, apparition sur la carte désactivée par défaut, taille de grille réglable.
- **Modération par une seule personne.** Plus de contenus, un seul administrateur. Mitigation : écran de modération, notification des signalements, retrait immédiat.
- **Validation des stores.** Contenus publiés par les membres et rencontres entre inconnus : signalement, blocage et contact doivent être visibles dès la première soumission.
- **Incident pendant une garde.** Un seul incident grave peut tuer la confiance. Mitigation : balade proposée d'abord, avertissement, avis, cadrage juridique avant l'ouverture.
- **Spam de demandes d'ami.** Une demande peut porter un message à un inconnu. Mitigation : demande ignorée en silence, 30 demandes envoyées en attente au plus, limite de débit, blocage qui supprime l'amitié.
- **Coût des photos.** Les galeries multiplient le volume. Mitigation : miniatures, 6 photos par souvenir, stockage objet.

## Feuille de route

1. **Lot 0 — Cadrage** : spécification V2 et ADR 0046 à 0056.
2. **Lot 1 — Fondations** : photos multiples, zone approximative, signalements et blocage étendus.
3. **Lot 2 — Profils riches et amis.**
4. **Lot 3 — Souvenirs et fil.**
5. **Lot 4 — Garde et gardiens réguliers.**
6. **Lot 5 — Discussions.**
7. **Lot 6 — Carte unifiée.**
8. **Lot 7 — Finitions** : onboarding sans chien, écran de modération, données de démonstration, recette, textes.
9. **Publication** sur les stores et ouverture du pilote avec Energy Dog.
10. **V3** : paiement, réservation, calendriers, assurance, vérification d'identité.

Le détail des tâches est dans le [plan V2](plan-v2.md).

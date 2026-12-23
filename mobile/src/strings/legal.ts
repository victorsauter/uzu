/**
 * Provisional legal texts (terms of use and privacy policy), in French.
 * They describe what the app really does today (V1 and V2); a lawyer must review and
 * complete them before publication (scope-v2.md, « Points for the lawyer »).
 * Placeholders between square brackets are deliberate: no company name, address,
 * contact e-mail, duration or legal guarantee is invented here. A bracket that starts with
 * « À FAIRE » or « À PRÉCISER » or « À FIXER » is a fact or a wording still missing.
 */

export interface LegalSection {
  title: string;
  paragraphs: readonly string[];
}

export const legalFr = {
  provisionalNotice: 'Version provisoire — à faire valider avant la publication',
  placeholdersNote:
    'Les passages entre crochets [ ] sont à compléter ou à faire valider par un juriste avant la publication : aucun nom de société, adresse, e-mail de contact, durée ni garantie juridique n’est encore défini.',
  lastUpdate: 'Dernière mise à jour : décembre 2026 (version provisoire).',
  terms: {
    title: 'Conditions d’utilisation',
    intro:
      'Uzu est une application qui permet de trouver et d’organiser des balades entre chiens, près de chez toi, de se faire des amis, de partager des souvenirs et de s’entraider pour la garde des chiens. En l’utilisant, tu acceptes ces conditions.',
    sections: [
      {
        title: 'Qui édite Uzu',
        paragraphs: [
          'Uzu est édité par [NOM DE L’ÉDITEUR], [ADRESSE]. Contact : [E-MAIL DE CONTACT].',
        ],
      },
      {
        title: 'Ton compte',
        paragraphs: [
          'Tu te connectes avec ton compte Apple ou Google. Tu donnes des informations exactes sur ton profil et sur tes chiens, et tu gardes l’accès à ton compte pour toi seul.',
          'Tu peux supprimer ton compte à tout moment depuis Profil, puis Réglages.',
        ],
      },
      {
        title: 'Les balades et les risques',
        paragraphs: [
          'Uzu met des personnes en relation : l’application n’organise pas les balades des particuliers et n’y participe pas.',
          'Rencontrer d’autres chiens comporte des risques : morsures, bagarres, chutes, maladies, accidents. Chaque propriétaire reste seul responsable de son chien, de son comportement, de sa laisse, de sa vaccination et de son assurance responsabilité civile, ainsi que du respect des règles locales (par exemple laisse et muselière pour les chiens de 1re et 2e catégorie dans les lieux publics).',
          'Tu décides si une balade te convient : lis les règles, le gabarit admis et les profils des chiens inscrits avant de participer.',
        ],
      },
      {
        title: 'Les chiens de catégorie 1 et 2',
        paragraphs: [
          'Tu peux indiquer la catégorie (1 ou 2) d’un chien sur sa fiche. Un rappel « laisse et muselière obligatoires » s’affiche alors sur sa fiche, sur les balades, sur les demandes de garde et sur les gardes où il apparaît.',
          'Ce rappel est une information, pas un contrôle : Uzu ne vérifie ni la catégorie indiquée, ni les conditions pour détenir, promener ou garder un chien de ces catégories. Elles restent de la responsabilité de la personne qui le détient ou le promène.',
          '[CHIENS DE CATÉGORIE 1 ET 2 : CONDITIONS IMPOSÉES À LA PERSONNE QUI LES PROMÈNE OU LES GARDE, ET FORMULATION DU RAPPEL, À FAIRE VALIDER PAR UN JURISTE.]',
        ],
      },
      {
        title: 'Souvenirs, photos et commentaires',
        paragraphs: [
          'Tu peux publier des souvenirs (des photos et un texte), identifier des chiens, mettre des pattes et commenter. Tu choisis qui voit un souvenir : tous les membres d’Uzu, ou tes amis seulement.',
          'Ce que tu publies est de ta responsabilité. Ton profil, tes photos, tes souvenirs, tes commentaires, tes messages et tes avis ne doivent pas être illégaux, trompeurs, injurieux ni porter atteinte à une autre personne ou à sa vie privée.',
          'Ne publie que des photos que tu as le droit de publier. Si une personne est reconnaissable sur une photo, en particulier un enfant, assure-toi qu’elle est d’accord avant de publier. Tu peux supprimer un souvenir, une photo ou un commentaire à tout moment.',
          '[DROIT À L’IMAGE : CONDITIONS DE PUBLICATION DE PHOTOS MONTRANT DES PERSONNES, CONSENTEMENT ET DÉLAI DE RETRAIT, À FAIRE RÉDIGER PAR UN JURISTE.]',
        ],
      },
      {
        title: 'Amis et messages privés',
        paragraphs: [
          'Tu peux envoyer une demande d’ami, avec un petit mot. La personne l’accepte ou l’ignore, sans que tu en sois prévenu. Tu peux retirer un ami à tout moment, sans qu’il en soit prévenu.',
          'Tes amis, et les personnes avec qui tu partages une balade ou une garde, peuvent t’écrire. Les autres doivent d’abord t’envoyer une demande d’ami.',
          'Un message privé n’est lu que par les personnes de la discussion. L’équipe Uzu ne lit un message que s’il a été signalé, et ne voit alors que ce message, pas le reste de la discussion.',
        ],
      },
      {
        title: 'La garde entre membres',
        paragraphs: [
          'Un membre peut demander à d’autres membres de garder son chien : une promenade, une garde à la journée ou une garde avec nuits. La garde se fait entre membres, gratuitement : l’application ne gère aucun paiement.',
          'Uzu met seulement en relation. L’application ne vérifie pas les personnes, ne choisit pas le gardien à ta place et ne garantit ni la garde ni son déroulement. Avant de confier ton chien ou de garder celui de quelqu’un, prends le temps de faire connaissance, de préférence lors d’une balade.',
          'Ton adresse n’apparaît jamais dans une demande de garde. Si la garde a lieu chez toi, tu la donnes dans la discussion de la garde, à la personne que tu as choisie.',
          '[GARDE GRATUITE ET ACTIVITÉ PROFESSIONNELLE : LIMITE ENTRE ENTRAIDE ET ACTIVITÉ NON DÉCLARÉE (DÉDOMMAGEMENT, RÉPÉTITION CHAQUE SEMAINE), À FAIRE VALIDER PAR UN JURISTE.]',
        ],
      },
      {
        title: 'Les avis',
        paragraphs: [
          'Après une garde terminée, la personne qui l’a demandée et celle qui l’a assurée peuvent chacune laisser un avis sur l’autre : une note de 1 à 5 et un texte. Les deux avis sont publiés quand les deux personnes ont écrit le leur, ou au bout de 14 jours. Avant cela, personne ne voit l’avis de l’autre.',
          'Un avis reste factuel et respectueux. Il est publié avec le nom de son auteur, sur le profil de la personne concernée, et peut être signalé.',
          '[AVIS : DURÉE D’AFFICHAGE, DROIT DE RÉPONSE ET RISQUE DE DÉNIGREMENT, À FAIRE VALIDER PAR UN JURISTE.]',
        ],
      },
      {
        title: 'Les organisations',
        paragraphs: [
          'Une organisation (club, éducateur, pension, autre professionnel) est validée par l’équipe Uzu avant d’être visible. Elle peut proposer des balades professionnelles, réservées à ses membres. Son adresse, ses coordonnées et son emplacement sur la carte sont saisis par son responsable et sont publics.',
          'Le paiement éventuel d’une balade ou d’un service professionnel se fait en dehors de l’application ; Uzu n’en est pas partie.',
        ],
      },
      {
        title: 'Blocage et signalement',
        paragraphs: [
          'Tu peux bloquer une personne. Vous disparaissez alors l’un pour l’autre : profil, souvenirs, commentaires, avis, discussions et présence sur la carte. Si vous étiez amis, l’amitié prend fin, et une garde prévue ou en cours entre vous est annulée. La personne bloquée n’est pas prévenue du blocage, et elle ne peut plus inscrire de chien à tes balades.',
          'Tu peux signaler une personne, un chien, une balade ou un contenu (souvenir, photo, commentaire, message, avis, demande de garde). Un signalement est privé, lu par une personne de l’équipe et jamais par un programme, et ne déclenche aucune sanction automatique. La personne signalée ne sait pas qui l’a signalée.',
        ],
      },
      {
        title: 'Modération et retrait de contenus',
        paragraphs: [
          'L’équipe Uzu peut retirer tout de suite un contenu signalé qui ne respecte pas ces conditions. Le contenu disparaît alors pour les autres membres ; son auteur est prévenu et reçoit le motif du retrait, sans savoir qui a signalé.',
          'Les fichiers d’un contenu retiré (par exemple ses photos) sont effacés quand les signalements qui le concernent sont clos, et au plus tard [90 JOURS : DURÉE DE CONSERVATION DES CONTENUS RETIRÉS, À FAIRE VALIDER PAR UN JURISTE] après le retrait. Une copie du texte reste avec le signalement. Un contenu que tu supprimes toi-même est effacé tout de suite, photos comprises.',
          'L’équipe peut suspendre un compte qui ne respecte pas ces conditions. Un compte suspendu ne peut plus rien publier ni modifier ; ses contenus sont masqués et reviennent si le compte est rétabli, mais ce que la suspension a annulé (balades, gardes) ne revient pas.',
          '[SIGNALEMENT ET RETRAIT : POINT DE CONTACT, MOTIFS COMMUNIQUÉS ET CONTESTATION D’UN RETRAIT, AU REGARD DU RÈGLEMENT EUROPÉEN SUR LES SERVICES NUMÉRIQUES, À FAIRE RÉDIGER PAR UN JURISTE.]',
        ],
      },
      {
        title: 'Suppression du compte',
        paragraphs: [
          'Tu peux supprimer ton compte à tout moment depuis Profil, puis Réglages. Tes souvenirs et leurs photos, ta zone, ton profil de gardien, tes amitiés et tes demandes d’ami sont supprimés ; tes demandes de garde et les gardes que tu devais assurer sont annulées. Le détail est dans la politique de confidentialité.',
        ],
      },
      {
        title: 'Responsabilité d’Uzu',
        paragraphs: [
          '[À FAIRE RÉDIGER PAR UN JURISTE : limites de responsabilité de la plateforme, notamment si un chien déjà signalé blesse ensuite.]',
          '[RESPONSABILITÉ PENDANT UNE GARDE : MORSURE, FUITE, ACCIDENT, FRAIS VÉTÉRINAIRES. À FAIRE RÉDIGER PAR UN JURISTE : QUI EST RESPONSABLE DE L’ANIMAL PENDANT LA GARDE, ET COMMENT UZU RESTE UN SIMPLE INTERMÉDIAIRE.]',
        ],
      },
      {
        title: 'Changements et droit applicable',
        paragraphs: [
          'Ces conditions peuvent évoluer ; tu seras prévenu des changements importants. [DROIT APPLICABLE ET TRIBUNAL COMPÉTENT À PRÉCISER.]',
        ],
      },
    ] satisfies LegalSection[],
  },
  privacy: {
    title: 'Politique de confidentialité',
    intro:
      'Voici les données qu’Uzu utilise, pourquoi, qui peut les voir, et comment tu gardes la main dessus. Nous ne vendons pas tes données.',
    sections: [
      {
        title: 'Qui est responsable',
        paragraphs: [
          '[NOM DE L’ÉDITEUR], [ADRESSE]. Contact pour toute question sur tes données : [E-MAIL DE CONTACT].',
        ],
      },
      {
        title: 'Les données que nous recevons',
        paragraphs: [
          'Ton identifiant de compte Apple ou Google, et ton adresse e-mail si le service nous la transmet.',
          'Ton profil : nom affiché, présentation, centres d’intérêt, photo de profil et, si tu le choisis, ton profil de gardien (types de garde, gabarits de chiens acceptés, logement, jardin, autres animaux, jours habituels, un mot).',
          'Tes chiens : nom, gabarit, caractère, date de naissance, race, description, ce qu’ils adorent, catégorie si tu l’indiques, photo.',
          'Tes balades, tes inscriptions, tes messages dans les discussions, tes adhésions à des organisations et les personnes que tu bloques.',
          'Tes souvenirs (photos, texte, chiens identifiés, balade liée), tes pattes et tes commentaires.',
          'Tes amis, tes demandes d’ami et leur petit mot.',
          'Tes demandes de garde, tes candidatures, tes gardes, les nouvelles de garde que tu publies et les avis que tu écris.',
          'Tes signalements, qui sont nominatifs et ne sont lisibles que par l’équipe.',
          'La date de ta dernière activité, à la journée près, pour afficher « Actif récemment » : tu peux le masquer dans ton profil.',
          'Si tu autorises les notifications, l’identifiant de notification de ton téléphone.',
          'Les photos sont nettoyées à l’envoi : les informations cachées qu’elles contiennent, dont la position GPS, sont supprimées.',
        ],
      },
      {
        title: 'Ta position et ta zone',
        paragraphs: [
          'Ta position est utilisée sur ton téléphone pour centrer la carte et chercher les balades proches. Elle n’est pas enregistrée sur nos serveurs : la recherche envoie seulement le centre de la zone affichée pour répondre, sans le garder dans ton compte.',
          'Ta zone est facultative. Si tu l’indiques, le serveur ne garde pas le point envoyé par ton téléphone : il l’arrondit au centre d’une zone d’environ 2 km et enregistre seulement ce centre, avec le nom de ta commune. La commune est proposée par le service de localisation de ton téléphone, et tu peux la modifier.',
          'Les autres membres voient ta commune sur ton profil. Un repère placé au hasard dans une zone approximative, jamais ton adresse, apparaît sur la carte uniquement si tu choisis d’y apparaître comme gardien, ou si tu publies une demande de garde. Ta zone sert aussi à calculer des distances (fil, candidats à une garde) sans être affichée.',
          'Tu peux supprimer ta zone à tout moment : tu disparais alors de la carte. Les demandes de garde déjà publiées gardent leur zone.',
          'Le point de rendez-vous d’une balade que tu organises est, lui, enregistré : c’est le lieu que tu choisis, pas ta position. L’emplacement d’une organisation est exact et public, comme son adresse.',
          '[POSITION : BASE LÉGALE DU STOCKAGE DE LA ZONE ET DÉCLARATIONS DES STORES (FICHE DE SÉCURITÉ DES DONNÉES, ÉTIQUETTES APP STORE), À PRÉCISER.]',
        ],
      },
      {
        title: 'À quoi servent ces données',
        paragraphs: [
          'Faire fonctionner l’application : profils, balades, inscriptions, souvenirs, fil, amis, discussions, gardes, avis, organisations, carte.',
          'Te suggérer des amis (personnes avec qui tu as marché, amis de tes amis) et afficher ce qui vous relie.',
          'T’envoyer les notifications que tu as choisies (inscriptions, changements de balade, gardes, messages, rappels, vie sociale).',
          'Assurer la sécurité : blocages, signalements, retrait de contenus et suspension d’un compte qui ne respecte pas les conditions.',
        ],
      },
      {
        title: 'Qui voit quoi',
        paragraphs: [
          'Ton profil (nom, présentation, photos, centres d’intérêt, commune, chiens, nombre d’amis, avis reçus, profil de gardien si tu l’actives) est visible des autres membres. « Actif récemment » aussi, sauf si tu le masques ; la date exacte n’est jamais montrée.',
          'La liste de tes amis n’est visible que de tes amis. Les autres membres voient le nombre de tes amis, les amis que vous avez en commun et les balades faites ensemble, jamais ta liste complète.',
          'Un souvenir est vu de tous les membres, ou de tes amis et des personnes des chiens identifiés si tu l’as limité. Tes pattes et tes commentaires sont visibles de ceux qui voient le souvenir.',
          'La discussion d’une balade est visible de l’organisateur et des personnes dont le chien est accepté.',
          'Une discussion privée n’est lue que par ses deux personnes. La discussion d’une garde n’est lue que par la personne qui a demandé la garde et celle qui se propose, pas par les autres propriétaires du chien.',
          'L’équipe Uzu ne lit un message privé que s’il a été signalé, et ne voit alors que ce message.',
          'Une demande de garde publiée est vue de tous les membres (commune, zone approximative, chiens, dates, ton mot), jamais ton adresse. Une demande non publiée n’est vue que de toi, des propriétaires des chiens, de la personne visée et des candidats.',
          'Un avis publié est visible de tous les membres, avec le nom de son auteur.',
          'La liste des membres d’une organisation n’est visible que de son responsable et de ses éducateurs.',
          'Les signalements ne sont visibles que de l’équipe Uzu.',
          'Une personne que tu bloques, ou qui te bloque, ne voit plus rien de toi, et tu ne vois plus rien d’elle.',
          '[AMIS : BASE LÉGALE ET INFORMATION SUR L’AFFICHAGE DES AMIS EN COMMUN ET DES BALADES FAITES ENSEMBLE, À PRÉCISER.]',
        ],
      },
      {
        title: 'Durée de conservation et suppression',
        paragraphs: [
          'Tes données sont conservées tant que ton compte existe. Tu peux le supprimer depuis Profil, puis Réglages. Sont alors supprimés : tes souvenirs avec leurs photos et leurs pattes, ta photo de profil, ta zone, ton profil de gardien, tes centres d’intérêt, tes amitiés et tes demandes d’ami, tes inscriptions, tes appareils, tes blocages, tes adhésions, tes candidatures, les avis que tu as reçus et tes jetons. Tes demandes de garde et les gardes que tu devais assurer sont annulées, et les personnes concernées sont prévenues.',
          'Tes chiens : le rôle de propriétaire passe au copropriétaire le plus ancien ; sans copropriétaire, le chien est supprimé. Tu cesses de t’occuper des autres chiens, dont tu étais copropriétaire ou gardien régulier.',
          'Restent, sans ton nom : tes messages dans les discussions, tes commentaires, les avis que tu as écrits et tes signalements. Tes balades restent dans l’historique des autres participants, sans organisateur.',
          'Si ton compte est suspendu, ou si une personne t’a bloqué, au moment où tu le supprimes, une empreinte de ton identifiant de connexion Apple ou Google (un code calculé, qui ne permet pas de le retrouver) est gardée [12 MOIS : DURÉE À FAIRE VALIDER PAR UN JURISTE] au plus. Elle sert seulement à appliquer de nouveau la suspension ou le blocage si tu te reconnectes avec le même compte Apple ou Google. Pour tout autre compte, aucune empreinte n’est gardée.',
          'Un compte suspendu garde ses données, masquées aux autres membres, et peut encore être supprimé.',
          'Un contenu retiré par l’équipe garde sa copie texte avec le signalement ; ses fichiers sont effacés à la clôture des signalements, et au plus tard [90 JOURS : DURÉE À FAIRE VALIDER PAR UN JURISTE] après le retrait. Un contenu supprimé par son auteur est effacé tout de suite, fichiers compris.',
          '[DURÉE DE CONSERVATION DES SIGNALEMENTS À FIXER.]',
          '[DURÉE DE CONSERVATION DES MESSAGES PRIVÉS À FIXER.]',
        ],
      },
      {
        title: 'Tes droits',
        paragraphs: [
          'Tu peux demander l’accès à tes données, leur correction ou leur suppression en écrivant à [E-MAIL DE CONTACT]. Tu peux aussi saisir la CNIL.',
        ],
      },
      {
        title: 'Prestataires',
        paragraphs: [
          'La connexion passe par Apple ou Google. Les notifications sont transmises par le service de notifications d’Expo. Les photos sont stockées chez un hébergeur de stockage de fichiers.',
          '[HÉBERGEUR DES DONNÉES ET DES PHOTOS, ET LIEU D’HÉBERGEMENT (UNION EUROPÉENNE PRÉVUE) À PRÉCISER.]',
        ],
      },
    ] satisfies LegalSection[],
  },
} as const;

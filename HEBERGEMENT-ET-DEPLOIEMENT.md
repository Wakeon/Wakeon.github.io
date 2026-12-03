# Hébergement et mise en service

## Hébergement recommandé

Pour ce portfolio statique, le choix économique recommandé est **Cloudflare Pages Free** pour les pages et les fichiers publics, avec **Supabase** pour l’authentification, les données, le stockage privé des audios et les fonctions serveur. Cloudflare distribue les pages sur son réseau; l’accès aux données reste protégé par les politiques Row Level Security de Supabase.

Au 2 décembre 2026, Supabase affiche un plan Free à 0 USD, avec notamment 1 Go de stockage de fichiers et des projets mis en pause après une semaine d’inactivité. Le plan Pro commence à 25 USD/mois et maintient les projets actifs; il inclut notamment 100 Go de stockage et des sauvegardes quotidiennes conservées 7 jours. Le plan gratuit convient aux essais, mais le plan Pro est plus adapté à un service de production qui doit rester disponible.

Daily affiche 10 000 participant-minutes gratuites par mois pour les appels, puis une tarification à l’usage. Les appels vidéo consomment davantage que l’audio seul. Ces tarifs, quotas et conditions peuvent changer; vérifiez-les avant de souscrire.

### Sources officielles

- [Cloudflare Pages — limites des offres](https://developers.cloudflare.com/pages/platform/limits/)
- [Cloudflare Workers — tarifs des fonctions Pages](https://developers.cloudflare.com/workers/platform/pricing/)
- [Supabase — tarifs et limites](https://supabase.com/pricing)
- [Daily — tarifs vidéo et audio](https://www.daily.co/pricing/video-sdk/)
- [Supabase Storage — contrôle d’accès](https://supabase.com/docs/guides/storage/security/access-control)

Le prix du domaine personnalisé, les frais du prestataire de paiement, les frais de conversion et l’usage au-delà des quotas ne sont pas inclus dans ces estimations.

## Ce qui est préparé dans ce dépôt

- La page publique reste statique et peut être servie par Cloudflare Pages.
- `supabase/migrations/20261202170000_initial_schema.sql` crée les rôles d’administration, la galerie, les conversations, les messages, les appels et les règles RLS/Storage.
- `pages/admin.html` est l’espace d’administration protégé. Il permet de téléverser, publier/dépublier et supprimer les photos, répondre aux conversations par texte ou audio et rejoindre les appels Daily.
- `supabase/functions/create-daily-call/index.ts` crée des salles Daily privées et des jetons de réunion temporaires côté serveur. Les clés Daily ne sont jamais mises dans le navigateur.
- L’envoi de photos publiques est limité aux administrateurs. Les audios clients sont dans un bucket privé et sont consultés avec des URL signées à durée limitée.
- Les visiteurs utilisent l’authentification anonyme Supabase protégée par Turnstile; les politiques RLS isolent leurs conversations. Les appels sont limités à deux nouvelles demandes par visiteur sur dix minutes et les messages à dix par minute.

Les connexions réelles ne fonctionneront qu’après création et configuration des comptes fournisseurs. Sans configuration, le navigateur ne dispose d’aucune clé secrète et aucun contenu n’est présenté comme envoyé au serveur.

## Déploiement complet, étape par étape

Suivez cet ordre pour éviter de publier une page qui semble fonctionner mais dont le backend n’est pas encore connecté. La première mise en ligne peut se faire sans Git : le dépôt actuel n’est pas relié à un dépôt Git et le site n’a pas de commande de build.

### Étape 1 — Créer les comptes et le projet Supabase

Créez un compte Cloudflare, un projet Supabase au nom du propriétaire et un compte Daily pour les appels. Pour le CAPTCHA, créez aussi un widget Cloudflare Turnstile. Choisissez la région Supabase la plus proche des clients principaux.

Dans Supabase, ouvrez **SQL Editor**, collez le contenu de `supabase/migrations/20261202170000_initial_schema.sql`, puis exécutez-le une seule fois. Cette migration crée les tables, les règles d’accès, les buckets de stockage et les limites d’envoi.

### Étape 2 — Régler l’authentification et Turnstile

Dans les réglages d’authentification Supabase :

1. Activez les connexions anonymes pour les visiteurs du chat.
2. Gardez le fournisseur Email actif pour le compte administrateur, mais désactivez les inscriptions publiques par email. Le propriétaire pourra être invité depuis **Authentication → Users**.
3. Activez la protection CAPTCHA avec Turnstile et saisissez la clé secrète Turnstile dans Supabase.
4. Dans Turnstile, autorisez le nom d’hôte exact `NOM_DU_PROJET.pages.dev` une fois créé à l’étape 5, puis le domaine personnalisé quand il sera prêt.

La clé de site Turnstile est publique. Elle sera ajoutée à `turnstileSiteKey` dans `js/backend-config.js`; la clé secrète Turnstile reste dans Supabase.

### Étape 3 — Configurer les paramètres publics du site

Dans **Project Settings → API** de Supabase, copiez l’URL du projet et la clé publique `publishable` (ou `anon` si le projet affiche encore cette ancienne appellation) dans `js/backend-config.js`. Ajoutez-y la clé de site Turnstile.

Ces valeurs sont destinées au navigateur. N’ajoutez jamais dans ce fichier une clé `service_role`, une clé secrète, une clé Daily ou un mot de passe.

### Étape 4 — Créer le compte administrateur

Dans **Authentication → Users**, invitez l’adresse email du propriétaire et terminez la création du compte. Copiez son UUID puis exécutez dans Supabase SQL Editor :

```sql
insert into public.gallery_admins (user_id)
values ('UUID_DU_COMPTE_AUTHENTIFICATION');
```

Ne donnez pas ce rôle aux visiteurs. La connexion à l’administration sera testée après la publication de la prévisualisation, à l’étape 7.

### Étape 5 — Publier une prévisualisation sur Cloudflare Pages

Dans Cloudflare, ouvrez **Workers & Pages → Create application → Pages → Direct Upload**. Choisissez un nom de projet et téléversez le contenu du dossier racine du portfolio, celui qui contient `index.html`, `pages`, `css`, `js`, `_headers` et `assets`.

Il n’y a ni commande de build ni dépendances à installer pour les pages statiques. Ne téléversez pas un dossier parent qui placerait `index.html` dans un sous-dossier. À la fin, Cloudflare fournit une adresse `https://NOM_DU_PROJET.pages.dev`.

### Étape 6 — Déployer la fonction d’appels Daily

Installez Node.js si nécessaire. Depuis PowerShell, ouvrez le dossier racine du portfolio et exécutez :

```powershell
npx supabase login
npx supabase link --project-ref VOTRE_PROJECT_REF
npx supabase functions deploy create-daily-call
npx supabase secrets set DAILY_API_KEY=VOTRE_CLE_DAILY APP_ORIGINS=https://NOM_DU_PROJET.pages.dev
```

La clé API est créée dans le tableau de bord Daily et saisie uniquement comme secret Supabase. `APP_ORIGINS` doit contenir l’origine exacte, sans chemin ni barre oblique finale. Si vous testez aussi depuis le serveur local `http://127.0.0.1:4173`, ajoutez cette origine à la liste séparée par des virgules; retirez-la avant la mise en production si elle n’est plus nécessaire. N’inscrivez jamais les clés réelles dans le dépôt ou dans une conversation.

### Étape 7 — Tester avant la mise en production

Sur l’adresse `pages.dev`, vérifiez au minimum :

1. La galerie s’affiche et seules les images publiées sont visibles sans connexion.
2. Le compte propriétaire ouvre l’administration, téléverse une image, puis peut la publier, la dépublier et la supprimer.
3. Un visiteur peut ouvrir le chat et envoyer un message puis un audio; l’administrateur peut répondre.
4. Un visiteur peut demander un appel audio puis vidéo et l’administrateur peut rejoindre chaque salle depuis un autre navigateur.
5. Le site et l’accès au microphone sont utilisés en HTTPS. Vérifiez aussi l’affichage mobile et les messages d’erreur quand Supabase n’est pas configuré.

Les appels réels nécessitent un test avec une clé Daily valide et deux navigateurs. La page des tarifs ne réalise pas de paiement : le reçu actuel est un aperçu/impression locale, pas une preuve de transaction.

### Étape 8 — Ajouter le domaine public

Dans les réglages du projet Pages, ajoutez le domaine personnalisé et attendez que Cloudflare confirme le HTTPS. Ajoutez son nom d’hôte dans Turnstile, puis remplacez `APP_ORIGINS` par l’origine finale (par exemple `https://www.mondomaine.com`) :

```powershell
npx supabase secrets set APP_ORIGINS=https://www.mondomaine.com
```

Vérifiez que `js/backend-config.js` contient toujours l’URL et la clé publique du bon projet Supabase, puis téléversez à nouveau le dossier racine si ce fichier a changé. Rejouez les tests de l’étape 7 sur le domaine final avant de le communiquer aux clients.

## Mise en service Supabase

1. Créez un projet Supabase au nom du propriétaire du portfolio et choisissez la région disponible la plus proche des clients principaux.
2. Dans **SQL Editor**, exécutez le fichier `supabase/migrations/20261202170000_initial_schema.sql`.
3. Dans les réglages Auth, activez **Anonymous sign-ins**, désactivez les inscriptions email publiques, et activez la protection CAPTCHA avec Cloudflare Turnstile.
4. Créez un widget Turnstile pour le domaine réel du site. Configurez sa clé secrète dans les réglages CAPTCHA Supabase, puis renseignez sa **clé de site publique** dans `turnstileSiteKey` du fichier `js/backend-config.js`.
5. Dans les réglages API du projet, copiez l’URL du projet et sa **clé publishable/anon publique** dans `js/backend-config.js`. N’y mettez jamais la clé `service_role`, une clé secrète ou le mot de passe de la base.
6. Dans **Authentication → Users**, créez/invitez le compte du propriétaire. Copiez son UUID puis autorisez-le comme administrateur dans SQL Editor :

   ```sql
   insert into public.gallery_admins (user_id)
   values ('UUID_DU_COMPTE_AUTHENTIFICATION');
   ```

   La page ne propose pas d’inscription publique. N’accordez le rôle admin qu’aux personnes de confiance.

7. Testez le chat et l’administration sur le domaine de prévisualisation HTTPS avant le domaine public. Le navigateur doit être en HTTPS pour le microphone.

## Mise en service des appels Daily

1. Créez un compte Daily. La fonction utilise l’URL de salle renvoyée par Daily; aucun domaine Daily n’est à saisir dans le code.
2. Depuis le dossier racine du portfolio, utilisez `npx` pour lancer la CLI Supabase, liez ce dossier au projet, puis déployez la fonction :

   ```powershell
   npx supabase login
   npx supabase link --project-ref VOTRE_PROJECT_REF
   npx supabase functions deploy create-daily-call
   npx supabase secrets set DAILY_API_KEY=VOTRE_CLE_DAILY APP_ORIGINS=https://VOTRE_DOMAINE,https://VOTRE_PREVIEW.pages.dev
   ```

   Supabase fournit au runtime de la fonction l’URL du projet et les clés serveur; ne les copiez jamais dans le frontend. Remplacez la liste `APP_ORIGINS` par les origines exactes autorisées.
3. Depuis le site publié, testez un appel audio et vidéo avec deux navigateurs/comptes. Les salles sont privées et expirent après une heure.

## Publication sur Cloudflare Pages

Ce projet ne contient pas encore de dépôt Git. Pour une première prévisualisation, créez un projet Pages par téléversement direct du dossier du site. Pour les déploiements automatiques, hébergez d’abord le dépôt dans un compte Git contrôlé par le propriétaire, puis reliez-le à Pages avec le dossier racine comme répertoire de publication; aucune commande de build n’est nécessaire.

Configurez un domaine personnalisé et HTTPS, gardez le mode de sécurité Cloudflare activé et n’hébergez aucun secret, reçu client ou fichier audio dans les assets publics du site.

## Paiements : intégration en attente

Le pays indiqué est la RDC. Aucun prestataire de paiement n’est encore configuré. Avant de coder une transaction réelle, confirmez un compte marchand au nom de l’entreprise et demandez par écrit au prestataire la prise en charge de la RDC, de ses moyens locaux, des cartes internationales et des versements vers le compte de l’entreprise. La disponibilité d’un service pour les acheteurs ne garantit pas qu’une entreprise enregistrée en RDC puisse ouvrir un compte marchand.

Une fois le prestataire confirmé, son checkout hébergé et son API serveur pourront être ajoutés. Les secrets resteront dans les secrets Supabase; les numéros de carte ne transiteront jamais par le portfolio. Les confirmations de paiement devront être vérifiées côté serveur avant de générer un reçu. À ce stade, la page des tarifs est informative : aucun encaissement ni reçu de paiement n’est simulé.

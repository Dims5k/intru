# Intrus

Tout le monde a le même mot, sauf un. Chacun joue sur son téléphone, avec un code de partie. De 3 à 12 joueurs.

Jouer : https://dims5k.github.io/Intrus/

## Brancher la base en ligne (une seule fois)

1. Sur https://console.firebase.google.com, créer un projet « intrus » (formule gratuite, sans Analytics).
2. **Authentication** → Commencer → Mode de connexion → activer **Anonyme**.
3. **Realtime Database** → Créer une base → Belgique (europe-west1) → mode verrouillé.
4. Onglet **Règles** : coller ceci, puis Publier.

```json
{ "rules": { "rooms": { "$code": { ".read": "auth != null", ".write": "auth != null" } } } }
```

5. Paramètres du projet → Général → Vos applications → icône Web `</>` → copier `apiKey` et `databaseURL` dans `config.js`.

Ces deux valeurs sont publiques par nature : ce sont les règles qui protègent la base.

## Mettre en ligne

Dépôt GitHub → Settings → Pages → Deploy from a branch → `main`, dossier `/ (root)`.

## Fichiers

- `mots.js` : les paires de mots, par thème
- `moteur.js` : les règles (rôles, votes, victoire)
- `app.js`, `style.css` : écrans et jeu en ligne
- `tests/regles.js` : `node tests/regles.js` vérifie les mots et joue 20 000 parties
- `tests/partie.js` : parties complètes à 6 navigateurs (demande Playwright)

QR code : `qrcode.js`, Kazuhiko Arase, licence MIT.

# Guide de Remplacement des Photos / Photo Replacement Guide

Ce dossier contient toutes les photos et visuels structurés du portfolio **W-LAB**.
Pour remplacer n'importe quelle image par votre propre photo, il suffit de remplacer le fichier correspondant en conservant le **même nom de fichier** (ou en mettant à jour l'attribut `src` dans les pages HTML).

This folder contains all structured photos and visuals for the **W-LAB** portfolio.
To replace any image with your own photo, simply overwrite the corresponding file using the **same filename** (or update the `src` attribute in the HTML pages).

## Inventaire des Emplacements / Slot Inventory

| Fichier / File | Pages | Ratio recommandé / Recommended Ratio | Description |
|---|---|---|---|
| `profile-hero.jpg` | `index.html`, `pages/about.html` | `3:4` (ex: 900×1200 px) | Portrait professionnel principal / Main professional portrait |
| `about-workspace.jpg` | `pages/about.html`, `pages/services.html` | `16:10` (ex: 1600×1000 px) | Studio & environnement de travail / Studio workspace |
| `domain-infographie.jpg` | `index.html`, `pages/infographie.html`, `pages/projects.html` | `4:3` (ex: 1200×900 px) | Atelier d'infographie & design visuel / Graphic design studio |
| `domain-programmation.svg` | `index.html`, `pages/programmation.html`, `pages/projects.html` | `4:3` (ex: 1200×900 px) | Architecture logicielle & code (remplaçable par `.jpg`/`.png`) |
| `domain-securite.svg` | `index.html`, `pages/securite.html`, `pages/projects.html` | `4:3` (ex: 1200×900 px) | Console SOC & cybersécurité (remplaçable par `.jpg`/`.png`) |
| `domain-entrepreneuriat.jpg` | `index.html`, `pages/entrepreneuriat.html`, `pages/projects.html` | `4:3` (ex: 1200×900 px) | Stratégie produit & entrepreneuriat / Product strategy & lab |
| `domain-it-engineer.jpg` | `index.html`, `pages/it-engineering.html`, `pages/projects.html` | `4:3` (ex: 1200×900 px) | Infrastructure serveurs & Cloud / Server racks & Cloud engineering |
| `project-showcase.svg` | `pages/case-study.html`, `pages/projects.html` | `16:10` (ex: 1200×750 px) | Maquette interface produit & tableau de bord / Product UI mockup |

> **Astuce CSS** : Tous les conteneurs utilisent `.photo-frame__media` avec `object-fit: cover`, garantissant un cadrage propre quelle que soit la taille d'origine de votre photo.

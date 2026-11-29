// v9.6 — Fondamentaux LONG TERME vérifiés à la main (Jade : « fais-moi le ABC pour toutes les
// grilles, toutes les valeurs »). Ce fichier est une DONNÉE STATIQUE recherchée et sourcée : les
// métriques que le relevé automatique (quotes.json) ne mesure pas — ROIC réel, croissance,
// payout, FCF, dette réelle — pour les 12 valeurs du screen + 9 de la watchlist, et la grille
// dédiée banques/assurance (ROTE/CET1 vs SREP), exclues du screen par construction (le levier
// est leur métier). MAJ MANUELLE uniquement (à refaire aux publications de résultats) ;
// le screen lui-même ne change PAS (le classement approuvé reste calculé sur le relevé).
// Champs par ligne : roic (% ROIC/ROCE/ROACE selon la définition de la société, null = non
// vérifié) · croiss (% du dernier exercice publié) · payout (% du résultat) · fcf (Md€) ·
// dette (texte court) · txt (résumé sourcé) · srcs (sources publiques).
var FUND = {
  updated: "2026-11-29",
  note: "Vérifié à la main le 29/11/2026 sur les publications 2025 (résultats annuels, dividendes, ratios réglementaires) — MAJ manuelle, jamais automatique. Ces chiffres complètent le relevé (ROIC réel, croissance, payout, FCF, dette) : ils ne changent PAS les critères du screen.",
  rows: {
    "LI.PA": {
      roic: null, roicK: "SIIC — ROIC non pertinent",
      croiss: null, croissK: "",
      payout: 68, payoutK: "du cash-flow courant (1,85 € sur NCCF 2,72 €)",
      fcf: null, fcfK: "cash-flow courant 2,72 €/action (+4,6 %)",
      dette: "foncière : la dette est le métier (SIIC)",
      txt: "NAV 35,90 €/action (+9,5 %) · NIY 5,7 % · dividende 1,85 € couvert par le cash-flow",
      srcs: ["klepierre.com — FY 2025 results pack", "klepierre.com — activité T1 2025"]
    },
    "TTE.PA": {
      roic: 12.6, roicK: "ROACE 2025 (capitaux employés moyens)",
      croiss: 4, croissK: "production d'énergie/an visé jusqu'en 2030",
      payout: 58, payoutK: "du résultat — confortable, soutenu par le cash-flow",
      fcf: 28, fcfK: "FCF 2025 ≈ 28 G$ (−7 %)",
      dette: "gearing ~15 %",
      txt: "ROACE 12,6 %, le meilleur des majors · dividende 3,40 € (+5,6 %) · rachats 7,5 G$ en 2025 · FCF visé +10 G$ d'ici 2030",
      srcs: ["totalenergies.com — résultats T4 et année 2025", "totalenergies.com — vidéo résultats annuels 2025", "simplywall.st — payout TotalEnergies"]
    },
    "SOP.PA": {
      roic: null, roicK: "",
      croiss: -2.2, croissK: "CA 2025 (5,65 Md€, arbitrages de périmètre) ; T4 +5,1 %",
      payout: null, payoutK: "",
      fcf: 0.34, fcfK: "FCF 340,9 M€ = 6,0 % du CA (guidance 5-7 %)",
      dette: "FCF solide, bilan sain",
      txt: "BN 297 M€ (+18,3 %) · dividende 5,30 € (vs 4,65 €) · retour à la croissance lancé (T4 +5,1 %)",
      srcs: ["zonebourse — Sopra Steria résultats 2025", "soprasteria.com — CP résultats 2025 (PDF)", "investisseurs-heureux.fr — SOP"]
    },
    "RUI.PA": {
      roic: null, roicK: "conversion résultat→cash « désormais satisfaisante »",
      croiss: null, croissK: "distribution d'énergie −1 % en 2025",
      payout: null, payoutK: "dividende 2,78 € (dont 0,75 € exceptionnel)",
      fcf: null, fcfK: "",
      dette: "CAPEX > amortissements (Photosol, acquisitions)",
      txt: "dividende 2,78 €/action · allocation du capital disciplinée · à mieux vérifier aux résultats 2026",
      srcs: ["rubis.fr — CP résultats annuels 2025 (PDF)", "raphaelvignesinvest.substack.com — Rubis"]
    },
    "PUB.PA": {
      roic: null, roicK: "ROIC élevé (analyse)",
      croiss: 5.6, croissK: "croissance organique 2025",
      payout: 49.3, payoutK: "du BNPA courant (politique 45-50 %)",
      fcf: null, fcfK: "free cash flow robuste",
      dette: "EV/EBITDA ~6,5x vs médiane historique 7,3x",
      txt: "revenu net 14,5 Md€ (+4,2 %) · marge op. 18,2 % en hausse · 7e année de surperformance visée en 2026 (+4-5 %)",
      srcs: ["publicisgroupe.com — brochure AG 2025 (PDF)", "ideal-investisseur.fr — Publicis 2025", "infonet.fr — Publicis résultats 2025"]
    },
    "ENX.PA": {
      roic: null, roicK: "",
      croiss: null, croissK: "records 2025 (croissance à deux chiffres sur 5 ans : dividende +16,7 %/an)",
      payout: 44.27, payoutK: "du résultat",
      fcf: null, fcfK: "record de free cash flow en 2025",
      dette: "bilan et liquidités solides",
      txt: "dividende 3,18 € au titre 2025 (321,5 M€) · EPS record · FCF record",
      srcs: ["euronext.com — calendrier dividende 2026", "rendementbourse.com — Euronext dividende", "euronext.com — rapport annuel 2025"]
    },
    "GTT.PA": {
      roic: null, roicK: "rentabilité « hors pair »",
      croiss: null, croissK: "",
      payout: null, payoutK: "dividende 8,94 € (+19 %) — politique de distribution large",
      fcf: null, fcfK: "",
      dette: "position financière nette équivalente à 2024",
      txt: "carnet de commandes record · dividende 8,94 € (+19 %) · rendement ~5 %",
      srcs: ["gtt.fr — CP résultats annuels 2025 (PDF)", "ideal-investisseur.fr — GTT dividende", "zonebourse — GTT dividende 2025"]
    },
    "DSY.PA": {
      roic: null, roicK: "",
      croiss: 2.2, croissK: "CA T2 2026 (décélération, bas de cycle)",
      payout: 29, payoutK: "~29 % (343 M€ de dividendes vs BN 1,2 Md€)",
      fcf: null, fcfK: "génération de trésorerie solide (EBITDA 1,94 Md€, marge 31,1 %)",
      dette: "position financière NETTE +1,53 Md€ (zéro dette nette)",
      txt: "dividende 0,27 € cash · rachats 340 M€ · bilan net cash — la décote du marché porte sur la croissance, pas sur la solidité",
      srcs: ["zonebourse — DSY CP Q4 2025", "investisseurs-heureux.fr — DSY", "boursorama — DSY dividende"]
    },
    "CAP.PA": {
      roic: null, roicK: "",
      croiss: null, croissK: "accélération en fin d'année 2025",
      payout: 35, payoutK: "du RN part groupe (politique historique)",
      fcf: null, fcfK: "4,6 Md€ de capital déployés financés par le FCF organique",
      dette: "émission obligataire pour WNS (3,8 Md€ de croissance externe)",
      txt: "dividende 3,40 € · 578 M€ versés · acquisition de WNS intégrée",
      srcs: ["capgemini.com — résultats de l'année 2025", "investors.capgemini.com — FY 2025"]
    },
    "LR.PA": {
      roic: 11.6, roicK: "ROIC 2025",
      croiss: null, croissK: "CA record 9,48 Md€ en 2025",
      payout: null, payoutK: "dividende 2,38 €",
      fcf: 1.36, fcfK: "FCF 1,36 Md€ = 14 % des ventes, conversion 107 %",
      dette: "marge EBITDA 23,8 %, génération de cash régulière",
      txt: "ROIC 11,6 % · FCF 1,36 Md€ (conversion 107 %) · dividende 2,38 € · plan 15 Md€ de ventes à 2030",
      srcs: ["legrand.com — CP FY 2025 (PDF)", "infonet.fr — Legrand 2025", "investisseurs-heureux.fr — LR"]
    },
    "MC.PA": {
      roic: 11.5, roicK: "ROIC fin 2025 (médiane 10 ans : 13,8 %)",
      croiss: null, croissK: "CA 2025 en recul annuel, S2 stabilisé",
      payout: null, payoutK: "dividende 13,00 €",
      fcf: 11.3, fcfK: "FCF 11,3 Md€ (+8 %)",
      dette: "qualité des bénéfices solide — machine à cash",
      txt: "ROIC 11,5 % (13,8 % en médiane 10 ans) · FCF 11,3 Md€ (+8 %) · dividende 13,00 € — la marge de sécurité vient du bilan, pas de la croissance 2025",
      srcs: ["lvmh.com — dividende 2025", "fr.investing.com — LVMH résultats annuels 2025", "raphaelvignesinvest.substack.com — LVMH"]
    },
    "TRI.PA": {
      roic: null, roicK: "",
      croiss: null, croissK: "exercice 2025/26 en nette amélioration",
      payout: null, payoutK: "dividende 3,60 € maintenu (76,2 M€ versés)",
      fcf: null, fcfK: "",
      dette: "capitaux propres 2 232,9 M€ en progression, structure renforcée",
      txt: "dividende 3,60 € maintenu · croissance externe toujours étudiée · quinzaine d'acquisitions intégrées sur le cycle",
      srcs: ["webdisclosure — Trigano résultats annuels 2025/26", "trigano-finance.com — résultats 2025 (PDF)", "divaltis.com — Trigano dividende"]
    },
    "AI.PA": {
      roic: 10.8, roicK: "ROIC 2025",
      croiss: null, croissK: "ventes normalisées 26,9 Md€ (pic 2022 : 29,9 Md€)",
      payout: null, payoutK: "dividende 3,70 € (+12,1 %)",
      fcf: null, fcfK: "",
      dette: "dette nette 8,64 Md€ (vs 15,3 Md€ en 2016)",
      txt: "ROIC 10,8 % · marge EBITDA 30,2 % · BN 3,52 Md€ · plan BEYOND : RN/action ~+10 %/an visé",
      srcs: ["airliquide.com — CP résultats 2025 (PDF)", "investisseurs-heureux.fr — AI", "raphaelvignesinvest.substack.com — Air Liquide"]
    },
    "GET.PA": {
      roic: null, roicK: "",
      croiss: null, croissK: "EBITDA 859 M€, au-dessus de la guidance",
      payout: null, payoutK: "314 M€ versés vs FCF 374 M€ : dividende couvert par le FCF",
      fcf: 0.374, fcfK: "FCF 374 M€",
      dette: "trésorerie 1 498 M€ après refinancement obligataire",
      txt: "EBITDA 859 M€ (> guidance) · dividende 0,80 € couvert par le FCF (374 M€)",
      srcs: ["getlinkgroup.com — CP résultats annuels 2025 (PDF)", "businesswire — Getlink annuels 2025", "webdisclosure — Getlink 2025"]
    },
    "BVI.PA": {
      roic: null, roicK: "",
      croiss: 6.5, croissK: "croissance organique FY 2025",
      payout: 65, payoutK: "du résultat net ajusté (politique assumée)",
      fcf: 0.824, fcfK: "FCF 824,2 M€, conversion 107 %",
      dette: "conversion > 100 % six années de suite",
      txt: "organique +6,5 % · marge ajustée 16,3 % (+32 pb) · dividende 0,92 € (+2,2 %, 5e hausse de suite) · rachat 200 M€",
      srcs: ["investing.com — Bureau Veritas FY 2025", "group.bureauveritas.com — dividende", "nasdaq — BVI CP FY 2025"]
    },
    "OR.PA": {
      roic: 13.4, roicK: "ROIC 2025 (13,67 % selon GuruFocus)",
      croiss: null, croissK: "cash-flow opérationnel +7,8 %",
      payout: 61, payoutK: "du bénéfice (54,7 % du FCF)",
      fcf: 7.2, fcfK: "cash-flow opérationnel 7,2 Md€",
      dette: "ROIC ~2x le coût du capital (~8 %)",
      txt: "ROIC 13,4 % · dividende 7,20 € (+2,9 %) · création de valeur pérenne, rotation des actifs à surveiller",
      srcs: ["loreal-finance.com — résultats annuels 2025", "raphaelvignesinvest.substack.com — L'Oréal", "gurufocus.com — L'Oréal ROIC"]
    },
    "ERF.PA": {
      roic: 34.1, roicK: "ROCE 2025 hors goodwill et actifs d'acquisition",
      croiss: null, croissK: "BPA de base +24 % en 2025",
      payout: null, payoutK: "dividende 0,72 € (+20 %), rachat 4,5 % du capital",
      fcf: 0.876, fcfK: "FCF 876 M€",
      dette: "dette nette 3 641 M€ ≈ 2,2x l'EBITDA ajusté (1 641 M€)",
      txt: "ROCE 34,1 % hors goodwill · EBITDA ajusté 1 641 M€ (22,5 % du CA) · 7e programme de rachat (4,5 % du capital)",
      srcs: ["cdnmedia.eurofins.com — CP FY 2025 (PDF)", "eurofins annual report 2025", "boursier.com — Eurofins BPA +24 %"]
    },
    "SAF.PA": {
      roic: null, roicK: "",
      croiss: 15, croissK: "CA 2025 (+15 %)",
      payout: 40, payoutK: "du résultat net ajusté (politique officielle)",
      fcf: 3.921, fcfK: "FCF 3 921 M€ ; cumul 2021-25 > 14 Md€ (objectif : 10 Md€)",
      dette: "génération de cash au-delà des objectifs du plan",
      txt: "ROC 5 197 M€ (marge 16,6 %, +150 pb) · dividende 3,35 € (+16 %) · FCF cumulé > objectif du plan — dopé par le cycle aéronautique",
      srcs: ["safran-group.com — CP performance 2025", "zonebourse — Safran ROC +26 %"]
    },
    "RMS.PA": {
      roic: null, roicK: "marge op. 41 % — rentabilité hors norme",
      croiss: 9, croissK: "CA 2025 à changes constants (+5,5 % publié)",
      payout: 62, payoutK: "2,8 Md€ distribués sur RN 4,5 Md€",
      fcf: 3.9, fcfK: "FCF ajusté 3,9 Md€",
      dette: "trésorerie NETTE 12,8 Md€ — aucune dette nette",
      txt: "marge op. 41 % · dividende 18,00 € (vs 16,00 €) · immunité au ralentissement luxe confirmée en 2025",
      srcs: ["live.euronext.com — Hermès FY 2025", "finance.hermes.com — dividende", "globenewswire — Hermès annuels 2025"]
    },
    "HO.PA": {
      roic: null, roicK: "",
      croiss: 8.8, croissK: "ventes 2025 (+8,8 % organique, au-delà de la guidance)",
      payout: 40, payoutK: "du résultat net ajusté (politique officielle)",
      fcf: 2.577, fcfK: "FCF opérationnel 2 577 M€ (+27 %), conversion 128 %",
      dette: "conversion > 100 % six années consécutives",
      txt: "EBIT ajusté 2,7 Md€ (marge 12,4 %) · dividende 3,90 € · commandes 25,3 Md€ — cycle défense porteur",
      srcs: ["zonebourse — Thales résultats annuels 2025", "webdisclosure — Thales CP 3 mars 2026"]
    },
    "SU.PA": {
      roic: null, roicK: "",
      croiss: null, croissK: "CA record ~40 Md€ en 2025",
      payout: null, payoutK: "dividende 4,20 € (+8 %, 16e hausse consécutive)",
      fcf: 4.6, fcfK: "FCF 4,6 Md€, conversion 111 %",
      dette: "dette nette 13,7 Md€ — en hausse après le rachat des minoritaires (5,8 Md€)",
      txt: "FCF 4,6 Md€ (conversion 111 %) · dividende +8 % (16e année de hausse) · la dette finance la croissance, pas des pertes",
      srcs: ["se.com — release FY 2025 (PDF)", "zonebourse — Schneider annuels 2025", "investing.com — Schneider FY 2025 slides"]
    }
  },
  banks: {
    "BNP.PA": {
      rote: 13.2, roteK: "ROTE 9M 2026 (11,4 % au 9M 2025)",
      cet1: 12.9, ref: "SREP 10,45 %", marge: "+245 pb",
      dist: "60 % du résultat versé, plus le capital excédant un CET1 de 13 %",
      extra: "rachat 1,3 Md€ lancé en nov. 2026 · acompte dividende 3,23 € payé le 28/09 · CET1 attendu > 13 % fin 2026",
      srcs: ["invest.bnpparibas.com — CP 3T 2026", "refrance.fr — BNP T3 2026", "webdisclosure — BNP CP 30/09/2026"]
    },
    "GLE.PA": {
      rote: 13.0, roteK: "ROTE T3 2026 (cible plan : 13-14 % en 2029)",
      cet1: 13.4, ref: "~320 pb au-dessus de l'exigence réglementaire", marge: "+320 pb",
      dist: "50 % du résultat net (dividendes + rachats), plus le capital excédant un CET1 de 13 %",
      extra: "rachat exceptionnel 1,5 Md€ achevé le 30/09/2026 · accrual de distribution 3,42 €/action sur 9M 2026",
      srcs: ["globenewswire — SG résultats T3 2026", "societegenerale.com — CP T3 2026", "france-epargne.fr — SG T3 2026"]
    },
    "ACA.PA": {
      rote: 14.2, roteK: "ROTE 9M 2026 (−0,2 pt sur un an)",
      cet1: 11.2, ref: "+2,4 pts au-dessus de l'exigence (Groupe Crédit Agricole : 17,3 %)", marge: "+240 pb",
      dist: "objectif CET1 SA de 11 % « pas un plafond » — ~150 pb de flexibilité stratégique",
      extra: "RN T3 1 991 M€ (+17,9 %) · plan ACT 2028 confirmé · projet Banco BPM",
      srcs: ["presse.credit-agricole.com — résultats T3/9M 2026", "europesays.com — CA SA T3 2026", "globenewswire — CA SA T3 2026"]
    },
    "CS.PA": {
      rote: null, roteK: "assureur : croissance du RN opérationnel/action dans le haut de la fourchette 6-8 %",
      cet1: null, ref: "Solvabilité II 213 % au 30/09/2026 (218 % au 30/06)", marge: "",
      dist: "dividende 2,32 €/action au titre 2025 (+8 %), détaché le 11/05/2026",
      extra: "provisions renforcées · plan « Unlock the Future » en bonne voie",
      srcs: ["axa.com — indicateurs d'activité 9M 2026", "actifbase.fr — dividende AXA", "webdisclosure — AXA S1 2026"]
    }
  }
};

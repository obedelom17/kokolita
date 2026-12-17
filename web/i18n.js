'use strict';
const I18N = {
  fr: {
    live_connecting: 'Connexion', live_demo: 'Mode démo', live_on: 'En direct', live_off: 'Broker hors ligne', live_down: 'Serveur injoignable', live_replay: 'Rejeu',
    chain_sensor: 'Capteur', chain_map: 'Carte',
    menu_view: 'Affichage', sw_labels: 'Étiquettes', sw_orbit: 'Orbite', sw_tilt: 'Vue du dessus', sw_heat: 'Chaleur', sw_sound: 'Son', sw_notif: 'Notifications', sw_theme: 'Jour', btn_analysis: 'Analyse', btn_present: 'Présentation', btn_install: 'Installer l’application', btn_report: 'Page citoyens',
    k_collect: 'bacs à collecter', k_avg: 'remplissage moyen', k_live: 'capteurs actifs sur',
    planner_thr: 'Seuil de collecte', planner_start: 'Heure de départ', planner_trucks: 'Camions', planner_roads: 'Suivre les rues', btn_plan: 'Proposer la tournée', btn_dispatch: 'Envoyer les camions', al_collect: '{name} atteint {p} %: à collecter', fleet_title: 'Camions en tournée', fleet_none: 'Aucun camion en route. Quand un bac atteint le seuil, propose une tournée puis envoie les camions.', st_to_stop: 'En route vers {name}', st_service: 'Collecte à {name}', st_to_dump: 'En route vers la décharge', st_dump: 'Déchargement à la décharge', st_return: 'Retour au dépôt', st_done: 'Tournée terminée', tr_emptied: '{truck} a vidé {name}', tr_dumped: '{truck} a déposé {l} L à la décharge', landfill: 'Décharge', busy: 'Tous les camions sont déjà en tournée.', btn_plan_busy: 'Calcul des rues…', btn_clear: 'Effacer',
    wi_bins: 'bacs', wi_km: 'km', wi_cost: 'FCFA de carburant', wi_co2: 'kg de CO₂ évités',
    gain_txt: 'de distance en moins qu’une tournée fixe de {km} (estimation)', stops: 'arrêts', pass: 'passage', depart: 'départ', off_window: 'hors fenêtre horaire', none_above: 'Aucun bac au-dessus de {n} %.', roads_fallback: 'Tracé en ligne droite, service de routage injoignable.',
    list_title: 'Bacs du réseau', no_meas: 'Aucune mesure reçue', offline_ago: 'Hors ligne, {ago}', full_in_lt1: 'Plein dans moins d’une heure', full_in: 'Plein dans environ {h} h', l_of: '{l} L sur {v} L', no_sat: 'Pas de saturation prévue',
    ago_s: 'il y a {n} s', ago_m: 'il y a {n} min',
    st_critique: 'Critique', st_a_collecter: 'À collecter', st_a_surveiller: 'À surveiller', st_normal: 'Normal', st_hors_ligne: 'Hors ligne', st_inconnu: 'Aucune mesure',
    i_content: 'Contenu', i_battery: 'Batterie', i_last: 'Dernière mesure', i_model: 'Modèle', model_saisonnier: 'Saisonnier', model_lineaire: 'Linéaire',
    feed_title: 'Messages reçus', c_lat: 'Lat', c_lon: 'Lon', c_zoom: 'Zoom', c_pitch: 'Inclinaison', c_bearing: 'Cap',
    rp_live: 'Revenir au direct', rp_ago: 'il y a {h} h', rp_now: 'maintenant', rp_play: 'Lecture', rp_pause: 'Pause',
    al_critical: '{name} est critique ({p} %)', al_flood: '{name}: risque de débordement ({p} %)', al_anomaly: '{name}: {type}', al_report: 'Signalement citoyen: {name}',
    an_bloque: 'capteur bloqué', an_batterie: 'batterie faible', an_vidange: 'vidange sans camion',
    rk_plein: 'Bac plein', rk_debordement: 'Débordement', rk_depot_sauvage: 'Dépôt sauvage', rk_autre: 'Autre',
    ana_title: 'Analyse du réseau', tab_over: 'Vue d’ensemble', tab_rank: 'Classement', tab_alerts: 'Alertes', tab_impact: 'Impact', tab_export: 'Export',
    ana_lines: 'Remplissage de tous les bacs', ana_zones: 'Remplissage par zone', ana_hours: 'Heures de pointe, points de remplissage par heure',
    rk_fast: 'Se remplissent le plus vite', rk_slow: 'Se remplissent le plus lentement', rk_rel: 'Les plus fiables', pph: 'pts/h',
    al_anoms: 'Anomalies actives', al_reps: 'Signalements citoyens', al_none: 'Rien à signaler.',
    imp_saved_km: 'km évités', imp_fuel: 'litres de carburant', imp_co2: 'kg de CO₂ évités', imp_fcfa: 'FCFA économisés', imp_year: 'Projection sur un an, une tournée par jour', imp_assump: 'Hypothèses: {f} L/100 km, {p} FCFA le litre, {c} kg de CO₂ par litre. Modifiables dans config.py.',
    ex_bins: 'État des bacs (CSV)', ex_read: 'Mesures des dernières 24 h (CSV)', ex_pdf: 'Rapport de situation (PDF)',
    pr_title: 'Présentation', pr_exit: 'Quitter', pr_pause: 'Pause', pr_next: 'Suivant', pr_prev: 'Précédent',
    pr1_t: 'Le problème', pr1_x: 'Lomé produit des tonnes de déchets chaque jour. Les camions passent selon un calendrier fixe, que les bacs soient pleins ou vides.',
    pr2_t: 'Le capteur', pr2_x: 'Un ESP32 et un sonar ultrason, fixés sous le couvercle, mesurent la distance jusqu’aux déchets.',
    pr3_t: 'Le message', pr3_x: 'Chaque mesure part en MQTT, un protocole léger fait pour les objets sur batterie. Les points lumineux sont des messages en route.',
    pr4_t: 'Python', pr4_x: 'Le serveur vérifie le message, filtre les valeurs folles, convertit la distance en remplissage et garde l’historique.',
    pr5_t: 'La prévision', pr5_x: 'Un modèle apprend le rythme de chaque heure de la journée et annonce quand le bac sera plein.',
    pr6_t: 'Les anomalies', pr6_x: 'Capteur bloqué, batterie faible, vidange sans camion: le système les détecte et alerte.',
    pr7_t: 'La tournée', pr7_x: 'Les camions ne vont qu’aux bacs utiles, par les rues, avec priorité aux hôpitaux et respect des horaires.',
    pr8_t: 'Le gain', pr8_x: 'Moins de kilomètres, moins de carburant, moins de CO₂, et des rues plus propres.',
    pr9_t: 'La ville au service du citoyen', pr9_x: 'Les habitants signalent aussi un bac plein depuis leur téléphone. Merci de votre attention.',
  },
  en: {
    live_connecting: 'Connecting', live_demo: 'Demo mode', live_on: 'Live', live_off: 'Broker offline', live_down: 'Server unreachable', live_replay: 'Replay',
    chain_sensor: 'Sensor', chain_map: 'Map',
    menu_view: 'Display', sw_labels: 'Labels', sw_orbit: 'Orbit', sw_tilt: 'Top view', sw_heat: 'Heat', sw_sound: 'Sound', sw_notif: 'Notifications', sw_theme: 'Day', btn_analysis: 'Analysis', btn_present: 'Presentation', btn_install: 'Install the app', btn_report: 'Citizen page',
    k_collect: 'bins to collect', k_avg: 'average fill', k_live: 'active sensors out of',
    planner_thr: 'Collection threshold', planner_start: 'Departure time', planner_trucks: 'Trucks', planner_roads: 'Follow streets', btn_plan: 'Propose a round', btn_dispatch: 'Dispatch trucks', al_collect: '{name} reached {p} %: collect', fleet_title: 'Trucks on the road', fleet_none: 'No truck on the road. When a bin reaches the threshold, propose a round, then dispatch the trucks.', st_to_stop: 'Heading to {name}', st_service: 'Collecting at {name}', st_to_dump: 'Heading to the landfill', st_dump: 'Unloading at the landfill', st_return: 'Returning to the depot', st_done: 'Round finished', tr_emptied: '{truck} emptied {name}', tr_dumped: '{truck} dropped {l} L at the landfill', landfill: 'Landfill', busy: 'All trucks are already on a round.', btn_plan_busy: 'Computing streets…', btn_clear: 'Clear',
    wi_bins: 'bins', wi_km: 'km', wi_cost: 'FCFA of fuel', wi_co2: 'kg of CO₂ avoided',
    gain_txt: 'less distance than a fixed round of {km} (estimate)', stops: 'stops', pass: 'run', depart: 'departs', off_window: 'outside time window', none_above: 'No bin above {n} %.', roads_fallback: 'Straight lines shown, routing service unreachable.',
    list_title: 'Network bins', no_meas: 'No reading received', offline_ago: 'Offline, {ago}', full_in_lt1: 'Full in under an hour', full_in: 'Full in about {h} h', l_of: '{l} L of {v} L', no_sat: 'No saturation expected',
    ago_s: '{n} s ago', ago_m: '{n} min ago',
    st_critique: 'Critical', st_a_collecter: 'To collect', st_a_surveiller: 'Watch', st_normal: 'Normal', st_hors_ligne: 'Offline', st_inconnu: 'No reading',
    i_content: 'Content', i_battery: 'Battery', i_last: 'Last reading', i_model: 'Model', model_saisonnier: 'Seasonal', model_lineaire: 'Linear',
    feed_title: 'Messages received', c_lat: 'Lat', c_lon: 'Lon', c_zoom: 'Zoom', c_pitch: 'Pitch', c_bearing: 'Bearing',
    rp_live: 'Back to live', rp_ago: '{h} h ago', rp_now: 'now', rp_play: 'Play', rp_pause: 'Pause',
    al_critical: '{name} is critical ({p} %)', al_flood: '{name}: overflow risk ({p} %)', al_anomaly: '{name}: {type}', al_report: 'Citizen report: {name}',
    an_bloque: 'sensor stuck', an_batterie: 'low battery', an_vidange: 'emptied without a truck',
    rk_plein: 'Bin full', rk_debordement: 'Overflowing', rk_depot_sauvage: 'Illegal dumping', rk_autre: 'Other',
    ana_title: 'Network analysis', tab_over: 'Overview', tab_rank: 'Ranking', tab_alerts: 'Alerts', tab_impact: 'Impact', tab_export: 'Export',
    ana_lines: 'Fill level of every bin', ana_zones: 'Fill level by zone', ana_hours: 'Peak hours, fill points per hour',
    rk_fast: 'Fastest to fill', rk_slow: 'Slowest to fill', rk_rel: 'Most reliable', pph: 'pts/h',
    al_anoms: 'Active anomalies', al_reps: 'Citizen reports', al_none: 'Nothing to report.',
    imp_saved_km: 'km avoided', imp_fuel: 'litres of fuel', imp_co2: 'kg of CO₂ avoided', imp_fcfa: 'FCFA saved', imp_year: 'One-year projection, one round per day', imp_assump: 'Assumptions: {f} L/100 km, {p} FCFA per litre, {c} kg of CO₂ per litre. Editable in config.py.',
    ex_bins: 'Bin status (CSV)', ex_read: 'Readings of the last 24 h (CSV)', ex_pdf: 'Situation report (PDF)',
    pr_title: 'Presentation', pr_exit: 'Exit', pr_pause: 'Pause', pr_next: 'Next', pr_prev: 'Previous',
    pr1_t: 'The problem', pr1_x: 'Lomé produces tons of waste every day. Trucks follow a fixed schedule, whether bins are full or empty.',
    pr2_t: 'The sensor', pr2_x: 'An ESP32 and an ultrasonic sonar, fixed under the lid, measure the distance to the waste.',
    pr3_t: 'The message', pr3_x: 'Each reading travels over MQTT, a light protocol built for battery-powered devices. The glowing dots are messages in flight.',
    pr4_t: 'Python', pr4_x: 'The server checks the message, filters wild values, converts distance to fill level and keeps the history.',
    pr5_t: 'The forecast', pr5_x: 'A model learns the rhythm of each hour of the day and announces when the bin will be full.',
    pr6_t: 'Anomalies', pr6_x: 'Stuck sensor, low battery, emptied without a truck: the system detects them and raises an alert.',
    pr7_t: 'The round', pr7_x: 'Trucks only visit useful bins, along real streets, hospitals first, within time windows.',
    pr8_t: 'The gain', pr8_x: 'Fewer kilometres, less fuel, less CO₂, cleaner streets.',
    pr9_t: 'A city that serves its citizens', pr9_x: 'Residents can also report a full bin from their phone. Thank you for your attention.',
  },
};
/* Éwé: traduction à compléter par un locuteur (voir docs/traduction-ewe.csv). Les clés absentes retombent sur le français. */
I18N.ee = {};
let LANG = 'fr';
try { LANG = localStorage.getItem('lang') || ((navigator.language || 'fr').slice(0, 2) === 'en' ? 'en' : 'fr'); } catch { /* stockage indisponible */ }
const t = (k, p) => {
  let s = (I18N[LANG] && I18N[LANG][k]) || I18N.fr[k] || k;
  if (p) for (const [a, b] of Object.entries(p)) s = s.replace(`{${a}}`, b);
  return s;
};
function applyI18n() {
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-i]').forEach((el) => { el.textContent = t(el.dataset.i); });
  document.querySelectorAll('[data-a]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.a)); el.title = t(el.dataset.a); });
}

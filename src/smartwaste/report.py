"""Rapport PDF de situation."""
from __future__ import annotations

from datetime import datetime, timezone

from fpdf import FPDF

STATUS = {"critique": "Critique", "a_collecter": "A collecter", "a_surveiller": "A surveiller", "normal": "Normal",
          "hors_ligne": "Hors ligne", "inconnu": "Aucune mesure"}
COLORS = {"critique": (229, 56, 59), "a_collecter": (240, 112, 26), "a_surveiller": (214, 160, 10),
          "normal": (30, 160, 120), "hors_ligne": (138, 151, 168), "inconnu": (150, 160, 170)}
ANOM = {"bloque": "Capteur bloque", "batterie": "Batterie faible", "vidange": "Vidange sans camion"}


def _t(s) -> str:
    s = str(s)
    for a, b in (("’", "'"), ("–", "-"), ("—", "-"), ("·", "-"), ("→", "->"), ("\u202f", " "), ("\u00a0", " ")):
        s = s.replace(a, b)
    return s.encode("latin-1", "replace").decode("latin-1")


class Doc(FPDF):
    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(120, 130, 140)
        self.cell(0, 6, _t(f"Kòkòlita - page {self.page_no()}"), align="C")


def _line(pdf: Doc, txt: str, size=10, bold=False, color=(30, 40, 52), h=6) -> None:
    pdf.set_font("Helvetica", "B" if bold else "", size)
    pdf.set_text_color(*color)
    pdf.cell(0, h, _t(txt), new_x="LMARGIN", new_y="NEXT")


def build_pdf(snapshot: list[dict], plan: dict, analytics: dict, threshold: float) -> bytes:
    pdf = Doc(format="A4")
    pdf.set_auto_page_break(True, 16)
    pdf.add_page()
    pdf.set_fill_color(8, 15, 21)
    pdf.rect(0, 0, 210, 36, "F")
    pdf.set_xy(14, 11)
    pdf.set_font("Helvetica", "B", 22)
    pdf.set_text_color(255, 255, 255)
    pdf.cell(0, 10, "Kòkòlita")
    pdf.set_xy(14, 22)
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(143, 161, 174)
    pdf.cell(0, 6, _t(f"Rapport de collecte, Lome - {datetime.now(timezone.utc).strftime('%d/%m/%Y %H:%M')} UTC"))
    pdf.set_y(44)

    known = [b for b in snapshot if b["fill_pct"] is not None]
    avg = round(sum(b["fill_pct"] for b in known) / len(known)) if known else 0
    crit = sum(b["status"] in ("critique", "a_collecter") for b in snapshot)
    imp = plan["impact"]
    _line(pdf, "Situation du reseau", 13, True)
    _line(pdf, f"{len(snapshot)} bacs, {len(known)} avec mesure, remplissage moyen {avg} %, {crit} a collecter (seuil {threshold:.0f} %).")
    _line(pdf, f"{len(analytics['anomalies'])} anomalie(s) active(s), {len(analytics['reports'])} signalement(s) citoyen(s) recent(s).")
    pdf.ln(3)

    _line(pdf, "Etat des bacs", 13, True)
    pdf.set_font("Helvetica", "B", 9)
    pdf.set_fill_color(235, 240, 244)
    pdf.set_text_color(60, 72, 84)
    for w, h in ((58, "Bac"), (22, "Zone"), (22, "Remplissage"), (40, "Etat"), (48, "Prevision")):
        pdf.cell(w, 7, _t(h), fill=True)
    pdf.ln(7)
    for b in sorted(snapshot, key=lambda x: -(x["fill_pct"] or -1)):
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(30, 40, 52)
        pdf.cell(58, 6.5, _t(b["name"]))
        pdf.cell(22, 6.5, _t(b["zone"]))
        pdf.cell(22, 6.5, "-" if b["fill_pct"] is None else f"{b['fill_pct']:.0f} %")
        r, g, bl = COLORS[b["status"]]
        pdf.set_text_color(r, g, bl)
        pdf.cell(40, 6.5, STATUS[b["status"]])
        pdf.set_text_color(30, 40, 52)
        pdf.cell(48, 6.5, "-" if b["eta_h"] is None else f"pleine dans {b['eta_h']:.0f} h", new_x="LMARGIN", new_y="NEXT")
        if b["fill_pct"] is not None:
            y = pdf.get_y()
            pdf.set_fill_color(228, 233, 238)
            pdf.rect(14, y - 0.4, 182, 1.2, "F")
            pdf.set_fill_color(r, g, bl)
            pdf.rect(14, y - 0.4, 1.82 * b["fill_pct"], 1.2, "F")
            pdf.ln(1.6)
    pdf.ln(3)

    _line(pdf, "Tournees proposees", 13, True)
    _line(pdf, f"{plan['bins_collected']} bacs, {plan['total_km']} km, {plan['fuel_l']} L de carburant, {plan['cost_fcfa']:,} FCFA.".replace(",", " "))
    for t in plan["trips"]:
        _line(pdf, f"{t['truck_name']} (passage {t['trip_no']}), depart {t['start']}: " + ", ".join(s["name"] for s in t["stops"]) +
              f" - {t['distance_km']} km, {t['load_l']} L", 9)
    pdf.ln(3)

    _line(pdf, "Impact estime par rapport a une tournee fixe", 13, True)
    _line(pdf, f"{imp['saved_km']} km evites, {imp['fuel_saved_l']} L de carburant, {imp['co2_saved_kg']} kg de CO2, {imp['saved_fcfa']:,} FCFA par tournee.".replace(",", " "))
    _line(pdf, f"Projection sur un an, une tournee par jour: {imp['annual_saved_fcfa']:,} FCFA et {imp['annual_co2_kg']:,} kg de CO2.".replace(",", " "), 9, color=(90, 102, 115))
    pdf.ln(3)

    if analytics["anomalies"]:
        _line(pdf, "Anomalies actives", 13, True)
        for a in analytics["anomalies"]:
            _line(pdf, f"{a['name']}: {ANOM.get(a['type'], a['type'])}", 9)
    return bytes(pdf.output())

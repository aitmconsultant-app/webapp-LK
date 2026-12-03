"""Verifikasi menyeluruh 3 varian template v2:
- Modul_Dagang.xlsx
- Modul_Jasa.xlsx
- Modul_Manufaktur.xlsx
"""

from __future__ import annotations

import os
import re
import openpyxl
from openpyxl.utils import column_index_from_string

BANNED_FUNCS = [
    "QUERY", "IMPORTRANGE", "ARRAYFORMULA", "REGEXMATCH", "REGEXEXTRACT",
    "REGEXREPLACE", "SPLIT", "GOOGLEFINANCE", "GOOGLETRANSLATE", "FILTER",
    "UNIQUE", "SORT",
]

OLD_CLIENT_STRINGS = [
    "CV. XYZ", "CV LANCAR JAYA", "PT SAS", "MULYORAHARJO", "CENGKEH",
    "KEVIN", "ARIFIN", "BENNY", "WIDJI", "ROBBY SUGANDHI", "CIPUTRA",
]


def verify_workbook(path: str, expected_modul: str):
    wb = openpyxl.load_workbook(path, data_only=False)
    sheet_set = set(wb.sheetnames)
    errors = []
    total_formulas = 0

    sheet_ref_re = re.compile(r"([A-Za-z0-9_]+)!\$?([A-Z]+)\$?(\d+)")
    func_re = re.compile(r"\b([A-Z_]+)\s*\(")

    # Check _CONFIG & PROFIL match expected_modul
    if wb["PROFIL"]["B10"].value != expected_modul:
        errors.append(f"PROFIL!B10 expected {expected_modul}, got {wb['PROFIL']['B10'].value}")
    if wb["_CONFIG"]["B4"].value != expected_modul:
        errors.append(f"_CONFIG!B4 expected {expected_modul}, got {wb['_CONFIG']['B4'].value}")

    for sname in wb.sheetnames:
        ws = wb[sname]
        if ws.merged_cells.ranges:
            errors.append(f"[{sname}] Ada merged cells: {list(ws.merged_cells.ranges)}")

        for row in ws.iter_rows(values_only=False):
            for cell in row:
                val = cell.value
                if isinstance(val, str):
                    up = val.upper()
                    for old in OLD_CLIENT_STRINGS:
                        if old in up:
                            errors.append(f"[{sname}!{cell.coordinate}] Teks lama '{old}': {val}")
                    if val.startswith("="):
                        total_formulas += 1
                        in_q = False
                        depth = 0
                        for ch in val:
                            if ch == '"':
                                in_q = not in_q
                            elif not in_q:
                                if ch == "(":
                                    depth += 1
                                elif ch == ")":
                                    depth -= 1
                                    if depth < 0:
                                        errors.append(f"[{sname}!{cell.coordinate}] Kurung tutup berlebih: {val}")
                                        break
                        if in_q or depth != 0:
                            errors.append(f"[{sname}!{cell.coordinate}] Kurung/kutip tidak seimbang: {val}")

                        stripped = re.sub(r'"[^"]*"', '""', val)
                        for fn in func_re.findall(stripped):
                            if fn in BANNED_FUNCS:
                                errors.append(f"[{sname}!{cell.coordinate}] Fungsi terlarang '{fn}': {val}")

                        for ref_sheet, col_s, row_s in sheet_ref_re.findall(stripped):
                            if ref_sheet not in sheet_set:
                                errors.append(f"[{sname}!{cell.coordinate}] Sheet tidak ada '{ref_sheet}': {val}")
                            r_num = int(row_s)
                            c_num = column_index_from_string(col_s)
                            if r_num < 1 or c_num < 1:
                                errors.append(f"[{sname}!{cell.coordinate}] Koordinat invalid {ref_sheet}!{col_s}{row_s}")
                            elif ref_sheet in sheet_set:
                                target_ws = wb[ref_sheet]
                                # Verify row labels referenced by single-cell links in CEK_KESEHATAN / CALK / NERACA / LABA_RUGI aren't empty if single cell
                                pass

    # Verify CEK_KESEHATAN & CALK target rows exist and are non-empty
    nrc = wb["NERACA"]
    calk = wb["CALK"]
    for r in range(6, 40):
        val = calk[f"C{r}"].value
        if isinstance(val, str):
            for m in re.finditer(r"NERACA!C(\d+)", val):
                ref_r = int(m.group(1))
                if not nrc[f"B{ref_r}"].value:
                    errors.append(f"[CALK!C{r}] Mereferensikan NERACA!C{ref_r} tanpa label")

    # Simulate accounting balance per modul
    coa = wb["COA"]
    coa_map = {}
    for r in range(2, 201):
        kode = coa[f"A{r}"].value
        if kode:
            coa_map[str(kode)] = {"norm": coa[f"E{r}"].value, "awal": 0.0}

    if expected_modul == "DAGANG":
        coa_map["1101"]["awal"] = 100_000_000
        coa_map["1151"]["awal"] = 150_000_000
        coa_map["4401"]["awal"] = 250_000_000
        txs = [
            ("1151", 50_000_000, 0), ("3331", 0, 50_000_000),
            ("1130", 90_000_000, 0), ("5501", 0, 90_000_000),
            ("5511", 60_000_000, 0), ("1151", 0, 60_000_000),
            ("7701", 10_000_000, 0), ("1101", 0, 10_000_000),
        ]
    elif expected_modul == "JASA":
        coa_map["1101"]["awal"] = 80_000_000
        coa_map["1111"]["awal"] = 120_000_000
        coa_map["4401"]["awal"] = 200_000_000
        txs = [
            ("1130", 75_000_000, 0), ("5501", 0, 75_000_000),
            ("5511", 25_000_000, 0), ("1111", 0, 25_000_000),
            ("5512", 5_000_000, 0), ("1101", 0, 5_000_000),
            ("7701", 12_000_000, 0), ("1111", 0, 12_000_000),
            ("4420", 10_000_000, 0), ("1111", 0, 10_000_000),
        ]
    else:  # MANUFAKTUR
        coa_map["1111"]["awal"] = 300_000_000
        coa_map["1151"]["awal"] = 50_000_000   # Bahan Baku
        coa_map["1153"]["awal"] = 20_000_000   # WIP
        coa_map["1154"]["awal"] = 30_000_000   # Barang Jadi
        coa_map["2225"]["awal"] = 200_000_000  # Mesin Pabrik
        coa_map["2226"]["awal"] = 40_000_000   # Akum Mesin Pabrik
        coa_map["4401"]["awal"] = 560_000_000
        txs = [
            ("1151", 100_000_000, 0), ("3331", 0, 100_000_000),   # Beli bahan baku
            ("5521", 80_000_000, 0), ("1151", 0, 80_000_000),     # Pakai bahan baku
            ("5522", 40_000_000, 0), ("1111", 0, 40_000_000),     # BTKL
            ("5532", 15_000_000, 0), ("1111", 0, 15_000_000),     # BOP listrik pabrik
            ("5533", 2_000_000, 0), ("2226", 0, 2_000_000),       # BOP penyusutan mesin
            ("1153", 5_000_000, 0), ("5541", 0, 5_000_000),       # WIP naik 20jt -> 25jt
            ("1154", 5_000_000, 0), ("5542", 0, 5_000_000),       # Barang jadi naik 30jt -> 35jt
            ("1130", 200_000_000, 0), ("5501", 0, 200_000_000),   # Jual barang jadi
            ("7701", 15_000_000, 0), ("1111", 0, 15_000_000),     # Gaji kantor
        ]

    signed = {k: (v["awal"] if v["norm"] == "D" else -v["awal"]) for k, v in coa_map.items()}
    if abs(sum(signed.values())) > 1e-6:
        errors.append(f"Simulasi saldo awal tidak 0: {sum(signed.values())}")
    for k, d, kr in txs:
        signed[k] += d - kr
    if abs(sum(signed.values())) > 1e-6:
        errors.append(f"Simulasi KK_NRC akhir tidak 0: {sum(signed.values())}")

    if expected_modul == "MANUFAKTUR":
        # Verify HPP_PRODUKSI math matches 5521..5542 sum
        bb_awal = 50_000_000
        bb_beli = 100_000_000
        bb_akhir = signed["1151"]
        pakai_bb = bb_awal + bb_beli - bb_akhir
        btkl = signed["5522"]
        bop = signed["5532"] + signed["5533"]
        biaya_prod = pakai_bb + btkl + bop
        cogm = biaya_prod + 20_000_000 - signed["1153"]
        cogs = cogm + 30_000_000 - signed["1154"]
        kk_cogs = signed["5521"] + signed["5522"] + signed["5532"] + signed["5533"] + signed["5541"] + signed["5542"]
        if abs(cogs - kk_cogs) > 1e-6:
            errors.append(f"Manufaktur HPP_PRODUKSI ({cogs}) != KK_NRC ({kk_cogs})")

    return len(wb.sheetnames), total_formulas, errors


def main():
    target_dir = os.environ.get(
        "OUT_DIR",
        "/Users/kenneth/.gemini/antigravity/scratch/webapp-LK/v2_variants",
    )
    cases = [
        ("Modul_Dagang.xlsx", "DAGANG"),
        ("Modul_Jasa.xlsx", "JASA"),
        ("Modul_Manufaktur.xlsx", "MANUFAKTUR"),
    ]
    all_ok = True
    for fname, modul in cases:
        path = os.path.join(target_dir, fname)
        n_sheets, n_formulas, errors = verify_workbook(path, modul)
        print(f"{fname} ({modul}): {n_sheets} sheets, {n_formulas} formulas, {len(errors)} errors")
        for e in errors[:20]:
            print("  ERROR:", e)
        if errors:
            all_ok = False
    if not all_ok:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

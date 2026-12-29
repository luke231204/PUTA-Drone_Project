#!/usr/bin/env python3
"""Generate modern landscape Word (.docx) and Excel (.xlsx) PUTA permit reports."""
import json
import sys
from datetime import datetime

INK = '0F172A'
COBALT = '2554D9'
SLATE_600 = '475569'
SLATE_200 = 'E2E8F0'
ROW_ALT = 'F8FAFC'
WHITE = 'FFFFFF'
GREEN_BG = 'DCFCE7'
GREEN_TXT = '166534'
AMBER_BG = 'FEF3C7'
AMBER_TXT = '92400E'
MUTED_BG = 'F1F5F9'
MUTED_TXT = '475569'


def set_cell_shading(cell, fill_hex):
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=60, bottom=60, left=80, right=80):
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = parse_xml(
        f'<w:tcMar {nsdecls("w")}>'
        f'<w:top w:w="{top}" w:type="dxa"/>'
        f'<w:bottom w:w="{bottom}" w:type="dxa"/>'
        f'<w:left w:w="{left}" w:type="dxa"/>'
        f'<w:right w:w="{right}" w:type="dxa"/>'
        f'</w:tcMar>'
    )
    tcPr.append(tcMar)


def set_table_borders(table, color_hex='CBD5E1', sz='4'):
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="{sz}" w:space="0" w:color="{color_hex}"/>'
        f'<w:bottom w:val="single" w:sz="{sz}" w:space="0" w:color="{color_hex}"/>'
        f'<w:left w:val="none"/>'
        f'<w:right w:val="none"/>'
        f'<w:insideH w:val="single" w:sz="{sz}" w:space="0" w:color="{color_hex}"/>'
        f'<w:insideV w:val="none"/>'
        f'</w:tblBorders>'
    )
    tblPr.append(borders)


def mark_repeat_header(row):
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls
    row._tr.get_or_add_trPr().append(parse_xml(f'<w:tblHeader {nsdecls("w")}/>'))


def build_docx(data, output_path):
    from docx import Document
    from docx.enum.section import WD_ORIENT
    from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Inches, Pt, RGBColor

    rows = data.get('rows', [])
    summary = data.get('summary', {})
    generated = summary.get('generated_at') or datetime.now().strftime('%d %B %Y %H:%M WIB')

    doc = Document()
    section = doc.sections[0]
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width = Inches(11.69)   # A4 landscape
    section.page_height = Inches(8.27)
    section.left_margin = Inches(0.45)
    section.right_margin = Inches(0.45)
    section.top_margin = Inches(0.45)
    section.bottom_margin = Inches(0.45)

    # Normal style font
    normal = doc.styles['Normal']
    normal.font.name = 'Segoe UI'
    normal.font.size = Pt(8)

    # Top Ink Header Banner
    banner = doc.add_table(rows=1, cols=2)
    banner.alignment = WD_TABLE_ALIGNMENT.CENTER
    banner.autofit = False
    banner.columns[0].width = Inches(7.8)
    banner.columns[1].width = Inches(3.0)

    c0, c1 = banner.rows[0].cells
    set_cell_shading(c0, INK)
    set_cell_shading(c1, COBALT)
    set_cell_margins(c0, top=140, bottom=140, left=180, right=140)
    set_cell_margins(c1, top=140, bottom=140, left=140, right=180)
    c0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    c1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER

    p0 = c0.paragraphs[0]
    p0.paragraph_format.space_after = Pt(2)
    r_kicker = p0.add_run('KEMENTERIAN PERHUBUNGAN  /  DITJEN PERHUBUNGAN UDARA\n')
    r_kicker.font.size = Pt(7.5)
    r_kicker.font.bold = True
    r_kicker.font.color.rgb = RGBColor(0x94, 0xA3, 0xB8)
    r_title = p0.add_run('LAPORAN REKAPITULASI PERIZINAN OPERASI PUTA')
    r_title.font.size = Pt(14)
    r_title.font.bold = True
    r_title.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    p0_sub = c0.add_paragraph()
    p0_sub.paragraph_format.space_before = Pt(2)
    p0_sub.paragraph_format.space_after = Pt(0)
    r_sub = p0_sub.add_run('Kantor Otoritas Bandar Udara Wilayah VI - Padang')
    r_sub.font.size = Pt(9)
    r_sub.font.color.rgb = RGBColor(0xE2, 0xE8, 0xF0)

    p1 = c1.paragraphs[0]
    p1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p1.paragraph_format.space_after = Pt(0)
    r_date_lbl = p1.add_run('TANGGAL CETAK\n')
    r_date_lbl.font.size = Pt(7)
    r_date_lbl.font.bold = True
    r_date_lbl.font.color.rgb = RGBColor(0xDB, 0xEA, 0xFE)
    r_date = p1.add_run(generated)
    r_date.font.size = Pt(9.5)
    r_date.font.bold = True
    r_date.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    # Spacer
    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(4)
    sp.paragraph_format.space_after = Pt(4)

    # KPI Summary Strip
    kpis = [
        ('TOTAL IZIN', str(summary.get('total', len(rows))), INK),
        ('AKTIF', str(summary.get('active', 0)), GREEN_TXT),
        ('PENDING', str(summary.get('pending', 0)), AMBER_TXT),
        ('SELESAI', str(summary.get('expired', 0)), SLATE_600),
        ('DENGAN POLIGON', str(summary.get('with_polygon', 0)), COBALT),
    ]
    kpi_tbl = doc.add_table(rows=1, cols=len(kpis))
    kpi_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    kpi_tbl.autofit = False
    set_table_borders(kpi_tbl, color_hex='0F172A', sz='8')
    kw = 10.79 / len(kpis)
    for i, (label, val, hex_col) in enumerate(kpis):
        cell = kpi_tbl.rows[0].cells[i]
        cell.width = Inches(kw)
        set_cell_shading(cell, ROW_ALT)
        set_cell_margins(cell, top=80, bottom=80, left=100, right=100)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        rl = p.add_run(f'{label}\n')
        rl.font.size = Pt(6.8)
        rl.font.bold = True
        rl.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
        rv = p.add_run(val)
        rv.font.size = Pt(14)
        rv.font.bold = True
        rv.font.color.rgb = RGBColor.from_string(hex_col)

    sp2 = doc.add_paragraph()
    sp2.paragraph_format.space_before = Pt(4)
    sp2.paragraph_format.space_after = Pt(4)

    # Main Permits Table
    headers = ['No', 'No. Izin (Permit ID)', 'Operator', 'Lokasi', 'Provinsi', 'Periode', 'Ceiling', 'Status', 'Poligon', 'Pilot / Registrasi']
    widths = [0.35, 1.55, 1.45, 1.25, 0.95, 1.15, 0.65, 0.68, 0.56, 2.20]

    tbl = doc.add_table(rows=1, cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    set_table_borders(tbl, color_hex='CBD5E1', sz='4')

    hdr_row = tbl.rows[0]
    mark_repeat_header(hdr_row)
    for i, h in enumerate(headers):
        cell = hdr_row.cells[i]
        cell.width = Inches(widths[i])
        set_cell_shading(cell, INK)
        set_cell_margins(cell, top=75, bottom=75, left=65, right=65)
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(h)
        r.font.size = Pt(7.2)
        r.font.bold = True
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    for idx, row_data in enumerate(rows, start=1):
        row = tbl.add_row()
        bg = WHITE if idx % 2 == 1 else ROW_ALT
        status = str(row_data.get('status') or 'EXPIRED').upper()
        alt = row_data.get('max_altitude_ft')
        alt_txt = f'{alt} ft' if alt not in (None, '', 0, 'No data') else 'No data'
        pilots = row_data.get('pilots') or '-'
        regs = row_data.get('puta_registry') or '-'
        crew_txt = f'Pilot: {pilots}\nReg: {regs}'
        period_txt = f"{row_data.get('date_start') or '-'}\ns/d {row_data.get('date_end') or '-'}"
        vals = [
            str(idx),
            str(row_data.get('permit_id') or '-'),
            str(row_data.get('operator_name') or '-'),
            str(row_data.get('location') or '-'),
            str(row_data.get('province') or '-'),
            period_txt,
            alt_txt,
            status,
            'Ya' if row_data.get('has_polygon') else 'Tidak',
            crew_txt,
        ]
        for i, v in enumerate(vals):
            cell = row.cells[i]
            cell.width = Inches(widths[i])
            if i == 7:
                if status == 'ACTIVE':
                    set_cell_shading(cell, GREEN_BG)
                    col = GREEN_TXT
                elif status == 'PENDING':
                    set_cell_shading(cell, AMBER_BG)
                    col = AMBER_TXT
                else:
                    set_cell_shading(cell, MUTED_BG)
                    col = MUTED_TXT
            else:
                set_cell_shading(cell, bg)
                col = INK if i in (1, 2) else ('64748B' if (i == 6 and v == 'No data') else '334155')
            set_cell_margins(cell, top=55, bottom=55, left=60, right=60)
            cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.12
            if i == 7:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = p.add_run(v)
            r.font.size = Pt(6.8 if i in (1, 9) else 7)
            r.font.bold = (i in (2, 7))
            r.font.color.rgb = RGBColor.from_string(col)

    doc.save(output_path)


def build_xlsx(data, output_path):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    rows = data.get('rows', [])
    summary = data.get('summary', {})
    generated = summary.get('generated_at') or datetime.now().strftime('%d %B %Y %H:%M WIB')

    wb = Workbook()
    ws = wb.active
    ws.title = 'Rekap Izin PUTA'
    ws.views.sheetView[0].showGridLines = True

    headers = [
        'No', 'Permit ID', 'Operator', 'Lokasi', 'Provinsi', 'Tahun',
        'Tanggal Mulai', 'Tanggal Selesai', 'Ceiling (ft)', 'Status',
        'Poligon Resmi', 'Referensi NOTAM', 'Pilot RPC', 'Registrasi PUTA'
    ]
    last_col = get_column_letter(len(headers))

    # Banner
    ws.merge_cells(f'A1:{last_col}1')
    ws['A1'] = 'LAPORAN REKAPITULASI PERIZINAN OPERASI PUTA — OBU WILAYAH VI PADANG'
    ws['A1'].font = Font(name='Segoe UI', size=13, bold=True, color=WHITE)
    ws['A1'].fill = PatternFill('solid', fgColor=INK)
    ws['A1'].alignment = Alignment(horizontal='left', vertical='center', indent=1)
    ws.row_dimensions[1].height = 28

    ws.merge_cells(f'A2:{last_col}2')
    ws['A2'] = f"Dicetak: {generated}   |   Total: {summary.get('total', len(rows))}   |   Aktif: {summary.get('active', 0)}   |   Pending: {summary.get('pending', 0)}   |   Selesai: {summary.get('expired', 0)}   |   Poligon: {summary.get('with_polygon', 0)}"
    ws['A2'].font = Font(name='Segoe UI', size=9, bold=True, color=WHITE)
    ws['A2'].fill = PatternFill('solid', fgColor=COBALT)
    ws['A2'].alignment = Alignment(horizontal='left', vertical='center', indent=1)
    ws.row_dimensions[2].height = 20

    ws.row_dimensions[3].height = 8

    # Header row
    thin = Side(border_style='thin', color='CBD5E1')
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    hdr_fill = PatternFill('solid', fgColor=INK)
    hdr_font = Font(name='Segoe UI', size=9, bold=True, color=WHITE)

    header_row = 4
    for col_idx, title in enumerate(headers, start=1):
        cell = ws.cell(row=header_row, column=col_idx, value=title)
        cell.fill = hdr_fill
        cell.font = hdr_font
        cell.alignment = Alignment(horizontal='center' if col_idx in (1, 6, 9, 10, 11) else 'left', vertical='center', wrap_text=True)
        cell.border = border
    ws.row_dimensions[header_row].height = 24

    for i, r in enumerate(rows, start=1):
        row_num = header_row + i
        fill = PatternFill('solid', fgColor=WHITE if i % 2 == 1 else ROW_ALT)
        status = str(r.get('status') or 'EXPIRED').upper()
        alt = r.get('max_altitude_ft')
        alt_val = alt if alt not in (None, '', 0, 'No data') else 'No data'
        vals = [
            i,
            r.get('permit_id') or '-',
            r.get('operator_name') or '-',
            r.get('location') or '-',
            r.get('province') or '-',
            r.get('year') or '',
            r.get('date_start') or '',
            r.get('date_end') or '',
            alt_val,
            status,
            'Ya' if r.get('has_polygon') else 'Tidak',
            r.get('notam_reference') or '-',
            r.get('pilots') or '-',
            r.get('puta_registry') or '-',
        ]
        for col_idx, v in enumerate(vals, start=1):
            cell = ws.cell(row=row_num, column=col_idx, value=v)
            cell.border = border
            cell.alignment = Alignment(
                horizontal='center' if col_idx in (1, 6, 9, 10, 11) else 'left',
                vertical='top',
                wrap_text=col_idx in (3, 4, 13, 14),
            )
            if col_idx == 10:
                if status == 'ACTIVE':
                    cell.fill = PatternFill('solid', fgColor=GREEN_BG)
                    cell.font = Font(name='Segoe UI', size=8.5, bold=True, color=GREEN_TXT)
                elif status == 'PENDING':
                    cell.fill = PatternFill('solid', fgColor=AMBER_BG)
                    cell.font = Font(name='Segoe UI', size=8.5, bold=True, color=AMBER_TXT)
                else:
                    cell.fill = PatternFill('solid', fgColor=MUTED_BG)
                    cell.font = Font(name='Segoe UI', size=8.5, bold=True, color=MUTED_TXT)
            elif col_idx == 9 and v == 'No data':
                cell.fill = fill
                cell.font = Font(name='Segoe UI', size=8.5, italic=True, color='64748B')
            else:
                cell.fill = fill
                cell.font = Font(name='Segoe UI', size=8.5, bold=(col_idx in (2, 3)), color=INK if col_idx in (2, 3) else '334155')

    # Column widths
    col_widths = [5, 28, 28, 26, 20, 8, 13, 13, 12, 11, 13, 18, 34, 28]
    for idx, w in enumerate(col_widths, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = w

    ws.freeze_panes = f'A{header_row + 1}'
    ws.auto_filter.ref = f'A{header_row}:{last_col}{header_row + len(rows)}'
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0

    wb.save(output_path)


def decode_png_data_url(data_url):
    import base64
    from io import BytesIO
    if not data_url or ',' not in data_url:
        return None
    raw = base64.b64decode(data_url.split(',', 1)[1])
    return BytesIO(raw)


def build_analytics_docx(data, output_path):
    from docx import Document
    from docx.enum.section import WD_ORIENT
    from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Inches, Pt, RGBColor

    s = data.get('summary', {})
    monthly = data.get('monthly', [])
    yearly = data.get('yearly', [])
    charts = data.get('charts', {})
    generated = s.get('generated_at') or datetime.now().strftime('%d %B %Y %H:%M WIB')
    sel_yr = s.get('selected_year') or '2026'

    doc = Document()
    section = doc.sections[0]
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width = Inches(11.69)
    section.page_height = Inches(8.27)
    section.left_margin = Inches(0.45)
    section.right_margin = Inches(0.45)
    section.top_margin = Inches(0.45)
    section.bottom_margin = Inches(0.45)
    doc.styles['Normal'].font.name = 'Segoe UI'
    doc.styles['Normal'].font.size = Pt(8)

    banner = doc.add_table(rows=1, cols=2)
    banner.alignment = WD_TABLE_ALIGNMENT.CENTER
    banner.autofit = False
    banner.columns[0].width = Inches(7.8)
    banner.columns[1].width = Inches(3.0)
    c0, c1 = banner.rows[0].cells
    set_cell_shading(c0, INK)
    set_cell_shading(c1, COBALT)
    set_cell_margins(c0, top=140, bottom=140, left=180, right=140)
    set_cell_margins(c1, top=140, bottom=140, left=140, right=180)
    p0 = c0.paragraphs[0]
    rk = p0.add_run('KEMENTERIAN PERHUBUNGAN  /  DITJEN PERHUBUNGAN UDARA\n')
    rk.font.size = Pt(7.5); rk.font.bold = True; rk.font.color.rgb = RGBColor(0x94, 0xA3, 0xB8)
    rt = p0.add_run('LAPORAN ANALYTICS & TREN PENGAWASAN PUTA')
    rt.font.size = Pt(14); rt.font.bold = True; rt.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    ps = c0.add_paragraph()
    rs = ps.add_run(f'Kantor Otoritas Bandar Udara Wilayah VI - Padang ({sel_yr})')
    rs.font.size = Pt(9); rs.font.color.rgb = RGBColor(0xE2, 0xE8, 0xF0)
    p1 = c1.paragraphs[0]
    p1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    rdl = p1.add_run('TANGGAL CETAK\n')
    rdl.font.size = Pt(7); rdl.font.bold = True; rdl.font.color.rgb = RGBColor(0xDB, 0xEA, 0xFE)
    rd = p1.add_run(generated)
    rd.font.size = Pt(9.5); rd.font.bold = True; rd.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    doc.add_paragraph()

    kpis = [
        ('TAHUN TERDATA', str(s.get('years_label', '3 Tahun')), INK),
        ('AKUMULASI IZIN', f"{s.get('total_permits', 0)} Dokumen", INK),
        ('OPERATOR UNIK', f"{s.get('unique_operators', 0)} Instansi", INK),
        ('RATA-RATA PILOT / IZIN', f"{s.get('avg_pilots', '0.0')} Pilot", COBALT),
    ]
    kt = doc.add_table(rows=1, cols=4)
    kt.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(kt, color_hex='0F172A', sz='8')
    for i, (lbl, val, col) in enumerate(kpis):
        cell = kt.rows[0].cells[i]
        set_cell_shading(cell, ROW_ALT)
        set_cell_margins(cell, top=80, bottom=80, left=100, right=100)
        p = cell.paragraphs[0]
        rl = p.add_run(f'{lbl}\n'); rl.font.size = Pt(6.8); rl.font.bold = True; rl.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
        rv = p.add_run(val); rv.font.size = Pt(12); rv.font.bold = True; rv.font.color.rgb = RGBColor.from_string(col)

    doc.add_paragraph()

    # Side-by-side charts
    ct = doc.add_table(rows=1, cols=2)
    ct.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(ct, color_hex='0F172A', sz='6')
    for i, (title, key) in enumerate([
        (f'Tren Bulanan Penerbitan Izin ({sel_yr})', 'monthly_png'),
        ('Tren Pertahun & Kepatuhan Geospasial (2024–2026)', 'yearly_png')
    ]):
        cell = ct.rows[0].cells[i]
        set_cell_margins(cell, top=90, bottom=90, left=100, right=100)
        p = cell.paragraphs[0]
        r = p.add_run(title + '\n'); r.font.size = Pt(8); r.font.bold = True; r.font.color.rgb = RGBColor.from_string(INK)
        buf = decode_png_data_url(charts.get(key))
        if buf:
            p_img = cell.add_paragraph()
            p_img.add_run().add_picture(buf, width=Inches(5.05))

    doc.add_paragraph()

    # Yearly breakdown table
    h_y = doc.add_paragraph()
    ry = h_y.add_run('REKAPITULASI TAHUNAN (2024–2026)')
    ry.font.size = Pt(9); ry.font.bold = True; ry.font.color.rgb = RGBColor.from_string(INK)
    yt = doc.add_table(rows=1, cols=7)
    yt.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(yt, color_hex='CBD5E1', sz='4')
    for i, h in enumerate(['Tahun', 'Total Izin', 'Aktif', 'Selesai', 'Poligon/NOTAM', '> 400 ft', 'Total Pilot RPC']):
        cell = yt.rows[0].cells[i]
        set_cell_shading(cell, INK)
        set_cell_margins(cell, top=70, bottom=70, left=70, right=70)
        p = cell.paragraphs[0]; r = p.add_run(h); r.font.size = Pt(7.5); r.font.bold = True; r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    for idx, y in enumerate(yearly):
        row = yt.add_row()
        bg = WHITE if idx % 2 == 0 else ROW_ALT
        vals = [f"Tahun {y.get('year')}", f"{y.get('total', 0)} Dokumen", str(y.get('active', 0)), str(y.get('expired', 0)), f"{y.get('with_polygon', 0)} ({y.get('polygon_pct', 0)}%)", str(y.get('high_alt', 0)), f"{y.get('pilots', 0)} Personel"]
        for i, v in enumerate(vals):
            cell = row.cells[i]; set_cell_shading(cell, bg); set_cell_margins(cell, top=60, bottom=60, left=70, right=70)
            p = cell.paragraphs[0]; r = p.add_run(v); r.font.size = Pt(7.5); r.font.bold = (i in (0, 1))

    doc.add_paragraph()

    # Monthly table
    h_m = doc.add_paragraph()
    rm = h_m.add_run(f'RINCIAN BULANAN ({sel_yr})')
    rm.font.size = Pt(9); rm.font.bold = True; rm.font.color.rgb = RGBColor.from_string(INK)
    mt = doc.add_table(rows=1, cols=4)
    mt.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(mt, color_hex='CBD5E1', sz='4')
    for i, h in enumerate(['Bulan', 'Total Izin', 'Terverifikasi Poligon/NOTAM', 'Rasio']):
        cell = mt.rows[0].cells[i]
        set_cell_shading(cell, INK)
        set_cell_margins(cell, top=65, bottom=65, left=70, right=70)
        p = cell.paragraphs[0]; r = p.add_run(h); r.font.size = Pt(7.5); r.font.bold = True; r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    for idx, m in enumerate(monthly):
        row = mt.add_row()
        bg = WHITE if idx % 2 == 0 else ROW_ALT
        vals = [str(m.get('month')), str(m.get('total', 0)), str(m.get('with_polygon', 0)), f"{m.get('pct', 0)}%"]
        for i, v in enumerate(vals):
            cell = row.cells[i]; set_cell_shading(cell, bg); set_cell_margins(cell, top=50, bottom=50, left=70, right=70)
            p = cell.paragraphs[0]; r = p.add_run(v); r.font.size = Pt(7.5); r.font.bold = (i == 0)

    doc.save(output_path)


def build_analytics_xlsx(data, output_path):
    from openpyxl import Workbook
    from openpyxl.drawing.image import Image as XLImage
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    s = data.get('summary', {})
    monthly = data.get('monthly', [])
    yearly = data.get('yearly', [])
    charts = data.get('charts', {})
    generated = s.get('generated_at') or datetime.now().strftime('%d %B %Y %H:%M WIB')
    sel_yr = s.get('selected_year') or '2026'

    thin = Side(border_style='thin', color='CBD5E1')
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    wb = Workbook()
    ws = wb.active
    ws.title = 'Ringkasan & Tahunan'
    ws.merge_cells('A1:G1')
    ws['A1'] = 'LAPORAN ANALYTICS & TREN PENGAWASAN PUTA — OBU WILAYAH VI PADANG'
    ws['A1'].font = Font(name='Segoe UI', size=13, bold=True, color=WHITE)
    ws['A1'].fill = PatternFill('solid', fgColor=INK)
    ws['A1'].alignment = Alignment(horizontal='left', vertical='center', indent=1)
    ws.row_dimensions[1].height = 28

    ws.merge_cells('A2:G2')
    ws['A2'] = f"Dicetak: {generated}   |   {s.get('years_label', '')}   |   Total: {s.get('total_permits', 0)} Dokumen   |   Operator Unik: {s.get('unique_operators', 0)}   |   Rata-rata: {s.get('avg_pilots', '0.0')} Pilot/Izin"
    ws['A2'].font = Font(name='Segoe UI', size=9, bold=True, color=WHITE)
    ws['A2'].fill = PatternFill('solid', fgColor=COBALT)
    ws['A2'].alignment = Alignment(horizontal='left', vertical='center', indent=1)
    ws.row_dimensions[2].height = 20

    headers_y = ['Tahun', 'Total Izin', 'Aktif', 'Selesai', 'Poligon/NOTAM', '> 400 ft', 'Total Pilot RPC']
    for c, h in enumerate(headers_y, start=1):
        cell = ws.cell(row=4, column=c, value=h)
        cell.fill = PatternFill('solid', fgColor=INK)
        cell.font = Font(name='Segoe UI', size=9, bold=True, color=WHITE)
        cell.alignment = Alignment(horizontal='center', vertical='center')
        cell.border = border
    for i, y in enumerate(yearly, start=1):
        vals = [f"Tahun {y.get('year')}", y.get('total', 0), y.get('active', 0), y.get('expired', 0), f"{y.get('with_polygon', 0)} ({y.get('polygon_pct', 0)}%)", y.get('high_alt', 0), y.get('pilots', 0)]
        for c, v in enumerate(vals, start=1):
            cell = ws.cell(row=4 + i, column=c, value=v)
            cell.border = border
            cell.fill = PatternFill('solid', fgColor=WHITE if i % 2 == 1 else ROW_ALT)
            cell.alignment = Alignment(horizontal='center', vertical='center')
            cell.font = Font(name='Segoe UI', size=9, bold=(c == 1))
    for c, w in enumerate([16, 13, 10, 10, 18, 12, 16], start=1):
        ws.column_dimensions[get_column_letter(c)].width = w

    y_buf = decode_png_data_url(charts.get('yearly_png'))
    if y_buf:
        img_y = XLImage(y_buf)
        img_y.width = 640
        img_y.height = 260
        ws.add_image(img_y, 'A9')

    ws2 = wb.create_sheet('Tren Bulanan')
    ws2.merge_cells('A1:D1')
    ws2['A1'] = f'TREN BULANAN PENERBITAN IZIN PUTA ({sel_yr})'
    ws2['A1'].font = Font(name='Segoe UI', size=12, bold=True, color=WHITE)
    ws2['A1'].fill = PatternFill('solid', fgColor=INK)
    ws2['A1'].alignment = Alignment(horizontal='left', vertical='center', indent=1)
    ws2.row_dimensions[1].height = 26
    for c, h in enumerate(['Bulan', 'Total Izin', 'Terverifikasi Poligon/NOTAM', 'Rasio'], start=1):
        cell = ws2.cell(row=3, column=c, value=h)
        cell.fill = PatternFill('solid', fgColor=INK)
        cell.font = Font(name='Segoe UI', size=9, bold=True, color=WHITE)
        cell.alignment = Alignment(horizontal='center', vertical='center')
        cell.border = border
    for i, m in enumerate(monthly, start=1):
        vals = [m.get('month'), m.get('total', 0), m.get('with_polygon', 0), f"{m.get('pct', 0)}%"]
        for c, v in enumerate(vals, start=1):
            cell = ws2.cell(row=3 + i, column=c, value=v)
            cell.border = border
            cell.fill = PatternFill('solid', fgColor=WHITE if i % 2 == 1 else ROW_ALT)
            cell.alignment = Alignment(horizontal='center', vertical='center')
            cell.font = Font(name='Segoe UI', size=9, bold=(c == 1))
    for c, w in enumerate([12, 13, 28, 12], start=1):
        ws2.column_dimensions[get_column_letter(c)].width = w

    m_buf = decode_png_data_url(charts.get('monthly_png'))
    if m_buf:
        img_m = XLImage(m_buf)
        img_m.width = 640
        img_m.height = 280
        ws2.add_image(img_m, 'F3')

    wb.save(output_path)


def main():
    if len(sys.argv) < 4:
        print(json.dumps({'success': False, 'error': 'Usage: export_reports.py <docx|xlsx|analytics_docx|analytics_xlsx> <input.json> <output_path>'}))
        sys.exit(1)
    fmt, in_path, out_path = sys.argv[1].lower(), sys.argv[2], sys.argv[3]
    try:
        with open(in_path, 'r', encoding='utf-8') as f:
            data = json.load(f)
        if fmt == 'docx':
            build_docx(data, out_path)
        elif fmt == 'xlsx':
            build_xlsx(data, out_path)
        elif fmt == 'analytics_docx':
            build_analytics_docx(data, out_path)
        elif fmt == 'analytics_xlsx':
            build_analytics_xlsx(data, out_path)
        else:
            raise ValueError(f'Unsupported format: {fmt}')
        print(json.dumps({'success': True, 'filePath': out_path}))
    except Exception as exc:
        print(json.dumps({'success': False, 'error': str(exc)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == '__main__':
    main()

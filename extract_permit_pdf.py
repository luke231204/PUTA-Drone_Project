#!/usr/bin/env python3
"""Extract structured fields from an official Indonesian DNP PUTA approval PDF."""
import json
import re
import sys

import pymupdf

ID_MONTHS = {
    'januari': 1, 'jan': 1, 'january': 1,
    'februari': 2, 'feb': 2, 'february': 2,
    'maret': 3, 'mar': 3, 'march': 3,
    'april': 4, 'apr': 4,
    'mei': 5, 'may': 5,
    'juni': 6, 'jun': 6, 'june': 6,
    'juli': 7, 'jul': 7, 'july': 7,
    'agustus': 8, 'agu': 8, 'agt': 8, 'aug': 8, 'august': 8,
    'september': 9, 'sep': 9, 'sept': 9,
    'oktober': 10, 'okt': 10, 'oct': 10, 'october': 10,
    'november': 11, 'nov': 11,
    'desember': 12, 'des': 12, 'dec': 12, 'december': 12,
}

DATE_RE = r'(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})'


def parse_id_date(day, month_str, year):
    m = ID_MONTHS.get(month_str.strip().lower())
    if not m:
        return None
    return f'{int(year):04d}-{m:02d}-{int(day):02d}'


def clean_inline(text):
    return re.sub(r'\s+', ' ', (text or '')).strip()


def extract_field_block(text, start_pattern, stop_patterns):
    m = re.search(start_pattern, text, re.IGNORECASE)
    if not m:
        return ''
    tail = text[m.end():]
    stop_pos = len(tail)
    for sp in stop_patterns:
        sm = re.search(sp, tail, re.IGNORECASE)
        if sm and sm.start() < stop_pos:
            stop_pos = sm.start()
    return clean_inline(tail[:stop_pos])


def parse_entries(block):
    """Split pilot/registration block keeping '(Exp. ...)' attached to each item."""
    if not block:
        return []
    # Remove trailing table row headers / page footers
    block = re.split(r'\n\s*(?:\d+\.\s*Dokumen|4\.\s*Dokumen|https?://|\d+/\d+/\d+,)', block, maxsplit=1)[0]
    joined = clean_inline(block)
    # Match entries ending with (Exp. ...)
    exp_items = re.findall(r'[A-Z0-9][A-Z0-9.\-/ ]*?\(Exp\.\s*[^)]+\)', joined, re.IGNORECASE)
    if exp_items:
        return [clean_inline(x) for x in exp_items]
    # Fallback: split by newline
    lines = [clean_inline(l) for l in block.splitlines()]
    return [l for l in lines if l and not re.match(r'^(ada|tidak ada|-)$', l, re.I)]


def extract_pdf(pdf_path):
    doc = pymupdf.open(pdf_path)
    pages = [page.get_text('text') or '' for page in doc]
    doc.close()
    full_text = '\n'.join(pages)

    if not full_text.strip():
        return {'success': True, 'fields': {}, 'warning': 'No selectable text found in PDF (scanned image?).'}

    fields = {}

    # 1. Permit ID
    m = re.search(r'Nomor\s*:\s*([A-Z0-9./\-]+)', full_text, re.IGNORECASE)
    if m:
        fields['permit_id'] = m.group(1).strip()
        ym = re.search(r'(20\d{2})', fields['permit_id'])
        if ym:
            fields['year'] = int(ym.group(1))

    # 2. Issued date (Jakarta, 23 Agustus 2026 or Tanggal : 23 Agustus 2026)
    m = re.search(rf'(?:Jakarta,\s*|Tanggal\s*:\s*){DATE_RE}', full_text, re.IGNORECASE)
    if m:
        d = parse_id_date(m.group(1), m.group(2), m.group(3))
        if d:
            fields['issued_date'] = d
            fields.setdefault('year', int(d[:4]))

    # 3. Operator Name
    op = extract_field_block(full_text, r'1\.\s*Nama\s+Instansi\s*:\s*', [r'\n\s*2\.\s*Alamat', r'\n'])
    if op:
        fields['operator_name'] = op

    # 4. Operational Location
    loc = extract_field_block(full_text, r'3\.\s*Lokasi\s+Pengoperasian(?:\s+PUTA)?\s*:\s*', [r'\n\s*4\.\s*Maksud', r'\n'])
    if loc:
        fields['location'] = loc

    # 5. Purpose (Maksud dan Tujuan)
    purpose = extract_field_block(full_text, r'4\.\s*Maksud\s+dan\s+Tujuan\s*:\s*', [r'\n\s*5\.\s*Waktu', r'\n\s*B\.\s*Kelengkapan'])
    if purpose:
        fields['purpose'] = purpose

    # 6. Flight Dates & Time Window
    waktu = extract_field_block(full_text, r'5\.\s*Waktu\s+Pengoperasian\s*:\s*', [r'\n\s*6\.\s*Kontak', r'\n\s*B\.\s*Kelengkapan'])
    if waktu:
        dm = re.search(rf'{DATE_RE}\s*(?:-|–|s\.?d\.?)\s*{DATE_RE}', waktu, re.IGNORECASE)
        if dm:
            ds = parse_id_date(dm.group(1), dm.group(2), dm.group(3))
            de = parse_id_date(dm.group(4), dm.group(5), dm.group(6))
            if ds:
                fields['date_start'] = ds
            if de:
                fields['date_end'] = de
        tm = re.search(r'(\d{1,2}[:.]\d{2})\s*WIB?\s*(?:-|–|s\.?d\.?)\s*(\d{1,2}[:.]\d{2})\s*WIB?', waktu, re.IGNORECASE)
        if tm:
            fields['time_start'] = f'{tm.group(1).replace(".", ":")} WIB'
            fields['time_end'] = f'{tm.group(2).replace(".", ":")} WIB'

    # Fallback flight dates from page 1 narrative
    if 'date_start' not in fields or 'date_end' not in fields:
        dm = re.search(rf'pada\s+tanggal\s+{DATE_RE}\s*s\.?d\.?\s*{DATE_RE}', full_text, re.IGNORECASE)
        if dm:
            ds = parse_id_date(dm.group(1), dm.group(2), dm.group(3))
            de = parse_id_date(dm.group(4), dm.group(5), dm.group(6))
            if ds:
                fields.setdefault('date_start', ds)
            if de:
                fields.setdefault('date_end', de)

    # 7. PIC Contact
    m = re.search(r'6\.\s*Kontak\s+PIC\s*:\s*([+\d][\d\s\-]{6,20})', full_text, re.IGNORECASE)
    if m:
        fields['pic_contact'] = clean_inline(m.group(1))

    # 8. AirNav Assessment Reference
    m = re.search(r'LPPNPI[^\n]*?\b(?:nomor|no\.?)\s*:?\s*([A-Z0-9./\-]+LPPNPI[A-Z0-9./\-]*)', full_text, re.IGNORECASE | re.DOTALL)
    if not m:
        m = re.search(r'(\d+[A-Z0-9./\-]*/LPPNPI/[A-Z0-9./\-]+)', full_text, re.IGNORECASE)
    if m:
        fields['airnav_assessment_ref'] = m.group(1).strip()

    # 9. Pilots
    m = re.search(r'Pilot\s+PUTA\s+atas\s+nama\s*:\s*(.*?)(?=\n\s*3\.\s*Sertifikat|\n\s*Registrasi\s+PUTA|\Z)', full_text, re.IGNORECASE | re.DOTALL)
    if m:
        pilots = parse_entries(m.group(1))
        if pilots:
            fields['pilot_name'] = pilots

    # 10. Aircraft Registrations
    m = re.search(r'Registrasi\s+PUTA\s*:\s*(.*?)(?=\n\s*4\.\s*Dokumen|\Z)', full_text, re.IGNORECASE | re.DOTALL)
    if m:
        regs = parse_entries(m.group(1))
        if regs:
            fields['puta_registry'] = regs

    # 11. Insurance
    m = re.search(r'4\.\s*Dokumen\s+Asuransi\s+(?:Ada|Tidak\s+Ada)?\s*([^\n]+)', full_text, re.IGNORECASE)
    if m:
        ins = clean_inline(m.group(1))
        if ins and not ins.startswith('http'):
            fields['insurance'] = ins

    # 12. Altitude ceiling if explicitly stated in ft/feet
    m = re.search(r'\b(\d{2,4})\s*(?:ft|feet|kaki)\b(?:\s*AGL|\s*AMSL)?', full_text, re.IGNORECASE)
    if m:
        alt = int(m.group(1))
        if 50 <= alt <= 10000:
            fields['max_altitude_ft'] = alt

    return {'success': True, 'fields': fields}


def main():
    if len(sys.argv) < 2:
        print(json.dumps({'success': False, 'error': 'Missing PDF file path.'}))
        sys.exit(1)
    try:
        result = extract_pdf(sys.argv[1])
        print(json.dumps(result, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({'success': False, 'error': str(exc)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == '__main__':
    main()

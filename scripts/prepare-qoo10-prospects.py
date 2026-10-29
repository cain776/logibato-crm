"""제공된 두 형식의 Qoo10 엑셀을 이관용 JSON으로 읽음. 표의 값만 읽고 수식·링크를 실행하지 않음."""
import argparse
import json
import pathlib
import re
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile
import unicodedata

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}


def read_sheets(filename):
    with zipfile.ZipFile(filename) as archive:
        shared = []
        if 'xl/sharedStrings.xml' in archive.namelist():
            shared = [''.join(t.text or '' for t in si.findall('.//m:t', NS))
                      for si in ET.fromstring(archive.read('xl/sharedStrings.xml')).findall('m:si', NS)]
        rels = {r.attrib['Id']: r.attrib['Target']
                for r in ET.fromstring(archive.read('xl/_rels/workbook.xml.rels'))}
        for sheet in ET.fromstring(archive.read('xl/workbook.xml')).findall('m:sheets/m:sheet', NS):
            target = rels[sheet.attrib['{' + NS['r'] + '}id']]
            member = target.lstrip('/') if target.startswith('/') else 'xl/' + target
            rows = []
            for row in ET.fromstring(archive.read(member)).findall('m:sheetData/m:row', NS):
                values = {}
                for cell in row.findall('m:c', NS):
                    value = cell.find('m:v', NS)
                    value = value.text if value is not None else ''
                    kind = cell.attrib.get('t')
                    if kind == 's':
                        value = shared[int(value)]
                    elif kind == 'inlineStr':
                        value = ''.join(t.text or '' for t in cell.findall('.//m:t', NS))
                    if value:
                        values[re.sub(r'\d+$', '', cell.attrib['r'])] = value
                if values:
                    rows.append((int(row.attrib['r']), values))
            yield sheet.attrib['name'], rows


def number(value):
    if value is None or value == '':
        return None
    result = float(value)
    return int(result) if result.is_integer() else result


def shop_key(value):
    url = urllib.parse.urlparse(value)
    if url.scheme not in ('http', 'https') or url.hostname not in ('www.qoo10.jp', 'qoo10.jp'):
        raise ValueError('Qoo10 샵 주소 형식이 아님: ' + value)
    return url.hostname.lower() + re.sub(r'^/shop-info/', '/shop/', url.path, flags=re.I).rstrip('/').lower()


def legal_key(value):
    value = unicodedata.normalize('NFKC', value).lower()
    value = re.sub(r'\((?:주|株)\)|주식회사|株式会社|有限会社|合同会社', '', value)
    value = re.sub(r'\([^)]*\)|（[^）]*）', '', value)
    value = re.sub(r'\b(?:co|ltd|inc|limited|corporation|corp|company)\b\.?', '', value)
    return ''.join(c for c in value if c.isalnum())


def group_companies(shops):
    parents = {}

    def root(key):
        parents.setdefault(key, key)
        if parents[key] != key:
            parents[key] = root(parents[key])
        return parents[key]

    def keys(shop):
        names = [shop['legalName']]
        for source in shop['sources']:
            names.extend(source['values'][label] for label in
                         ('판매사(법인명)', '판매자/법인명 (販売者/会社名)') if source['values'].get(label))
        return list(dict.fromkeys(legal_key(name) for name in names if legal_key(name)))

    for shop in shops:
        ids = keys(shop)
        if not ids:
            raise ValueError('법인 식별 정보가 없음: ' + shop['name'])
        for key in ids[1:]:
            parents[root(key)] = root(ids[0])
    groups = {}
    for shop in shops:
        groups.setdefault(root(keys(shop)[0]), []).append(shop)
    result = []
    combine = ['category', 'country', 'email', 'emailType', 'phone', 'contactName', 'shippingOrigin',
               'carrier', 'carrierGroup', 'lastMile', 'dashCarrier', 'seaShipping', 'operatingType']
    for members in groups.values():
        members.sort(key=lambda row: (row.get('priority', 'Z'), -row.get('followers', 0)))
        first = members[0]
        item = {**first, 'name': first['legalName'], 'legalName': first['legalName'],
                'aliases': list(dict.fromkeys(name for shop in members for name in [shop['name']] + shop['aliases'])),
                'identityKeys': list(dict.fromkeys(key for shop in members for key in keys(shop))),
                'shops': [{key: value for key, value in shop.items() if key != 'sources'} for shop in members],
                'sources': [source for shop in members for source in shop['sources']],
                'group': 'primary' if any(shop['group'] == 'primary' for shop in members) else 'additional'}
        for key in combine:
            values = list(dict.fromkeys(shop[key] for shop in members if shop.get(key)))
            if values:
                item[key] = ' / '.join(values)
        for key in ('followers', 'productCount', 'rankingCount'):
            values = [shop[key] for shop in members if key in shop]
            if values:
                item[key] = sum(values)
        if len(members) > 1:
            item.pop('satisfaction', None)
        result.append(item)
    return result


def prepare(filenames):
    targets = {}
    for filename in filenames:
        found = False
        for sheet, rows in read_sheets(filename):
            original = sheet == '100대 브랜드_영업타겟DB'
            if not original and sheet not in ('TOP100 영업타겟', '추가 후보'):
                continue
            found = True
            header_row = 4 if original else 1
            header = next(cells for row, cells in rows if row == header_row)
            for row, cells in rows:
                url = cells.get('E' if original else 'Y', '')
                if not url.startswith(('http://', 'https://')):
                    continue
                source = {'file': pathlib.Path(filename).name, 'sheet': sheet, 'row': row,
                          'values': {header.get(key, key): value for key, value in cells.items()}}
                mapping = ({'name': 'C', 'category': 'B', 'shopName': 'D', 'sellerInfoUrl': 'E',
                            'operatingType': 'F', 'legalName': 'G', 'contactName': 'H', 'email': 'I',
                            'phone': 'J', 'carrier': 'K', 'shippingOrigin': 'L', 'address': 'M',
                            'shopGrade': 'N', 'insight': 'Q'} if original else
                           {'name': 'C', 'priority': 'B', 'shopName': 'D', 'category': 'E', 'legalName': 'F',
                            'country': 'G', 'address': 'H', 'email': 'I', 'emailType': 'J', 'phone': 'K',
                            'contactName': 'L', 'shippingOrigin': 'M', 'carrier': 'N', 'carrierGroup': 'O',
                            'lastMile': 'P', 'dashCarrier': 'Q', 'seaShipping': 'R', 'rankingSources': 'W',
                            'shopUrl': 'X', 'sellerInfoUrl': 'Y', 'productUrl': 'Z', 'insight': 'AA'})
                data = {key: cells[column] for key, column in mapping.items() if cells.get(column)}
                nums = {'followers': 'O', 'productCount': 'P'} if original else {
                    'followers': 'S', 'satisfaction': 'T', 'productCount': 'U', 'rankingCount': 'V'}
                data.update({key: number(cells[column]) for key, column in nums.items() if cells.get(column)})
                if original:
                    data['shopUrl'] = url.replace('/shop-info/', '/shop/')
                    match = re.search(r'([\d.]+)%', cells.get('N', ''))
                    if match:
                        data['satisfaction'] = float(match[1]) / 100
                data['group'] = 'additional' if sheet == '추가 후보' else 'primary'
                data['aliases'] = [data['name']]
                key = shop_key(url)
                previous = targets.get(key)
                if previous:
                    aliases = list(dict.fromkeys(previous['aliases'] + data['aliases']))
                    group = 'primary' if 'primary' in (previous['group'], data['group']) else 'additional'
                    targets[key] = {**previous, **data, 'name': previous['name'], 'aliases': aliases,
                                    'group': group, 'sources': previous['sources'] + [source]}
                else:
                    targets[key] = {**data, 'sources': [source]}
        if not found:
            raise ValueError('지원하는 타겟 시트가 없음: ' + str(filename))
    for target in targets.values():
        target['aliases'] = [name for name in target['aliases'] if name != target['name']]
    if not targets:
        raise ValueError('가져올 타겟 업체가 없음')
    return group_companies(list(targets.values()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('files', nargs='+', type=pathlib.Path)
    parser.add_argument('-o', '--output', required=True, type=pathlib.Path)
    args = parser.parse_args()
    data = prepare(args.files)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'companies': len(data), 'shops': sum(len(row['shops']) for row in data),
                      'sourceRows': sum(len(row['sources']) for row in data)}, ensure_ascii=True))

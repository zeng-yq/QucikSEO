#!/usr/bin/python3
"""Chrome native host for checking public backlink pages and exporting results."""

import base64
import csv
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import http.client
import ipaddress
from io import BytesIO
import json
import os
from pathlib import Path
import posixpath
import re
import socket
import stat
import struct
import sys
import tempfile
from urllib.parse import quote, urljoin, urlsplit
from uuid import uuid4
from xml.etree import ElementTree
from zipfile import ZipFile, BadZipFile

EXPORT_DIR = Path.home() / 'Downloads' / 'Similarweb Backlinks'
DOMAIN = re.compile(r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?')
REDIRECTS = {301, 302, 303, 307, 308}
PROXY_DNS_RANGE = ipaddress.ip_network('198.18.0.0/15')


def valid_domain(value):
    return isinstance(value, str) and len(value) <= 253 and DOMAIN.fullmatch(value) is not None


def public_connection(address, timeout, source_address=None):
    host, port = address
    for _, _, _, _, endpoint in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM):
        ip = ipaddress.ip_address(endpoint[0])
        if ip not in PROXY_DNS_RANGE and (not ip.is_global or ip.is_multicast or ip.is_reserved):
            continue
        try:
            return socket.create_connection((str(ip), port), timeout, source_address)
        except OSError:
            continue
    raise OSError('No reachable public IP')


def request_status(url):
    parts = urlsplit(url)
    host = (parts.hostname or '').encode('idna').decode('ascii')
    if not valid_domain(host) or parts.username is not None or parts.password is not None:
        raise ValueError('Invalid public URL')
    if parts.scheme not in ('http', 'https'):
        raise ValueError('Invalid scheme')
    tls = parts.scheme == 'https'
    port = 443 if tls else 80
    if parts.port not in (None, port):
        raise ValueError('Invalid port')
    client = (http.client.HTTPSConnection if tls else http.client.HTTPConnection)(host, port, timeout=4)
    client._create_connection = public_connection
    path = quote(parts.path or '/', safe="/%:@!$&'()*+,;=-._~")
    if parts.query:
        path += '?' + quote(parts.query, safe="/?%:@!$&'()*+,;=-._~[]")
    try:
        client.request('GET', path, headers={'User-Agent': 'Mozilla/5.0 Similarweb-Backlink-Check/1.0',
                                             'Accept': 'text/html,*/*', 'Connection': 'close'})
        with client.getresponse() as response:
            return response.status, response.getheader('Location')
    finally:
        client.close()


def page_key(url):
    parts = urlsplit(url)
    host = (parts.hostname or '').rstrip('.').encode('idna').decode('ascii')
    if (parts.scheme not in ('http', 'https') or not valid_domain(host)
            or parts.username is not None or parts.password is not None
            or any(character.isspace() for character in url)):
        raise ValueError('Invalid public URL')
    return parts.scheme, host, parts.port, parts.path or '/', parts.query, parts.fragment


def probe(url, request=request_status):
    current = url
    seen = set()
    code = None
    error = ''
    redirects = 0
    while True:
        if current in seen:
            error = '跳转循环'
            break
        seen.add(current)
        try:
            code, location = request(current)
        except (OSError, ValueError, UnicodeError, http.client.HTTPException) as exc:
            code = None
            error = str(exc) or type(exc).__name__
            break
        if code not in REDIRECTS or not location:
            break
        if redirects >= 6:
            error = '超过跳转上限'
            break
        try:
            current = urljoin(current, location)
        except ValueError as exc:
            error = str(exc)
            break
        redirects += 1

    if code == 200:
        result = '跳转后可访问' if redirects else '直接可访问'
    elif code in (404, 410):
        result = '页面不存在'
    elif code in (202, 401, 403, 407, 429, 451):
        result = '受限／需复查'
    elif code is None:
        result = '网络／证书失败'
    elif 300 <= code < 400:
        result = '跳转异常'
    elif 500 <= code < 600:
        result = '服务器错误'
    else:
        result = '其他 HTTP 错误'
    return dict(httpStatus=code, httpResult=result, httpFinal=current, httpRedirects=redirects,
                httpError=error, httpAttempts=1, httpMethod='HTTP GET',
                httpCheckedAt=datetime.now(timezone.utc).isoformat(timespec='seconds'))


def atomic_write(path, write, encoding='utf-8'):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', prefix='.similarweb-', dir=path.parent,
                                         newline='', encoding=encoding, delete=False) as file:
            temporary = Path(file.name)
            write(file)
        os.replace(temporary, path)
    finally:
        if temporary:
            temporary.unlink(missing_ok=True)


def export_rows(source, rows, raw_rows, directory=EXPORT_DIR):
    stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
    name = f'{source}-similarweb-backlinks-{stamp}-{uuid4().hex[:8]}'
    csv_path = directory / f'{name}-http200.csv'
    json_path = directory / f'{name}-import.json'

    def write_csv(file):
        writer = csv.writer(file)
        writer.writerow(['source_site', 'source_url', 'final_url', 'http_status', 'source_records'])
        writer.writerows((source, row['url'], row['httpFinal'], row['httpStatus'], len(row['similarwebBacklinks']))
                         for row in rows if row['httpStatus'] == 200)

    bundle = {'format': 'similarweb-backlinks-v1', 'sourceSite': source, 'rawRows': raw_rows, 'rows': rows}
    atomic_write(json_path, lambda file: json.dump(bundle, file, ensure_ascii=False, indent=2))
    atomic_write(csv_path, write_csv, 'utf-8-sig')
    return str(csv_path), str(json_path)


COLUMNS = {
    'url': {'外链页面', '反向链接页面', 'backlink page', 'backlink url', 'source url', 'referring page',
            'referring page url'},
    'target': {'目标网址', '目标 url', 'target url'},
    'title': {'职称', '标题', '页面标题', 'title', 'page title'},
    'anchor': {'锚', '锚文本', 'anchor', 'anchor text'},
    'image': {'图片', 'image'},
    'influence': {'反向链接影响', 'backlink influence'},
    'score': {'域名得分', 'domain score'},
    'first': {'首次查看', 'first seen'},
    'last': {'上次访问时间', 'last visited', 'last seen'},
    'status': {'新增/丢失', 'new/lost', 'status'},
}


def workbook_pages(file, source, require_source=False, workbook_name=''):
    with ZipFile(file) as workbook:
        names = set(workbook.namelist())

        def read_xml(name):
            if workbook.getinfo(name).file_size > 32_000_000:
                raise ValueError('Excel 报表过大。')
            return ElementTree.fromstring(workbook.read(name))

        strings = ([''.join(element.itertext()) for element in read_xml('xl/sharedStrings.xml')]
                   if 'xl/sharedStrings.xml' in names else [])
        sheets = {}
        if {'xl/workbook.xml', 'xl/_rels/workbook.xml.rels'} <= names:
            rels = {rel.get('Id'): posixpath.normpath(posixpath.join('xl', rel.get('Target', ''))).lstrip('/')
                    for rel in read_xml('xl/_rels/workbook.xml.rels')}
            for sheet in read_xml('xl/workbook.xml').findall('.//{*}sheet'):
                rel_id = next((value for name, value in sheet.attrib.items() if name.endswith('}id')), '')
                if rels.get(rel_id) in names:
                    sheets[rels[rel_id]] = sheet.get('name')
        if not sheets:
            sheets = {name: Path(name).stem for name in sorted(names)
                      if re.fullmatch(r'xl/worksheets/sheet\d+\.xml', name)}

        declared_source = None
        found_header = False
        raw_rows = 0
        pages = {}
        seen = {}
        target = source.removeprefix('www.')
        for sheet, label in sheets.items():
            columns = {}
            for index, row in enumerate(read_xml(sheet).findall('.//{*}row'), 1):
                cells = {}
                for cell in row.findall('{*}c'):
                    match = re.match(r'[A-Z]+', cell.get('r', ''))
                    if not match:
                        continue
                    value = cell.findtext('{*}v') or ''.join(cell.itertext())
                    if cell.get('t') == 's':
                        value = strings[int(value)]
                    cells[match.group()] = value.strip()

                if 'url' not in columns:
                    values = [value for value in cells.values() if value]
                    for name, candidate in zip(values, values[1:]):
                        if name.lower() in ('domain', '域名', '域', '网站') and valid_domain(candidate.lower()):
                            declared_source = candidate.lower().removeprefix('www.')
                    columns = {key: col for key, aliases in COLUMNS.items() for col, value in cells.items()
                               if value.lower() in aliases}
                    found_header |= 'url' in columns
                    continue

                value = cells.get(columns['url'])
                if not value:
                    continue
                raw_rows += 1
                url = value if '://' in value else 'https://' + value
                try:
                    key = page_key(url)
                except (ValueError, UnicodeError):
                    continue
                host = key[1].removeprefix('www.')
                if host == target or host.endswith('.' + target):
                    continue
                ref = {name: cells.get(col, '') for name, col in columns.items() if name != 'url'}
                for field in ('influence', 'score'):
                    number = ref.get(field, '')
                    if re.fullmatch(r'-?\d+(?:\.\d+)?', number):
                        ref[field] = int(number) if '.' not in number else float(number)
                    else:
                        ref.pop(field, None)
                ref.update(site=source, url=url, row=int(row.get('r', index)), sheet=label, workbook=workbook_name)
                original = seen.setdefault(key, url)
                pages.setdefault(original, []).append(ref)

        if declared_source and declared_source != target:
            raise ValueError(f'Excel 的报告网站是 {declared_source}，当前网站是 {source}。')
        if not found_header:
            raise ValueError('Excel 未找到 Similarweb 外链页面列，请从「反向链接」报表下载明细。')
        if require_source and not declared_source:
            raise ValueError('下载的 Excel 缺少网站标识，无法核对是否为当前报表。可手动导入确认。')
        return pages, raw_rows


def read_downloaded_workbook(filename, source):
    path = Path(filename)
    if not path.is_absolute() or path.suffix.lower() != '.xlsx':
        raise ValueError('浏览器未提供已下载的 Excel 文件。')
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except PermissionError as error:
        raise ValueError('macOS 拒绝读取浏览器下载目录。可以手动导入本次下载的原生 Excel。') from error
    with os.fdopen(fd, 'rb') as file:
        info = os.fstat(file.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size > 32_000_000:
            raise ValueError('下载的 Excel 文件不可读或超过 32 MB。')
        return workbook_pages(file, source, require_source=True, workbook_name=path.name)


def send(message):
    raw = json.dumps(message, ensure_ascii=False).encode('utf-8')
    sys.stdout.buffer.write(struct.pack('=I', len(raw)) + raw)
    sys.stdout.buffer.flush()


def run(message):
    source = message.get('source')
    if not valid_domain(source):
        raise ValueError('当前网站域名无效。')
    if message.get('workbookPath'):
        pages, raw_rows = read_downloaded_workbook(message['workbookPath'], source)
    elif message.get('xlsx'):
        pages, raw_rows = workbook_pages(BytesIO(base64.b64decode(message['xlsx'], validate=True)), source,
                                        require_source=message.get('requireSource') is True,
                                        workbook_name=Path(message.get('workbookName') or '').name)
    else:
        raise ValueError('没有收到 Similarweb 原始 Excel。')
    if not pages:
        raise ValueError('Excel 中没有可检查的外链页面。')
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    findings = {}
    passed = 0
    send({'type': 'workbook', 'rows': raw_rows, 'total': len(pages)})
    with ThreadPoolExecutor(max_workers=12) as workers:
        tasks = {workers.submit(probe, url): url for url in pages}
        for task in as_completed(tasks):
            url = tasks[task]
            findings[url] = task.result()
            passed += findings[url]['httpStatus'] == 200
            if len(findings) % 10 == 0 or len(findings) == len(pages):
                send({'type': 'progress', 'checked': len(findings), 'passed': passed, 'total': len(pages)})
    rows = [dict(url=url, similarwebBacklinks=refs, **findings[url]) for url, refs in pages.items()]
    path, import_path = export_rows(source, rows, raw_rows)
    send({'type': 'done', 'path': path, 'importPath': import_path,
          'passed': passed, 'total': len(pages), 'rows': raw_rows})


if __name__ == '__main__':
    try:
        header = sys.stdin.buffer.read(4)
        size = struct.unpack('=I', header)[0]
        if size > 45_000_000:
            raise ValueError('请求体过大。')
        run(json.loads(sys.stdin.buffer.read(size)))
    except (OSError, ValueError, AttributeError, KeyError, IndexError, BadZipFile, ElementTree.ParseError, struct.error) as error:
        send({'type': 'error', 'message': str(error)})

#!/usr/bin/python3
"""Register the export host for this unpacked extension in existing macOS browsers.

用法:在 QuickSEO 项目根目录运行 /usr/bin/python3 native/install.py。
移动扩展文件夹或更换浏览器后,请重新加载扩展并再次运行本命令。
"""
import hashlib
import json
from pathlib import Path
import shutil
import sys

folder = Path(__file__).resolve().parent
# unpacked 扩展的 ID 由实际加载目录(WXT 构建产物 .output/chrome-mv3)的绝对路径哈希得出。
extension_folder = folder.parent / '.output' / 'chrome-mv3'
if not (extension_folder / 'manifest.json').is_file():
    sys.exit('未找到构建产物 .output/chrome-mv3/manifest.json,请先在项目根目录运行 pnpm build。')
extension_id = hashlib.sha256(str(extension_folder).encode()).hexdigest()[:32].translate(
    str.maketrans('0123456789abcdef', 'abcdefghijklmnop'))
host_name = 'org.quickseo.backlinks'
manifest = {
    'name': host_name,
    'description': 'QuickSEO Similarweb 外链检查与 CSV 导出',
    'path': str(folder / 'backlinks_host.py'),
    'type': 'stdio',
    'allowed_origins': [f'chrome-extension://{extension_id}/'],
}
support = Path.home() / 'Library' / 'Application Support'
browsers = [support / 'Google' / 'Chrome', support / 'Citro Labs' / 'ego lite']
if len(sys.argv) > 1:
    browsers = [Path(argument).expanduser() for argument in sys.argv[1:]]

registered = []
for browser in browsers:
    if not browser.is_dir():
        continue
    directory = browser / 'NativeMessagingHosts'
    directory.mkdir(exist_ok=True)
    executable = directory / 'quickseo_backlinks_host.py'
    shutil.copy2(folder / 'backlinks_host.py', executable)
    executable.chmod(0o700)
    manifest['path'] = str(executable)
    output = directory / (host_name + '.json')
    output.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    registered.append(output)
if not registered:
    sys.exit('找不到已有的 Chrome 或 Ego 配置目录。')
for output in registered:
    print(output)

import { defineConfig } from 'wxt';
import { fileURLToPath } from 'node:url';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'QuickSEO',
    description: 'SEO 常用站点快捷导航与 Similarweb 工具箱',
    // activeTab + scripting:当前页缺少悬浮面板时(扩展重载前打开的标签页、被限制站点访问的页面)由工具栏点击补注入。
    permissions: [
      'tabs', 'storage', 'declarativeNetRequestWithHostAccess', 'cookies', 'nativeMessaging', 'downloads', 'activeTab', 'scripting',
    ],
    host_permissions: [
      'https://www.bing.com/*',
      'https://ahrefs.com/*',
      '<all_urls>',
      // Similarweb 工具箱:IANA RDAP bootstrap + 各注册局 RDAP 端点(与 lib/sim/rdap.ts 的 RDAP_HOST_ORIGINS 同步)
      'https://data.iana.org/*',
      'https://pubapi.registry.google/*',
      'https://rdap.ca.fury.ca/*',
      'https://rdap.cctld.au/*',
      'https://rdap.centralnic.com/*',
      'https://rdap.gmoregistry.net/*',
      'https://rdap.identitydigital.services/*',
      'https://rdap.nic.ad/*',
      'https://rdap.nic.biz/*',
      'https://rdap.nic.cv/*',
      'https://rdap.nic.fr/*',
      'https://rdap.nic.one/*',
      'https://rdap.nic.tv/*',
      'https://rdap.nic.vip/*',
      'https://rdap.nominet.uk/*',
      'https://rdap.publicinterestregistry.org/*',
      'https://rdap.radix.host/*',
      'https://rdap.registry.cloud/*',
      'https://rdap.sidn.nl/*',
      'https://rdap.uniregistry.net/*',
      'https://rdap.verisign.com/*',
      'https://rdap.zdnsgtld.com/*',
      'https://tld-rdap.verisign.com/*',
    ],
    action: {
      default_title: 'QuickSEO：展开或折叠面板',
      default_icon: { '16': 'icon/16.png', '32': 'icon/32.png', '48': 'icon/48.png' },
    },
    // 悬浮面板(shadow root)里 img 引用扩展内 logo 等资源,必须声明为 web accessible,否则裂图。
    web_accessible_resources: [{ resources: ['assets/*'], matches: ['<all_urls>'] }],
  },
  vite: () => ({
    resolve: {
      alias: {
        '@lib': fileURLToPath(new URL('./lib', import.meta.url)),
        '@components': fileURLToPath(new URL('./entrypoints/float-panel.content/components', import.meta.url)),
        '@pages': fileURLToPath(new URL('./entrypoints/float-panel.content/pages', import.meta.url)),
        '@hooks': fileURLToPath(new URL('./entrypoints/float-panel.content/hooks', import.meta.url)),
      },
    },
  }),
});

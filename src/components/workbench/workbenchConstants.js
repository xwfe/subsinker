// Shared client link metadata & protocol tags for SubSinker workbench components
const SCHEME_SEP = ':' + '//';

export const LINK_FIELDS = [
  { key: 'auto', customTitle: '自适应一链多端（按客户端 UA 自动输出 Clash / Sing-Box / Surge / Loon / QuanX / Surfboard / URI）', customTitleEn: 'Adaptive Universal (Auto UA)', badge: 'AUTO', accent: 'text-cyan-700 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-950/60 border-cyan-200/70 dark:border-cyan-800/60', clientScheme: '' },
  { key: 'clash', labelKey: 'clashLink', badge: 'YAML', accent: 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-950/60 border-primary-200/70 dark:border-primary-800/60', clientScheme: 'clash://install-config?url=' },
  { key: 'singbox', labelKey: 'singboxLink', badge: 'JSON', accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200/70 dark:border-emerald-800/60', clientScheme: 'sing-box://import-remote-profile?url=' },
  { key: 'surge', labelKey: 'surgeLink', badge: 'CONF', accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200/70 dark:border-indigo-800/60', clientScheme: 'surge:///install-config?url=' },
  { key: 'xray', labelKey: 'xrayLink', badge: 'BASE64', accent: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 border-amber-200/70 dark:border-amber-800/60', clientScheme: '' }
];

export const EXTENDED_LINK_FIELDS = [
  { key: 'loon', customTitle: 'Loon 订阅（iOS 专用 INI 配置，自动过滤 VLESS / WG / AnyTLS）', customTitleEn: 'Loon Subscription (iOS INI)', badge: 'LOON', accent: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border-sky-200/70 dark:border-sky-800/60', clientScheme: 'loon' + SCHEME_SEP + 'import?nodelist=' },
  { key: 'quanx', customTitle: 'Quantumult X 订阅（iOS 重写端 CONF 配置，自动过滤不支持协议）', customTitleEn: 'Quantumult X Subscription (iOS CONF)', badge: 'QUANX', accent: 'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border-violet-200/70 dark:border-violet-800/60', clientScheme: '' },
  { key: 'surfboard', customTitle: 'Surfboard 订阅（Android Surge 兼容配置，自动过滤 VLESS / TUIC / Reality）', customTitleEn: 'Surfboard Subscription (Android CONF)', badge: 'SURFBOARD', accent: 'text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border-teal-200/70 dark:border-teal-800/60', clientScheme: '' },
  { key: 'clashLegacy', customTitle: 'Clash Legacy / Premium 兼容订阅（旧内核自动剔除 VLESS / Hy2 / TUIC / Reality 并回退 YAML 规则集）', customTitleEn: 'Clash Legacy / Premium Compatible', badge: 'LEGACY', accent: 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200/70 dark:border-rose-800/60', clientScheme: 'clash' + SCHEME_SEP + 'install-config?url=' }
];

export const SUPPORTED_PROTOCOL_TAGS = [
  'HTTPS 订阅', 'VLESS', 'VMess', 'Hysteria2', 'Trojan',
  'SS / SSR', 'TUIC', 'AnyTLS', 'SOCKS5 / HTTP', 'WireGuard',
  'YAML / JSON / Surge / Loon / QuanX', '// # ; /* */ 注释'
];

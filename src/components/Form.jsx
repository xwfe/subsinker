/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import yaml from 'js-yaml';
import { APP_NAME, APP_SUBTITLE } from '../constants.js';
import { CLASH_CONFIG, PREDEFINED_RULE_SETS, SING_BOX_CONFIG, SURGE_CONFIG } from '../config/index.js';
import { formLogicFn } from './formLogic.js';
import { WorkbenchHeaderAndBanners } from './workbench/WorkbenchHeaderAndBanners.jsx';
import { AggregatorInputEditor, HubPolicySummaryStrip } from './workbench/AggregatorInputSection.jsx';
import { NodePreviewPanel } from './workbench/NodePreviewPanel.jsx';
import { RulesCleaningCard } from './workbench/RulesCleaningCard.jsx';
import { CustomRoutingDrawer } from './workbench/CustomRoutingDrawer.jsx';
import { BottomSubmitBar, SubscriptionOutputPanel } from './workbench/SubscriptionOutputPanel.jsx';
import { OfflineConverterWorkspace } from './workbench/OfflineConverterWorkspace.jsx';
import { WorkbenchModals } from './workbench/WorkbenchModals.jsx';

export const Form = (props) => {
  const { t, lang, appName, subtitle, initialWorkspace = 'hub' } = props;
  const isEn = lang === 'en-US';
  const resolvedAppName = appName || APP_NAME;
  const resolvedSubtitle = subtitle || APP_SUBTITLE[lang] || APP_SUBTITLE['zh-CN'];

  const translations = {
    processing: t('processing'),
    convert: t('convert'),
    saveConfigSuccess: t('saveConfigSuccess'),
    saveConfig: t('saveConfig'),
    savingConfig: t('savingConfig'),
    configContentRequired: t('configContentRequired'),
    configSaveFailed: t('configSaveFailed'),
    confirmClearConfig: t('confirmClearConfig'),
    confirmClearAll: t('confirmClearAll'),
    errorGeneratingLinks: t('errorGeneratingLinks'),
    shortenLinks: t('shortenLinks'),
    shortening: t('shortening'),
    alreadyShortened: t('alreadyShortened'),
    shortenFailed: t('shortenFailed'),
    customShortCode: t('customShortCode'),
    optional: t('optional'),
    customShortCodePlaceholder: t('customShortCodePlaceholder'),
    showFullLinks: t('showFullLinks'),
    urlParsedSuccess: t('urlParsedSuccess'),
    validJsonConfig: t('validJsonConfig'),
    validYamlConfig: t('validYamlConfig'),
    parserUnavailable: t('parserUnavailable'),
    configValidationError: t('configValidationError')
  };

  const defaultBaseConfigs = {
    singbox: JSON.stringify(SING_BOX_CONFIG, null, 2),
    clash: yaml.dump(CLASH_CONFIG, { noRefs: true, lineWidth: -1 }).trim(),
    surge: JSON.stringify(SURGE_CONFIG, null, 2)
  };

  const scriptContent = `
    window.APP_TRANSLATIONS = ${JSON.stringify(translations)};
    window.PREDEFINED_RULE_SETS = ${JSON.stringify(PREDEFINED_RULE_SETS)};
    window.DEFAULT_BASE_CONFIGS = ${JSON.stringify(defaultBaseConfigs)};
    window.APP_LANG = ${JSON.stringify(lang || 'zh-CN')};
    window.INITIAL_WORKSPACE = ${JSON.stringify(initialWorkspace || 'hub')};
    if (typeof __name === 'undefined') { var __name = function(fn) { return fn; }; }
    (${formLogicFn.toString()})();
  `;


  return (
    <div x-data="formData()" x-init="init()" class="space-y-4">
      <WorkbenchHeaderAndBanners
        t={t}
        isEn={isEn}
        resolvedAppName={resolvedAppName}
        resolvedSubtitle={resolvedSubtitle}
      />

      <form novalidate x-show="activeWorkspace === 'hub' || activeWorkspace === 'rules'" {...{'x-on:submit.prevent': 'handleFormSubmit()'}} class="space-y-4">
        <section
          id="primary-workbench-card"
          x-show="activeWorkspace === 'hub'"
          class="bg-white/95 dark:bg-[#111726]/95 rounded-2xl border shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 sm:p-5 transition-all"
          x-bind:class="activeSnapshot ? 'ring-2 ring-amber-400/70 dark:ring-amber-500/60 border-amber-300 dark:border-amber-700/80' : 'border-slate-200/80 dark:border-slate-800/90'"
        >
          <AggregatorInputEditor t={t} isEn={isEn} />
          <NodePreviewPanel isEn={isEn} />
        </section>

        <HubPolicySummaryStrip isEn={isEn} />

        <RulesCleaningCard t={t} isEn={isEn}>
          <CustomRoutingDrawer t={t} isEn={isEn} />
        </RulesCleaningCard>

        <BottomSubmitBar t={t} isEn={isEn} />
      </form>

      <SubscriptionOutputPanel t={t} isEn={isEn} />
      <OfflineConverterWorkspace isEn={isEn} initialWorkspace={initialWorkspace} />
      <WorkbenchModals t={t} />

      <script dangerouslySetInnerHTML={{ __html: scriptContent }} />
    </div>
  );
};

/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */

export const TextareaWithActions = (props) => {
  const {
    id,
    name,
    label,
    labelPrefix = null,
    placeholder,
    required = false,
    rows,
    model,
    variant = 'default',
    containerClass = '',
    textareaClass = '',
    labelWrapperClass = 'flex flex-wrap items-center justify-between gap-2 mb-2.5',
    labelActions = [],
    labelActionsWrapperClass = 'flex flex-wrap items-center gap-1.5',
    inlineActions = [],
    inlineActionsWrapperClass = 'flex gap-1.5 absolute bottom-3 right-3 z-20',
    textareaAttrs = {},
    cmMode = null,
    cmConfigType = null,
    cmReadonly = false,
    cmSourceProbe = false,
    lockWhenExpr = '',
    lockLabelExpr = '',
    preserveLabelSpace = true,
    children
  } = props;

  const textareaBindings = { ...textareaAttrs };
  if (model && !textareaBindings['x-model']) {
    textareaBindings['x-model'] = model;
  }
  if (required) {
    textareaBindings.required = true;
  }
  if (rows) {
    textareaBindings.rows = rows;
  }
  if (cmReadonly) {
    textareaBindings.readonly = true;
  }
  if (lockWhenExpr && !textareaBindings['x-bind:readonly']) {
    textareaBindings['x-bind:readonly'] = lockWhenExpr;
  }

  const classNames = [
    'w-full px-3.5 py-3 rounded-xl border border-slate-200/90 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 bg-slate-50/70 dark:bg-[#0b101b] focus:bg-white dark:focus:bg-[#0d1320] focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500 transition-all duration-150 resize-y placeholder-slate-400 dark:placeholder-slate-500',
    variant === 'mono' ? 'font-mono text-[13px] leading-relaxed' : 'text-sm leading-relaxed',
    textareaClass
  ]
    .filter(Boolean)
    .join(' ');

  const cmShellClass = [
    'subsinker-cm-shell relative rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#0b101b] focus-within:bg-white dark:focus-within:bg-[#0d1320] focus-within:ring-2 focus-within:ring-primary-500/25 focus-within:border-primary-500 transition-all duration-150 resize-y overflow-hidden',
    textareaClass
  ]
    .filter(Boolean)
    .join(' ');

  const renderActions = (actionsArray) =>
    actionsArray?.length
      ? actionsArray.map((action, index) => {
          const {
            key,
            type = 'button',
            icon,
            label: actionLabel,
            hideLabelOnMobile = false,
            className: actionClass = '',
            title,
            attrs = {}
          } = action;

          const mergedAttrs = { ...attrs };
          if (lockWhenExpr && !mergedAttrs['x-bind:disabled']) {
            mergedAttrs['x-bind:disabled'] = lockWhenExpr;
          }

          return (
            <button
              type={type}
              title={title || actionLabel}
              class={`${actionClass} disabled:opacity-45 disabled:pointer-events-none`.trim()}
              key={key || `${actionLabel || 'action'}-${index}`}
              {...mergedAttrs}
            >
              {icon && <i class={icon}></i>}
              {actionLabel && (
                <span class={hideLabelOnMobile ? 'hidden sm:inline' : ''}>{actionLabel}</span>
              )}
            </button>
          );
        })
      : null;

  const renderLockMask = () =>
    lockWhenExpr ? (
      <div
        id={`${id}-lock-mask`}
        x-cloak
        x-show={lockWhenExpr}
        role="status"
        aria-live="polite"
        class="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/20 dark:bg-slate-950/65 backdrop-blur-[1.5px] select-none cursor-not-allowed transition-opacity"
      >
        <div class="px-4 py-2.5 rounded-xl bg-white/95 dark:bg-[#111726]/95 border border-slate-200/90 dark:border-slate-700/80 shadow-lg flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
          <i class="fas fa-circle-notch fa-spin text-emerald-500 text-xs"></i>
          {lockLabelExpr ? (
            <span x-text={lockLabelExpr}>正在执行体检，输入区暂时锁定…</span>
          ) : (
            <span>正在执行体检，输入区暂时锁定…</span>
          )}
        </div>
      </div>
    ) : null;

  const hasLabelContent = Boolean(label || labelPrefix);
  const hasLabelSection = Boolean(hasLabelContent || (labelActions?.length ?? 0) > 0);

  const shouldRenderPlaceholder =
    !hasLabelContent && preserveLabelSpace && (labelActions?.length ?? 0) > 0;

  return (
    <div class={`space-y-2 ${containerClass}`.trim()}>
      {hasLabelSection && (
        <div class={labelWrapperClass}>
          {hasLabelContent ? (
            <label
              for={id}
              class="text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2"
            >
              {labelPrefix}
              {label}
            </label>
          ) : shouldRenderPlaceholder ? (
            <span></span>
          ) : null}
          {labelActions?.length ? (
            <div class={labelActionsWrapperClass}>{renderActions(labelActions)}</div>
          ) : null}
        </div>
      )}

      {cmMode ? (
        <div
          data-subsinker-cm={cmMode}
          data-cm-target={id}
          {...(cmConfigType ? { 'data-cm-config-type': cmConfigType } : {})}
          {...(cmReadonly ? { 'data-cm-readonly': 'true' } : {})}
          {...(cmSourceProbe ? { 'data-cm-source-probe': 'true' } : {})}
          class={cmShellClass}
        >
          <div data-cm-mount class="hidden h-full w-full"></div>
          <textarea
            id={id}
            name={name}
            placeholder={placeholder}
            spellcheck="false"
            autocapitalize="off"
            autocomplete="off"
            autocorrect="off"
            class="block w-full h-full px-3.5 py-3 bg-transparent border-0 focus:outline-none focus:ring-0 resize-none font-mono text-[13px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500"
            {...textareaBindings}
          ></textarea>
          {inlineActions?.length ? (
            <div class={inlineActionsWrapperClass}>{renderActions(inlineActions)}</div>
          ) : null}
          {renderLockMask()}
        </div>
      ) : (
        <div class="relative">
          <textarea id={id} name={name} placeholder={placeholder} class={classNames} {...textareaBindings}></textarea>
          {inlineActions?.length ? (
            <div class={inlineActionsWrapperClass}>{renderActions(inlineActions)}</div>
          ) : null}
          {renderLockMask()}
        </div>
      )}

      {children}
    </div>
  );
};

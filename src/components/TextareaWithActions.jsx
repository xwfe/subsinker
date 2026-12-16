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
    highlightExpr = null,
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

  const classNames = [
    'w-full px-3.5 py-3 rounded-xl border border-slate-200/90 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 bg-slate-50/70 dark:bg-[#0b101b] focus:bg-white dark:focus:bg-[#0d1320] focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-primary-500 transition-all duration-150 resize-y placeholder-slate-400 dark:placeholder-slate-500',
    variant === 'mono' ? 'font-mono text-[13px] leading-relaxed' : 'text-sm leading-relaxed',
    textareaClass
  ]
    .filter(Boolean)
    .join(' ');

  const highlightTextareaClass = [
    'block relative z-10 w-full px-3.5 py-3 bg-transparent border-0 focus:outline-none focus:ring-0 resize-y font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-words text-transparent caret-slate-900 dark:caret-slate-100 placeholder-slate-400 dark:placeholder-slate-500 selection:bg-primary-500/25',
    textareaClass
  ]
    .filter(Boolean)
    .join(' ');

  const syncScrollExpr =
    'const pre = $el.previousElementSibling; if (pre) { pre.scrollTop = $el.scrollTop; pre.scrollLeft = $el.scrollLeft; }';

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

          return (
            <button
              type={type}
              title={title || actionLabel}
              class={actionClass}
              key={key || `${actionLabel || 'action'}-${index}`}
              {...attrs}
            >
              {icon && <i class={icon}></i>}
              {actionLabel && (
                <span class={hideLabelOnMobile ? 'hidden sm:inline' : ''}>{actionLabel}</span>
              )}
            </button>
          );
        })
      : null;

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

      {highlightExpr ? (
        <div class="relative rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#0b101b] focus-within:bg-white dark:focus-within:bg-[#0d1320] focus-within:ring-2 focus-within:ring-primary-500/25 focus-within:border-primary-500 transition-all duration-150 overflow-hidden">
          <pre
            aria-hidden="true"
            x-html={highlightExpr}
            class="pointer-events-none absolute inset-0 m-0 px-3.5 py-3 font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-words overflow-hidden text-slate-800 dark:text-slate-200"
          ></pre>
          <textarea
            id={id}
            name={name}
            placeholder={placeholder}
            spellcheck="false"
            autocapitalize="off"
            autocomplete="off"
            autocorrect="off"
            class={highlightTextareaClass}
            {...{
              'x-on:scroll': syncScrollExpr,
              'x-on:input': syncScrollExpr,
              'x-on:keyup': syncScrollExpr
            }}
            {...textareaBindings}
          ></textarea>
          {inlineActions?.length ? (
            <div class={inlineActionsWrapperClass}>{renderActions(inlineActions)}</div>
          ) : null}
        </div>
      ) : (
        <div class="relative">
          <textarea id={id} name={name} placeholder={placeholder} class={classNames} {...textareaBindings}></textarea>
          {inlineActions?.length ? (
            <div class={inlineActionsWrapperClass}>{renderActions(inlineActions)}</div>
          ) : null}
        </div>
      )}

      {children}
    </div>
  );
};

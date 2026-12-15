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
    inlineActionsWrapperClass = 'flex gap-1.5 absolute bottom-3 right-3',
    textareaAttrs = {},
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

      <div class="relative">
        <textarea id={id} name={name} placeholder={placeholder} class={classNames} {...textareaBindings}></textarea>
        {inlineActions?.length ? (
          <div class={inlineActionsWrapperClass}>{renderActions(inlineActions)}</div>
        ) : null}
      </div>

      {children}
    </div>
  );
};

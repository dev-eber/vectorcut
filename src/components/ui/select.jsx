import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Tr } from "@/i18n";

/**
 * Select в стиле shadcn/ui: триггер как у инпута, выпадающий список в портале
 * (поэтому его не режет прокручиваемый блок настроек).
 *
 * Принимает плоский API: value, options (строки или { value, label }),
 * onValueChange, className — className применяется к триггеру.
 */
export function Select({
  value,
  options = [],
  onValueChange,
  className,
  disabled,
  title,
  ariaLabel,
  translateOptions = true,
  placeholder = "Выберите…",
}) {
  const items = React.useMemo(
    () => options.map((option) => (typeof option === "string" ? { value: option, label: option } : option)),
    [options],
  );
  const current = items.find((item) => String(item.value) === String(value));
  const stringValue = value === undefined || value === null || value === "" ? undefined : String(value);

  return (
    <SelectPrimitive.Root
      value={stringValue}
      onValueChange={(next) => onValueChange?.(next)}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        title={title}
        aria-label={ariaLabel}
        className={cn(
          "flex h-8 w-full items-center justify-between gap-2 rounded-md border border-input bg-background/60 px-2.5 text-sm shadow-sm transition-colors",
          "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          "disabled:cursor-not-allowed disabled:opacity-50 [&>span]:truncate",
          className,
        )}
      >
        <SelectPrimitive.Value placeholder={placeholder}>
          {translateOptions ? <Tr>{current?.label}</Tr> : current?.label}
        </SelectPrimitive.Value>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-[100] max-h-72 overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
          style={{ minWidth: "var(--radix-select-trigger-width)" }}
        >
          <SelectPrimitive.Viewport className="p-1">
            {items.map((item) => (
              <SelectPrimitive.Item
                key={String(item.value)}
                value={String(item.value)}
                className={cn(
                  "relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-7 pr-2 text-xs outline-none",
                  "data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground",
                  "data-[state=checked]:font-medium",
                )}
              >
                <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-3.5 w-3.5" />
                  </SelectPrimitive.ItemIndicator>
                </span>
                <SelectPrimitive.ItemText>
                {translateOptions ? <Tr>{item.label}</Tr> : item.label}
              </SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

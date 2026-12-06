import * as React from "react";
import { cn } from "@/lib/utils";
import { Hint } from "./hint";
import { Tr } from "@/i18n";

export const Label = React.forwardRef(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn("text-xs font-medium text-muted-foreground", className)}
    {...props}
  />
));
Label.displayName = "Label";

export function Field({ label, children, hint, help, className }) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="flex items-center gap-1">
        <Label><Tr>{label}</Tr></Label>
        {help ? <Hint text={help} /> : null}
      </span>
      {children}
      {hint ? <span className="text-[11px] leading-tight text-muted-foreground/70">{hint}</span> : null}
    </div>
  );
}

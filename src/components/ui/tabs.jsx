import * as React from "react";
import { cn } from "@/lib/utils";

const TabsContext = React.createContext(null);

export function Tabs({ value, onValueChange, children, className }) {
  return (
    <TabsContext.Provider value={{ value, onValueChange }}>
      <div className={cn("flex flex-col", className)}>{children}</div>
    </TabsContext.Provider>
  );
}

export function TabsList({ children, className }) {
  return (
    <div
      className={cn(
        "inline-flex h-9 items-center justify-start gap-1 rounded-lg bg-muted/60 p-1 text-muted-foreground",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function TabsTrigger({ value, children, className, disabled, title }) {
  const ctx = React.useContext(TabsContext);
  const active = ctx?.value === value;
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onClick={() => {
        if (disabled) return;
        ctx?.onValueChange(value);
      }}
      className={cn(
        "inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-all",
        active
          ? "bg-background text-foreground shadow-sm"
          : "hover:text-foreground/80",
        disabled && "cursor-not-allowed opacity-40 hover:text-inherit",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function TabsContent({ value, children, className }) {
  const ctx = React.useContext(TabsContext);
  if (ctx?.value !== value) return null;
  return <div className={cn("mt-3", className)}>{children}</div>;
}

import * as React from "react"
import { cn } from "cn"

// Native <label> (always visible — ui-design §7: every input has a visible label).
function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn("text-sm font-medium leading-none select-none", className)}
      {...props}
    />
  )
}

export { Label }

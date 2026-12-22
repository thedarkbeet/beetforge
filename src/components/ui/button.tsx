import type { VariantProps } from "class-variance-authority";

import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/src/lib/utils";

// Pixel Hearth: square corners, 2px frames, a hard shadow that collapses on press.
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap border-2 border-transparent font-pixel text-[15px] font-semibold shadow-button transition-[background-color,color,filter,transform,box-shadow] duration-100 active:translate-x-0.5 active:translate-y-0.5 active:shadow-pressed motion-reduce:transition-none motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:brightness-110",
        destructive: "bg-destructive text-background hover:brightness-110",
        outline: "border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground hover:brightness-110",
        ghost: "shadow-none hover:bg-accent hover:text-accent-foreground active:translate-x-0 active:translate-y-0 active:shadow-none",
        link: "shadow-none font-sans font-medium text-primary underline-offset-4 hover:underline active:translate-x-0 active:translate-y-0 active:shadow-none",
      },
      size: {
        "default": "h-9 px-4 py-2 has-[>svg]:px-3",
        "sm": "h-8 gap-1.5 px-3 text-sm has-[>svg]:px-2.5",
        "lg": "h-11 px-6 text-[17px] has-[>svg]:px-4",
        "icon": "size-9",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button">
  & VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };

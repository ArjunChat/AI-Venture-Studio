import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-blue text-white shadow-[0_0_0_1px_rgb(79_140_255/0.4),0_8px_24px_-12px_rgb(79_140_255/0.6)] hover:bg-blue-strong",
        secondary: "border border-line-strong bg-surface-2 text-ink hover:bg-elevated hover:border-ink-subtle/50",
        ghost: "text-ink-muted hover:bg-surface-2 hover:text-ink",
        gold: "border border-gold/40 bg-gold/10 text-gold hover:bg-gold/15",
        danger: "border border-danger/40 bg-danger/10 text-danger hover:bg-danger/20",
        success: "border border-positive/40 bg-positive/10 text-positive hover:bg-positive/20",
        link: "text-blue underline-offset-4 hover:underline px-0",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4",
        lg: "h-10 px-5",
        icon: "size-9",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

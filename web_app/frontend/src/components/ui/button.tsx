import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const pill = "border-[3px] border-navy shadow-chip hover:brightness-95 active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-navy)]";

const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-pill font-sans font-extrabold leading-none transition-[translate,box-shadow,filter] duration-150 focus-visible:ring-[6px] focus-visible:ring-yellow disabled:pointer-events-none disabled:opacity-55 aria-disabled:pointer-events-none aria-disabled:opacity-55",
  {
    variants: {
      variant: {
        default:
          "border-[5px] border-cyan bg-red text-cream shadow-cta hover:brightness-95 active:translate-y-[5px] active:shadow-[0_4px_0_var(--color-red-dark)]",
        cyan: `${pill} bg-cyan text-navy`,
        outline: `${pill} bg-white text-navy`,
        dark: `${pill} bg-navy text-cream`,
        ghost: `${pill} bg-white text-navy hover:bg-yellow`,
        link: `${pill} bg-white text-navy underline decoration-2 underline-offset-4`,
        yellow: `${pill} bg-yellow text-navy`,
        green: `${pill} bg-green text-navy`,
      },
      size: {
        default: "h-12 px-7 text-xl",
        sm: "h-11 px-5 text-[0.9375rem]",
        lg: "h-14 px-10 text-2xl",
        xl: "h-16 px-14 text-3xl",
        icon: "size-11 text-xl",
      },
    },
    compoundVariants: [
      {
        variant: "default",
        size: ["sm", "icon"],
        className: "border-4 shadow-cta-sm active:translate-y-[3px] active:shadow-[0_3px_0_var(--color-red-dark)]",
      },
    ],
    defaultVariants: { variant: "default", size: "default" },
  },
);

type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export default function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return (
    <Component
      data-slot="button"
      type={asChild ? undefined : (type ?? "button")}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };

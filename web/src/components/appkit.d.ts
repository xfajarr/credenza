// AppKit ships web components; declare the ones we use for TSX.
import type React from "react";
declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "appkit-button": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & { size?: "sm" | "md"; balance?: "show" | "hide"; label?: string };
    }
  }
}

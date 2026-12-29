"use client";

import Embroidery from "@/components/Embroidery/Embroidery";
import { womanInSwimsuit } from "@/components/Embroidery/figures/womanInSwimsuit";

export default function SwimsuitPage() {
  return (
    <Embroidery
      figure={womanInSwimsuit}
      label="An embroidered woman seen from behind, hands on her hips, in a pink floral swimsuit, with a sheer black shadow, on cream linen"
    />
  );
}

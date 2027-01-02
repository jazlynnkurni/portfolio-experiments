"use client";

import Embroidery from "@/components/Embroidery/Embroidery";
import { threeHares } from "@/components/Embroidery/figures/threeHares";

export default function NewYearPage() {
  return (
    <Embroidery
      figure={threeHares}
      label="Three white hares running in a ring of leaves and flowers, stitched on green linen, with happy new years in cross-stitch below"
    />
  );
}

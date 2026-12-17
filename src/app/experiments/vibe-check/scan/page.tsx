import Link from "next/link";
import { SCANS } from "@/components/NotchUnlock/scans";
import s from "@/components/NotchUnlock/notch.module.css";

export const metadata = {
  title: "Vibe check face scans / portfolio experiments",
};

/** plain index of the five face scan directions, none showing the raw camera */
export default function VibeCheckScans() {
  return (
    <main className={s.page}>
      <h1 className={s.title}>Vibe check face scans</h1>
      <ol className={s.list}>
        {SCANS.filter((x) => x.n > 5 && x.n < 12).map((x) => (
          <li key={x.n}>
            <Link href={`/experiments/vibe-check/scan/${x.n - 5}`} className={s.item}>
              <span className={s.num}>{String(x.n - 5).padStart(2, "0")}</span>
              <span>
                <span className={s.name}>{x.name}</span>
                <span className={s.idea}>{x.idea}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  );
}

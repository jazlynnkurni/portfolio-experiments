import Link from "next/link";
import { SCANS } from "@/components/NotchUnlock/scans";
import s from "@/components/NotchUnlock/notch.module.css";

export const metadata = {
  title: "Vibe check aura looks / portfolio experiments",
};

/** plain index of the five aura scan looks */
export default function VibeCheckAuraLooks() {
  return (
    <main className={s.page}>
      <h1 className={s.title}>Aura scan looks</h1>
      <ol className={s.list}>
        {SCANS.filter((x) => x.n >= 12).map((x) => (
          <li key={x.n}>
            <Link href={`/experiments/vibe-check/aura/${x.n - 11}`} className={s.item}>
              <span className={s.num}>{String(x.n - 11).padStart(2, "0")}</span>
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

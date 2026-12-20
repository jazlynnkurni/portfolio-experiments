import Link from "next/link";
import { SCANS } from "@/components/NotchUnlock/scans";
import s from "@/components/NotchUnlock/notch.module.css";

export const metadata = {
  title: "Notch unlock / portfolio experiments",
};

/** plain index of the five scan styles for the notch unlock */
export default function NotchUnlockIndex() {
  return (
    <main className={s.page}>
      <h1 className={s.title}>Notch unlock</h1>
      <ol className={s.list}>
        {SCANS.map((x) => (
          <li key={x.n}>
            <Link href={`/experiments/notch-unlock/${x.n}`} className={s.item}>
              <span className={s.num}>{String(x.n).padStart(2, "0")}</span>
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
